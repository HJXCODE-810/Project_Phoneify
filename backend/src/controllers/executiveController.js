const Task = require('../models/Task');
const { orderDeviceName } = require('../utils/orderDeviceName');
const mongoose = require('mongoose');
const { isObjectId } = require('../utils/objectId');
const Order = require('../models/Order');
const { releasePurchaseReservation } = require('../services/inventoryService');
const { reconcileTaskForOrder, reconcileTasksForOrder } = require('../services/executiveTaskLifecycle');
const { hasPendingCancellationRequest, isTerminalOrderStatus } = require('../services/orderStatusPolicy');
const { sendEmail } = require('../services/emailService');
const { releaseHeldReservation, consumeHeldReservation } = require('../services/pickupSchedulingService');
const { assignWaitingOrders } = require('../services/pickupSchedulingService');
const delivery = require('../services/deliverySchedulingService');
const ExecutiveScheduleDay = require('../models/ExecutiveScheduleDay');
const {
  calculateConditionAdjustedQuote,
  fetchQuestions,
  snapshotSellQuestions,
  validateSellAnswers,
} = require('../services/sellPricingService');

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
    await Promise.all(tasks.map((task) => reconcileTaskForOrder(task, task.orderId)));
    return res.json({ tasks });
  } catch (err) {
    return next(err);
  }
}

