const { presentOrder } = require('../services/orderPresentation');
const { orderDeviceName } = require('../utils/orderDeviceName');
const { matchesExpectedOffer, isTradeInPriceReleased, canRespondToTradeInOffer } = require('../services/tradeInOfferPolicy');
const Phone = require('../models/Phone');
const mongoose = require('mongoose');
const { isObjectId } = require('../utils/objectId');
const Order = require('../models/Order');
const User = require('../models/User');
const { sendEmail } = require('../services/emailService');
const { getOrderConfirmationHtml, getOrderCancellationHtml } = require('../services/emailTemplates');
const { validateDateSelection, formatDateInfo } = require('../utils/slotUtils');
const { assignOrder, getSettings, releaseHeldReservation, notifyAssignment } = require('../services/pickupSchedulingService');
const { getSupabaseAdmin, getBucketName } = require('../services/supabaseService');
const { prisma } = require('../services/prisma');
const { releasePurchaseReservation } = require('../services/inventoryService');
const delivery = require('../services/deliverySchedulingService');
const { reconcileTasksForOrder } = require('../services/executiveTaskLifecycle');
const { hasPendingCancellationRequest, isTerminalOrderStatus } = require('../services/orderStatusPolicy');
const { refreshBuyStockAlert } = require('../services/buyStockAlertService');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

