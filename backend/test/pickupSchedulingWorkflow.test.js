const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');
require('./helpers/mockPrisma');
process.env.ADMIN_NOTIFICATION_EMAIL = '';
const Order = require('../src/models/Order');
const Task = require('../src/models/Task');
const User = require('../src/models/User');
const ExecutiveScheduleDay = require('../src/models/ExecutiveScheduleDay');
const PickupScheduleSettings = require('../src/models/PickupScheduleSettings');
const schedule = require('../src/services/pickupSchedulingService');
const delivery = require('../src/services/deliverySchedulingService');
const originalDeliveryRetry = delivery.retryWaitingDeliveries;
require('node:test').beforeEach(() => { delivery.retryWaitingDeliveries = async () => 0; });
require('node:test').afterEach(() => { delivery.retryWaitingDeliveries = originalDeliveryRetry; });
const { dateKeyAt, getAvailablePickupDates, validateDateSelection, addDays } = require('../src/utils/slotUtils');

const originals = [
  [mongoose, 'startSession'], [Order, 'findById'], [Order, 'find'], [Task, 'find'], [Task, 'findOne'], [Task, 'findById'], [Task, 'create'], [Task, 'exists'],
  [User, 'find'], [User, 'findById'], [ExecutiveScheduleDay, 'find'], [ExecutiveScheduleDay, 'findOneAndUpdate'],
  [ExecutiveScheduleDay, 'updateOne'], [PickupScheduleSettings, 'findById'],
].map(([target, key]) => [target, key, target[key]]);
afterEach(() => originals.forEach(([target, key, value]) => { target[key] = value; }));

const executiveId = new mongoose.Types.ObjectId('000000000000000000000101');
const otherExecutiveId = new mongoose.Types.ObjectId('000000000000000000000102');

function mockDatabase({ orders, days, tasks = [], limit = 2, activeIds = [...new Set(days.map((day) => day.executiveId))] }) {
  mongoose.startSession = async () => ({ async withTransaction(work) { await work(); }, async endSession() {} });
  PickupScheduleSettings.findById = () => ({ lean: async () => ({ dailyLimit: limit, leadHours: 6 }) });
  ExecutiveScheduleDay.find = (filter) => ({ lean: async () => days.filter((day) => day.dateKey === filter.dateKey.$eq && (!filter.executiveId || filter.executiveId.$in.some(id => String(id) === String(day.executiveId)))) });
  ExecutiveScheduleDay.findOneAndUpdate = async (filter) => {
    const day = days.find((item) => String(item.executiveId) === String(filter.executiveId) && item.dateKey === filter.dateKey.$eq);
    if (!day || !day.onDuty || day.booked >= limit) return null;
    day.booked += 1;
    day.lastAssignedAt = new Date();
    return day;
  };
  ExecutiveScheduleDay.updateOne = async (filter, update, options) => {
    const date = filter.dateKey.$eq || filter.dateKey;
    const day = days.find((item) => String(item.executiveId) === String(filter.executiveId) && item.dateKey === date);
    if (options?.upsert) {
      if (!day) days.push({ _id: new mongoose.Types.ObjectId(), executiveId: filter.executiveId, dateKey: date, ...update.$setOnInsert });
      return { modifiedCount: 0 };
    }
    if (day) day.booked += update.$inc?.booked || 0;
    if (day && update?.$set?.onDuty === false) day.onDuty = false;
    return { modifiedCount: day ? 1 : 0 };
  };
  User.find = () => ({ select: () => ({ lean: async () => activeIds.map(_id => ({ _id })) }) });
  Task.exists = async () => null;
  Order.findById = (id) => ({ session: async () => orders.find((order) => String(order._id) === String(id)) });
  Task.find = (filter) => ({ session: async () => tasks.filter((task) => String(task.orderId) === String(filter.orderId) && ['pending', 'in-progress'].includes(task.status)) });
  Task.create = async (records) => {
    const created = { ...records[0], async save() {} };
    tasks.push(created);
    return [created];
  };
}

function order(id, dateKey) {
  return {
    _id: new mongoose.Types.ObjectId(id), isTradeIn: true, status: 'pending',
    tradeInDetails: { customerName: 'Synthetic seller', pickupAddress: 'Synthetic address', pickupSlot: { date: new Date(`${dateKey}T02:30:00Z`) }, schedule: { state: 'needs-admin-review', dateKey, assignmentHistory: [] } },
    async save() {},
  };
}

