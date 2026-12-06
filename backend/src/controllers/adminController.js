const User = require('../models/User');
const Phone = require('../models/Phone');
const Order = require('../models/Order');
const Task = require('../models/Task');
const SellDevice = require('../models/SellDevice');
const { releasePurchaseReservation } = require('../services/inventoryService');
const {
  ADMIN_EDITABLE_TRADE_IN_STATUSES,
  hasPendingCancellationRequest,
  isCancelledStatus,
  isTerminalOrderStatus,
  VALID_ORDER_STATUSES,
} = require('../services/orderStatusPolicy');
const { sendEmail } = require('../services/emailService');
const { getExecutiveAssignmentHtml, getExecutiveTaskHtml, getExecutiveOnboardingHtml, getFinalBillWithIdUploadHtml, getPriceApprovalApprovedHtml, getPriceApprovalDeclinedHtml } = require('../services/emailTemplates');
const {
  sendDailySummaryEmail,
  sendDailySummariesToAllAdmins,
  getDailySummaryEmailPayloadsToSend,
  markDailySummarySent,
} = require('../services/dailySummaryService');

// Centralized guard to keep prices as whole rupees (prevents ₹1 loss reported in negotiation flow)
const sanitizeRupee = (value, min = 0) => {
  if (value === undefined || value === null || value === '') return null;
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return null;
  const rounded = Math.round(numericValue);
  return Math.max(rounded, min);
};

async function getAdminSettings(req, res, next) {
  try {
    const admin = await User.findById(req.user.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ message: 'Admin not found' });
    }

    return res.json({
      settings: {
        emailNotifications: {
          dailySummary: admin.emailNotifications?.dailySummary || false,
          lastSummaryDate: admin.emailNotifications?.lastSummaryDate || null
        }
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function toggleDailySummary(req, res, next) {
  try {
    const { enabled } = req.body;
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ message: 'enabled must be a boolean' });
    }

    const admin = await User.findById(req.user.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ message: 'Admin not found' });
    }

    if (!admin.email) {
      return res.status(400).json({ message: 'Email address is required to enable notifications' });
    }

    // Initialize emailNotifications if it doesn't exist
    if (!admin.emailNotifications) {
      admin.emailNotifications = {};
    }

    admin.emailNotifications.dailySummary = enabled;
    await admin.save();

    console.log(`Admin ${admin._id} ${enabled ? 'enabled' : 'disabled'} daily summary emails`);

    return res.json({
      message: `Daily summary emails ${enabled ? 'enabled' : 'disabled'} successfully`,
      settings: {
        emailNotifications: {
          dailySummary: admin.emailNotifications.dailySummary,
          lastSummaryDate: admin.emailNotifications.lastSummaryDate
        }
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function sendTestSummary(req, res, next) {
  try {
    const admin = await User.findById(req.user.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ message: 'Admin not found' });
    }

    if (!admin.email) {
      return res.status(400).json({ message: 'Email address is required' });
    }

    await sendDailySummaryEmail(admin._id);

    return res.json({ message: 'Test summary email sent successfully' });
  } catch (err) {
    console.error('Error sending test summary');
    return res.status(500).json({ message: 'Failed to send test summary email' });
  }
}

async function triggerDailySummaries(req, res, next) {
  try {
    // Accept multiple header formats for flexibility
    const backendCronSecret = req.headers['backend_cron_secret'] || 
                               req.headers['x-cron-secret'] ||
                               req.headers['x-cron-secret-header'];

    // IMPORTANT:
    // - BACKEND_CRON_SECRET is used to authenticate calls INTO the Render backend
    // - CRON_SECRET is used to authenticate calls INTO the Vercel cron endpoint
    // These two should be different. Do NOT accept CRON_SECRET here.
    const validBackendSecrets = [process.env.BACKEND_CRON_SECRET].filter(Boolean);

    if (!backendCronSecret || !validBackendSecrets.includes(backendCronSecret)) {
      console.warn('Unauthorized daily-summary trigger request');
      return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
    }

    const jobId = require('crypto').randomUUID();
    console.log('✅ Daily summary trigger received; computing payloads and enqueueing job at:', new Date().toISOString(), `jobId=${jobId}`);

    const Job = require('../models/Job');
    const force = req.query?.force === '1' || req.query?.force === 'true' || req.body?.force === true;

    // Compute payloads immediately so callers (Vercel) can send emails themselves.
    // This may take some time depending on number of admins, but is typically fast.
    const payloads = await getDailySummaryEmailPayloadsToSend({ force });

    // Enqueue job that records the payloads; worker may still process persistence/mark-sent.
    await Job.create({
      jobId,
      type: 'daily-summary',
      payload: { force },
      // Store payloads so frontend or worker can inspect and act upon them
      result: { payloadsCount: Array.isArray(payloads) ? payloads.length : 0 },
      // Keep full payloads in a separate field to avoid bloating indexes
      payloads: Array.isArray(payloads) ? payloads : [],
      status: 'pending',
    });

    // Attempt to start the worker in background on this host so jobs are processed
    // immediately when possible. This uses a detached child process so the
    // HTTP response can return without waiting for the worker to finish.
    try {
      const { spawn } = require('child_process');
      const nodeExe = process.execPath;
      const scriptPath = 'backend/scripts/processJobs.js';
      const child = spawn(nodeExe, [scriptPath], {
        detached: true,
        stdio: 'ignore',
        env: process.env,
      });
      // Allow parent to exit without waiting for child
      child.unref();
      console.log('🔁 Spawned background worker to process jobs', { pid: child.pid, script: scriptPath });
    } catch (spawnErr) {
      console.error('⚠️ Failed to spawn background worker:', spawnErr);
    }

    req.isCronTrusted = true;

    return res.status(202).json({
      success: true,
      message: 'Daily summaries job enqueued',
      jobId,
      timestamp: new Date().toISOString(),
      payloads,
    });
  } catch (err) {
    console.error('❌ Error triggering daily summaries');
    return res.status(500).json({ success: false, message: 'Failed to trigger daily summaries' });
  }
}

// Vercel/cron: fetch daily summary payloads (Render computes, Vercel sends)
async function getDailySummaryPayloads(req, res) {
  const backendCronSecret =
    req.headers['backend_cron_secret'] ||
    req.headers['x-cron-secret'] ||
    req.headers['x-cron-secret-header'];

  const valid = [process.env.BACKEND_CRON_SECRET].filter(Boolean);
  if (!backendCronSecret || !valid.includes(backendCronSecret)) {
    return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
  }

  const force =
    req.query?.force === '1' ||
    req.query?.force === 'true' ||
    req.body?.force === true;

  const payloads = await getDailySummaryEmailPayloadsToSend({ force });
  return res.status(200).json({
    count: payloads.length,
    payloads,
    force,
  });
}

// Vercel/cron: mark summaries as sent (update lastSummaryDate after successful email send)
async function markDailySummaryPayloadsSent(req, res) {
  const backendCronSecret =
    req.headers['backend_cron_secret'] ||
    req.headers['x-cron-secret'] ||
    req.headers['x-cron-secret-header'];

  const valid = [process.env.BACKEND_CRON_SECRET].filter(Boolean);
  if (!backendCronSecret || !valid.includes(backendCronSecret)) {
    return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
  }

  const { adminIds } = req.body || {};
  const updated = await markDailySummarySent(adminIds);
  return res.status(200).json({ success: true, updated });
}

async function getAllOrders(req, res, next) {
  try {
    const orders = await Order.find()
      .populate('customerId', 'name email phoneNumber idVerification')
      .populate('executiveId', 'name email phoneNumber')
      .populate('phoneId')
      .populate({
        path: 'tradeInDetails.deviceId',
        select: 'brand model displayName slug coverImage haveImage variants isActive',
      })
      .sort({ createdAt: -1 });
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
}

async function getAllExecutives(req, res, next) {
  try {
    const executives = await User.find({ role: 'executive' });
    return res.json({ executives });
  } catch (err) {
    return next(err);
  }
}

async function updateOrderStatus(req, res, next) {
  try {
    const { orderId, status } = req.body;
    if (!orderId || !status) {
      return res.status(400).json({ message: 'orderId and status are required' });
    }

    const order = await Order.findById(orderId)
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Completed, delivered, and cancelled orders are locked' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Review the pending cancellation request before changing this order' });
    }
    if (!VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Invalid order status' });
    }
    if (order.isTradeIn && !ADMIN_EDITABLE_TRADE_IN_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Trade-in completion and cancellation must use their dedicated workflow actions' });
    }
    if (status === 'cancelled-by-customer') {
      return res.status(400).json({ message: 'Customer cancellations must use the customer cancellation workflow' });
    }

    order.status = status;
    await order.save();
    if (status === 'cancelled') await releasePurchaseReservation(order);

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
}