async function updateTaskStatus(req, res, next) {
  try {
    const { taskId, status } = req.body;
    if (!isObjectId(taskId) || !status) {
      return res.status(400).json({ message: 'taskId and status are required' });
    }

    const allowed = ['pending', 'in-progress', 'completed', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const task = await Task.findOne({
      _id: new mongoose.Types.ObjectId(taskId),
      executiveId: new mongoose.Types.ObjectId(req.user.id),
    });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    if (task.scheduleMode === delivery.MODE) {
      const result = await delivery.updateDeliveryStatus({ taskId: task._id, executiveId: req.user.id, status });
      if (status === 'completed') void delivery.retryWaitingDeliveries().catch(() => {});
      return res.json({ task: result.task });
    }
    const order = await Order.findById(task.orderId);
    if (!order || !['pending', 'in-progress'].includes(task.status)
      || String(order.executiveId) !== String(req.user.id)) {
      return res.status(409).json({ message: 'This task is no longer assigned to you' });
    }
    if (order && isTerminalOrderStatus(order)) {
      await reconcileTaskForOrder(task, order);
      return res.status(409).json({ message: 'This order is already closed; its task cannot be changed' });
    }
    if (order && hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before changing this task' });
    }

    if (task.taskType !== (order.isTradeIn ? 'pickup' : 'delivery') || order.status !== 'assigned') {
      return res.status(409).json({ message: 'This task does not match the current order workflow' });
    }
    if (order.isTradeIn && status === 'cancelled') {
      return res.status(409).json({ message: 'Report unavailability or contact admin; an executive cannot cancel the customer trade-in.' });
    }

    task.status = status;
    if ((status === 'in-progress' || status === 'completed') && task.reservationState === 'held') task.reservationState = 'consumed';
    await task.save();

    if (order) {
      if (status === 'completed') {
        if (task.taskType === 'pickup' && order.status === 'assigned') order.status = 'picked-up';
        if (task.taskType === 'delivery' && !order.isTradeIn) order.status = 'delivered';
      }
      const wasCancelled = ['cancelled', 'cancelled-by-customer'].includes(order.status);
      if (status === 'cancelled' && !wasCancelled) {
        order.status = 'cancelled';
        await order.save();
        await releaseHeldReservation(order._id);
        await releasePurchaseReservation(order);
      } else {
        await order.save();
      }
      await reconcileTasksForOrder(order);
    }

    return res.json({ task });
  } catch (err) {
    return next(err);
  }
}

async function schedulePurchaseDelivery(req, res, next) {
  try {
    const { taskId } = req.params;
    const { dateKey, tentativeTime } = req.body || {};
    if (!isObjectId(taskId) || typeof dateKey !== 'string' || typeof tentativeTime !== 'string') return res.status(400).json({ message: 'Valid task, service day and tentative time required.' });
    const result = await delivery.scheduleDelivery({ taskId, executiveId: req.user.id, dateKey, tentativeTime });
    let notified = false;
    try { notified = await delivery.notifyDeliverySchedule(result); } catch { console.warn('Delivery schedule email not sent'); }
    return res.json({ task: result.task, deliverySchedule: result.order.deliverySchedule, notified });
  } catch (error) {
    if (error.code === 11000 || error.name === 'VersionError' || error.code === 112) return res.status(409).json({ message: 'Schedule changed. Refresh and try again.' });
    return next(error);
  }
}

async function reportUnavailableToday(req, res, next) {
  try {
    const { taskId } = req.params;
    const reason = req.body?.reason;
    if (!isObjectId(taskId) || typeof reason !== 'string' || !reason.trim() || reason.length > 300) {
      return res.status(400).json({ message: 'Task and a short reason are required.' });
    }
    const session = await mongoose.startSession();
    let dateKey;
    let orderId;
    try {
      await session.withTransaction(async () => {
        const task = await Task.findById(taskId).session(session);
        if (!task || String(task.executiveId) !== String(req.user.id) || task.taskType !== 'pickup' || task.status !== 'pending' || task.reservationState !== 'held') {
          const error = new Error('Only an unstarted pickup assigned to you can be reported unavailable.'); error.statusCode = 409; throw error;
        }
        const order = await Order.findById(task.orderId).session(session);
        if (!order || !order.isTradeIn || order.status !== 'assigned' || String(order.executiveId) !== String(req.user.id)) {
          const error = new Error('This pickup is no longer assigned to you.'); error.statusCode = 409; throw error;
        }
        dateKey = task.serviceDateKey;
        orderId = order._id;
        task.status = 'cancelled';
        task.reservationState = 'released';
        await task.save({ session });
        const released = await ExecutiveScheduleDay.updateOne({ executiveId: task.executiveId, dateKey, booked: { $gt: 0 } }, { $inc: { booked: -1 }, $set: { onDuty: false } }, { session });
        if (!released.modifiedCount) { const error = new Error('Scheduling capacity needs admin review.'); error.statusCode = 409; throw error; }
        order.executiveId = undefined;
        order.status = 'pending';
        order.tradeInDetails.schedule.state = 'needs-admin-review';
        order.tradeInDetails.schedule.exceptionReason = `Executive unavailable: ${reason.trim()}`;
        await order.save({ session });
      });
    } finally { await session.endSession(); }
    await assignWaitingOrders(dateKey).catch(() => {});
    const currentOrder = await Order.findById(orderId);
    if (currentOrder?.status === 'pending') {
      const customer = await require('../models/User').findById(currentOrder.customerId);
      const customerEmail = currentOrder.tradeInDetails?.contactEmail || customer?.email;
      if (customerEmail) await sendEmail(customerEmail, `Pickup scheduling update - ${orderDeviceName(currentOrder)}`,
        `Your pickup on ${dateKey} needs a new executive. Phoneify is reviewing availability and will confirm an updated plan.`).catch(() => {});
    }
    if (process.env.ADMIN_NOTIFICATION_EMAIL) await sendEmail(process.env.ADMIN_NOTIFICATION_EMAIL, 'Pickup needs reassignment',
      `Order #${String(orderId).slice(-8).toUpperCase()} needs reassignment. Executive reported unavailable for ${dateKey}. Review their other tasks for that day. Reason: ${reason.trim()}`).catch(() => {});
    return res.json({ message: 'Availability reported. The pickup is being reassigned or reviewed by admin.' });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
    return next(error);
  }
}

// Get orders assigned to executive for verification (trade-in orders)
async function getVerificationOrders(req, res, next) {
  try {
    const orders = await Order.find({
      executiveId: req.user.id,
      isTradeIn: true,
      status: { $in: ['pending', 'assigned', 'picked-up', 'in-verification', 'awaiting-customer-approval', 'awaiting-final-approval', 'completed', 'delivered', 'cancelled', 'cancelled-by-customer'] },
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
    const { orderId, imeiNumber, actualAnswers = {}, actualConditionNotes = '', additionalDamages = [] } = req.body;
    const normalizedImei = typeof imeiNumber === 'string' ? imeiNumber.trim() : '';

    if (typeof orderId !== 'string' || orderId.length !== 24 || !/^[a-fA-F0-9]{24}$/.test(orderId)) {
      return res.status(400).json({ message: 'orderId must be a valid ID' });
    }
    if (!/^[0-9]{15}$/.test(normalizedImei)) {
      return res.status(400).json({ message: 'A valid 15-digit IMEI number is required' });
    }
    if (actualAnswers === null || typeof actualAnswers !== 'object' || Array.isArray(actualAnswers)) {
      return res.status(400).json({ message: 'actualAnswers must be an object' });
    }
    if (typeof actualConditionNotes !== 'string' || actualConditionNotes.length > 2000) {
      return res.status(400).json({ message: 'actualConditionNotes must be 2000 characters or fewer' });
    }
    if (!Array.isArray(additionalDamages) || additionalDamages.length > 30) {
      return res.status(400).json({ message: 'additionalDamages must contain at most 30 items' });
    }

    const order = await Order.findOne({
      _id: new mongoose.Types.ObjectId(orderId),
      executiveId: req.user.id,
      isTradeIn: true,
      status: { $in: ['assigned', 'picked-up', 'in-verification'] },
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

    const tradeInDetails = order.tradeInDetails;
    if (tradeInDetails.negotiation?.isActive || tradeInDetails.negotiation?.status === 'agreed') {
      return res.status(409).json({ message: 'Inspection cannot overwrite an offer or agreement' });
    }
    const existingVerification = tradeInDetails.verification || {};
    const isFirstSubmission = !existingVerification.imeiNumber;
    const originalPrice = Number(tradeInDetails.calculatedPrice ?? tradeInDetails.approxPrice ?? 0);
    const basePrice = Number(tradeInDetails.basePrice ?? tradeInDetails.approxPrice ?? originalPrice);
    let conditionRuleSnapshot = Array.isArray(tradeInDetails.conditionRuleSnapshot)
      ? tradeInDetails.conditionRuleSnapshot
      : [];
    if (!conditionRuleSnapshot.length) {
      conditionRuleSnapshot = snapshotSellQuestions(await fetchQuestions());
      tradeInDetails.conditionRuleSnapshot = conditionRuleSnapshot;
    }

    const adjustment = calculateConditionAdjustedQuote({
      basePrice,
      originalPrice,
      declaredAnswers: tradeInDetails.rawAnswers || {},
      actualAnswers,
      questions: conditionRuleSnapshot,
    });
    const issues = validateSellAnswers(actualAnswers, conditionRuleSnapshot);
    if (issues.length) {
      return res.status(400).json({ message: issues[0].message, issues });
    }
    const imeiDiffers = tradeInDetails.declaredImeiNumber && normalizedImei !== tradeInDetails.declaredImeiNumber;
    if ((!adjustment.conditionMatches || imeiDiffers) && !actualConditionNotes.trim()) {
      return res.status(400).json({ message: 'Explain the condition or IMEI difference in inspection notes before submitting.' });
    }
    const now = new Date();
    tradeInDetails.verification = {
      ...(existingVerification.toObject?.() || existingVerification),
      imeiNumber: normalizedImei,
      imeiMatchesDeclared: tradeInDetails.declaredImeiNumber
        ? normalizedImei === tradeInDetails.declaredImeiNumber
        : undefined,
      imeiMismatchReviewedBy: undefined,
      imeiMismatchReviewedAt: undefined,
      imeiSkipReviewedBy: undefined,
      imeiSkipReviewedAt: undefined,
      conditionMatchesDeclared: adjustment.conditionMatches,
      actualAnswers: adjustment.actualQuote.answers,
      actualQuestionAnswers: adjustment.actualQuote.breakdown,
      verifiedAt: now,
      verifiedBy: req.user.id,
      actualConditionNotes: actualConditionNotes.trim(),
      additionalDamages: additionalDamages
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim().slice(0, 300))
        .filter(Boolean),
      revisedPrice: adjustment.finalPrice,
      customerResponse: 'pending',
      customerResponseAt: null,
    };
    tradeInDetails.priceApproval = {
      ...(tradeInDetails.priceApproval?.toObject?.() || tradeInDetails.priceApproval || {}),
      beforeVisitPrice: originalPrice,
      afterVisitPrice: adjustment.finalPrice,
      submittedBy: req.user.id,
      submittedAt: now,
      finalApprovedPrice: undefined,
      offerSentBy: undefined,
      offerSentAt: undefined,
      reviewedBy: undefined,
      reviewedAt: undefined,
      approvedBy: undefined,
      approvedAt: undefined,
      rejectionNotes: '',
      approvalStatus: 'pending',
      executiveNotes: actualConditionNotes.trim(),
    };
    order.status = 'in-verification';

    await order.save();
    if (order.tradeInDetails?.schedule?.state === 'assigned') await consumeHeldReservation(order._id);
    await reconcileTasksForOrder(order);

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
            `Declared IMEI: ${tradeInDetails.declaredImeiNumber ? `••••${tradeInDetails.declaredImeiNumber.slice(-4)}` : 'Not provided'}\n` +
            `Verified IMEI: ••••${normalizedImei.slice(-4)}\n` +
            `IMEI match: ${tradeInDetails.verification.imeiMatchesDeclared === false ? 'No — review required' : tradeInDetails.verification.imeiMatchesDeclared === true ? 'Yes' : 'Executive verified — no member declaration'}\n` +
            `Status: ${order.status}\n\n` +
            `Original offer: ₹${originalPrice.toLocaleString()}\n` +
            `Inspection offer: ₹${adjustment.finalPrice.toLocaleString()}\n` +
            `Condition matches: ${adjustment.conditionMatches ? 'Yes' : 'No'}\n` +
            `${actualConditionNotes ? `Notes: ${actualConditionNotes}\n` : ''}` +
            `\n- Phoneify System`;
          
          await sendEmail(
            admin.email,
            `Device Picked Up - IMEI ending ${normalizedImei.slice(-4)}`,
            adminEmailText
          ).catch(() => console.error('Admin email failed'));
        }
      }
    }

    return res.json({ 
      order,
      message: 'Inspection submitted. The admin will review the IMEI and calculated offer before it is shown to the member.',
      inspection: {
        conditionMatches: adjustment.conditionMatches,
        imeiMatchesDeclared: tradeInDetails.verification.imeiMatchesDeclared,
        calculatedPrice: adjustment.finalPrice,
        adjustment: adjustment.adjustment,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getTasks,
  updateTaskStatus,
  reportUnavailableToday,
  schedulePurchaseDelivery,
  getVerificationOrders,
  submitVerification,
};