test('IST eligibility handles the lead time, close of business, and midnight', () => {
  const atEleven = new Date('2026-12-28T05:30:00Z'); // 11:00 IST
  const today = dateKeyAt(atEleven);
  assert.equal(validateDateSelection(today, { now: atEleven, leadHours: 6 }).valid, true);
  assert.equal(validateDateSelection(today, { now: new Date('2026-12-28T09:30:00Z'), leadHours: 6 }).valid, false); // 15:00 IST
  assert.equal(getAvailablePickupDates(2, { now: new Date('2026-12-28T17:30:00Z') })[0].date, '2026-12-29');
  assert.equal(validateDateSelection(addDays(today, 7), { now: atEleven }).valid, false);
  assert.equal(validateDateSelection('2026-02-30', { now: atEleven }).valid, false);
});

test('scheduling rejects query operators and oversized dates before querying storage', async () => {
  for (const dateKey of [{ $ne: null }, ['2026-12-28'], 'x'.repeat(100000)]) {
    assert.deepEqual(await schedule.getCandidates(dateKey, 2), []);
    assert.equal(await schedule.assignWaitingOrders(dateKey), 0);
    await assert.rejects(schedule.assignOrder({ orderId: 'unused', dateKey }), /valid service day/);
  }
});

test('least booked wins, then least recently assigned and stable executive ID', () => {
  const ranked = schedule.rankCandidates([
    { executiveId, booked: 2, lastAssignedAt: new Date('2026-01-01') },
    { executiveId: otherExecutiveId, booked: 1, lastAssignedAt: new Date('2026-01-02') },
  ]);
  assert.equal(String(ranked[0].executiveId), String(otherExecutiveId));
  const tied = schedule.rankCandidates([
    { executiveId, booked: 1, lastAssignedAt: new Date('2026-01-02') },
    { executiveId: otherExecutiveId, booked: 1, lastAssignedAt: new Date('2026-01-01') },
  ]);
  assert.equal(String(tied[0].executiveId), String(otherExecutiveId));
});

test('two simultaneous requests cannot take the same final daily place', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const orders = [order('000000000000000000000201', dateKey), order('000000000000000000000202', dateKey)];
  const days = [{ _id: new mongoose.Types.ObjectId(), executiveId, dateKey, onDuty: true, booked: 0 }];
  const tasks = [];
  mockDatabase({ orders, days, tasks, limit: 1 });
  const results = await Promise.all(orders.map((item) => schedule.assignOrder({ orderId: item._id, dateKey })));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(days[0].booked, 1);
  assert.equal(tasks.length, 1);
  assert.equal(orders.filter((item) => item.status === 'assigned').length, 1);
});

test('active executives default to on duty, and availability reads do not create records', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const days = [];
  mockDatabase({ orders: [], days, activeIds: [executiveId, otherExecutiveId] });
  const candidates = await schedule.getCandidates(dateKey, 2);
  assert.equal(candidates.length, 2);
  assert.ok(candidates.every(day => day.onDuty && day.booked === 0));
  assert.equal(days.length, 0);
  days.push({ executiveId, dateKey, onDuty: false, booked: 1 });
  days.push({ executiveId: otherExecutiveId, dateKey, onDuty: true, booked: 2 });
  assert.deepEqual(await schedule.getCandidates(dateKey, 2), []);
  assert.equal((await schedule.getCandidates(addDays(dateKey, 1), 2)).length, 2);
  assert.equal(days[0].booked, 1);
  assert.equal(days[0].onDuty, false);
  // A newly active member can book, but undated legacy work still blocks them.
  Task.exists = async () => true;
  assert.deepEqual(await schedule.getCandidates(addDays(dateKey, 1), 2), []);
});

test('simultaneous first bookings create one default day and respect its capacity', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const orders = [order('000000000000000000000271', dateKey), order('000000000000000000000272', dateKey)];
  const days = [], tasks = [];
  mockDatabase({ orders, days, tasks, limit: 1, activeIds: [executiveId] });
  const results = await Promise.all(orders.map(item => schedule.assignOrder({ orderId: item._id, dateKey })));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(days.length, 1);
  assert.equal(days[0].onDuty, true);
  assert.equal(days[0].booked, 1);
  assert.equal(tasks.length, 1);
});