async function addPhone(req, res, next) {
  try {
    const { model, storage, condition, price, images = [] } = req.body;
    if (!model || !storage || !condition || price === undefined) {
      return res.status(400).json({ message: 'model, storage, condition, price are required' });
    }

    const phone = await Phone.create({ model, storage, condition, price, images, isAvailable: true });
    return res.status(201).json({ phone });
  } catch (err) {
    return next(err);
  }
}

async function removePhone(req, res, next) {
  try {
    const { phoneId } = req.body;
    if (!phoneId) {
      return res.status(400).json({ message: 'phoneId is required' });
    }

    const deleted = await Phone.findByIdAndDelete(phoneId);
    if (!deleted) {
      return res.status(404).json({ message: 'Phone not found' });
    }
    return res.json({ message: 'Phone removed' });
  } catch (err) {
    return next(err);
  }
}

async function addExecutive(req, res, next) {
  try {
    const { phoneNumber, email, name } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!phoneNumber || !cleanEmail) {
      return res.status(400).json({ message: 'phoneNumber and email are required' });
    }

    let user = await User.findOne({ phoneNumber });
    if (user && user.role !== 'executive') {
      return res.status(400).json({ message: 'User exists with different role' });
    }

    let isNewExecutive = false;
    if (!user) {
      user = await User.create({ 
        phoneNumber, 
        email: cleanEmail,
        name: name?.trim() || undefined,
        role: 'executive',
        isActive: true
      });
      isNewExecutive = true;
      console.log('New executive created');
    } else {
      console.log('Executive already exists');
    }

    // Send onboarding email for new executives (email OTP is the configured login method).
    if (isNewExecutive) {
      try {
        const emailHtml = getExecutiveOnboardingHtml(user);
        const emailText = 
          `Welcome to Phoneify Team!\n\n` +
          `${name ? `Hi ${name},\n` : 'Hello,\n'}` +
          `You've been added as an Executive at Phoneify!\n\n` +
          `Your account has been successfully created by the admin. You can now sign in to start managing orders and tasks.\n\n` +
          `Login Credentials:\n` +
          `Email: ${cleanEmail}\n` +
          `Phone Number (contact): ${phoneNumber}\n` +
          `\n` +
          `Getting Started:\n` +
          `1. Visit the Phoneify website\n` +
          `2. Click on "Sign In" and enter your email address\n` +
          `3. You'll receive a sign-in code by email - enter it to log in\n` +
          `4. Start managing orders and tasks assigned to you!\n\n` +
          `Important: No separate signup needed! Your account is already created. Sign in using the email address above.\n\n` +
          `Welcome aboard!\n` +
          `- Team Phoneify`;

        await sendEmail(
          email,
          '🎉 Welcome to Phoneify Executive Team!',
          emailText,
          emailHtml
        );
        console.log('Executive onboarding email sent');
      } catch (emailError) {
        console.error('Failed to send onboarding email:', emailError);
        // Don't fail the request if email fails
      }
    }

    return res.status(201).json({ 
      executive: user,
      message: isNewExecutive 
        ? `Executive account created successfully${email ? ' and onboarding email sent' : ''}`
        : 'Executive already exists'
    });
  } catch (err) {
    return next(err);
  }
}