async function createOrder(req, res, next) {
  try {
    const { phoneId, deliveryAddress } = req.body;
    if (!phoneId) {
      return res.status(400).json({ message: 'phoneId is required' });
    }
    // Accept only a canonical MongoDB ObjectId before building a database filter.
    if (typeof phoneId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(phoneId)) {
      return res.status(400).json({ message: 'phoneId must be a valid ID' });
    }
    if (!deliveryAddress) {
      return res.status(400).json({ message: 'deliveryAddress is required' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Atomically reserve one listing so concurrent buyers cannot both place
    // an order for the same physical phone.
    const phone = await Phone.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(phoneId), isAvailable: true, isListed: { $ne: false } },
      { $set: { isAvailable: false } },
      { returnDocument: 'after' }
    );
    if (!phone) {
      return res.status(404).json({ message: 'Phone not available' });
    }

    let order;
    try {
      order = await Order.create({
        customerId: req.user.id,
        phoneId: phone._id,
        buyPriceAtOrder: Number(phone.price || 0),
        deliveryAddress: deliveryAddress.trim(),
        deliverySchedule: delivery.createDeliveryWindow(),
        status: 'pending',
      });
    } catch (error) {
      // Release the reservation if order creation itself fails.
      await Phone.updateOne({ _id: phone._id, isAvailable: false }, { $set: { isAvailable: true } }).catch(() => {});
      throw error;
    }

    // A failed or unavailable assignment must not undo a successfully placed purchase.
    try {
      const assignment = await delivery.assignDeliveryOrder({ order });
      if (assignment) {
        order = assignment.order;
        void delivery.notifyDeliveryAssignment(assignment).catch(() => {});
      }
    } catch { console.warn('Purchase awaiting delivery assignment'); }

    // Keep checkout responsive; the stock notification runs as a best-effort
    // side effect after the reservation and order have both succeeded.
    void refreshBuyStockAlert({ model: phone.model, storage: phone.storage });

    // Send order confirmation email to customer
    if (user.email) {
      // Create order object with populated phone data for email
      const orderWithPhone = {
        ...order.toObject(),
        phoneId: phone,
        deliveryAddress
      };
      const htmlContent = getOrderConfirmationHtml(orderWithPhone);
      const emailText = 
        `Hi ${user.name || 'Customer'},\n\n` +
        `Thank you for your purchase! Your order has been confirmed.\n\n` +
        `ORDER DETAILS:\n` +
        `Phone: ${phone.model} (${phone.storage})\n` +
        `Condition: ${phone.condition}\n` +
        `Price: ₹${phone.price}\n` +
        `Delivery Address: ${deliveryAddress}\n\n` +
        `STATUS: ${order.status || 'pending'}\n\n` +
        `Delivery due by ${order.deliverySchedule?.dueDateKey || 'the delivery window'} (IST). An executive will confirm a tentative day and time.\n` +
        `You can track your order status in your dashboard.\n\n` +
        `Thank you for choosing Phoneify!\n\n` +
        `- Team Phoneify`;

      sendEmail(
        user.email,
        `Order confirmed - ${orderDeviceName(orderWithPhone)}`,
        emailText,
        htmlContent
      ).catch(() => console.error('Failed to send order confirmation email'));
    }

    return res.status(201).json({ order });
  } catch (err) {
    return next(err);
  }
}

async function getMyOrders(req, res, next) {
  try {
    const orderFilter = { customerId: req.user.id };
    if (req.query?.orderId !== undefined) {
      const { orderId } = req.query;
      if (typeof orderId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(orderId)) {
        return res.status(400).json({ message: 'orderId must be a valid ID' });
      }
      orderFilter._id = new mongoose.Types.ObjectId(orderId);
      orderFilter.isTradeIn = true;
    }

    const orders = await Order.find(orderFilter)
      .populate({
        path: 'phoneId',
        select: 'model storage condition price images isAvailable',
      })
      .populate({
        path: 'tradeInDetails.deviceId',
        select: 'brand model displayName slug coverImage haveImage variants isActive',
      })
      .populate('executiveId', 'name')
      .sort({ createdAt: -1 });
    return res.json({ orders: orders.map((order) => presentOrder(order)) });
  } catch (err) {
    return next(err);
  }
}

async function cancelOrder(req, res, next) {
  try {
    const { orderId } = req.body;
    if (!isObjectId(orderId)) {
      return res.status(400).json({ message: 'orderId is required' });
    }

    const order = await Order.findById(new mongoose.Types.ObjectId(orderId))
      .populate('phoneId')
      .populate('customerId', 'name email');
      
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Verify order belongs to the customer
    if (order.customerId._id.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized to cancel this order' });
    }

    if (!order.isTradeIn && order.deliverySchedule?.dueDateKey) {
      await delivery.cancelManagedPurchase({ orderId: order._id, customerId: req.user.id });
      order.status = 'cancelled';
      void delivery.retryWaitingDeliveries().catch(() => {});
    } else {
      // Legacy purchases and trade-ins keep their existing cancellation rules.
      if (order.status !== 'pending') return res.status(400).json({ message: 'Order cannot be cancelled. It has already been assigned.' });
      order.status = 'cancelled';
      await order.save();
      await releaseHeldReservation(order._id);
      await reconcileTasksForOrder(order);
      await releasePurchaseReservation(order);
    }

    // Send cancellation email to customer
    if (order.customerId.email) {
      const htmlContent = getOrderCancellationHtml(order);
      const emailText = 
        `Hi ${order.customerId.name || 'Customer'},\n\n` +
        `Your order has been cancelled successfully.\n\n` +
        `ORDER DETAILS:\n` +
        (order.isTradeIn 
          ? `Trade-in: ${order.tradeInDetails?.model || 'Device'}\n`
          : `Phone: ${order.phoneId?.model || 'iPhone'} (${order.phoneId?.storage || ''})\n`
        ) +
        `\n` +
        `If you cancelled by mistake, you can place a new order anytime.\n\n` +
        `Thank you for considering Phoneify!\n\n` +
        `- Team Phoneify`;

      sendEmail(
        order.customerId.email,
        `Order cancelled - ${orderDeviceName(order)}`,
        emailText,
        htmlContent
      ).catch(() => console.error('Failed to send cancellation email'));
    }

    return res.json({ message: 'Order cancelled successfully', order: presentOrder(order) });
  } catch (err) {
    return next(err);
  }
}

// Customer proposes negotiated amount after seeing revised price
async function proposeNegotiation(req, res, next) {
  try {
    const { orderId, proposedAmount, notes } = req.body;

    const normalizedAmount = Number(proposedAmount);
    if (!isObjectId(orderId) || !Number.isFinite(normalizedAmount) || normalizedAmount < 500) {
      return res.status(400).json({ message: 'orderId and proposedAmount are required' });
    }
    if (typeof notes !== 'undefined' && (typeof notes !== 'string' || notes.length > 1000)) {
      return res.status(400).json({ message: 'notes must be 1000 characters or fewer' });
    }

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(orderId),
      customerId: new mongoose.Types.ObjectId(req.user.id),
      isTradeIn: true,
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.status !== 'awaiting-customer-approval') {
      return res.status(400).json({ message: 'Order is not in negotiation stage' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before proposing a new price' });
    }

    if (!canRespondToTradeInOffer(order)) {
      return res.status(409).json({ message: 'Wait for a released Phoneify offer before proposing a different amount' });
    }
    const negotiation = order.tradeInDetails.negotiation;
    const latestOffer = negotiation?.history?.[negotiation.history.length - 1];
    if (!matchesExpectedOffer(negotiation, req.body.expectedOffer)) {
      return res.status(409).json({ message: 'The offer changed. Refresh and review the latest amount before responding.' });
    }
    if (negotiation.history.length >= 12) {
      return res.status(409).json({ message: 'This trade-in has reached the negotiation limit. Contact support to continue.' });
    }

    // Add customer's proposal to history
    negotiation.history.push({
      offeredBy: 'customer',
      amount: Math.round(normalizedAmount),
      notes: notes?.trim() || '',
      offeredAt: new Date(),
      response: 'pending',
    });
    latestOffer.response = 'countered';
    latestOffer.respondedAt = new Date();

    negotiation.isActive = true;
    negotiation.status = 'admin-reviewing';
    order.tradeInDetails.verification.customerResponse = 'negotiating';
    order.status = 'awaiting-customer-approval';

    await order.save();

    // Notify admin
    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      const emailText = 
        `Customer Negotiation Request\n\n` +
        `Order ID: #${order._id.toString().slice(-8).toUpperCase()}\n` +
        `Customer: ${order.tradeInDetails.customerName}\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `IMEI: ••••${String(order.tradeInDetails.verification?.imeiNumber || '').slice(-4)}\n\n` +
        `Executive's Revised Price: ₹${order.tradeInDetails.verification?.revisedPrice?.toLocaleString()}\n` +
        `Customer's Proposed Price: ₹${proposedAmount.toLocaleString()}\n\n` +
        `${notes ? `Customer Notes: ${notes}\n\n` : ''}` +
        `Please review and respond via admin panel.`;

      await sendEmail(
        adminEmail,
        `💰 Negotiation Request - Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      ).catch(() => console.error('Failed to send admin notification'));
    }

    return res.json({ 
      message: 'Negotiation proposal submitted successfully',
      order: presentOrder(order),
      negotiationStatus: order.tradeInDetails.negotiation.status
    });
  } catch (err) {
    return next(err);
  }
}

// Get negotiation status for customer
async function getNegotiationStatus(req, res, next) {
  try {
    const { orderId } = req.params;
    
    const order = await Order.findOne({
      _id: orderId,
      customerId: req.user.id,
      isTradeIn: true,
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const visible = presentOrder(order).tradeInDetails;
    const negotiation = visible.negotiation || {};
    const verification = isTradeInPriceReleased(visible.priceApproval)
      ? { customerResponse: order.tradeInDetails.verification?.customerResponse, customerResponseAt: order.tradeInDetails.verification?.customerResponseAt }
      : {};

    return res.json({
      negotiation,
      verification,
      status: order.status,
    });
  } catch (err) {
    return next(err);
  }
}

// Customer accepts admin's counter offer
async function acceptCounterOffer(req, res, next) {
  try {
    const { orderId } = req.body;
    
    if (!isObjectId(orderId)) {
      return res.status(400).json({ message: 'orderId is required' });
    }

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(orderId),
      customerId: new mongoose.Types.ObjectId(req.user.id),
      isTradeIn: true,
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (order.status !== 'awaiting-customer-approval') {
      return res.status(409).json({ message: 'There is no customer-facing offer to accept' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before accepting the offer' });
    }

    if (!canRespondToTradeInOffer(order)) {
      return res.status(409).json({ message: 'There is no released Phoneify offer to accept' });
    }

    const negotiation = order.tradeInDetails.negotiation;
    const latestOffer = negotiation.history[negotiation.history.length - 1];
    if (!matchesExpectedOffer(negotiation, req.body.expectedOffer)) {
      return res.status(409).json({ message: 'The offer changed. Refresh and review the latest amount before responding.' });
    }
    
    // Accept admin's counter offer
    latestOffer.response = 'accepted';
    latestOffer.respondedAt = new Date();
    negotiation.status = 'agreed';
    negotiation.finalAgreedAmount = latestOffer.amount;
    negotiation.agreedAt = new Date();
    negotiation.isActive = false;
    order.tradeInDetails.priceApproval = order.tradeInDetails.priceApproval || {};
    order.tradeInDetails.verification.customerResponse = 'accepted';
    order.tradeInDetails.priceApproval.approvalStatus = 'customer-agreed';
    order.status = 'awaiting-final-approval';

    await order.save();

    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      const emailText = 
        `Customer Accepted Counter Offer!\n\n` +
        `Order ID: #${order._id.toString().slice(-8).toUpperCase()}\n` +
        `Customer: ${order.tradeInDetails.customerName}\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `IMEI: ••••${String(order.tradeInDetails.verification?.imeiNumber || '').slice(-4)}\n\n` +
        `Agreed Amount: ₹${latestOffer.amount.toLocaleString()}\n\n` +
        `Both parties agree. Admin final approval is required to complete the deal.`;

      await sendEmail(
        adminEmail,
        `✅ Counter Offer Accepted - Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      ).catch(() => console.error('Failed to send admin notification'));
    }

    return res.json({
      order: presentOrder(order),
      finalAmount: latestOffer.amount,
      message: 'You accepted the offer. The trade-in is awaiting final admin approval.'
    });
  } catch (err) {
    return next(err);
  }
}

// Configure multer for ID document uploads (temporary storage before Supabase upload)
const idStorage = multer.memoryStorage();

const uploadId = multer({
  storage: idStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: function (req, file, cb) {
    const allowedTypes = new Map([
      ['.jpg', 'image/jpeg'],
      ['.jpeg', 'image/jpeg'],
      ['.png', 'image/png'],
      ['.pdf', 'application/pdf'],
    ]);
    const extension = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.get(extension) === file.mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and PDF files are allowed for ID upload'));
    }
  }
}).single('idDocument');

