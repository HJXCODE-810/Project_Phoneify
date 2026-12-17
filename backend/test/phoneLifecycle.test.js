const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { lifecycleSummary, validateLifecycleAction } = require('../src/services/phoneLifecycleService');

const completed = () => ({ _id: 'abcdefabcdefabcdefabcdef', isTradeIn: true, status: 'completed', tradeInDetails: { model: 'iPhone 13', priceApproval: { finalApprovedPrice: 12000 } } });

test('timeline preserves missing historical timestamps and omits sensitive trade-in details', () => {
  const order = completed();
  order.tradeInDetails.declaredImeiNumber = 'PRIVATE';
  order.tradeInDetails.idDocument = { idUrl: 'PRIVATE' };
  const result = lifecycleSummary(order);
  assert.equal(result.timeline.find((entry) => entry.key === 'approved').at, null);
  assert.equal(result.nextStage, 'refurbishing');
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  assert.equal(JSON.stringify(result).includes('12000'), false);
});

test('operational recording is blocked until a trade-in completes, including cancellations and purchases', () => {
  for (const status of ['pending', 'assigned', 'picked-up', 'in-verification', 'awaiting-customer-approval', 'awaiting-final-approval', 'cancelled', 'cancelled-by-customer']) {
    const order = { ...completed(), status };
    assert.equal(validateLifecycleAction(order, { stage: 'refurbishing', expectedRevision: 0 }).status, 409);
    assert.equal(lifecycleSummary(order).nextStage, null);
  }
  assert.equal(validateLifecycleAction({ ...completed(), isTradeIn: false }, { stage: 'refurbishing', expectedRevision: 0 }).status, 409);
});

test('refurbishment and QC must be sequential; payout demo is independent and cannot be recorded twice', () => {
  const order = completed();
  assert.equal(validateLifecycleAction(order, { stage: 'qc-passed', expectedRevision: 0 }).status, 409);
  order.lifecycleEvents = [{ stage: 'payout-demo' }];
  assert.equal(validateLifecycleAction(order, { stage: 'payout-demo', expectedRevision: 1 }).status, 409);
  for (const stage of ['refurbishing', 'refurbished', 'qc-passed']) {
    assert.equal(validateLifecycleAction(order, { stage, expectedRevision: order.lifecycleEvents.length }), null);
    order.lifecycleEvents.push({ stage });
  }
  assert.equal(lifecycleSummary(order).nextStage, null);
  assert.equal(validateLifecycleAction(order, { stage: 'refurbishing', expectedRevision: 4 }).status, 409);
  assert.equal(order.status, 'completed');
  assert.equal(order.tradeInDetails.priceApproval.finalApprovedPrice, 12000);
});

test('stale revisions and malformed inputs cannot overwrite lifecycle history', () => {
  const order = { ...completed(), lifecycleEvents: [{ stage: 'refurbishing' }] };
  assert.equal(validateLifecycleAction(order, { stage: 'refurbished', expectedRevision: 0 }).status, 409);
  for (const body of [null, {}, { stage: 'qc-passed', expectedRevision: '1' }, { stage: { $ne: '' }, expectedRevision: 1 }]) {
    assert.equal(validateLifecycleAction(order, body).status, 400);
  }
});

function controllerWith(Order) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/controllers/phoneLifecycleController.js'), 'utf8'), {
    module, exports: module.exports, Date,
    require: (name) => name === '../models/Order' ? Order
      : name === '../models/Phone' ? { find: () => ({ select() { return this; }, lean: async () => [] }) }
        : { lifecycleSummary, validateLifecycleAction },
  });
  return module.exports;
}
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } }; }