async function assignTask(req, res, next) {
  try {
    const { orderId, executiveId, taskType } = req.body;
    if (!orderId || !executiveId || !taskType) {
      return res.status(400).json({ message: 'orderId, executiveId, taskType are required' });
    }

    if (!['pickup', 'delivery'].includes(taskType)) {
      return res.status(400).json({ message: 'Invalid taskType' });
    }

    const order = await Order.findById(orderId)
      .populate('customerId', 'name email phoneNumber address')
      .populate('phoneId', 'model storage price');
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Cannot assign an executive to a completed, delivered, or cancelled order' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Review the pending cancellation request before assigning an executive' });
    }

    const exec = await User.findById(executiveId);
    if (!exec || exec.role !== 'executive') {
      return res.status(404).json({ message: 'Executive not found' });
    }

    order.executiveId = exec._id;
    order.status = 'assigned';
    await order.save();

    const task = await Task.create({
      orderId: order._id,
      executiveId: exec._id,
      taskType,
      status: 'pending',
    });

    // Send email to executive with customer details
    if (exec.email) {
      const customerName = order.customerId?.name || 'Customer';
      const customerPhone = order.customerId?.phoneNumber || 'Not provided';
      const customerEmail = order.customerId?.email || 'Not provided';
      // For trade-in (sell) tasks, use ONLY the pickup address provided in the selling flow.
      // Do not fall back to the user's signup address.
      const customerAddress = order.isTradeIn
        ? (order.tradeInDetails?.pickupAddress || 'Not provided')
        : (order.deliveryAddress || order.customerId?.address || 'Not provided');
      const phoneDetails = order.phoneId 
        ? `${order.phoneId.model} (${order.phoneId.storage}) - ₹${order.phoneId.price}` 
        : order.tradeInDetails?.model || 'Details not available';
      
      const execEmailText = 
        `Hi ${exec.name || 'Executive'},\n\n` +
        `You have been assigned a new ${taskType} task.\n\n` +
        `Order ID: ${order._id}\n` +
        `Task Type: ${taskType.toUpperCase()}\n\n` +
        `CUSTOMER DETAILS:\n` +
        `Name: ${customerName}\n` +
        `Phone: ${customerPhone}\n` +
        `Email: ${customerEmail}\n` +
        `Address: ${customerAddress}\n\n` +
        `ORDER DETAILS:\n` +
        `Type: ${order.isTradeIn ? 'Trade-in' : 'Purchase'}\n` +
        `Phone: ${phoneDetails}\n\n` +
        `Please contact the customer to schedule the ${taskType}.\n\n` +
        `- Team Phoneify`;

      const execHtmlContent = getExecutiveTaskHtml(
        order,
        taskType,
        customerName,
        customerPhone,
        customerEmail,
        customerAddress,
        phoneDetails
      );

      sendEmail(
        exec.email,
        `New ${taskType} task assigned - Order ${order._id.toString().slice(-8)}`,
        execEmailText,
        execHtmlContent
      ).catch(() => console.error('Failed to send email to executive'));
    }

    // Send email to customer with executive details
    const customerEmail = order.customerId?.email;
    if (customerEmail) {
      const customerName = order.customerId?.name || 'Customer';
      const execName = exec.name || 'Executive';
      const execPhone = exec.phoneNumber || 'Not provided';
      const execEmail = exec.email || 'Not provided';
      const tradeInDetails = order.tradeInDetails || {};
      const pickupSlot = tradeInDetails.pickupSlot;
      const slotDate = pickupSlot?.date ? new Date(pickupSlot.date) : null;
      const slotDateLabel = slotDate
        ? slotDate.toLocaleDateString('en-IN', { weekday: 'long', month: 'short', day: 'numeric' })
        : null;
      const scheduleDateText = slotDateLabel || tradeInDetails.preferredSlot || 'Flexible window';
      const scheduleLine = `Your device inspection is scheduled on: ${scheduleDateText}.`;
      
      const htmlContent = getExecutiveAssignmentHtml(order, execName, execPhone);
      const customerEmailText = 
        `Hi ${customerName},\n\n` +
        `Great news! We have assigned an executive for your order.\n\n` +
        `ORDER DETAILS:\n` +
        `Order ID: ${order._id.toString().slice(-8)}\n` +
        `Type: ${order.isTradeIn ? 'Trade-in' : 'Purchase'}\n` +
        `Task: ${taskType === 'pickup' ? 'Pickup from your address' : 'Delivery to your address'}\n\n` +
        `ASSIGNED EXECUTIVE:\n` +
        `Name: ${execName}\n` +
        `Phone: ${execPhone}\n` +
        `Email: ${execEmail}\n\n` +
        `${scheduleLine}\n\n` +
        `Our executive will reach your address soon and contact you to schedule the ${taskType}.\n` +
        `Please keep your phone handy.\n\n` +
        `If you have any questions, feel free to contact the executive directly.\n\n` +
        `Thank you for choosing Phoneify!\n\n` +
        `- Team Phoneify`;

      sendEmail(
        customerEmail,
        `Executive Assigned - Order #${order._id.toString().slice(-8).toUpperCase()}`,
        customerEmailText,
        htmlContent
      ).catch(() => console.error('Failed to send email to customer'));
    }

    return res.status(201).json({ task });
  } catch (err) {
    return next(err);
  }
}

