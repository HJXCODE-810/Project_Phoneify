const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');
require('./helpers/mockPrisma');
const Order = require('../src/models/Order');
const Task = require('../src/models/Task');
const User = require('../src/models/User');
const Phone = require('../src/models/Phone');
const Day = require('../src/models/ExecutiveScheduleDay');
const Settings = require('../src/models/PickupScheduleSettings');
const delivery = require('../src/services/deliverySchedulingService');
const { dateKeyAt, addDays } = require('../src/utils/slotUtils');
const A = '000000000000000000000101', B = '000000000000000000000102';
const O = '000000000000000000000201', C = '000000000000000000000301';
const now = new Date('2026-12-29T04:00:00Z'); // 09:30 IST
const today = dateKeyAt(now), tomorrow = addDays(today, 1), due = addDays(today, 7);

function mockDb(t, { executives = [{ _id: A }, { _id: B }], tasks = [], days = [], order = { _id: O, customerId: C, phoneId: 'phone', isTradeIn: false, status: 'pending', deliverySchedule: { dueDateKey: due }, async save() {} }, limit = 1 } = {}) {
  t.mock.timers.enable({ apis: ['Date'], now });
  let phoneReleased = false, locks = 0, created = 0;
  const session = { async withTransaction(fn) { await fn(); }, async endSession() {} };
  t.mock.method(mongoose, 'startSession', async () => session);
  const query = data => ({ select() { return this; }, session() { return this; }, lean: async () => data });
  t.mock.method(Settings, 'findById', () => query({ dailyLimit: limit }));
  t.mock.method(User, 'find', filter => query(executives.filter(e => !filter._id || String(e._id) === String(filter._id))));
  t.mock.method(User, 'updateOne', async (_, update, options) => { assert.equal(options.session, session); if (update.$inc) locks++; return { matchedCount: 1 }; });
  t.mock.method(Day, 'find', filter => query(days.filter(day => filter.dateKey.$in.includes(day.dateKey) && filter.executiveId.$in.includes(day.executiveId))));
  t.mock.method(Day, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, session);
    const dateKey = filter.dateKey.$eq || filter.dateKey;
    let day = days.find(d => d.dateKey === dateKey && d.executiveId === filter.executiveId);
    if (options.upsert && !day) { day = { executiveId: filter.executiveId, dateKey, ...update.$setOnInsert }; days.push(day); }
    if (update.$inc) { if (!day || day.booked <= 0) return { modifiedCount: 0 }; day.booked += update.$inc.booked; return { modifiedCount: 1 }; }
    return { modifiedCount: 0 };
  });
  t.mock.method(Day, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(options.session, session);
    const day = days.find(d => d.executiveId === filter.executiveId && d.dateKey === filter.dateKey.$eq && d.onDuty && d.booked < filter.booked.$lt);
    if (!day) return null; day.booked += update.$inc.booked; return day;
  });
  t.mock.method(Day, 'findOne', filter => ({ session: async () => days.find(d => d.executiveId === filter.executiveId && d.dateKey === filter.dateKey && d.onDuty && d.booked > 0) }));
  t.mock.method(Task, 'find', filter => filter.orderId?.$ne || filter.executiveId ? query(tasks.filter(task => filter.executiveId.$in.includes(task.executiveId) && task.orderId !== filter.orderId?.$ne && filter.status.$in.includes(task.status))) : ({ session: async () => tasks.filter(task => task.orderId === filter.orderId && filter.status.$in.includes(task.status)) }));
  t.mock.method(Task, 'create', async (records, options) => { assert.equal(options.session, session); const task = { _id: `task-${++created}`, ...records[0], async save() {} }; tasks.push(task); return [task]; });
  t.mock.method(Task, 'findById', id => ({ session: async () => tasks.find(task => task._id === id) }));
  t.mock.method(Order, 'findById', () => ({ session: async () => order }));
  t.mock.method(Phone, 'updateOne', async (_, update, options) => { assert.equal(options.session, session); assert.equal(update.$set.isAvailable, true); phoneReleased = true; return { modifiedCount: 1 }; });
  t.mock.method(Phone, 'findById', () => query(null));
  // The pickup retry on release reads the waiting queue; return no pickup orders.
  t.mock.method(Order, 'find', () => ({ sort() { return this; }, select() { return this; }, lean: async () => [] }));
  return { order, tasks, days, get locks() { return locks; }, get phoneReleased() { return phoneReleased; } };
}

test('delivery deadline is fixed, permits future IST service times and rejects invalid input', () => {
  assert.equal(delivery.createDeliveryWindow(now).dueDateKey, due);
  assert.equal(delivery.availableDeliveryDates(due, now).at(-1), due);
  assert.equal(delivery.availableDeliveryDates(today, new Date('2026-12-30T04:00:00Z')).length, 0);
  assert.equal(delivery.validDeliverySelection(today, '10:00', due, now), true);
  assert.equal(delivery.validDeliverySelection(due, '19:59', due, now), true);
  for (const [date, time] of [[today, '09:00'], [today, '07:59'], [tomorrow, '20:00'], [tomorrow, '12:60'], [addDays(due, 1), '10:00'], [{ $ne: null }, '10:00'], [today, '0'.repeat(100000)]]) {
    assert.equal(delivery.validDeliverySelection(date, time, due, now), false);
  }
});