test('record endpoint derives admin/time on server and only appends a checkpoint; stale concurrent saves return 409', async () => {
  const order = completed();
  let saves = 0;
  order.save = async () => { saves += 1; };
  const { recordPhoneLifecycle } = controllerWith({ findById: () => ({ select: async () => order }) });
  const req = { params: { orderId: order._id }, user: { id: 'admin-1' }, body: { stage: 'refurbishing', expectedRevision: 0, status: 'delivered', recordedBy: 'attacker', recordedAt: 'yesterday' } };
  const res = response();
  await recordPhoneLifecycle(req, res, (error) => { throw error; });
  assert.equal(saves, 1);
  assert.equal(order.lifecycleEvents[0].recordedBy, 'admin-1');
  assert.ok(order.lifecycleEvents[0].recordedAt instanceof Date);
  assert.equal(order.status, 'completed');
  assert.equal(order.tradeInDetails.priceApproval.finalApprovedPrice, 12000);
  order.save = async () => { throw Object.assign(new Error('conflict'), { name: 'VersionError' }); };
  const conflict = response();
  await recordPhoneLifecycle({ ...req, body: { stage: 'refurbished', expectedRevision: 1 } }, conflict, (error) => { throw error; });
  assert.equal(conflict.statusCode, 409);
});

test('invalid IDs do not query persistence; missing orders return 404', async () => {
  const { recordPhoneLifecycle } = controllerWith({ findById: () => ({ select: async () => null }) });
  const invalid = response();
  await recordPhoneLifecycle({ params: { orderId: { $ne: '' } } }, invalid, (error) => { throw error; });
  assert.equal(invalid.statusCode, 400);
  const missing = response();
  await recordPhoneLifecycle({ params: { orderId: completed()._id } }, missing, (error) => { throw error; });
  assert.equal(missing.statusCode, 404);
});

test('lifecycle routes are registered behind the existing admin authentication guard', () => {
  const routes = [];
  const authenticate = () => {};
  const authorizeAdmin = () => {};
  const router = new Proxy({}, { get: (_, method) => (...args) => { routes.push({ method, args }); } });
  const placeholders = new Proxy({}, { get: () => () => {} });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/routes/adminRoutes.js'), 'utf8'), {
    module: { exports: {} },
    require(name) {
      if (name === 'express') return { Router: () => router };
      if (name.includes('authMiddleware')) return { authenticate, authorize: (role) => { assert.equal(role, 'admin'); return authorizeAdmin; } };
      return placeholders;
    },
  });
  const guard = routes.findIndex((route) => route.method === 'use' && route.args[0] === authenticate && route.args[1] === authorizeAdmin);
  const lifecycleRoutes = routes.filter((route) => typeof route.args[0] === 'string' && route.args[0].startsWith('/phone-lifecycles'));
  assert.equal(lifecycleRoutes.length, 2);
  for (const route of lifecycleRoutes) assert.ok(routes.indexOf(route) > guard && guard >= 0);
});

test('list endpoint paginates and returns only the lifecycle summary, without customer or device identity data', async () => {
  let skip;
  let limit;
  const entries = Array.from({ length: 26 }, () => ({ ...completed(), customerId: 'PRIVATE', tradeInDetails: { model: 'iPhone 13', declaredImeiNumber: 'PRIVATE' } }));
  const query = { select() { return this; }, sort() { return this; }, skip(value) { skip = value; return this; }, limit(value) { limit = value; return this; }, lean: async () => entries };
  const { listPhoneLifecycles } = controllerWith({ find: (filter) => { assert.equal(filter.isTradeIn, true); return query; } });
  const res = response();
  await listPhoneLifecycles({ query: { page: '2' } }, res, (error) => { throw error; });
  assert.equal(skip, 25);
  assert.equal(limit, 26);
  assert.equal(res.body.lifecycles.length, 25);
  assert.equal(res.body.hasMore, true);
  assert.equal(JSON.stringify(res.body).includes('PRIVATE'), false);
});

test('legacy orders need no lifecycle migration and ordinary order queries exclude operational history', () => {
  const Order = require('../src/models/Order');
  assert.equal(Order.schema.path('lifecycleEvents').options.select, false);
  const order = new Order({ customerId: 'abcdefabcdefabcdefabcdef' });
  assert.equal(order.lifecycleEvents, undefined);
  assert.equal(Order.schema.options.optimisticConcurrency, true);
});