function hasExpectedIdFileSignature(file) {
  const { buffer, mimetype } = file;
  if (mimetype === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimetype === 'application/pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  return false;
}

// Upload ID document to Supabase Storage
async function uploadIdDocument(req, res, next) {
  uploadId(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: 'File upload error: ' + err.message });
    } else if (err) {
      return res.status(400).json({ message: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    try {
      const { idNumber } = req.body;
      const cleanIdNumber = typeof idNumber === 'string' ? idNumber.trim() : '';
      if (!/^\d{12}$/.test(cleanIdNumber)) {
        return res.status(400).json({ message: 'Valid Aadhar number is required (12 digits)' });
      }
      if (!hasExpectedIdFileSignature(req.file)) {
        return res.status(400).json({ message: 'The uploaded file content does not match a supported ID document type' });
      }

      const user = await User.findById(req.user.id);
      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      const supabase = getSupabaseAdmin();
      const bucketName = getBucketName();
      
      // Check if user already has an uploaded ID - if yes, delete old one (reupload)
      const existingDocument = await prisma.idDocument.findFirst({
        where: { userId: req.user.id },
        orderBy: { uploadedAt: 'desc' },
      });

      if (existingDocument) {
        // Delete old file from Supabase Storage
        try {
          await supabase.storage
            .from(bucketName)
            .remove([existingDocument.storagePath]);
        } catch (deleteError) {
          console.warn('Failed to delete old ID document from storage:', deleteError);
          // Continue with upload even if delete fails
        }

        // Mark old document as deleted in Prisma (soft delete - keep record for audit)
        await prisma.idDocument.update({
          where: { id: existingDocument.id },
          data: {
            // We'll keep the record but mark it as replaced
            // You could add a 'deletedAt' field if you want soft deletes
          },
        });
      }
      
      // Generate unique storage path
      const timestamp = Date.now();
      const ext = path.extname(req.file.originalname);
      const storagePath = `users/${req.user.id}/${uuidv4()}-${timestamp}${ext}`;

      // Upload to Supabase Storage using service role key
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from(bucketName)
        .upload(storagePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false, // Don't overwrite existing files
        });

      if (uploadError) {
        console.error('Supabase ID document upload failed');
        return res.status(500).json({ message: 'Failed to upload file to storage' });
      }

      // Save metadata to Prisma Postgres
      const idDocument = await prisma.idDocument.create({
        data: {
          userId: req.user.id,
          idType: 'aadhar',
          idNumber: cleanIdNumber,
          storageBucket: bucketName,
          storagePath: storagePath,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
          verifiedByAdmin: false,
        },
      });

      // Update user with ID verification details (MongoDB)
      user.idVerification = {
        isUploaded: true,
        idType: 'aadhar',
        idNumber: cleanIdNumber,
        uploadedAt: new Date(),
        documentUrl: storagePath, // Store Supabase path
        verifiedByAdmin: false,
      };

      await user.save();

      // Notify admin about new ID upload
      const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
      if (adminEmail) {
        const emailText = 
          `New ID Document Uploaded\n\n` +
          `Customer: ${user.name || 'N/A'}\n` +
          `Phone: ${user.phoneNumber}\n` +
          `Email: ${user.email || 'N/A'}\n` +
          `Uploaded: ${new Date().toLocaleString()}\n\n` +
          `Please verify the document in admin panel.`;

        await sendEmail(
          adminEmail,
          '📄 New ID Document Uploaded',
          emailText
        ).catch(() => console.error('Failed to send admin notification'));
      }

      return res.json({
        message: existingDocument ? 'ID document replaced successfully' : 'ID document uploaded successfully',
        user: {
          _id: user._id,
          name: user.name,
          phoneNumber: user.phoneNumber,
          email: user.email,
          idVerification: user.idVerification,
        },
        idDocument: {
          id: idDocument.id,
          uploadedAt: idDocument.uploadedAt,
        },
        replaced: !!existingDocument
      });
    } catch (error) {
      console.error('Upload ID document failed');
      return next(error);
    }
  });
}

