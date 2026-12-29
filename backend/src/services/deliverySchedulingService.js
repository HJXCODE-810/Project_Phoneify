const mongoose = require('mongoose');
const Order = require('../models/Order');
const Task = require('../models/Task');
const User = require('../models/User');
const ExecutiveScheduleDay = require('../models/ExecutiveScheduleDay');
const { getSettings, rankCandidates, scheduleConflict, assignWaitingOrders } = require('./pickupSchedulingService');
const { dateKeyAt, addDays, isDateKey, getAvailablePickupDates } = require('../utils/slotUtils');
const { sendEmail } = require('./emailService');
const { getDeliveryUpdateHtml } = require('./emailTemplates');
const { orderDeviceName } = require('../utils/orderDeviceName');
const Phone = require('../models/Phone');
const { CACHE_KEYS, invalidate } = require('./cache');
const { refreshBuyStockAlert } = require('./buyStockAlertService');

const MODE = 'delivery-window';
const OPEN = ['pending', 'in-progress'];
const createDeliveryWindow = (now = new Date()) => ({ dueDateKey: addDays(dateKeyAt(now), 7) });
function availableDeliveryDates(dueDateKey, now = new Date()) {
  if (!isDateKey(dueDateKey)) return [];
  return getAvailablePickupDates(8, { now, leadHours: 0 }).filter(day => day.date <= dueDateKey).map(day => day.date);
}
function validDeliverySelection(dateKey, tentativeTime, dueDateKey, now = new Date()) {
  if (!availableDeliveryDates(dueDateKey, now).includes(dateKey) || typeof tentativeTime !== 'string' || tentativeTime.length !== 5 || !/^[0-9]{2}:[0-9]{2}$/.test(tentativeTime)) return false;
  const [hour, minute] = tentativeTime.split(':').map(Number);
  if (hour < 8 || hour >= 20 || minute > 59) return false;
  return new Date(`${dateKey}T${tentativeTime}:00+05:30`).getTime() > now.getTime();
}
const read = (query, session) => (session ? query.session(session) : query).lean();

// A delivery has no daily reservation until the executive picks a service day.
// Rank by total open workload, then last assignment. Count undated work against
// available window capacity to avoid assigning an unlimited backlog.
async function getDeliveryCandidates({ dueDateKey, dailyLimit, executiveId, orderId, session, now = new Date() }) {
  const dates = availableDeliveryDates(dueDateKey, now);
  if (!dates.length) return [];
  const executives = await read(User.find({ role: 'executive', isActive: { $ne: false }, ...(executiveId ? { _id: executiveId } : {}) }).select('_id +lastDeliveryAssignedAt'), session);
  if (!executives.length) return [];
  const ids = executives.map(user => user._id);
  const days = await read(ExecutiveScheduleDay.find({ executiveId: { $in: ids }, dateKey: { $in: dates } }), session);
  const tasks = await read(Task.find({ executiveId: { $in: ids }, status: { $in: OPEN }, ...(orderId ? { orderId: { $ne: orderId } } : {}) }).select('executiveId serviceDateKey scheduleMode createdAt'), session);
  const ranked = [];
  for (const executive of executives) {
    const id = String(executive._id);
    const current = tasks.filter(task => String(task.executiveId) === id);
    if (current.some(task => !task.serviceDateKey && task.scheduleMode !== MODE)) continue;
    const byDate = new Map(days.filter(day => String(day.executiveId) === id).map(day => [day.dateKey, day]));
    const free = dates.reduce((total, date) => { const day = byDate.get(date); return total + (day?.onDuty === false ? 0 : Math.max(0, dailyLimit - (day?.booked || 0))); }, 0);
    if (free <= current.filter(task => !task.serviceDateKey).length) continue;
    const last = current.reduce((result, task) => Math.max(result, new Date(task.createdAt || 0).getTime()), new Date(executive.lastDeliveryAssignedAt || 0).getTime());
    ranked.push({ executiveId: executive._id, booked: current.length, lastAssignedAt: new Date(last) });
  }
  return rankCandidates(ranked);
}