async function updateExecutive(req, res, next) {
  try {
    const { executiveId, name, phoneNumber, email } = req.body;
    if (!executiveId) {
      return res.status(400).json({ message: 'executiveId is required' });
    }

    const executive = await User.findById(executiveId);
    if (!executive || executive.role !== 'executive') {
      return res.status(404).json({ message: 'Executive not found' });
    }

    if (name) executive.name = name;
    if (phoneNumber) executive.phoneNumber = phoneNumber;
    if (email) executive.email = email;

    await executive.save();
    return res.json({ executive });
  } catch (err) {
    return next(err);
  }
}

async function deleteExecutive(req, res, next) {
  try {
    const { executiveId } = req.body;
    if (!executiveId) {
      return res.status(400).json({ message: 'executiveId is required' });
    }

    const executive = await User.findById(executiveId);
    if (!executive || executive.role !== 'executive') {
      return res.status(404).json({ message: 'Executive not found' });
    }

    // Check if executive has any active orders
    const activeOrders = await Order.find({
      executiveId: executive._id,
      status: { $nin: ['delivered', 'cancelled'] }
    });

    if (activeOrders.length > 0) {
      return res.status(400).json({ 
        message: `Cannot delete executive with ${activeOrders.length} active order(s). Please reassign or complete them first.` 
      });
    }

    await User.findByIdAndDelete(executiveId);
    return res.json({ message: 'Executive deleted successfully' });
  } catch (err) {
    return next(err);
  }
}

async function syncSellDeviceSoldCounts(req, res, next) {
  try {
    console.log('🔄 Syncing sold counts from orders to sell devices...');

    // Get all sell devices
    const devices = await SellDevice.find();
    const updatePromises = [];

    for (const device of devices) {
      // Count completed orders for this device (where isTradeIn=true and workflow=sell-phone-v2)
      const soldCount = await Order.countDocuments({
        'tradeInDetails.deviceId': device._id,
        'tradeInDetails.workflow': 'sell-phone-v2',
        status: 'completed',
      });

      // Also count by display name for legacy orders
      const legacyCount = await Order.countDocuments({
        'tradeInDetails.model': { $regex: new RegExp(device.displayName || device.model, 'i') },
        'tradeInDetails.workflow': 'sell-phone-v2',
        status: 'completed',
        'tradeInDetails.deviceId': { $exists: false },
      });

      const totalCount = soldCount + legacyCount;

      if (device.soldCount !== totalCount) {
        updatePromises.push(
          SellDevice.updateOne(
            { _id: device._id },
            { $set: { soldCount: totalCount } }
          )
        );
      }
    }

    await Promise.all(updatePromises);

    console.log(`✅ Updated sold counts for ${updatePromises.length} devices`);

    return res.json({
      message: 'Sold counts synced successfully',
      updatedCount: updatePromises.length,
    });
  } catch (err) {
    console.error('Error syncing sold counts');
    return next(err);
  }
}