// Get ID verification status
async function getIdVerificationStatus(req, res, next) {
  try {
    const user = await User.findById(req.user.id).select('idVerification');
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.json({
      idVerification: user.idVerification || {
        isUploaded: false,
        idType: 'aadhar',
      }
    });
  } catch (err) {
    return next(err);
  }
}

// Only the current owner's uploaded document can be previewed.
async function previewMyIdDocument(req, res, next) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const user = await User.findById(req.user.id).select('idVerification').lean();
    const storagePath = user?.idVerification?.documentUrl;
    if (!user?.idVerification?.isUploaded || !storagePath) {
      return res.status(404).json({ message: 'No uploaded ID document found.' });
    }
    const document = await prisma.idDocument.findFirst({
      where: { userId: req.user.id, storagePath },
      select: { storagePath: true, storageBucket: true, mimeType: true },
    });
    if (!document || !['image/jpeg', 'image/png', 'application/pdf'].includes(document.mimeType)) {
      return res.status(404).json({ message: 'Uploaded document preview is unavailable.' });
    }
    const bucket = document.storageBucket || getBucketName();
    const { data, error } = await getSupabaseAdmin().storage.from(bucket).createSignedUrl(document.storagePath, 60);
    if (error || !data?.signedUrl) return res.status(503).json({ message: 'Document preview is temporarily unavailable.' });
    return res.json({ previewUrl: data.signedUrl, mimeType: document.mimeType, expiresIn: 60 });
  } catch (error) {
    return next(error);
  }
}

