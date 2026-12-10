const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getTaskStatusForOrder, reconcileTaskForOrder, reconcileTasksForOrder } = require('../src/services/executiveTaskLifecycle');

test('inspection and later trade-in stages close an open pickup task, while unrelated tasks remain open', async () => {
  const pickup = { status: 'in-progress', taskType: 'pickup', save: async () => {} };
  const delivery = { status: 'in-progress', taskType: 'delivery', save: async () => {} };
  const order = { isTradeIn: true, status: 'in-verification' };

  assert.equal(getTaskStatusForOrder(pickup, order), 'completed');
  assert.equal(await reconcileTaskForOrder(pickup, order), true);
  assert.equal(pickup.status, 'completed');
  assert.equal(getTaskStatusForOrder(delivery, order), 'in-progress');
  assert.equal(await reconcileTaskForOrder(delivery, order), false);
  assert.equal(delivery.status, 'in-progress');
});

test('closed order reconciliation completes all open tasks and cancellation marks them cancelled', async () => {
  const calls = [];
  const taskModel = { updateMany: async (...args) => { calls.push(args); return { modifiedCount: 2 }; } };
  const order = { _id: 'order-1', isTradeIn: true, status: 'completed' };

  await reconcileTasksForOrder(order, taskModel);
  assert.deepEqual(calls.at(-1), [
    { orderId: 'order-1', status: { $in: ['pending', 'in-progress'] } },
    { $set: { status: 'completed' } },
  ]);

  order.status = 'cancelled-by-customer';
  await reconcileTasksForOrder(order, taskModel);
  assert.deepEqual(calls.at(-1), [
    { orderId: 'order-1', status: { $in: ['pending', 'in-progress'] } },
    { $set: { status: 'cancelled' } },
  ]);
});

test('inspection reconciliation targets pickup tasks only and leaves an assigned order unchanged', async () => {
  const calls = [];
  const taskModel = { updateMany: async (...args) => { calls.push(args); return { modifiedCount: 1 }; } };
  const order = { _id: 'order-2', isTradeIn: true, status: 'in-verification' };

  await reconcileTasksForOrder(order, taskModel);
  assert.deepEqual(calls[0], [
    { orderId: 'order-2', status: { $in: ['pending', 'in-progress'] }, taskType: 'pickup' },
    { $set: { status: 'completed' } },
  ]);

  order.status = 'assigned';
  assert.equal(await reconcileTasksForOrder(order, taskModel), null);
  assert.equal(calls.length, 1);
});

test('a stale open task is repaired from the linked order status on read', async () => {
  let saves = 0;
  const task = { status: 'in-progress', taskType: 'pickup', save: async () => { saves += 1; } };
  const order = { isTradeIn: true, status: 'completed' };

  assert.equal(await reconcileTaskForOrder(task, order), true);
  assert.equal(task.status, 'completed');
  assert.equal(saves, 1);
  assert.equal(await reconcileTaskForOrder(task, order), false);
  assert.equal(saves, 1);
});