// Get all orders with pending negotiations
async function getPendingNegotiations(req, res, next) {
  try {
    const orders = await Order.find({
      isTradeIn: true,
      'tradeInDetails.negotiation.isActive': true,
      'tradeInDetails.negotiation.status': { $in: ['customer-proposed', 'admin-reviewing'] },
    })
      .populate('customerId', 'name email phoneNumber')
      .populate('executiveId', 'name email phoneNumber')
      .sort({ 'tradeInDetails.negotiation.history.offeredAt': -1 });

    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
}

// Admin responds to customer negotiation
async function respondToNegotiation(req, res, next) {
  try {
    const { orderId, action, counterAmount, notes } = req.body;
    
    if (!orderId || !action) {
      return res.status(400).json({ message: 'orderId and action are required' });
    }

    if (!['accept', 'counter', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Invalid action. Must be: accept, counter, or reject' });
    }

    if (action === 'counter' && !counterAmount) {
      return res.status(400).json({ message: 'counterAmount is required for counter action' });
    }

    const order = await Order.findById(orderId)
      .populate('customerId', 'name email phoneNumber');

    if (!order || !order.isTradeIn) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before updating the negotiation' });
    }

    if (!order.tradeInDetails.negotiation || !order.tradeInDetails.negotiation.isActive) {
      return res.status(400).json({ message: 'No active negotiation for this order' });
    }

    const negotiation = order.tradeInDetails.negotiation;
    const latestOffer = negotiation.history[negotiation.history.length - 1];

    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    const customerName = order.tradeInDetails.customerName || order.customerId?.name;

    if (!latestOffer || latestOffer.offeredBy !== 'customer') {
      return res.status(400).json({ message: 'No customer offer to respond to' });
    }

    // Update the latest offer response
    latestOffer.response = action === 'accept' ? 'accepted' : action === 'counter' ? 'countered' : 'rejected';
    latestOffer.respondedAt = new Date();

    if (action === 'accept') {
      // Do not allow admin accept to complete an order already cancelled
      if (isCancelledStatus(order.status)) {
        return res.status(400).json({ message: 'Cannot accept negotiation: order is cancelled' });
      }
      // Accept customer's proposal
      negotiation.status = 'agreed';
      negotiation.finalAgreedAmount = latestOffer.amount;
      negotiation.agreedAt = new Date();
      negotiation.isActive = false;
      order.tradeInDetails.verification.revisedPrice = latestOffer.amount;
      order.tradeInDetails.verification.customerResponse = 'accepted';
      order.status = 'completed';

      // Check if customer needs to upload ID
      const customer = await User.findById(order.customerId);
      const needsIdUpload = !customer?.idVerification?.isUploaded;

      // Send final bill email with ID upload link if needed
      if (customerEmail) {
        const finalBillHtml = getFinalBillWithIdUploadHtml(order, latestOffer.amount, needsIdUpload);
        const emailText = 
          `Hi ${customerName},\n\n` +
          `Great news! We've accepted your proposed price.\n\n` +
          `Agreed Amount: ₹${latestOffer.amount.toLocaleString()}\n` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
          `IMEI: ${order.tradeInDetails.verification?.imeiNumber}\n\n` +
          (needsIdUpload ? 
            `IMPORTANT: Please upload your Aadhar card to complete the payment process.\n` +
            `Visit: ${process.env.FRONTEND_URL}/dashboard?tab=id-verification\n\n` : 
            `Your order is now being processed for payment.\n\n`) +
          `Thank you for choosing Phoneify!\n` +
          `- Team Phoneify`;

        await sendEmail(customerEmail, '🎉 Final Bill - Phoneify', emailText, finalBillHtml)
          .catch(() => console.error('Failed to send final bill email'));
      }

    } else if (action === 'counter') {
      // Admin counter-offers
      negotiation.history.push({
        offeredBy: 'admin',
        amount: Math.max(Number(counterAmount), 0),
        notes: notes?.trim() || '',
        offeredAt: new Date(),
        response: 'pending',
      });
      negotiation.status = 'admin-countered';

    } else if (action === 'reject') {
      // Reject negotiation
      negotiation.status = 'rejected';
      negotiation.isActive = false;
      order.tradeInDetails.verification.customerResponse = 'rejected';
      order.status = 'cancelled';
    }

    await order.save();

    // Send email notification to customer
    if (customerEmail) {
      let emailSubject, emailText;

      if (action === 'accept') {
        emailSubject = '✅ Negotiation Accepted - Phoneify';
        emailText = 
          `Hi ${customerName},\n\n` +
          `Great news! We've accepted your proposed price.\n\n` +
          `Agreed Amount: ₹${latestOffer.amount.toLocaleString()}\n` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
          `IMEI: ${order.tradeInDetails.verification?.imeiNumber}\n\n` +
          `Your order is now being processed for payment.\n\n` +
          `Thank you for choosing Phoneify!\n` +
          `- Team Phoneify`;

      } else if (action === 'counter') {
        emailSubject = '💰 Counter Offer - Phoneify';
        emailText = 
          `Hi ${customerName},\n\n` +
          `We've reviewed your negotiation request.\n\n` +
          `Your Proposed Price: ₹${latestOffer.amount.toLocaleString()}\n` +
          `Our Counter Offer: ₹${counterAmount.toLocaleString()}\n\n` +
          `${notes ? `Admin Notes: ${notes}\n\n` : ''}` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
          `IMEI: ${order.tradeInDetails.verification?.imeiNumber}\n\n` +
          `You can accept our counter offer or propose another amount.\n\n` +
          `- Team Phoneify`;

      } else {
        emailSubject = '❌ Negotiation Declined - Phoneify';
        emailText = 
          `Hi ${customerName},\n\n` +
          `We're unable to accept your proposed price for this device.\n\n` +
          `Your Proposed Price: ₹${latestOffer.amount.toLocaleString()}\n` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n\n` +
          `${notes ? `Reason: ${notes}\n\n` : ''}` +
          `This order has been cancelled. You may submit a new request in the future.\n\n` +
          `Thank you for your understanding.\n` +
          `- Team Phoneify`;
      }

      await sendEmail(customerEmail, emailSubject, emailText)
        .catch(() => console.error('Failed to send notification email'));
    }

    return res.json({
      message: `Negotiation ${action}ed successfully`,
      order,
      negotiationStatus: negotiation.status
    });
  } catch (err) {
    return next(err);
  }
}

// Customer accepts admin's counter offer
async function acceptCounterOffer(req, res, next) {
  try {
    const { orderId } = req.body;
    
    if (!orderId) {
      return res.status(400).json({ message: 'orderId is required' });
    }

    const order = await Order.findOne({
      _id: orderId,
      customerId: req.user.id,
      isTradeIn: true,
    });

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before accepting the offer' });
    }

    const negotiation = order.tradeInDetails.negotiation;
    
    if (!negotiation || !negotiation.isActive) {
      return res.status(400).json({ message: 'No active negotiation' });
    }

    if (negotiation.status !== 'admin-countered') {
      return res.status(400).json({ message: 'No admin counter offer to accept' });
    }

    const latestOffer = negotiation.history[negotiation.history.length - 1];
    
    if (latestOffer.offeredBy !== 'admin') {
      return res.status(400).json({ message: 'Latest offer is not from admin' });
    }

    // Accept admin's counter offer
    latestOffer.response = 'accepted';
    latestOffer.respondedAt = new Date();
    negotiation.status = 'agreed';
    negotiation.finalAgreedAmount = latestOffer.amount;
    negotiation.agreedAt = new Date();
    negotiation.isActive = false;
    order.tradeInDetails.verification.revisedPrice = latestOffer.amount;
    order.tradeInDetails.verification.customerResponse = 'accepted';
    order.status = 'completed';

    await order.save();

    // Notify admin
    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    if (adminEmail) {
      const emailText = 
        `Customer Accepted Counter Offer!\n\n` +
        `Order ID: #${order._id.toString().slice(-8).toUpperCase()}\n` +
        `Customer: ${order.tradeInDetails.customerName}\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `IMEI: ${order.tradeInDetails.verification?.imeiNumber}\n\n` +
        `Agreed Amount: ₹${latestOffer.amount.toLocaleString()}\n\n` +
        `Order is now completed and ready for payment processing.`;

      await sendEmail(
        adminEmail,
        `✅ Counter Offer Accepted - Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      ).catch(() => console.error('Failed to send admin notification'));
    }

    return res.json({
      message: 'Counter offer accepted successfully',
      order,
      finalAmount: latestOffer.amount
    });
  } catch (err) {
    return next(err);
  }
}

// NEW: Send After-Verification Price to Customer (Step in new workflow)
async function sendAfterVerificationPrice(req, res, next) {
  try {
    const { orderId, finalPrice } = req.body;

    if (!orderId || finalPrice === undefined) {
      return res.status(400).json({ message: 'orderId and finalPrice are required' });
    }

    const order = await Order.findOne({
      _id: orderId,
      isTradeIn: true,
      status: 'in-verification'
    }).populate('customerId', 'name email phoneNumber');

    if (!order) {
      return res.status(404).json({ message: 'Order not found or not in verification status' });
    }

    if (!order.tradeInDetails?.verification) {
      return res.status(400).json({ message: 'No verification data found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Cannot update a closed order' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before updating the price' });
    }

    const priceToSend = sanitizeRupee(finalPrice, 500);
    if (priceToSend === null) {
      return res.status(400).json({ message: 'Invalid final price amount' });
    }
    // Update verification with admin-approved price
    order.tradeInDetails.verification.revisedPrice = priceToSend;
    order.status = 'awaiting-customer-approval';
    await order.save();

    // Customer communication happens only after admin final approval to avoid conflicting prices

    return res.json({
      message: 'After-verification price recorded. Awaiting final admin approval.',
      order,
      sentPrice: priceToSend
    });
  } catch (err) {
    return next(err);
  }
}

// NEW: Admin approves/rejects the final negotiated price
async function approveFinalPrice(req, res, next) {
  try {
    const { orderId, approved, finalApprovedPrice, rejectionNotes } = req.body;

    if (!orderId || approved === undefined) {
      return res.status(400).json({ message: 'orderId and approved are required' });
    }

    // If approving, finalApprovedPrice must be provided
    if (approved && !finalApprovedPrice) {
      return res.status(400).json({ message: 'finalApprovedPrice required when approving' });
    }

    const order = await Order.findById(orderId).populate('customerId', 'name email phoneNumber');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (!order.isTradeIn || !order.tradeInDetails.priceApproval) {
      return res.status(400).json({ message: 'Order does not have price approval pending' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Cannot change price approval on a closed order' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before approving the final price' });
    }

    // Initialize priceApproval if needed
    if (!order.tradeInDetails.priceApproval) {
      order.tradeInDetails.priceApproval = {};
    }

    if (approved) {
      const normalizedFinalPrice = sanitizeRupee(finalApprovedPrice, 500);
      if (normalizedFinalPrice === null) {
        return res.status(400).json({ message: 'Invalid finalApprovedPrice' });
      }

      // ADMIN APPROVES - This is when order is officially "placed/confirmed"
      order.tradeInDetails.priceApproval.finalApprovedPrice = normalizedFinalPrice;
      order.tradeInDetails.priceApproval.approvalStatus = 'approved';
      order.tradeInDetails.priceApproval.approvedBy = req.user.id;
      order.tradeInDetails.priceApproval.approvedAt = new Date();
      
      // CRITICAL: After admin approval, order is complete
      order.status = 'completed';

      const finalBillHtml = getPriceApprovalApprovedHtml(order, normalizedFinalPrice);

      // Send customer the final bill with complete breakdown
      if (order.tradeInDetails.contactEmail || order.customerId?.email) {
        const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
        const customerName = order.tradeInDetails.customerName || order.customerId.name;
        
        const emailText = 
          `Hi ${customerName},\n\n` +
          `Great news! Your deal has been confirmed.\n\n` +
          `Final Approved Amount: ₹${normalizedFinalPrice.toLocaleString()}\n` +
          `Device: ${order.tradeInDetails.model} ${order.tradeInDetails.storage || ''}\n` +
          `Order ID: #${order._id.toString().slice(-8).toUpperCase()}\n\n` +
          `Your payout will be processed within 3-5 days after final price approval and ID verification. Online payout gateway coming soon; payouts are currently processed manually.\n\n` +
          `Thank you for choosing Phoneify!\n` +
          `- Team Phoneify`;
        
        await sendEmail(
          customerEmail,
          `📄 Final Bill - Deal Confirmed | Phoneify #${order._id.toString().slice(-8).toUpperCase()}`,
          emailText,
          finalBillHtml
        ).catch(() => console.error('Customer email failed'));
      }

      // Notify executive
      if (order.executiveId?.email) {
        const execEmailText = 
          `Price Approved - Deal Confirmed\n\n` +
          `Order: ${order._id}\n` +
          `Customer: ${order.tradeInDetails.customerName}\n` +
          `Approved Price: ₹${normalizedFinalPrice.toLocaleString()}\n\n` +
          `- Phoneify System`;

        const execEmailHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111827;">
            <h2 style="color: #047857;">Price Approved ✅</h2>
            <p style="line-height: 1.5;">
              Order <strong>#${order._id.toString().slice(-8).toUpperCase()}</strong> for ${order.tradeInDetails.customerName} has been approved at
              <strong>₹${normalizedFinalPrice.toLocaleString('en-IN')}</strong>.
            </p>
            <ul style="color: #374151; font-size: 14px; line-height: 1.7;">
              <li>Device: ${order.tradeInDetails.model} ${order.tradeInDetails.storage || ''}</li>
              <li>Status: Deal confirmed; final bill sent to customer</li>
            </ul>
            <p style="margin-top: 16px; color: #6b7280; font-size: 13px;">The customer has received the final bill. Follow the normal payout process.</p>
          </div>
        `;
        
        await sendEmail(
          order.executiveId.email,
          `Deal Confirmed - ${order.tradeInDetails.model}`,
          execEmailText,
          execEmailHtml
        ).catch(() => console.error('Executive email failed'));
      }
    } else {
      const declineHtml = getPriceApprovalDeclinedHtml(order, rejectionNotes);

      // ADMIN DECLINES - keep order in verification so executive can re-negotiate
      order.tradeInDetails.priceApproval.approvalStatus = 'declined';
      order.tradeInDetails.priceApproval.finalApprovedPrice = undefined;
      order.tradeInDetails.priceApproval.approvedBy = req.user.id;
      order.tradeInDetails.priceApproval.approvedAt = new Date();
      order.tradeInDetails.priceApproval.rejectionNotes = rejectionNotes || 'Declined by admin';
      
      order.status = 'in-verification';

      // Notify customer so expectations are clear even though deal isn't cancelled
      if (order.tradeInDetails.contactEmail || order.customerId?.email) {
        const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
        const customerName = order.tradeInDetails.customerName || order.customerId.name;
        
        const emailText = 
          `Hi ${customerName},\n\n` +
          `We could not approve the recently negotiated price. Our team will reach out if another offer is possible.\n` +
          `${rejectionNotes ? `Notes: ${rejectionNotes}\n` : ''}` +
          `\nThank you for being a valuable Phoneify customer.\n\n` +
          `- Team Phoneify`;
        
        await sendEmail(
          customerEmail,
          'Trade-in Price Update - Further Review Needed',
          emailText,
          declineHtml
        ).catch(() => console.error('Customer email failed'));
      }
    }

    await order.save();

    return res.json({ 
      order,
      message: approved 
        ? 'Final price approved. Order completed successfully.' 
        : 'Price declined. Order remains under verification.'
    });
  } catch (err) {
    return next(err);
  }
}

// CANCELLATION REQUEST MANAGEMENT

async function approveCancellationRequest(req, res, next) {
  try {
    const { orderId } = req.params;
    const order = await Order.findById(orderId).populate('customerId');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'A completed, delivered, or cancelled order cannot be cancelled again' });
    }

    if (order.tradeInDetails.cancellationRequest?.status !== 'requested') {
      return res.status(400).json({ message: 'No pending cancellation request for this order' });
    }

    // Approve cancellation
    const wasCancelled = isCancelledStatus(order.status);
    order.tradeInDetails.cancellationRequest.status = 'approved';
    order.tradeInDetails.cancellationRequest.approvedBy = req.user.id;
    order.tradeInDetails.cancellationRequest.approvedAt = new Date();
    order.status = 'cancelled';

    await order.save();
    if (!wasCancelled) await releasePurchaseReservation(order);

    // Send confirmation email to customer
    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    if (customerEmail) {
      const emailText =
        `Hi ${order.tradeInDetails.customerName},\n\n` +
        `Your cancellation request for order #${order._id.toString().slice(-8).toUpperCase()} has been approved.\n\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `Quoted Price: ₹${order.tradeInDetails.calculatedPrice}\n` +
        `Reason: ${order.tradeInDetails.cancellationRequest.reason}\n\n` +
        `The order has been cancelled. No further action is needed.\n` +
        `If you change your mind, you can always submit a new sell request.\n\n` +
        `- Team Phoneify`;

      await sendEmail(
        customerEmail,
        `Cancellation Approved: Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      );
    }

    return res.json({
      message: 'Cancellation request approved',
      order: {
        _id: order._id,
        status: order.status,
        cancellationRequest: order.tradeInDetails.cancellationRequest
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function rejectCancellationRequest(req, res, next) {
  try {
    const { orderId } = req.params;
    const { rejectionNotes } = req.body;

    const order = await Order.findById(orderId).populate('customerId');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (order.tradeInDetails.cancellationRequest?.status !== 'requested') {
      return res.status(400).json({ message: 'No pending cancellation request for this order' });
    }

    // Reject cancellation
    order.tradeInDetails.cancellationRequest.status = 'rejected';
    order.tradeInDetails.cancellationRequest.approvedBy = req.user.id;
    order.tradeInDetails.cancellationRequest.approvedAt = new Date();
    order.tradeInDetails.cancellationRequest.rejectionNotes = rejectionNotes?.trim() || 'Request denied by admin';

    await order.save();

    // Send rejection email to customer
    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    if (customerEmail) {
      const emailText =
        `Hi ${order.tradeInDetails.customerName},\n\n` +
        `Your cancellation request for order #${order._id.toString().slice(-8).toUpperCase()} has been reviewed.\n\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `Quoted Price: ₹${order.tradeInDetails.calculatedPrice}\n\n` +
        `Status: Request Rejected\n` +
        `Reason: ${rejectionNotes || 'No reason provided'}\n\n` +
        `Your order remains active. You can still update your pickup slot or contact support if you have concerns.\n\n` +
        `- Team Phoneify`;

      await sendEmail(
        customerEmail,
        `Cancellation Request Rejected: Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      );
    }

    return res.json({
      message: 'Cancellation request rejected',
      order: {
        _id: order._id,
        status: order.status,
        cancellationRequest: order.tradeInDetails.cancellationRequest
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function sendDailySalesSummary(req, res, next) {
  try {
    const admins = await User.find({ role: 'admin', email: { $exists: true, $ne: null } });

    if (!admins.length) {
      return res.status(404).json({ message: 'No admins found with valid email addresses' });
    }

    for (const admin of admins) {
      await sendDailySummaryEmail(admin._id);
    }

    return res.json({ message: 'Daily sales summary emails sent successfully' });
  } catch (err) {
    console.error('Error sending daily sales summary');
    return res.status(500).json({ message: 'Failed to send daily sales summary emails' });
  }
}

// Get all ID documents (admin only) with signed download URLs
async function getIdVerifications(req, res, next) {
  try {
    const { prisma } = require('../services/prisma');
    const { getSupabaseAdmin, getBucketName } = require('../services/supabaseService');
    
    // Get all ID documents from Prisma
    const idDocuments = await prisma.idDocument.findMany({
      orderBy: { uploadedAt: 'desc' },
    });

    const supabase = getSupabaseAdmin();
    const bucketName = getBucketName();

    // Populate user info from MongoDB and generate signed URLs
    const documentsWithUsers = await Promise.all(
      idDocuments.map(async (doc) => {
        const user = await User.findById(doc.userId).select('name email phoneNumber').lean();
        
        // Generate signed download URL
        const { data: urlData } = await supabase.storage
          .from(bucketName)
          .createSignedUrl(doc.storagePath, 3600); // 1 hour expiry

        return {
          ...doc,
          user: user || null,
          downloadUrl: urlData?.signedUrl || null,
        };
      })
    );

    return res.json({ 
      documents: documentsWithUsers,
      count: documentsWithUsers.length 
    });
  } catch (err) {
    console.error('Get ID verifications error');
    return next(err);
  }
}

// Get signed download URL for a user's ID document (by userId)
async function getIdDocumentByUserId(req, res, next) {
  try {
    const { userId } = req.params;
    const { prisma } = require('../services/prisma');
    const { getSupabaseAdmin, getBucketName } = require('../services/supabaseService');
    
    // Find latest document for this user
    const idDocument = await prisma.idDocument.findFirst({
      where: { userId },
      orderBy: { uploadedAt: 'desc' },
    });

    if (!idDocument) {
      return res.status(404).json({ message: 'ID document not found for this user' });
    }

    const supabase = getSupabaseAdmin();
    const bucketName = getBucketName();

    // Generate signed download URL
    const { data, error } = await supabase.storage
      .from(bucketName)
      .createSignedUrl(idDocument.storagePath, 3600);

    if (error) {
      return res.status(500).json({ message: 'Failed to generate download URL', error: error.message });
    }

    return res.json({
      downloadUrl: data.signedUrl,
      expiresIn: 3600,
      document: {
        id: idDocument.id,
        idType: idDocument.idType,
        idNumber: idDocument.idNumber,
        originalName: idDocument.originalName,
        uploadedAt: idDocument.uploadedAt,
        verifiedByAdmin: idDocument.verifiedByAdmin,
      }
    });
  } catch (err) {
    console.error('Get ID document error');
    return next(err);
  }
}

module.exports = {
  getAllOrders,
  getAllExecutives,
  updateOrderStatus,
  addPhone,
  removePhone,
  addExecutive,
  updateExecutive,
  deleteExecutive,
  assignTask,
  getAdminSettings,
  toggleDailySummary,
  sendTestSummary,
  triggerDailySummaries,
  getDailySummaryPayloads,
  markDailySummaryPayloadsSent,
  syncSellDeviceSoldCounts,
  getPendingNegotiations,
  respondToNegotiation,
  sendAfterVerificationPrice,
  approveFinalPrice,
  approveCancellationRequest,
  rejectCancellationRequest,
  sendDailySalesSummary,
  getIdVerifications,
  getIdDocumentByUserId,
};
