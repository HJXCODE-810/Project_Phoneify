const mongoose = require('mongoose');
const { orderDeviceName } = require('../utils/orderDeviceName');
const { ScheduleConflictError } = require('../utils/scheduleConflict');
const Order = require('../models/Order');
const Task = require('../models/Task');
const User = require('../models/User');
const ExecutiveScheduleDay = require('../models/ExecutiveScheduleDay');
const PickupScheduleSettings = require('../models/PickupScheduleSettings');
const { sendEmail } = require('./emailService');
const { validateDateSelection, getAvailablePickupDates, isDateKey } = require('../utils/slotUtils');

const DEFAULT_SETTINGS = { dailyLimit: 3, leadHours: 6 };

async function getSettings() {
  const saved = await PickupScheduleSettings.findById('pickup').lean();
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

function rankCandidates(days, lastAssignedByExecutive = new Map()) {
  return [...days].sort((a, b) =>
    a.booked - b.booked
    || new Date(lastAssignedByExecutive.get(String(a.executiveId)) || a.lastAssignedAt || 0)
      - new Date(lastAssignedByExecutive.get(String(b.executiveId)) || b.lastAssignedAt || 0)
    || String(a.executiveId).localeCompare(String(b.executiveId))
  );
}

async function getCandidates(dateKey, limit) {
  if (typeof dateKey !== 'string' || !isDateKey(dateKey)) return [];
  const active = await User.find({ role: 'executive', isActive: { $ne: false } }).select('_id').lean();
  if (!active.length) return [];
  const days = await ExecutiveScheduleDay.find({ dateKey: { $eq: dateKey }, executiveId: { $in: active.map((user) => user._id) } }).lean();
  const byExecutive = new Map(days.map((day) => [String(day.executiveId), day]));
  const candidates = [];
  for (const user of active) {
    // No daily record means available by default. Explicit off-duty records never reset.
    const day = byExecutive.get(String(user._id)) || { executiveId: user._id, dateKey, onDuty: true, booked: 0 };
    if (!day.onDuty || day.booked >= limit) continue;
    // Existing tasks without a service day need admin reconciliation before automatic booking.
    const legacy = await Task.exists({ executiveId: day.executiveId, status: { $in: ['pending', 'in-progress'] }, serviceDateKey: { $exists: false }, scheduleMode: { $ne: 'delivery-window' } });
    if (!legacy) candidates.push(day);
  }
  return rankCandidates(candidates);
}

async function getAvailableDays() {
  const settings = await getSettings();
  const dates = getAvailablePickupDates(7, { leadHours: settings.leadHours });
  return Promise.all(dates.map(async (date) => ({
    ...date,
    available: (await getCandidates(date.date, settings.dailyLimit)).length > 0,
  })));
}

function scheduleConflict(message) {
  return new ScheduleConflictError(message);
}

async function assignOrder({ orderId, dateKey, executiveId, taskType = 'pickup', actor = 'system', reason = '' }) {
  if (typeof dateKey !== 'string' || !isDateKey(dateKey)) throw scheduleConflict('Choose a valid service day before assigning.');
  const settings = await getSettings();
  if (taskType === 'pickup' && !validateDateSelection(dateKey, { leadHours: settings.leadHours }).valid) {
    throw scheduleConflict('This pickup day is no longer available. Choose another day.');
  }
  if (taskType === 'delivery' && !validateDateSelection(dateKey, { leadHours: 0 }).valid) {
    throw scheduleConflict('Choose a delivery day within the next seven working days.');
  }
  const candidates = executiveId
    ? (await getCandidates(dateKey, settings.dailyLimit)).filter((day) => String(day.executiveId) === String(executiveId))
    : await getCandidates(dateKey, settings.dailyLimit);
  if (!candidates.length) return null;

  for (const candidate of candidates) {
    // Materialize only when booking, not when reading availability. The unique
    // executive/day index and insert-only defaults preserve concurrent duty overrides.
    if (!candidate._id) {
      try {
        await ExecutiveScheduleDay.updateOne(
          { executiveId: candidate.executiveId, dateKey: { $eq: dateKey } },
          { $setOnInsert: { onDuty: true, booked: 0 } },
          { upsert: true }
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    const session = await mongoose.startSession();
    try {
      let result = null;
      await session.withTransaction(async () => {
        const order = await Order.findById(orderId).session(session);
        if (!order || !['pending', 'assigned'].includes(order.status)) throw scheduleConflict('Order is no longer available for assignment.');
        if (order.isTradeIn !== (taskType === 'pickup')) throw scheduleConflict('Task type does not match the order.');
        if (order.tradeInDetails?.cancellationRequest?.status === 'requested') throw scheduleConflict('Review the cancellation request first.');
        const previousTasks = await Task.find({ orderId: order._id, status: { $in: ['pending', 'in-progress'] } }).session(session);
        if (previousTasks.some((task) => task.status === 'in-progress')) throw scheduleConflict('An in-progress task cannot be reassigned.');
        if (previousTasks.length === 1 && String(previousTasks[0].executiveId) === String(candidate.executiveId) && previousTasks[0].serviceDateKey === dateKey) {
          result = { order, task: previousTasks[0], unchanged: true };
          return;
        }
        const reserved = await ExecutiveScheduleDay.findOneAndUpdate(
          { executiveId: candidate.executiveId, dateKey: { $eq: dateKey }, onDuty: true, booked: { $lt: settings.dailyLimit } },
          { $inc: { booked: 1 }, $set: { lastAssignedAt: new Date() } },
          { returnDocument: 'after', session }
        );
        if (!reserved) throw scheduleConflict('Daily capacity changed. Refresh the schedule.');
        for (const previous of previousTasks) {
          previous.status = 'cancelled';
          if (previous.reservationState === 'held') {
            previous.reservationState = 'released';
            const released = await ExecutiveScheduleDay.updateOne(
              { executiveId: previous.executiveId, dateKey: previous.serviceDateKey, booked: { $gt: 0 } },
              { $inc: { booked: -1 } }, { session }
            );
            if (!released.modifiedCount) throw scheduleConflict('Previous reservation needs admin reconciliation.');
          }
          await previous.save({ session });
        }
        order.executiveId = candidate.executiveId;
        order.status = 'assigned';
        if (order.isTradeIn) {
          order.tradeInDetails.pickupSlot = { date: new Date(`${dateKey}T02:30:00.000Z`), selectedAt: new Date() };
          order.tradeInDetails.schedule = order.tradeInDetails.schedule || {};
          order.tradeInDetails.schedule.state = 'assigned';
          order.tradeInDetails.schedule.dateKey = dateKey;
          order.tradeInDetails.schedule.exceptionReason = undefined;
          order.tradeInDetails.schedule.assignmentHistory = order.tradeInDetails.schedule.assignmentHistory || [];
          order.tradeInDetails.schedule.assignmentHistory.push({ executiveId: candidate.executiveId, dateKey, assignedAt: new Date(), assignedBy: actor, reason });
        }
        await order.save({ session });
        const [task] = await Task.create([{ orderId: order._id, executiveId: candidate.executiveId, taskType, serviceDateKey: dateKey, reservationState: 'held', status: 'pending' }], { session });
        result = { order, task, executiveId: candidate.executiveId };
      });
      if (result) return result;
    } catch (error) {
      if (error.statusCode === 409 && !executiveId && error.message.includes('Daily capacity changed')) continue;
      if (error.code === 112 || error.hasErrorLabel?.('TransientTransactionError')) continue;
      throw error;
    } finally {
      await session.endSession();
    }
  }
  return null;
}

async function releaseHeldReservation(orderId, { drainQueue = true } = {}) {
  if (!(await Task.exists({ orderId, reservationState: 'held' }))) return;
  const session = await mongoose.startSession();
  const releasedDays = new Set();
  try {
    await session.withTransaction(async () => {
      const tasks = await Task.find({ orderId, reservationState: 'held' }).session(session);
      for (const task of tasks) {
        task.reservationState = 'released';
        task.status = 'cancelled';
        await task.save({ session });
        const released = await ExecutiveScheduleDay.updateOne(
          { executiveId: task.executiveId, dateKey: task.serviceDateKey, booked: { $gt: 0 } },
          { $inc: { booked: -1 } }, { session }
        );
        if (!released.modifiedCount) throw scheduleConflict('Reservation needs admin reconciliation.');
        releasedDays.add(task.serviceDateKey);
      }
    });
  } finally {
    await session.endSession();
  }
  if (drainQueue) {
    for (const dateKey of releasedDays) {
      if (dateKey) await assignWaitingOrders(dateKey).catch(() => {});
    }
    if (releasedDays.size) void require('./deliverySchedulingService').retryWaitingDeliveries().catch(() => {});
  }
}

async function consumeHeldReservation(orderId) {
  await Task.updateMany({ orderId, reservationState: 'held' }, { $set: { reservationState: 'consumed' } });
}

async function assignWaitingOrders(dateKey) {
  if (typeof dateKey !== 'string' || !isDateKey(dateKey)) return 0;
  const settings = await getSettings();
  if (!validateDateSelection(dateKey, { leadHours: settings.leadHours }).valid) return 0;
  const waiting = await Order.find({ isTradeIn: true, status: 'pending', 'tradeInDetails.schedule.state': 'needs-admin-review', 'tradeInDetails.schedule.dateKey': { $eq: dateKey } })
    .sort({ 'tradeInDetails.schedule.priority': -1, createdAt: 1, _id: 1 }).select('_id').lean();
  let assigned = 0;
  for (const order of waiting) {
    let result;
    try {
      result = await assignOrder({ orderId: order._id, dateKey });
    } catch (error) {
      if (error.statusCode !== 409 && error.name !== 'VersionError' && error.code !== 112) throw error;
      const current = await Order.findById(order._id).select('status').lean();
      if (current?.status !== 'pending') continue;
      break;
    }
    if (!result) break;
    if (!result.unchanged) await notifyAssignment(result.order, result.executiveId).catch(() => {});
    assigned += 1;
  }
  return assigned;
}

async function notifyAssignment(order, executiveId) {
  if (!executiveId || !order?.isTradeIn) return;
  const [executive, customer] = await Promise.all([User.findById(executiveId), User.findById(order.customerId)]);
  const day = order.tradeInDetails?.schedule?.dateKey || 'your requested day';
  const shortId = String(order._id).slice(-8).toUpperCase();
  const messages = [];
  if (executive?.email) messages.push(sendEmail(executive.email, `Pickup assigned - #${shortId}`,
    `Hi ${executive.name || 'Executive'},\n\nPickup #${shortId} is assigned to you for ${day}. Confirm an arrival time during 8 AM–8 PM IST.\nCustomer: ${order.tradeInDetails.customerName}\nAddress: ${order.tradeInDetails.pickupAddress}\nContact: ${order.tradeInDetails.contactEmail || customer?.email || 'See task in Phoneify'}\n\n- Team Phoneify`));
  const customerEmail = order.tradeInDetails?.contactEmail || customer?.email;
  if (customerEmail) messages.push(sendEmail(customerEmail, `Executive assigned - ${orderDeviceName(order)}`,
    `Hi ${order.tradeInDetails.customerName || 'Customer'},\n\n${executive?.name || 'An executive'} has been assigned to your pickup on ${day}. Your arrival time will be confirmed. Service hours are 8 AM–8 PM IST.\n\n- Team Phoneify`));
  if (process.env.ADMIN_NOTIFICATION_EMAIL) messages.push(sendEmail(process.env.ADMIN_NOTIFICATION_EMAIL, `Pickup assignment - #${shortId}`,
    `Order #${shortId} is assigned to ${executive?.name || 'an executive'} for ${day}. The arrival time still needs confirmation.`));
  await Promise.allSettled(messages);
}

module.exports = { getSettings, getAvailableDays, getCandidates, rankCandidates, assignOrder, releaseHeldReservation, consumeHeldReservation, assignWaitingOrders, notifyAssignment, scheduleConflict };