test('off-duty override during first booking cannot be overwritten', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const item = order('000000000000000000000273', dateKey);
  const days = [];
  mockDatabase({ orders: [item], days, activeIds: [executiveId] });
  ExecutiveScheduleDay.updateOne = async (filter, update) => {
    assert.deepEqual(update, { $setOnInsert: { onDuty: true, booked: 0 } });
    days.push({ executiveId, dateKey, onDuty: false, booked: 0 });
    throw Object.assign(new Error('Concurrent insert'), { code: 11000 });
  };
  assert.equal(await schedule.assignOrder({ orderId: item._id, dateKey }), null);
  assert.equal(days[0].onDuty, false);
  assert.equal(days[0].booked, 0);
  assert.equal(item.status, 'pending');
});

test('admin can uncheck a new day even when the first booking creates its record concurrently', async () => {
  const dateKey = dateKeyAt();
  const days = [];
  mockDatabase({ orders: [], days, activeIds: [executiveId] });
  User.findById = async () => ({ _id: executiveId, role: 'executive', isActive: true });
  let attempts = 0;
  ExecutiveScheduleDay.findOneAndUpdate = async (filter, update, options) => {
    assert.equal(filter.dateKey.$eq, dateKey);
    assert.equal(options.upsert, true);
    assert.deepEqual(update.$set, { onDuty: false });
    if (++attempts === 1) {
      days.push({ executiveId, dateKey, onDuty: true, booked: 1 });
      throw Object.assign(new Error('Concurrent insert'), { code: 11000 });
    }
    Object.assign(days[0], update.$set);
    return days[0];
  };
  const { setExecutiveDuty } = require('../src/controllers/pickupScheduleAdminController');
  const response = { json(body) { this.body = body; } };
  await setExecutiveDuty({ body: { executiveId: String(executiveId), dateKey, onDuty: false } }, response, error => { throw error; });
  assert.equal(response.body.day.onDuty, false);
  assert.equal(response.body.day.booked, 1);
  assert.match(response.body.message, /Reassign their existing tasks/);
  assert.deepEqual(await schedule.getCandidates(dateKey, 2), []);
  assert.equal((await schedule.getCandidates(addDays(dateKey, 1), 2)).length, 1);
});

test('admin schedule board displays default duty, explicit leave and inactive members consistently', async () => {
  const dateKey = dateKeyAt();
  const inactiveId = new mongoose.Types.ObjectId('000000000000000000000103');
  const days = [{ executiveId: otherExecutiveId, dateKey, onDuty: false, booked: 1 }, { executiveId: inactiveId, dateKey, onDuty: true, booked: 0 }];
  mockDatabase({ orders: [], days });
  User.find = () => ({ select: () => ({ lean: async () => [{ _id: executiveId, isActive: true }, { _id: otherExecutiveId, isActive: true }, { _id: inactiveId, isActive: false }] }) });
  Order.find = () => ({ sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [] });
  Task.find = () => ({ select() { return this; }, lean: async () => [] });
  const { getScheduleBoard } = require('../src/controllers/pickupScheduleAdminController');
  const response = { json(body) { this.body = body; } };
  await getScheduleBoard({ query: { date: dateKey } }, response, error => { throw error; });
  assert.deepEqual(response.body.executives.map(({ onDuty, booked }) => [onDuty, booked]), [[true, 0], [false, 1], [false, 0]]);
  assert.equal(days.length, 2);
});

test('rescheduling reserves the new day and releases the old held day once', async () => {
  const dates = getAvailablePickupDates();
  const oldDate = dates[0].date;
  const newDate = dates[1].date;
  const item = order('000000000000000000000203', oldDate);
  item.status = 'assigned'; item.executiveId = executiveId;
  const days = [
    { _id: new mongoose.Types.ObjectId(), executiveId, dateKey: oldDate, onDuty: true, booked: 1 },
    { _id: new mongoose.Types.ObjectId(), executiveId: otherExecutiveId, dateKey: newDate, onDuty: true, booked: 0 },
  ];
  const oldTask = { orderId: item._id, executiveId, taskType: 'pickup', serviceDateKey: oldDate, reservationState: 'held', status: 'pending', async save() {} };
  const tasks = [oldTask];
  mockDatabase({ orders: [item], days, tasks, limit: 1 });
  const result = await schedule.assignOrder({ orderId: item._id, dateKey: newDate, executiveId: otherExecutiveId });
  assert.equal(String(result.executiveId), String(otherExecutiveId));
  assert.equal(days[0].booked, 0);
  assert.equal(days[1].booked, 1);
  assert.equal(oldTask.status, 'cancelled');
  assert.equal(oldTask.reservationState, 'released');
  assert.equal(tasks.at(-1).serviceDateKey, newDate);
});

