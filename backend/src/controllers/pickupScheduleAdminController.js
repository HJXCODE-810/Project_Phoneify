const Order = require('../models/Order');
const { orderDeviceName } = require('../utils/orderDeviceName');
const Task = require('../models/Task');
const User = require('../models/User');
const ExecutiveScheduleDay = require('../models/ExecutiveScheduleDay');
const PickupScheduleSettings = require('../models/PickupScheduleSettings');
const { isObjectId } = require('../utils/objectId');
const { dateKeyAt, addDays, isDateKey, validateDateSelection, getAvailablePickupDates } = require('../utils/slotUtils');
const { getSettings, assignWaitingOrders } = require('../services/pickupSchedulingService');
const { sendEmail } = require('../services/emailService');
const delivery = require('../services/deliverySchedulingService');

// Serve the same date eligibility rules used by assignOrder. Capacity and
// executive duty are still enforced atomically when the assignment is submitted.
async function getAssignmentDates(req, res, next) {
  try {
    const settings = await getSettings();
    const now = new Date();
    res.set('Cache-Control', 'no-store');
    return res.json({
      pickupDates: getAvailablePickupDates(7, { now, leadHours: settings.leadHours }),
      deliveryDates: getAvailablePickupDates(7, { now, leadHours: 0 }),
    });
  } catch (error) { return next(error); }
}

async function getScheduleBoard(req, res, next) {
  try {
    const dateKey = req.query.date || dateKeyAt();
    if (typeof dateKey !== 'string' || !isDateKey(dateKey) || dateKey < dateKeyAt() || dateKey > addDays(dateKeyAt(), 7)) return res.status(400).json({ message: 'Choose a day up to seven days from today.' });
    const [settings, executives, days, waiting, overdue, legacyTasks] = await Promise.all([
      getSettings(),
      User.find({ role: 'executive' }).select('_id name email phoneNumber isActive').lean(),
      ExecutiveScheduleDay.find({ dateKey: { $eq: dateKey } }).lean(),
      Order.find({ isTradeIn: true, status: 'pending', 'tradeInDetails.schedule.state': 'needs-admin-review', 'tradeInDetails.schedule.dateKey': { $eq: dateKey } })
        .sort({ 'tradeInDetails.schedule.priority': -1, createdAt: 1, _id: 1 }).select('_id createdAt tradeInDetails.customerName tradeInDetails.schedule').lean(),
      Order.find({ isTradeIn: true, status: 'pending', 'tradeInDetails.schedule.state': 'needs-admin-review', 'tradeInDetails.schedule.dateKey': { $lt: dateKeyAt() } })
        .sort({ createdAt: 1, _id: 1 }).limit(100).select('_id createdAt tradeInDetails.customerName tradeInDetails.schedule').lean(),
      Task.find({ status: { $in: ['pending', 'in-progress'] }, serviceDateKey: { $exists: false }, scheduleMode: { $ne: 'delivery-window' } }).select('executiveId').lean(),
    ]);
    const dayByExecutive = new Map(days.map((day) => [String(day.executiveId), day]));
    const legacyIds = new Set(legacyTasks.map((task) => String(task.executiveId)));
    return res.json({ dateKey, settings, executives: executives.map((executive) => ({
      ...executive,
      isActive: executive.isActive !== false,
      onDuty: executive.isActive !== false && (dayByExecutive.get(String(executive._id))?.onDuty ?? true),
      booked: dayByExecutive.get(String(executive._id))?.booked || 0,
      hasLegacyTasks: legacyIds.has(String(executive._id)),
    })), waiting, overdue });
  } catch (error) { return next(error); }
}

async function updateScheduleSettings(req, res, next) {
  try {
    const dailyLimit = Number(req.body.dailyLimit);
    if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 20) return res.status(400).json({ message: 'Daily limit must be a whole number from 1 to 20.' });
    const previous = await getSettings();
    const settings = await PickupScheduleSettings.findOneAndUpdate({ _id: 'pickup' }, { $set: { dailyLimit } }, { returnDocument: 'after', upsert: true, runValidators: true });
    let assigned = 0;
    if (dailyLimit > previous.dailyLimit) {
      for (let offset = 0; offset < 7; offset += 1) assigned += await assignWaitingOrders(addDays(dateKeyAt(), offset)).catch(() => 0);
    }
    if (dailyLimit > previous.dailyLimit) void delivery.retryWaitingDeliveries().catch(() => {});
    return res.json({ settings, assigned });
  } catch (error) { return next(error); }
}

