const Task = require('../models/Task');
const Order = require('../models/Order');
const { releasePurchaseReservation } = require('../services/inventoryService');
const { hasPendingCancellationRequest, isTerminalOrderStatus } = require('../services/orderStatusPolicy');
const { sendEmail } = require('../services/emailService');
const { getFinalBillHtml } = require('../services/emailTemplates');

// Ensures executive-entered rupee values stay integers so we don't lose ₹1 during JSON/float hops
const sanitizeRupee = (value, min = 0) => {
  if (value === undefined || value === null || value === '') return null;
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return null;
  const rounded = Math.round(numericValue);
  return Math.max(rounded, min);
};

async function getTasks(req, res, next) {
  try {
    const tasks = await Task.find({ executiveId: req.user.id })
      .populate({
        path: 'orderId',
        populate: [
          { path: 'phoneId', select: 'model storage condition price images isAvailable' },
          { path: 'customerId', select: 'name email phoneNumber' },
          { path: 'tradeInDetails.deviceId', select: 'brand model displayName coverImage' },
        ],
      })
      .sort({ createdAt: -1 });
    return res.json({ tasks });
  } catch (err) {
    return next(err);
  }
}

async function updateTaskStatus(req, res, next) {
  try {
    const { taskId, status } = req.body;
    if (!taskId || !status) {
      return res.status(400).json({ message: 'taskId and status are required' });
    }

    const allowed = ['pending', 'in-progress', 'completed', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const task = await Task.findOne({ _id: taskId, executiveId: req.user.id });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const order = await Order.findById(task.orderId);
    if (order && isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed; its task cannot be changed' });
    }
    if (order && hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before changing this task' });
    }

    task.status = status;
    await task.save();

    if (order) {
      if (status === 'completed') {
        if (task.taskType === 'pickup') order.status = 'picked-up';
        if (task.taskType === 'delivery') order.status = 'delivered';
      }
      const wasCancelled = ['cancelled', 'cancelled-by-customer'].includes(order.status);
      if (status === 'cancelled' && !wasCancelled) {
        order.status = 'cancelled';
        await order.save();
        await releasePurchaseReservation(order);
      } else {
        await order.save();
      }
    }

    return res.json({ task });
  } catch (err) {
    return next(err);
  }
}

// Get orders assigned to executive for verification (trade-in orders)
async function getVerificationOrders(req, res, next) {
  try {
    const orders = await Order.find({
      executiveId: req.user.id,
      isTradeIn: true,
      status: { $in: ['assigned', 'picked-up', 'in-verification', 'awaiting-customer-approval'] },
    })
      .populate('customerId', 'name email phoneNumber')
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

// Submit verification details after inspecting device at doorstep
async function submitVerification(req, res, next) {
  try {
    const { orderId, imeiNumber, actualConditionNotes, additionalDamages, revisedPrice } = req.body;
    
    if (!orderId || !imeiNumber) {
      return res.status(400).json({ message: 'orderId and imeiNumber are required' });
    }

    const order = await Order.findOne({
      _id: orderId,
      executiveId: req.user.id,
      isTradeIn: true,
    }).populate('customerId', 'name email phoneNumber');

    if (!order) {
      return res.status(404).json({ message: 'Order not found or not assigned to you' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before submitting verification' });
    }

    if (!order.tradeInDetails) {
      return res.status(400).json({ message: 'Not a trade-in order' });
    }

    // Initialize verification object if it doesn't exist
    if (!order.tradeInDetails.verification) {
      order.tradeInDetails.verification = {};
    }

    const originalPrice = order.tradeInDetails.calculatedPrice || order.tradeInDetails.approxPrice || 0;
    const sanitizedOriginalPrice = sanitizeRupee(originalPrice, 0) ?? 0;
    const sanitizedRevisedPrice = revisedPrice !== undefined ? sanitizeRupee(revisedPrice, 500) : null;

    if (revisedPrice !== undefined && sanitizedRevisedPrice === null) {
      return res.status(400).json({ message: 'Invalid revised price entered' });
    }

    const finalRevisedPrice = sanitizedRevisedPrice ?? sanitizedOriginalPrice;
    const priceChanged = finalRevisedPrice !== sanitizedOriginalPrice;

    // Check if this is first IMEI submission (pickup)
    const isFirstSubmission = !order.tradeInDetails.verification?.imeiNumber;

    // Update verification details
    order.tradeInDetails.verification = {
      imeiNumber: imeiNumber.trim(),
      verifiedAt: new Date(),
      verifiedBy: req.user.id,
      actualConditionNotes: actualConditionNotes?.trim() || '',
      additionalDamages: Array.isArray(additionalDamages) ? additionalDamages : [],
      revisedPrice: finalRevisedPrice,
      customerResponse: 'pending', // Always pending until admin sends price
      customerResponseAt: null,
    };

    // If this is first IMEI submission, auto-update status to picked-up
    if (isFirstSubmission && order.status === 'assigned') {
      order.status = 'picked-up';
    }

    // UPDATED FLOW: Send verification to ADMIN first, not customer
    // Admin will review and click "Send After-Verification Price" to customer
    order.status = 'in-verification'; // Keep in verification until admin sends price

    await order.save();

    // Send admin notification when IMEI is first submitted
    if (isFirstSubmission) {
      const User = require('../models/User');
      const admins = await User.find({ role: 'admin' });
      
      for (const admin of admins) {
        if (admin.email) {
          const adminEmailText = 
            `Order Update - IMEI Received\n\n` +
            `Executive ${req.user.name || req.user.phoneNumber} has picked up the device.\n\n` +
            `Order ID: ${order._id}\n` +
            `Customer: ${order.tradeInDetails.customerName}\n` +
            `Device: ${order.tradeInDetails.model}\n` +
            `IMEI: ${imeiNumber}\n` +
            `Status: ${order.status}\n\n` +
            `${priceChanged ? `Revised Price: ₹${finalRevisedPrice.toLocaleString()} (Original: ₹${originalPrice.toLocaleString()})\n` : ''}` +
            `${actualConditionNotes ? `Notes: ${actualConditionNotes}\n` : ''}` +
            `\n- Phoneify System`;
          
          await sendEmail(
            admin.email,
            `� Device Picked Up - IMEI: ${imeiNumber.slice(-4)}`,
            adminEmailText
          ).catch(() => console.error('Admin email failed'));
        }
      }
    }

    return res.json({ 
      order,
      message: priceChanged 
        ? 'Verification submitted. The revised price is awaiting admin review.'
        : 'Verification completed successfully.'
    });
  } catch (err) {
    return next(err);
  }
}

// Update customer response (accept/reject revised price)
async function updateCustomerResponse(req, res, next) {
  try {
    const { orderId, response } = req.body;
    
    if (!orderId || !response) {
      return res.status(400).json({ message: 'orderId and response are required' });
    }

    if (!['accepted', 'rejected'].includes(response)) {
      return res.status(400).json({ message: 'Invalid response. Must be accepted or rejected' });
    }

    const order = await Order.findOne({
      _id: orderId,
      executiveId: req.user.id,
      isTradeIn: true,
      status: 'awaiting-customer-approval',
    }).populate('customerId', 'name email phoneNumber');

    if (!order) {
      return res.status(404).json({ message: 'Order not found or not awaiting approval' });
    }

    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before responding to the offer' });
    }

    if (!order.tradeInDetails?.verification) {
      return res.status(400).json({ message: 'No verification data found' });
    }

    // Update customer response
    order.tradeInDetails.verification.customerResponse = response;
    order.tradeInDetails.verification.customerResponseAt = new Date();

    if (response === 'accepted') {
      // Keep original calculatedPrice intact for admin to see price difference
      // Revised price is already stored in verification.revisedPrice
      order.status = 'completed';
      
      // Send final bill email with HTML template
      if (order.tradeInDetails.contactEmail || order.customerId?.email) {
        const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
        const customerName = order.tradeInDetails.customerName || order.customerId.name;
        
        // Generate and send final bill
        const finalBillHtml = getFinalBillHtml(order);
        
        await sendEmail(
          customerEmail,
          `📄 Final Bill - Deal Confirmed | Phoneify #${order._id.toString().slice(-8).toUpperCase()}`,
          `Hi ${customerName},\n\nThank you for accepting our offer!\n\nFinal confirmed price: ₹${order.tradeInDetails.verification.revisedPrice.toLocaleString()}\nIMEI: ${order.tradeInDetails.verification.imeiNumber}\n\nYour payout will be processed within 3-5 days after final price approval and ID verification. Online payout gateway coming soon; payouts are currently processed manually.\n\nThank you for choosing Phoneify!\n\n- Team Phoneify`,
          finalBillHtml
        ).catch(() => console.error('Email send failed'));
      }
    } else {
      order.status = 'cancelled';
      
      // Send cancellation email
      if (order.tradeInDetails.contactEmail || order.customerId?.email) {
        const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
        const customerName = order.tradeInDetails.customerName || order.customerId.name;
        
        const emailText = 
          `Hi ${customerName},\\n\\n` +
          `We understand you've declined our revised offer.\\n` +
          `Your order has been cancelled.\\n\\n` +
          `Thank you for considering Phoneify.\\n\\n` +
          `- Team Phoneify`;
        
        await sendEmail(
          customerEmail,
          'Order Cancelled - Phoneify',
          emailText
        ).catch(() => console.error('Email send failed'));
      }
    }

    await order.save();

    return res.json({ 
      order,
      message: response === 'accepted' ? 'Deal confirmed!' : 'Order cancelled.'
    });
  } catch (err) {
    return next(err);
  }
}

async function submitFinalNegotiatedPrice(req, res, next) {
  try {
    const { orderId, finalPrice, notes } = req.body;
    
    if (!orderId || !finalPrice) {
      return res.status(400).json({ message: 'orderId and finalPrice are required' });
    }

    const order = await Order.findOne({
      _id: orderId,
      executiveId: req.user.id,
      isTradeIn: true,
    }).populate('customerId', 'name email');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before updating the negotiated price' });
    }

    // Initialize negotiation if not exists
    if (!order.tradeInDetails.negotiation) {
      order.tradeInDetails.negotiation = {
        isActive: true,
        status: 'admin-countered',
        history: [],
      };
    }

    // Add negotiation entry
    order.tradeInDetails.negotiation.history.push({
      offeredBy: 'admin',
      amount: finalPrice,
      notes: notes || '',
      offeredAt: new Date(),
      response: 'pending',
    });

    order.tradeInDetails.negotiation.isActive = true;
    order.tradeInDetails.negotiation.status = 'admin-countered';
    order.tradeInDetails.negotiation.finalAgreedAmount = finalPrice;
    order.tradeInDetails.negotiation.agreedAt = new Date();
    
    // Update verification revised price
    if (order.tradeInDetails.verification) {
      order.tradeInDetails.verification.revisedPrice = finalPrice;
    }

    order.status = 'awaiting-customer-approval';
    await order.save();

    // Send notification email
    if (order.tradeInDetails.contactEmail || order.customerId?.email) {
      const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
      const customerName = order.tradeInDetails.customerName || order.customerId.name;
      
      const emailText = 
        `Hi ${customerName},\n\n` +
        `We have finalized the negotiated price for your device.\n\n` +
        `Final Offer: ₹${finalPrice.toLocaleString()}\n` +
        `${notes ? `Notes: ${notes}\n` : ''}\n` +
        `Please review and respond.\n\n` +
        `- Team Phoneify`;
      
      await sendEmail(
        customerEmail,
        `Negotiated Price Update - Phoneify Order #${order._id.toString().slice(-8).toUpperCase()}`,
        emailText
      ).catch(() => console.error('Email send failed'));
    }

    return res.json({ 
      order,
      message: 'Final negotiated price submitted successfully'
    });
  } catch (err) {
    return next(err);
  }
}

// NEW: Executive submits afterVisitPrice (post-inspection negotiated price)
// This does NOT approve - it just records the price for admin review
async function updateAfterVisitPrice(req, res, next) {
  try {
    const { orderId, afterVisitPrice, notes } = req.body;
    
    if (!orderId || afterVisitPrice === undefined) {
      return res.status(400).json({ message: 'orderId and afterVisitPrice are required' });
    }

    const order = await Order.findOne({
      _id: orderId,
      executiveId: req.user.id,
      isTradeIn: true,
      status: { $in: ['picked-up', 'in-verification'] }
    }).populate('customerId', 'name email');

    if (!order) {
      return res.status(404).json({ message: 'Order not found or not in verification stage' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before updating the price' });
    }

    // Initialize priceApproval if not exists
    if (!order.tradeInDetails.priceApproval) {
      order.tradeInDetails.priceApproval = {};
    }

    const beforeVisitPriceRaw = order.tradeInDetails.calculatedPrice || order.tradeInDetails.approxPrice || 0;
    const beforeVisitPrice = sanitizeRupee(beforeVisitPriceRaw, 0) ?? 0;
    
    // Record beforeVisitPrice if not already set
    if (!order.tradeInDetails.priceApproval.beforeVisitPrice) {
      order.tradeInDetails.priceApproval.beforeVisitPrice = beforeVisitPrice;
    }

    // Executive submits afterVisitPrice (negotiated during inspection)
    const normalizedAfterVisitPrice = sanitizeRupee(afterVisitPrice, 500);
    if (normalizedAfterVisitPrice === null) {
      return res.status(400).json({ message: 'Invalid after-visit price' });
    }
    order.tradeInDetails.priceApproval.afterVisitPrice = normalizedAfterVisitPrice;
    order.tradeInDetails.priceApproval.submittedBy = req.user.id;
    order.tradeInDetails.priceApproval.submittedAt = new Date();
    order.tradeInDetails.priceApproval.approvalStatus = 'pending'; // Waiting for admin approval

    // Update verification notes
    if (notes) {
      order.tradeInDetails.priceApproval.executiveNotes = notes.trim();
    }

    order.status = 'in-verification'; // Stays in verification awaiting admin approval

    await order.save();

    // Notify admins
    const User = require('../models/User');
    const admins = await User.find({ role: 'admin' });
    
    for (const admin of admins) {
      if (admin.email) {
        const emailText = 
          `Inspection Complete - Awaiting Price Approval\n\n` +
          `Executive: ${req.user.name || req.user.phoneNumber}\n` +
          `Customer: ${order.tradeInDetails.customerName}\n` +
          `Device: ${order.tradeInDetails.model}\n\n` +
          `Before Visit Price: ₹${beforeVisitPrice.toLocaleString()}\n` +
          `After Visit Price (Proposed): ₹${order.tradeInDetails.priceApproval.afterVisitPrice.toLocaleString()}\n` +
          `${notes ? `Executive Notes: ${notes}\n` : ''}` +
          `\nPlease review and approve/reject this price.\n\n` +
          `- Phoneify System`;
        
        await sendEmail(
          admin.email,
          `📋 Device Inspection Complete - Price Approval Needed | ${order.tradeInDetails.model}`,
          emailText
        ).catch(() => console.error('Admin email failed'));
      }
    }

    return res.json({ 
      order,
      message: 'After-visit price submitted successfully. Awaiting admin approval.'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getTasks,
  updateTaskStatus,
  getVerificationOrders,
  submitVerification,
  updateCustomerResponse,
  submitFinalNegotiatedPrice,
  updateAfterVisitPrice,
};