async function releaseTask(task, session) {
  if (task.reservationState === 'held') {
    const released = await ExecutiveScheduleDay.updateOne({ executiveId: task.executiveId, dateKey: task.serviceDateKey, booked: { $gt: 0 } }, { $inc: { booked: -1 } }, { session });
    if (!released.modifiedCount) throw scheduleConflict('Existing reservation requires admin reconciliation.');
    task.reservationState = 'released';
  }
  task.status = 'cancelled';
  await task.save({ session });
}

async function assignDeliveryOrder({ order, executiveId }) {
  if (!order || order.isTradeIn) throw scheduleConflict('Only purchases use delivery windows.');
  const dueDateKey = order.deliverySchedule?.dueDateKey || createDeliveryWindow().dueDateKey;
  const { dailyLimit } = await getSettings();
  const candidates = await getDeliveryCandidates({ dueDateKey, dailyLimit, executiveId, orderId: order._id });
  for (const candidate of candidates) {
    const session = await mongoose.startSession();
    try {
      let result = null;
      await session.withTransaction(async () => {
        result = null;
        const current = await Order.findById(order._id).session(session);
        if (!current || current.isTradeIn || !['pending', 'assigned'].includes(current.status)) return;
        if (!executiveId && current.status !== 'pending') return;
        const previous = await Task.find({ orderId: current._id, status: { $in: OPEN } }).session(session);
        if (previous.some(task => task.status === 'in-progress' || task.reservationState === 'consumed')) throw scheduleConflict('An in-progress delivery cannot be reassigned.');
        if (previous.length === 1 && previous[0].scheduleMode === MODE && String(previous[0].executiveId) === String(candidate.executiveId)) {
          result = { order: current, task: previous[0], unchanged: true }; return;
        }
        // Serialize undated assignment decisions for the same executive. No
        // date row is created; the actual daily booking happens later.
        const locked = await User.updateOne({ _id: candidate.executiveId, role: 'executive', isActive: { $ne: false } }, { $inc: { deliveryAssignmentRevision: 1 } }, { session });
        if (!locked.matchedCount) return;
        const eligible = await getDeliveryCandidates({ dueDateKey, dailyLimit, executiveId: candidate.executiveId, orderId: current._id, session });
        if (!eligible.length) return;
        for (const task of previous) await releaseTask(task, session);
        current.executiveId = candidate.executiveId;
        current.status = 'assigned';
        current.deliverySchedule = { dueDateKey };
        await current.save({ session });
        const [task] = await Task.create([{ orderId: current._id, executiveId: candidate.executiveId, taskType: 'delivery', scheduleMode: MODE, status: 'pending' }], { session });
        await User.updateOne({ _id: candidate.executiveId }, { $set: { lastDeliveryAssignedAt: new Date() } }, { session });
        result = { order: current, task };
      });
      if (result) return result;
    } finally { await session.endSession(); }
  }
  return null;
}

async function notifyDeliveryAssignment(assignment) {
  if (!assignment || assignment.unchanged) return;
  const { order, task } = assignment;
  const [executive, customer] = await Promise.all([User.findById(task.executiveId), User.findById(order.customerId)]);
  const short = String(order._id).slice(-8).toUpperCase();
  const due = order.deliverySchedule.dueDateKey;
  const deviceName = customer?.email ? await deliveryDeviceName(order) : null;
  const messages = [];
  if (executive?.email) messages.push(sendEmail(executive.email, `Delivery assigned - #${short}`, `Select a tentative delivery day and time by ${due} (IST) in Phoneify. Customer: ${customer?.name || 'Customer'}. Address: ${order.deliveryAddress}. Contact: ${customer?.phoneNumber || 'See task in Phoneify'}.`));
  if (customer?.email) {
    const dateLabel = deliveryDateLabel(due);
    const executiveName = executive?.name || 'Phoneify team';
    messages.push(sendEmail(customer.email, `Delivery executive assigned - ${deviceName}`, `Your executive ${executiveName} will confirm your tentative delivery date and time for ${deviceName}. Delivery due by ${dateLabel} (IST).`, getDeliveryUpdateHtml({ deviceName, dateLabel, executiveName })));
  }
  await Promise.allSettled(messages);
}