async function markIdDocumentVerified(req, res, next) {
  try {
    const { documentId } = req.params;
    const { prisma } = require('../services/prisma');
    const idDocument = await prisma.idDocument.findUnique({ where: { id: documentId } });
    if (!idDocument) return res.status(404).json({ message: 'ID document not found' });

    const verifiedAt = new Date();
    const updatedDocument = await prisma.idDocument.update({
      where: { id: documentId },
      data: { verifiedByAdmin: true, verifiedAt },
    });
    const user = await User.findById(idDocument.userId);
    if (user && user.idVerification?.documentUrl === idDocument.storagePath) {
      user.idVerification.verifiedByAdmin = true;
      user.idVerification.verifiedAt = verifiedAt;
      await user.save();
    }

    return res.json({
      message: 'ID document marked as verified',
      document: { id: updatedDocument.id, verifiedByAdmin: updatedDocument.verifiedByAdmin, verifiedAt: updatedDocument.verifiedAt },
    });
  } catch (err) {
    return next(err);
  }
}

// Delete ID document (customer can delete their uploaded ID)
async function deleteIdDocument(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!user.idVerification?.isUploaded) {
      return res.status(400).json({ message: 'No ID document uploaded to delete' });
    }

    // Find the document in Prisma
    const idDocument = await prisma.idDocument.findFirst({
      where: { userId: req.user.id },
      orderBy: { uploadedAt: 'desc' },
    });

    if (!idDocument) {
      return res.status(404).json({ message: 'ID document not found' });
    }

    const supabase = getSupabaseAdmin();
    const bucketName = getBucketName();

    // Delete file from Supabase Storage
    const { error: deleteError } = await supabase.storage
      .from(bucketName)
      .remove([idDocument.storagePath]);

    if (deleteError) {
      console.error('Failed to delete ID document from storage');
      return res.status(500).json({ 
        message: 'Failed to delete file from storage'
      });
    }

    // Delete from Prisma (hard delete - removes record)
    await prisma.idDocument.delete({
      where: { id: idDocument.id },
    });

    // Update user to remove ID verification
    user.idVerification = {
      isUploaded: false,
      idType: 'aadhar',
      idNumber: null,
      uploadedAt: null,
      documentUrl: null,
      verifiedByAdmin: false,
      verifiedAt: null,
    };

    await user.save();

    return res.json({
      message: 'ID document deleted successfully',
      user: {
        _id: user._id,
        name: user.name,
        phoneNumber: user.phoneNumber,
        email: user.email,
        idVerification: user.idVerification,
      }
    });
  } catch (error) {
    console.error('Delete ID document failed');
    return next(error);
  }
}