async function setExecutiveDuty(req, res, next) {
  try {
    const { executiveId, dateKey, onDuty } = req.body;
    if (!isObjectId(executiveId) || typeof dateKey !== 'string' || !isDateKey(dateKey) || dateKey < dateKeyAt() || dateKey > addDays(dateKeyAt(), 7) || typeof onDuty !== 'boolean') {
      return res.status(400).json({ message: 'Choose an executive, valid day, and duty status.' });
    }
    const executive = await User.findById(executiveId);
    if (!executive || executive.role !== 'executive' || executive.isActive === false) return res.status(404).json({ message: 'Active executive not found.' });
    const filter = { executiveId: executive._id, dateKey: { $eq: dateKey } };
    const update = { $set: { onDuty }, $setOnInsert: { booked: 0 } };
    const options = { returnDocument: 'after', upsert: true, runValidators: true };
    let day;
    try {
      day = await ExecutiveScheduleDay.findOneAndUpdate(filter, update, options);
    } catch (error) {
      // A first booking can establish the daily row while the admin is marking leave.
      if (error.code !== 11000) throw error;
      day = await ExecutiveScheduleDay.findOneAndUpdate(filter, update, options);
    }
    const assigned = onDuty ? await assignWaitingOrders(dateKey) : 0;
    if (onDuty) void delivery.retryWaitingDeliveries().catch(() => {});
    return res.json({ day, assigned, message: !onDuty && day.booked > 0 ? 'Executive marked off duty. Reassign their existing tasks from the order list.' : undefined });
  } catch (error) { return next(error); }
}

async function updateOrderPriority(req, res, next) {
  try {
    const { orderId, priority, reason } = req.body;
    if (!isObjectId(orderId) || typeof priority !== 'boolean' || (priority && (typeof reason !== 'string' || !reason.trim() || reason.length > 300))) {
      return res.status(400).json({ message: 'Order, priority, and a short reason are required.' });
    }
    const order = await Order.findOne({ _id: orderId, isTradeIn: true, status: 'pending', 'tradeInDetails.schedule.state': 'needs-admin-review' });
    if (!order) return res.status(409).json({ message: 'This order is no longer waiting for scheduling.' });
    order.tradeInDetails.schedule.priority = priority;
    order.tradeInDetails.schedule.priorityReason = priority ? reason.trim() : '';
    await order.save();
    return res.json({ orderId, priority });
  } catch (error) { return next(error); }
}

async function retryWaitingOrders(req, res, next) {
  try {
    const dateKey = req.body.dateKey;
    if (!isDateKey(dateKey) || dateKey < dateKeyAt() || dateKey >= addDays(dateKeyAt(), 7)) return res.status(400).json({ message: 'Choose a day in the next seven days.' });
    const assigned = await assignWaitingOrders(dateKey);
    const deliveriesAssigned = await delivery.retryWaitingDeliveries().catch(() => 0);
    return res.json({ assigned: assigned + deliveriesAssigned, pickupsAssigned: assigned, deliveriesAssigned });
  } catch (error) { return next(error); }
}

async function moveWaitingOrder(req, res, next) {
  try {
    const { orderId, dateKey, reason } = req.body;
    if (!isObjectId(orderId) || typeof reason !== 'string' || !reason.trim() || reason.length > 300) return res.status(400).json({ message: 'Order and reason agreed with the customer are required.' });
    const settings = await getSettings();
    if (!validateDateSelection(dateKey, { leadHours: settings.leadHours }).valid) return res.status(400).json({ message: 'Choose an available day within the next seven days.' });
    const order = await Order.findOne({ _id: orderId, isTradeIn: true, status: 'pending', 'tradeInDetails.schedule.state': 'needs-admin-review' });
    if (!order) return res.status(409).json({ message: 'This order is no longer waiting for scheduling.' });
    const previousDate = order.tradeInDetails.pickupSlot?.date;
    order.tradeInDetails.schedule.dateKey = dateKey;
    order.tradeInDetails.schedule.exceptionReason = `Admin rescheduled: ${reason.trim()}`;
    order.tradeInDetails.pickupSlot = { date: new Date(`${dateKey}T02:30:00.000Z`), selectedAt: new Date() };
    order.tradeInDetails.slotUpdates = order.tradeInDetails.slotUpdates || [];
    order.tradeInDetails.slotUpdates.push({ previousDate, newDate: order.tradeInDetails.pickupSlot.date, updatedBy: 'admin', reason: reason.trim(), updatedAt: new Date() });
    await order.save();
    const assigned = await assignWaitingOrders(dateKey).catch(() => 0);
    const current = await Order.findById(order._id);
    const customer = await User.findById(order.customerId);
    const email = order.tradeInDetails.contactEmail || customer?.email;
    if (email) await sendEmail(email, `Pickup day update - ${orderDeviceName(order)}`,
      `Your pickup request has been moved to ${dateKey} after coordination with Phoneify. ${current?.status === 'assigned' ? 'An executive is assigned; arrival time will be confirmed.' : 'Our team is still confirming executive availability.'}`).catch(() => {});
    return res.json({ assigned });
  } catch (error) {
    if (error.name === 'VersionError') return res.status(409).json({ message: 'This order changed. Refresh the schedule and try again.' });
    return next(error);
  }
}

module.exports = { getAssignmentDates, getScheduleBoard, updateScheduleSettings, setExecutiveDuty, updateOrderPriority, retryWaitingOrders, moveWaitingOrder };