async function scheduleDelivery({ taskId, executiveId, dateKey, tentativeTime }) {
  const { dailyLimit } = await getSettings();
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = null;
      const task = await Task.findById(taskId).session(session);
      if (!task || String(task.executiveId) !== String(executiveId) || task.taskType !== 'delivery' || task.scheduleMode !== MODE || task.status !== 'pending') throw scheduleConflict('Only your pending delivery can be scheduled.');
      const order = await Order.findById(task.orderId).session(session);
      if (!order || order.isTradeIn || order.status !== 'assigned' || String(order.executiveId) !== String(executiveId)) throw scheduleConflict('Delivery is no longer assigned to you.');
      const due = order.deliverySchedule?.dueDateKey;
      if (!validDeliverySelection(dateKey, tentativeTime, due)) throw scheduleConflict('Select a future delivery time between 8 AM and 8 PM IST within the order deadline.');
      const sameDay = task.reservationState === 'held' && task.serviceDateKey === dateKey;
      if (sameDay && order.deliverySchedule.tentativeTime === tentativeTime) { result = { order, task, unchanged: true }; return; }
      let releasedDate;
      if (!sameDay) {
        await ExecutiveScheduleDay.updateOne({ executiveId: task.executiveId, dateKey: { $eq: dateKey } }, { $setOnInsert: { onDuty: true, booked: 0 } }, { upsert: true, session });
        const reserved = await ExecutiveScheduleDay.findOneAndUpdate({ executiveId: task.executiveId, dateKey: { $eq: dateKey }, onDuty: true, booked: { $lt: dailyLimit } }, { $inc: { booked: 1 }, $set: { lastAssignedAt: new Date() } }, { returnDocument: 'after', session });
        if (!reserved) throw scheduleConflict('You are off duty or at capacity on this day. Choose another day.');
        if (task.reservationState === 'held') {
          const released = await ExecutiveScheduleDay.updateOne({ executiveId: task.executiveId, dateKey: task.serviceDateKey, booked: { $gt: 0 } }, { $inc: { booked: -1 } }, { session });
          if (!released.modifiedCount) throw scheduleConflict('Previous reservation requires admin review.');
          releasedDate = task.serviceDateKey;
        }
      } else {
        const existing = await ExecutiveScheduleDay.findOne({ executiveId: task.executiveId, dateKey, onDuty: true, booked: { $gt: 0 } }).session(session);
        if (!existing) throw scheduleConflict('You are off duty on this day. Choose another day.');
      }
      task.serviceDateKey = dateKey;
      task.reservationState = 'held';
      order.deliverySchedule.dateKey = dateKey;
      order.deliverySchedule.tentativeTime = tentativeTime;
      order.deliverySchedule.scheduledAt = new Date();
      await task.save({ session });
      await order.save({ session });
      result = { order, task, releasedDate };
    });
    if (result?.releasedDate) await assignWaitingOrders(result.releasedDate).catch(() => {});
    return result;
  } finally { await session.endSession(); }
}

async function notifyDeliverySchedule(result) {
  if (!result) return false;
  if (result.unchanged) return null;
  const customer = await User.findById(result.order.customerId);
  if (!customer?.email) return false;
  const deviceName = await deliveryDeviceName(result.order);
  const dateLabel = deliveryDateLabel(result.order.deliverySchedule.dateKey);
  const tentativeTime = result.order.deliverySchedule.tentativeTime;
  await sendEmail(customer.email, `Tentative delivery - ${deviceName}`, `Your ${deviceName} delivery is tentatively scheduled for ${dateLabel} at ${tentativeTime} IST. Your executive will coordinate the arrival.`, getDeliveryUpdateHtml({ deviceName, dateLabel, tentativeTime }));
  return true;
}

async function deliveryDeviceName(order) {
  if (order.phoneId?.model) return orderDeviceName(order);
  const phone = order.phoneId ? await Phone.findById(order.phoneId).select('model storage').lean().catch(() => null) : null;
  return orderDeviceName({ phoneId: phone });
}