test('an in-progress visit cannot be reassigned', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const item = order('000000000000000000000204', dateKey);
  item.status = 'assigned';
  const days = [{ _id: new mongoose.Types.ObjectId(), executiveId, dateKey, onDuty: true, booked: 0 }];
  mockDatabase({ orders: [item], days, tasks: [{ orderId: item._id, executiveId: otherExecutiveId, status: 'in-progress' }] });
  await assert.rejects(schedule.assignOrder({ orderId: item._id, dateKey }), /in-progress task/);
  assert.equal(days[0].booked, 0);
});

test('waiting requests are processed urgent first, then by submission order', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const older = order('000000000000000000000211', dateKey);
  const urgent = order('000000000000000000000212', dateKey);
  const newer = order('000000000000000000000213', dateKey);
  const days = [{ _id: new mongoose.Types.ObjectId(), executiveId, dateKey, onDuty: true, booked: 0 }];
  const tasks = [];
  mockDatabase({ orders: [older, urgent, newer], days, tasks, limit: 2 });
  let sort;
  Order.find = () => ({ sort(value) { sort = value; return this; }, select() { return this; }, lean: async () => [urgent, older, newer] });
  User.findById = async () => null;
  const assigned = await schedule.assignWaitingOrders(dateKey);
  assert.equal(assigned, 2);
  assert.equal(String(tasks[0].orderId), String(urgent._id));
  assert.equal(String(tasks[1].orderId), String(older._id));
  assert.equal(newer.status, 'pending');
  assert.deepEqual(sort, { 'tradeInDetails.schedule.priority': -1, createdAt: 1, _id: 1 });
});

test('cancelled unstarted task releases capacity once; consumed task keeps its daily place', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const orderId = new mongoose.Types.ObjectId('000000000000000000000220');
  const day = { _id: new mongoose.Types.ObjectId(), executiveId, dateKey, onDuty: true, booked: 2 };
  const task = { orderId, executiveId, serviceDateKey: dateKey, reservationState: 'held', status: 'pending', async save() {} };
  mockDatabase({ orders: [], days: [day], tasks: [task] });
  Task.exists = async () => task.reservationState === 'held';
  Task.find = () => ({ session: async () => task.reservationState === 'held' ? [task] : [] });
  await schedule.releaseHeldReservation(orderId, { drainQueue: false });
  await schedule.releaseHeldReservation(orderId, { drainQueue: false });
  assert.equal(day.booked, 1);
  assert.equal(task.status, 'cancelled');
  assert.equal(task.reservationState, 'released');
  task.reservationState = 'consumed';
  await schedule.releaseHeldReservation(orderId, { drainQueue: false });
  assert.equal(day.booked, 1);
});

test('schedule admin routes stay behind the admin role guard', () => {
  process.env.JWT_SECRET ||= require('node:crypto').randomBytes(32).toString('hex');
  const routes = require('../src/routes/adminRoutes');
  const guardIndex = routes.stack.findIndex((layer) => layer.name === 'authenticate' && !layer.route);
  const paths = routes.stack.filter((layer) => layer.route?.path?.startsWith('/pickup-schedule'));
  assert.equal(paths.length, 7);
  for (const layer of paths) assert.equal(layer.route.stack.length, 1);
  assert.ok(guardIndex >= 0);
  assert.ok(routes.stack.indexOf(paths[0]) > guardIndex);
});

test('executive unavailability removes an unstarted pickup, releases its place, and queues admin review', async () => {
  const dateKey = getAvailablePickupDates()[0].date;
  const item = order('000000000000000000000230', dateKey);
  item.status = 'assigned'; item.executiveId = executiveId;
  const day = { _id: new mongoose.Types.ObjectId(), executiveId, dateKey, onDuty: true, booked: 1 };
  const taskId = new mongoose.Types.ObjectId('000000000000000000000231');
  const task = { _id: taskId, orderId: item._id, executiveId, taskType: 'pickup', serviceDateKey: dateKey, reservationState: 'held', status: 'pending', async save() {} };
  mockDatabase({ orders: [item], days: [day], tasks: [task] });
  Task.findById = () => ({ session: async () => task });
  Order.findById = () => ({ session: async () => item, then(resolve, reject) { return Promise.resolve(item).then(resolve, reject); } });
  Order.find = () => ({ sort() { return this; }, select() { return this; }, lean: async () => [] });
  User.findById = async () => null;
  const { reportUnavailableToday } = require('../src/controllers/executiveController');
  const response = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await reportUnavailableToday({ params: { taskId: String(taskId) }, user: { id: String(executiveId) }, body: { reason: 'Medical appointment' } }, response, (error) => { throw error; });
  assert.equal(response.code, 200);
  assert.equal(item.status, 'pending');
  assert.equal(item.executiveId, undefined);
  assert.equal(item.tradeInDetails.schedule.state, 'needs-admin-review');
  assert.equal(task.reservationState, 'released');
  assert.equal(day.booked, 0);
  assert.equal(day.onDuty, false);
});