// Generate signed download URL for ID document (admin only)
async function serveIdDocument(req, res, next) {
  try {
    const { documentId } = req.params;
    
    // Security: Only admins can view ID documents
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Admin only.' });
    }

    // Find document in Prisma
    const idDocument = await prisma.idDocument.findUnique({
      where: { id: documentId },
    });

    if (!idDocument) {
      return res.status(404).json({ message: 'ID document not found' });
    }

    const supabase = getSupabaseAdmin();
    const bucketName = getBucketName();

    // Generate signed download URL (valid for 1 hour)
    const { data, error } = await supabase.storage
      .from(bucketName)
      .createSignedUrl(idDocument.storagePath, 3600); // 1 hour expiry

    if (error) {
      console.error('Supabase ID document URL generation failed');
      return res.status(500).json({ message: 'Failed to generate download URL' });
    }

    return res.json({
      downloadUrl: data.signedUrl,
      expiresIn: 3600,
      document: {
        id: idDocument.id,
        userId: idDocument.userId,
        idType: idDocument.idType,
        idNumber: idDocument.idNumber,
        originalName: idDocument.originalName,
        uploadedAt: idDocument.uploadedAt,
        verifiedByAdmin: idDocument.verifiedByAdmin,
      }
    });
  } catch (err) {
    return next(err);
  }
}