function deliveryDateLabel(dateKey) {
  return new Date(`${dateKey}T02:30:00.000Z`).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

// Serialize delivery start/completion with cancellation and schedule changes.
async function updateDeliveryStatus({ taskId, executiveId, status }) {
  if (!['in-progress', 'completed'].includes(status)) throw scheduleConflict('Use the purchase cancellation workflow.');
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const task = await Task.findById(taskId).session(session);
      if (!task || String(task.executiveId) !== String(executiveId) || task.scheduleMode !== MODE || task.taskType !== 'delivery' || !OPEN.includes(task.status)) throw scheduleConflict('Delivery is no longer assigned to you.');
      const order = await Order.findById(task.orderId).session(session);
      if (!order || order.isTradeIn || order.status !== 'assigned' || String(order.executiveId) !== String(executiveId)) throw scheduleConflict('Delivery is no longer assigned to you.');
      if (!task.serviceDateKey || !order.deliverySchedule?.tentativeTime || !['held', 'consumed'].includes(task.reservationState)) throw scheduleConflict('Schedule delivery before starting or completing it.');
      if (task.status === 'pending') {
        if (status === 'completed') throw scheduleConflict('Start delivery before marking it delivered.');
        if (task.serviceDateKey !== dateKeyAt()) throw scheduleConflict('Begin delivery on the scheduled day. Reschedule if necessary.');
        const now = Date.now();
        if (now < Date.parse(`${task.serviceDateKey}T08:00:00+05:30`) || now >= Date.parse(`${task.serviceDateKey}T20:00:00+05:30`)) throw scheduleConflict('Start delivery during working hours (8 AM–8 PM IST).');
        const day = await ExecutiveScheduleDay.findOne({ executiveId: task.executiveId, dateKey: task.serviceDateKey, onDuty: true, booked: { $gt: 0 } }).session(session);
        if (!day) throw scheduleConflict('You are off duty. Contact admin or reschedule.');
      }
      task.status = status;
      task.reservationState = 'consumed';
      order.deliverySchedule.startedAt ||= new Date();
      if (status === 'completed') order.status = 'delivered';
      await task.save({ session });
      await order.save({ session });
      result = { order, task };
    });
    return result;
  } finally { await session.endSession(); }
}

async function cancelManagedPurchase({ orderId, customerId }) {
  const session = await mongoose.startSession();
  let result;
  const releasedDays = new Set();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order || order.isTradeIn || String(order.customerId) !== String(customerId) || !order.deliverySchedule?.dueDateKey || !['pending', 'assigned'].includes(order.status) || order.deliverySchedule.startedAt) throw scheduleConflict('Purchase can only be cancelled before delivery starts.');
      const tasks = await Task.find({ orderId, status: { $in: OPEN } }).session(session);
      if (tasks.some(task => task.status === 'in-progress' || task.reservationState === 'consumed')) throw scheduleConflict('Delivery has already started.');
      for (const task of tasks) { if (task.reservationState === 'held') releasedDays.add(task.serviceDateKey); await releaseTask(task, session); }
      order.status = 'cancelled';
      await order.save({ session });
      await Phone.updateOne({ _id: order.phoneId, isAvailable: false }, { $set: { isAvailable: true } }, { session });
      result = order;
    });
  } finally { await session.endSession(); }
  // Notify stock monitors only after the cancellation and inventory release commit.
  await invalidate(CACHE_KEYS.phones);
  const phone = await Phone.findById(result.phoneId).select('model storage').lean().catch(() => null);
  if (phone) void refreshBuyStockAlert({ model: phone.model, storage: phone.storage });
  for (const date of releasedDays) await assignWaitingOrders(date).catch(() => {});
  return result;
}

async function retryWaitingDeliveries() {
  const pending = await Order.find({ isTradeIn: false, status: 'pending', 'deliverySchedule.dueDateKey': { $gte: dateKeyAt() } }).sort({ createdAt: 1, _id: 1 }).limit(20);
  let assigned = 0;
  for (const order of pending) {
    const result = await assignDeliveryOrder({ order }).catch(() => null);
    if (result && !result.unchanged) { assigned++; await notifyDeliveryAssignment(result).catch(() => {}); }
  }
  return assigned;
}

module.exports = { MODE, createDeliveryWindow, availableDeliveryDates, validDeliverySelection, getDeliveryCandidates, assignDeliveryOrder, notifyDeliveryAssignment, scheduleDelivery, notifyDeliverySchedule, updateDeliveryStatus, cancelManagedPurchase, retryWaitingDeliveries };