test('executive cannot cancel the customer trade-in through generic task status', async () => {
  const taskId = new mongoose.Types.ObjectId('000000000000000000000241');
  const item = order('000000000000000000000242', getAvailablePickupDates()[0].date);
  item.status = 'assigned'; item.executiveId = executiveId;
  const task = { _id: taskId, orderId: item._id, executiveId, taskType: 'pickup', status: 'pending' };
  Task.findOne = async () => task;
  Order.findById = async () => item;
  const { updateTaskStatus } = require('../src/controllers/executiveController');
  const response = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await updateTaskStatus({ user: { id: String(executiveId) }, body: { taskId: String(taskId), status: 'cancelled' } }, response, (error) => { throw error; });
  assert.equal(response.code, 409);
  assert.equal(task.status, 'pending');
  assert.equal(item.status, 'assigned');
});


test('admin task assignment returns a reviewable 409 for an expired service day and succeeds for a valid day', async (t) => {
  const express = require('express');
  const errorHandler = require('../src/middlewares/errorHandler');
  const { assignTask } = require('../src/controllers/adminController');
  const { getAssignmentDates } = require('../src/controllers/pickupScheduleAdminController');
  // Exact time from the reported after-hours failure (21:57 IST).
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-29T16:27:00Z') });
  const expired = '2026-12-29';
  const available = '2026-12-30';
  const item = order('000000000000000000000250', expired);
  const days = [];
  const tasks = [];
  mockDatabase({ orders: [item], days, tasks, activeIds: [executiveId] });
  Order.findById = () => ({
    populate() { return this; },
    session: async () => item,
    then(resolve, reject) { return Promise.resolve(item).then(resolve, reject); },
  });
  User.findById = async () => ({ _id: executiveId, role: 'executive', isActive: true });
  const app = express();
  app.use(rateLimit({ windowMs: 60000, limit: 1000, standardHeaders: false, legacyHeaders: false }));
  app.use(express.json());
  app.get('/api/admin/pickup-schedule/assignment-dates', getAssignmentDates);
  app.post('/api/admin/assign-task', assignTask);
  app.use(errorHandler);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const response = await fetch(origin + '/api/admin/pickup-schedule/assignment-dates');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const dates = await response.json();
    assert.equal(dates.pickupDates[0].date, available);
    assert.equal(dates.deliveryDates[0].date, available);
    assert.equal(dates.pickupDates.some(date => date.date === expired), false);
    const customerDates = await schedule.getAvailableDays();
    assert.deepEqual(customerDates.map(day => day.date), dates.pickupDates.map(day => day.date));
    assert.equal(customerDates.length, 6); // After hours today is excluded, not a two-day customer-only window.

    async function assign(serviceDate) {
      return fetch(origin + '/api/admin/assign-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: String(item._id), executiveId: String(executiveId), taskType: 'pickup', serviceDate, reason: 'Customer agreed to updated date' }),
      });
    }
    const rejected = await assign(expired);
    assert.equal(rejected.status, 409);
    assert.equal((await rejected.json()).code, 'SCHEDULE_CONFLICT');
    assert.equal(item.status, 'pending');
    assert.equal(days.length, 0);
    assert.equal(tasks.length, 0);

    const assigned = await assign(available);
    assert.equal(assigned.status, 201);
    assert.equal((await assigned.json()).task.serviceDateKey, available);
    assert.equal(item.status, 'assigned');
    assert.equal(days[0].booked, 1);
    assert.equal(tasks.length, 1);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('assignment date options use configured pickup lead time while delivery remains open until closing', async (t) => {
  const { getAssignmentDates } = require('../src/controllers/pickupScheduleAdminController');
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-29T10:00:00Z') }); // 15:30 IST
  PickupScheduleSettings.findById = () => ({ lean: async () => ({ dailyLimit: 3, leadHours: 6 }) });
  const response = { set() { return this; }, json(body) { this.body = body; } };
  await getAssignmentDates({}, response, (error) => { throw error; });
  assert.equal(response.body.pickupDates[0].date, '2026-12-30');
  assert.equal(response.body.deliveryDates[0].date, '2026-12-29');
});