test('auto delivery assignment ranks load, keeps deadline, and creates no dated reservation or duplicate', async t => {
  const db = mockDb(t, { tasks: [{ _id: 'other-task', orderId: 'other-order', executiveId: A, scheduleMode: delivery.MODE, status: 'pending' }] });
  const first = await delivery.assignDeliveryOrder({ order: db.order });
  assert.equal(first.task.executiveId, B);
  assert.equal(first.task.serviceDateKey, undefined);
  assert.equal(first.task.reservationState, undefined);
  assert.equal(db.order.deliverySchedule.dueDateKey, due);
  assert.equal(db.days.length, 0);
  assert.equal(db.locks, 1);
  assert.equal(await delivery.assignDeliveryOrder({ order: db.order }), null);
  assert.equal(db.tasks.length, 2);
});

test('no eligible executive leaves purchase pending; managed undated tasks do not count as legacy', async t => {
  const db = mockDb(t, { executives: [{ _id: A }, { _id: B }], tasks: [{ orderId: 'old-order', executiveId: A, status: 'pending' }, { orderId: 'managed-order', executiveId: B, status: 'pending', scheduleMode: delivery.MODE }] });
  const candidates = await delivery.getDeliveryCandidates({ dueDateKey: due, dailyLimit: 1 });
  assert.deepEqual(candidates.map(x => x.executiveId), [B]);
  for (const dateKey of delivery.availableDeliveryDates(due, now)) db.days.push({ executiveId: B, dateKey, booked: 0, onDuty: false });
  assert.equal(await delivery.assignDeliveryOrder({ order: db.order }), null);
  assert.equal(db.order.status, 'pending');
});

test('schedule, reschedule and idempotent retry reserve exactly one day; start blocks cancellation', async t => {
  const db = mockDb(t, { executives: [{ _id: A }] });
  const { task } = await delivery.assignDeliveryOrder({ order: db.order });
  await assert.rejects(delivery.updateDeliveryStatus({ taskId: task._id, executiveId: A, status: 'in-progress' }), /Schedule delivery/);
  await assert.rejects(delivery.scheduleDelivery({ taskId: task._id, executiveId: B, dateKey: today, tentativeTime: '10:00' }), /your pending delivery/);
  await delivery.scheduleDelivery({ taskId: task._id, executiveId: A, dateKey: tomorrow, tentativeTime: '11:00' });
  assert.equal(db.days.find(day => day.dateKey === tomorrow).booked, 1);
  assert.equal((await delivery.scheduleDelivery({ taskId: task._id, executiveId: A, dateKey: tomorrow, tentativeTime: '11:00' })).unchanged, true);
  assert.equal(db.days.find(day => day.dateKey === tomorrow).booked, 1);
  await delivery.scheduleDelivery({ taskId: task._id, executiveId: A, dateKey: today, tentativeTime: '12:00' });
  assert.equal(db.days.find(day => day.dateKey === tomorrow).booked, 0);
  assert.equal(db.days.find(day => day.dateKey === today).booked, 1);
  await assert.rejects(delivery.updateDeliveryStatus({ taskId: task._id, executiveId: A, status: 'completed' }), /Start delivery/);
  await delivery.updateDeliveryStatus({ taskId: task._id, executiveId: A, status: 'in-progress' });
  assert.equal(task.reservationState, 'consumed');
  await assert.rejects(delivery.cancelManagedPurchase({ orderId: O, customerId: C }), /before delivery starts/);
  await delivery.updateDeliveryStatus({ taskId: task._id, executiveId: A, status: 'completed' });
  assert.equal(db.order.status, 'delivered');
  assert.equal(db.days.find(day => day.dateKey === today).booked, 1);
  assert.equal(db.phoneReleased, false);
});

test('capacity and duty conflicts do not reserve; cancellation releases held capacity and inventory together', async t => {
  const db = mockDb(t, { executives: [{ _id: A }], days: [{ executiveId: A, dateKey: today, onDuty: false, booked: 0 }, { executiveId: A, dateKey: tomorrow, onDuty: true, booked: 1 }] });
  const { task } = await delivery.assignDeliveryOrder({ order: db.order });
  for (const dateKey of [today, tomorrow]) await assert.rejects(delivery.scheduleDelivery({ taskId: task._id, executiveId: A, dateKey, tentativeTime: '11:00' }), /off duty or at capacity/);
  assert.equal(task.serviceDateKey, undefined);
  const future = addDays(today, 2);
  await delivery.scheduleDelivery({ taskId: task._id, executiveId: A, dateKey: future, tentativeTime: '11:00' });
  await delivery.cancelManagedPurchase({ orderId: O, customerId: C });
  assert.equal(db.order.status, 'cancelled');
  assert.equal(task.status, 'cancelled');
  assert.equal(task.reservationState, 'released');
  assert.equal(db.days.find(day => day.dateKey === future).booked, 0);
  assert.equal(db.phoneReleased, true);
});