// PICKUP SLOT MANAGEMENT

/**
 * Update pickup slot - Customer can change scheduled pickup date
 */
async function updatePickupSlot(req, res, next) {
  try {
    const { orderId } = req.params;
    const { pickupDate, reason } = req.body;

    if (!pickupDate) {
      return res.status(400).json({ message: 'pickupDate is required' });
    }

    const validation = validateDateSelection(pickupDate);
    if (!validation.valid) {
      return res.status(400).json({ message: validation.error });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Verify user is the customer who placed the order
    if (order.customerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before changing the pickup date' });
    }
    const settings = await getSettings();
    if (!validateDateSelection(pickupDate, { leadHours: settings.leadHours }).valid) return res.status(409).json({ message: 'This pickup day is no longer available.' });
    if (!order.isTradeIn || !['pending', 'assigned'].includes(order.status)) return res.status(409).json({ message: 'This pickup can no longer be rescheduled.' });
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 300) return res.status(400).json({ message: 'Please give a short reason for the date change.' });

    // Store previous slot info
    const previousDate = order.tradeInDetails.pickupSlot?.date;
    const previousExecutiveId = order.executiveId;

    const assignment = await assignOrder({ orderId: order._id, dateKey: pickupDate, actor: 'system', reason: reason.trim() });
    if (!assignment) return res.status(409).json({ message: 'No on-duty executive has capacity on that day. Choose another day or contact support.' });
    order.tradeInDetails.pickupSlot = assignment.order.tradeInDetails.pickupSlot;
    order.tradeInDetails.schedule = assignment.order.tradeInDetails.schedule;

    // Record the update
    if (!order.tradeInDetails.slotUpdates) {
      order.tradeInDetails.slotUpdates = [];
    }

    order.tradeInDetails.slotUpdates.push({
      previousDate,
      newDate: new Date(`${pickupDate}T02:30:00.000Z`),
      updatedBy: 'customer',
      reason: reason?.trim(),
      updatedAt: new Date(),
    });

    await Order.updateOne({ _id: order._id }, { $push: { 'tradeInDetails.slotUpdates': order.tradeInDetails.slotUpdates.at(-1) } });

    // Notify executive about slot change
    const changedExecutive = String(previousExecutiveId || '') !== String(assignment.executiveId || '');
    const executive = previousExecutiveId ? await User.findById(previousExecutiveId) : null;
    const customer = await User.findById(order.customerId);
    const slotInfo = formatDateInfo(pickupDate);

    if (executive?.email) {
      const emailText =
        `Hi ${executive.name || 'Executive'},\n\n` +
        `The customer has updated their pickup date for order #${order._id.toString().slice(-8).toUpperCase()}.\n\n` +
        `Customer: ${order.tradeInDetails.customerName}\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n\n` +
        `Previous Date: ${previousDate ? new Date(previousDate).toLocaleDateString('en-IN') : 'Not set'}\n` +
        `New Date: ${slotInfo.dayName}\n` +
        `Reason: ${reason || 'Not specified'}\n\n` +
        `${changedExecutive ? 'This task has been reassigned to another executive.' : 'Please confirm this new date with the customer.'}\n\n` +
        `- Team Phoneify`;

      await sendEmail(
        executive.email,
        `Pickup Date Update: Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      );

      // Mark that executive was notified
    }
    if (changedExecutive) await notifyAssignment(assignment.order, assignment.executiveId).catch(() => {});

    return res.json({
      message: 'Pickup slot updated successfully',
      order: {
        _id: order._id,
        pickupSlot: order.tradeInDetails.pickupSlot,
        slotUpdates: order.tradeInDetails.slotUpdates,
      }
    });
  } catch (error) {
    return next(error);
  }
}

// CANCELLATION REQUEST MANAGEMENT

/**
 * Request cancellation - Customer can request order cancellation
 */
async function requestCancellation(req, res, next) {
  try {
    const { orderId } = req.params;
    const { reason } = req.body;

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    // Verify user is the customer
    if (order.customerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    // Closed orders cannot start a new cancellation request.
    if (isTerminalOrderStatus(order)) {
      return res.status(400).json({ message: 'Cannot cancel a completed order' });
    }

    if (order.tradeInDetails.cancellationRequest?.status === 'requested') {
      return res.status(400).json({ message: 'Cancellation request already pending' });
    }

    // Create cancellation request
    order.tradeInDetails.cancellationRequest = {
      status: 'requested',
      requestedBy: 'customer',
      reason: reason?.trim() || 'No reason provided',
      requestedAt: new Date(),
    };

    await order.save();

    // Notify admin
    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      const emailText =
        `Cancellation Request: Order #${order._id.toString().slice(-8).toUpperCase()}\n\n` +
        `Customer: ${order.tradeInDetails.customerName}\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `Quoted Price: ₹${order.tradeInDetails.calculatedPrice}\n\n` +
        `Reason: ${reason || 'Not specified'}\n\n` +
        `Please review and approve/reject this cancellation request in the admin dashboard.`;

      await sendEmail(
        adminEmail,
        `Cancellation Request: Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      );
    }

    return res.json({
      message: 'Cancellation request submitted',
      cancellationRequest: order.tradeInDetails.cancellationRequest
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Cancel by customer (immediate) with feedback (used when pickup slot date is TODAY)
 * Sets order.status = 'cancelled-by-customer' and stores feedback in tradeInDetails.cancellationRequest
 */
async function cancelByCustomer(req, res, next) {
  try {
    const { orderId } = req.params;
    const { feedback } = req.body;

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.customerId.toString() !== req.user.id) {
      return res.status(403).json({ message: 'Unauthorized' });
    }

    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before cancelling the order directly' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(400).json({ message: 'Order cannot be cancelled' });
    }

    const feedbackText = (feedback || '').trim();
    if (!feedbackText) {
      return res.status(400).json({ message: 'feedback is required' });
    }

    // Mark cancelled immediately
    order.status = 'cancelled-by-customer';
    order.tradeInDetails.cancellationRequest = {
      status: 'approved',
      requestedBy: 'customer',
      reason: feedbackText,
      requestedAt: new Date(),
      approvedAt: new Date(),
      // store structured feedback too (admin can view in dashboard)
      feedback: {
        text: feedbackText,
        submittedAt: new Date(),
      },
    };

    await order.save();
    await releaseHeldReservation(order._id);
    await reconcileTasksForOrder(order);

    // Notify admin
    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      const emailText =
        `Order Cancelled by Customer: #${order._id.toString().slice(-8).toUpperCase()}\n\n` +
        `Customer: ${order.tradeInDetails.customerName}\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `Quoted Price: ₹${order.tradeInDetails.calculatedPrice}\n\n` +
        `Feedback:\n${feedbackText}\n\n` +
        `This order was cancelled immediately by the customer from their dashboard.`;

      await sendEmail(
        adminEmail,
        `Cancelled by Customer: Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      );
    }

    return res.json({
      success: true,
      message: 'Order cancelled by customer',
      order: {
        _id: order._id,
        status: order.status,
        cancellationRequest: order.tradeInDetails.cancellationRequest,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createOrder,
  getMyOrders,
  cancelOrder,
  proposeNegotiation,
  getNegotiationStatus,
  acceptCounterOffer,
  uploadIdDocument,
  getIdVerificationStatus,
  previewMyIdDocument,
  markIdDocumentVerified,
  deleteIdDocument,
  serveIdDocument,
  updatePickupSlot,
  requestCancellation,
  cancelByCustomer,
};
