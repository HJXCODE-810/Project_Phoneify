const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const fs = require('node:fs');
const path = require('node:path');
const { after, afterEach, beforeEach, test } = require('node:test');

// Route imports construct PrismaClient even though this suite mocks persistence.
// Keep Prisma validation pointed at a local-only test URL so no real database is needed.
process.env.DATABASE_URL = 'postgresql://phoneify:phoneify@127.0.0.1:5432/phoneify_test';

const originalEnvironment = {
  JWT_SECRET: process.env.JWT_SECRET,
  ADMIN_NOTIFICATION_EMAIL: process.env.ADMIN_NOTIFICATION_EMAIL,
};
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.ADMIN_NOTIFICATION_EMAIL = '';

const Phone = require('../src/models/Phone');
const User = require('../src/models/User');
const Order = require('../src/models/Order');
const Task = require('../src/models/Task');
const ExecutiveScheduleDay = require('../src/models/ExecutiveScheduleDay');
const PickupScheduleSettings = require('../src/models/PickupScheduleSettings');
const BuyStockAlert = require('../src/models/BuyStockAlert');
const phoneRoutes = require('../src/routes/phoneRoutes');
const orderRoutes = require('../src/routes/orderRoutes');
const phoneAdminController = require('../src/controllers/phoneAdminController');
const orderController = require('../src/controllers/orderController');
const adminController = require('../src/controllers/adminController');
const executiveController = require('../src/controllers/executiveController');
const { generateAccessToken } = require('../src/services/tokenService');
const { buildBuyCatalog } = require('../src/services/buyCatalogService');
const { buildSellCatalogSnapshot } = require('../src/services/sellCatalogSnapshot');
const { getAvailablePickupDates } = require('../src/utils/slotUtils');
const delivery = require('../src/services/deliverySchedulingService');
const { explainValuation } = require('../src/services/ariaValuationService');

const originalMethods = new Map([
  [Phone, { find: Phone.find, findById: Phone.findById, create: Phone.create, findOneAndUpdate: Phone.findOneAndUpdate, updateOne: Phone.updateOne, updateMany: Phone.updateMany }],
  [User, { findById: User.findById, find: User.find }],
  [Order, { create: Order.create, find: Order.find, findById: Order.findById, findOne: Order.findOne, exists: Order.exists, bulkWrite: Order.bulkWrite }],
  [Task, { find: Task.find, findOne: Task.findOne, exists: Task.exists, create: Task.create, updateMany: Task.updateMany }],
  [BuyStockAlert, { findOne: BuyStockAlert.findOne, findOneAndUpdate: BuyStockAlert.findOneAndUpdate, create: BuyStockAlert.create, updateOne: BuyStockAlert.updateOne }],
]);
let taskReconciliationCalls = [];

beforeEach(() => {
  taskReconciliationCalls = [];
  stub(Phone, 'find', () => ({ select() { return this; }, lean: async () => [] }));
  stub(BuyStockAlert, 'updateOne', async () => ({ acknowledged: true }));
  stub(Task, 'updateMany', async (...args) => {
    taskReconciliationCalls.push(args);
    return { modifiedCount: 1 };
  });
  stub(Task, 'exists', async () => null);
});

afterEach(() => {
  for (const [model, methods] of originalMethods) Object.assign(model, methods);
});

after(() => {
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function stub(target, key, implementation) {
  target[key] = implementation;
}

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function invokeController(handler, req) {
  const res = createResponse();
  return new Promise((resolve, reject) => {
    res.json = (body) => {
      res.body = body;
      resolve(res);
      return res;
    };

    handler(req, res, (error) => error ? reject(error) : resolve(res));
  });
}

test('adding an executive accepts only 10-digit phone numbers', async (t) => {
  const findUser = t.mock.method(User, 'findOne', async () => ({ role: 'executive' }));
  for (const phoneNumber of [undefined, 9876543210, '', '987654321', '98765432101', '+919876543210', '98765a3210', '987654321 ']) {
    const response = await invokeController(adminController.addExecutive, { body: { phoneNumber, email: 'executive@example.com' } });
    assert.equal(response.statusCode, 400);
  }
  assert.equal(findUser.mock.callCount(), 0);
  for (const phoneNumber of ['0123456789', '1234567890', '5876543210', '9123456789']) {
    const response = await invokeController(adminController.addExecutive, { body: { phoneNumber, email: 'executive@example.com' } });
    assert.equal(response.statusCode, 201);
    assert.deepEqual(findUser.mock.calls.at(-1).arguments[0], { phoneNumber: { $eq: phoneNumber } });
  }
});

test('executive creation reports duplicate keys without exposing values', async (t) => {
  t.mock.method(User, 'findOne', async () => null);
  const createUser = t.mock.method(User, 'create', async () => {
    throw Object.assign(new Error('duplicate'), { code: 11000 });
  });
  for (const [keyPattern, expected] of [
    [{ email: 1 }, 'This email is already registered'],
    [{ phoneNumber: 1 }, 'This phone number is already registered'],
    [{ legacyField: 1 }, 'A unique database field conflicts with an existing account'],
  ]) {
    createUser.mock.mockImplementation(async () => {
      throw Object.assign(new Error('duplicate'), { code: 11000, keyPattern, keyValue: { private: 'secret' } });
    });
    const response = await invokeController(adminController.addExecutive, {
      body: { phoneNumber: '1234567890', email: 'executive@example.com' },
    });
    assert.equal(response.statusCode, 409);
    assert.deepEqual(response.body, { message: expected });
  }
});

function assertTaskReconciliation(orderId, status, taskType) {
  const [filter, update] = taskReconciliationCalls.at(-1) || [];
  assert.equal(String(filter?.orderId), String(orderId));
  assert.deepEqual(filter?.status, { $in: ['pending', 'in-progress'] });
  assert.equal(filter?.taskType, taskType);
  assert.deepEqual(update, { $set: { status } });
}

function customerToken() {
  return generateAccessToken({ userId: 'test-customer', role: 'customer' });
}

test('guest phone catalog includes listed out-of-stock devices and optional details', async () => {
  const catalogPhones = [
    {
      _id: 'listed-out-of-stock',
      model: 'iPhone 14',
      storage: '128GB',
      condition: 'Good',
      price: 35000,
      details: [{ label: 'Battery health', value: '86%' }],
      isListed: true,
      isAvailable: false,
    },
    { _id: 'legacy-available', model: 'iPhone 13', isAvailable: true, details: [{ label: 'Accessories', value: 'Charger', evidence: 'admin-checked', checkMethod: 'Visual check', checkedAt: new Date('2026-12-12'), checkedBy: 'PRIVATE-ADMIN' }] },
  ];

  stub(Phone, 'find', (filter) => {
    assert.deepEqual(filter, {
      $or: [
        { isListed: true },
        { isListed: { $exists: false }, isAvailable: true },
      ],
    });
    return {
      select(fields) {
        assert.match(fields, /details/);
        assert.match(fields, /isAvailable/);
        return { sort: async () => catalogPhones };
      },
    };
  });

  const route = phoneRoutes.stack.find((layer) => layer.route?.path === '/' && layer.route.methods.get);
  assert.ok(route, 'GET /api/phones route should exist');
  assert.equal(route.route.stack.length, 2, 'guest listing should only have public rate limiting and its controller');
  assert.equal(route.route.stack[0].handle, require('../src/middlewares/rateLimits').publicLimiter);
  const response = await invokeController(route.route.stack[1].handle, {});
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.phones.length, 2);
  assert.equal(response.body.phones[0].isAvailable, false);
  assert.deepEqual(response.body.phones[0].details, [{ label: 'Battery health', value: '86%' }]);
  assert.equal(response.body.products.length, 2);
  assert.equal(response.body.phones[1].details[0].evidence, 'admin-checked');
  assert.equal(JSON.stringify(response.body).includes('PRIVATE-ADMIN'), false);
  const iphone14 = response.body.products.find((product) => product.model === 'iPhone 14');
  assert.equal(iphone14.variants[0].storageLabel, '128 GB');
  assert.equal(iphone14.variants[0].availableUnits, 0);
});

test('anonymous users can browse, while order creation and ID status stay customer-authenticated', async () => {
  stub(User, 'findById', () => ({
    select: async () => ({ idVerification: { isUploaded: false } }),
  }));
  const purchaseRoute = orderRoutes.stack.find((layer) => layer.route?.path === '/' && layer.route.methods.post);
  const idStatusRoute = orderRoutes.stack.find((layer) => layer.route?.path === '/id-verification/status' && layer.route.methods.get);
  assert.ok(purchaseRoute, 'POST /api/orders route should exist');
  assert.ok(idStatusRoute, 'ID status route should exist');
  assert.equal(purchaseRoute.route.stack[0].handle, require('../src/middlewares/rateLimits').authenticatedIpLimiter);
  assert.equal(purchaseRoute.route.stack[1].name, 'authenticate');
  assert.equal(purchaseRoute.route.stack[3].handle, require('../src/middlewares/rateLimits').writeLimiter);
  assert.equal(purchaseRoute.route.stack.at(-1).name, 'createOrder');

  const app = require('express')();
  app.use('/api/orders', orderRoutes);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const anonymousResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/orders`, { method: 'POST' });
    assert.equal(anonymousResponse.status, 401);
    await anonymousResponse.text();
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }

  assert.equal(idStatusRoute.route.stack[0].handle, require('../src/middlewares/rateLimits').authenticatedIpLimiter);
  assert.equal(idStatusRoute.route.stack[1].name, 'authenticate');
  const roleGuard = idStatusRoute.route.stack[2].handle;
  const executiveResponse = createResponse();
  roleGuard({ user: { role: 'executive' } }, executiveResponse, () => assert.fail('executives cannot read customer ID status'));
  assert.equal(executiveResponse.statusCode, 403);

  let customerAuthorized = false;
  roleGuard({ user: { role: 'customer' } }, createResponse(), () => { customerAuthorized = true; });
  assert.equal(customerAuthorized, true);

  const customerStatus = await invokeController(orderController.getIdVerificationStatus, { user: { id: 'test-customer' } });
  assert.equal(customerStatus.statusCode, 200);
  assert.deepEqual(customerStatus.body.idVerification, { isUploaded: false });
});

test('only one concurrent buyer reserves a listed phone', async (t) => {
  const autoAssign = t.mock.method(delivery, 'assignDeliveryOrder', async () => null);
  let available = true;
  let ordersCreated = 0;
  let savedOrderData;
  const phoneId = '507f1f77bcf86cd799439011';
  const phone = { _id: 'phone-1', model: 'iPhone 14', storage: '128GB', condition: 'Good', price: 35000 };

  stub(User, 'findById', async () => ({ email: '' }));
  stub(Phone, 'findOneAndUpdate', async (filter, update, options) => {
    assert.deepEqual({ ...filter, _id: filter._id.toString() }, { _id: phoneId, isAvailable: true, isListed: { $ne: false } });
    assert.deepEqual(update, { $set: { isAvailable: false } });
    assert.deepEqual(options, { returnDocument: 'after' });
    if (!available) return null;
    available = false;
    return phone;
  });
  stub(Order, 'create', async (order) => {
    ordersCreated += 1;
    savedOrderData = order;
    return { _id: 'order-1', toObject: () => ({ _id: 'order-1', ...order }) };
  });

  const createRequest = () => ({
    user: { id: 'test-customer' },
    body: { phoneId, deliveryAddress: 'Test address' },
  });
  const responses = await Promise.all([
    invokeController(orderController.createOrder, createRequest()),
    invokeController(orderController.createOrder, createRequest()),
  ]);

  assert.deepEqual(responses.map((response) => response.statusCode).sort(), [201, 404]);
  assert.equal(ordersCreated, 1);
  assert.equal(savedOrderData.buyPriceAtOrder, 35000);
  assert.ok(savedOrderData.deliverySchedule.dueDateKey);
  assert.equal(autoAssign.mock.callCount(), 1);
  assert.equal(available, false);
});

test('failed order creation releases the phone reservation', async () => {
  let available = true;
  let released = false;
  const phoneId = '507f1f77bcf86cd799439012';
  const phone = { _id: 'phone-1', model: 'iPhone 14', storage: '128GB', condition: 'Good', price: 35000 };

  stub(User, 'findById', async () => ({ email: '' }));
  stub(Phone, 'findOneAndUpdate', async () => {
    available = false;
    return phone;
  });
  stub(Order, 'create', async () => { throw new Error('simulated order write failure'); });
  stub(Phone, 'updateOne', async (filter, update) => {
    assert.deepEqual(filter, { _id: 'phone-1', isAvailable: false });
    assert.deepEqual(update, { $set: { isAvailable: true } });
    available = true;
    released = true;
  });

  await assert.rejects(invokeController(orderController.createOrder, {
    user: { id: 'test-customer' },
    body: { phoneId, deliveryAddress: 'Test address' },
  }), /simulated order write failure/);

  assert.equal(released, true);
  assert.equal(available, true);
});

test('order creation rejects malformed phone IDs before querying MongoDB', async () => {
  let queryCount = 0;
  stub(User, 'findById', async () => ({ email: '' }));
  stub(Phone, 'findOneAndUpdate', async () => { queryCount += 1; return null; });

  const response = await invokeController(orderController.createOrder, {
    user: { id: 'test-customer' },
    body: { phoneId: { $ne: null }, deliveryAddress: 'Test address' },
  });

  assert.equal(response.statusCode, 400);
  assert.equal(queryCount, 0);
});

test('admin listing accepts optional custom details, accepts none, and rejects incomplete entries', async () => {
  const createdPhones = [];
  stub(Phone, 'create', async (phoneOrPhones) => {
    const records = Array.isArray(phoneOrPhones) ? phoneOrPhones : [phoneOrPhones];
    const created = records.map((phone) => {
      createdPhones.push(phone);
      return { _id: `phone-${createdPhones.length}`, ...phone };
    });
    return Array.isArray(phoneOrPhones) ? created : created[0];
  });

  const baseRequest = {
    headers: { 'content-type': 'application/json' },
    body: { model: 'iPhone 14', storage: '128GB', condition: 'Good', price: '35000' },
  };
  const withDetails = await invokeController(phoneAdminController.addPhone, {
    ...baseRequest,
    body: { ...baseRequest.body, details: [{ label: 'Battery health', value: '86%' }, { label: 'Age', value: '2 years' }] },
  });
  const withoutDetails = await invokeController(phoneAdminController.addPhone, baseRequest);
  const incompleteDetails = await invokeController(phoneAdminController.addPhone, {
    ...baseRequest,
    body: { ...baseRequest.body, details: [{ label: 'Battery health', value: '' }] },
  });

  assert.equal(withDetails.statusCode, 201);
  assert.deepEqual(withDetails.body.phone.details, [
    { label: 'Battery health', value: '86%' },
    { label: 'Age', value: '2 years' },
  ]);
  assert.deepEqual(withoutDetails.body.phone.details, []);
  assert.equal(incompleteDetails.statusCode, 400);
  assert.equal(createdPhones.length, 2);
});

test('admin batch stock creates one reservable unit per requested quantity with canonical storage', async () => {
  const createdPhones = [];
  stub(Phone, 'create', async (records) => records.map((phone, index) => {
    createdPhones.push(phone);
    return { _id: `batch-phone-${index + 1}`, ...phone };
  }));

  const response = await invokeController(phoneAdminController.addPhone, {
    headers: { 'content-type': 'application/json' },
    body: { model: 'iPhone 17', storage: '1024GB', condition: 'New', price: '78000', quantity: '3' },
  });

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.addedCount, 3);
  assert.equal(response.body.phones.length, 3);
  assert.ok(response.body.phones.every((phone) => phone.storage === '1 TB'));
  assert.ok(response.body.phones.every((phone) => phone.isAvailable && phone.isListed));
});

test('checked listing details receive server audit metadata while legacy detail input stays unchanged', async () => {
  stub(Phone, 'create', async (records) => records.map((phone) => ({ _id: 'checked-unit', ...phone })));
  const response = await invokeController(phoneAdminController.addPhone, {
    user: { id: 'admin-checker' }, headers: { 'content-type': 'application/json' },
    body: { model: 'iPhone 13', storage: '128GB', condition: 'Good', price: 25000, details: [{ label: 'Battery health', value: '86%', evidence: 'admin-checked', checkMethod: 'Read Settings', checkedAt: 'forged', checkedBy: 'forged' }] },
  });
  assert.equal(response.statusCode, 201);
  const detail = response.body.phone.details[0];
  assert.equal(detail.evidence, 'admin-checked');
  assert.equal(detail.checkedBy, 'admin-checker');
  assert.ok(detail.checkedAt instanceof Date);
});

test('restocking a storage variant inherits its single saved price', async () => {
  const existingUnit = { _id: 'existing-64gb', model: 'Apple iPhone 11', storage: '64 GB', price: 35000, isAvailable: false };
  const createdUnits = [];
  stub(Phone, 'find', () => ({ select() { return this; }, lean: async () => [existingUnit] }));
  stub(Phone, 'create', async (records) => records.map((record) => {
    const unit = { _id: `added-${createdUnits.length + 1}`, ...record };
    createdUnits.push(unit);
    return unit;
  }));

  const response = await invokeController(phoneAdminController.addPhone, {
    headers: { 'content-type': 'application/json' },
    body: { model: 'iPhone 11', storage: '64GB', condition: 'Good', price: '42000', quantity: '2' },
  });

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.appliedPrice, 35000);
  assert.ok(createdUnits.every((unit) => unit.price === 35000));
});

test('variant price setter updates every physical unit and snapshots historical order prices', async () => {
  const units = [
    { _id: 'unit-a', model: 'Apple iPhone 11', storage: '64 GB', price: 35000, isAvailable: false },
    { _id: 'unit-b', model: 'iPhone 11', storage: '64GB', price: 35000, isAvailable: true, isListed: false },
  ];
  let historicalWrites;
  let inventoryWrite;
  stub(Phone, 'find', (filter) => {
    assert.deepEqual(filter, { inventoryRemoved: { $ne: true } });
    return { select() { return this; }, lean: async () => units };
  });
  stub(Order, 'find', (filter) => {
    assert.deepEqual(filter.phoneId.$in, ['unit-a', 'unit-b']);
    assert.deepEqual(filter.buyPriceAtOrder, { $exists: false });
    return {
      populate() { return this; },
      select() { return this; },
      lean: async () => [{ _id: 'old-order', phoneId: { _id: 'unit-a', price: 35000 } }],
    };
  });
  stub(Order, 'bulkWrite', async (operations) => { historicalWrites = operations; });
  stub(Phone, 'updateMany', async (...args) => {
    inventoryWrite = args;
    return { matchedCount: 2, modifiedCount: 2 };
  });

  const response = await invokeController(phoneAdminController.setVariantPrice, {
    body: { model: 'iPhone 11 Apple', storage: '64GB', price: '39000' },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.unitCount, 2);
  assert.deepEqual(inventoryWrite[0]._id.$in, ['unit-a', 'unit-b']);
  assert.deepEqual(inventoryWrite[1], { $set: { price: 39000 } });
  assert.equal(historicalWrites[0].updateOne.update.$set.buyPriceAtOrder, 35000);
});

test('variant price setter rejects an empty price and per-unit price edits are blocked', async () => {
  let writes = 0;
  stub(Phone, 'findById', async () => ({ model: 'iPhone 11', storage: '64 GB', isAvailable: true }));
  stub(Phone, 'updateMany', async () => { writes += 1; });
  stub(Phone, 'findOneAndUpdate', async () => { writes += 1; });

  const emptyPrice = await invokeController(phoneAdminController.setVariantPrice, {
    body: { model: 'iPhone 11', storage: '64 GB', price: '' },
  });
  const unitPrice = await invokeController(phoneAdminController.updatePhone, {
    params: { phoneId: '507f1f77bcf86cd799439011' },
    body: { price: 39000 },
  });

  assert.equal(emptyPrice.statusCode, 400);
  assert.equal(unitPrice.statusCode, 400);
  assert.equal(writes, 0);
});

test('restocking an unavailable variant creates new units without reactivating unavailable units', async () => {
  const unavailableUnit = {
    _id: 'sold-512-unit',
    model: 'iPhone 17',
    storage: '512 GB',
    isListed: true,
    isAvailable: false,
  };
  const addedUnits = [];
  stub(Phone, 'create', async (records) => records.map((phone, index) => {
    const created = { _id: `restock-unit-${index + 1}`, ...phone };
    addedUnits.push(created);
    return created;
  }));

  const response = await invokeController(phoneAdminController.addPhone, {
    headers: { 'content-type': 'application/json' },
    body: { model: 'iPhone 17', storage: '512 GB', condition: 'New', price: '78000', quantity: '2' },
  });

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.addedCount, 2);
  assert.equal(unavailableUnit.isAvailable, false);
  assert.ok(addedUnits.every((phone) => phone.isAvailable && phone.isListed));
  assert.ok(addedUnits.every((phone) => phone._id !== unavailableUnit._id));
  const [product] = buildBuyCatalog([unavailableUnit, ...addedUnits], { includeHidden: true });
  assert.equal(product.totalUnits, 3);
  assert.equal(product.availableUnits, 2);
  assert.equal(product.variants[0].totalUnits, 3);
  assert.equal(product.variants[0].availableUnits, 2);

  const [sellDevice] = buildSellCatalogSnapshot(
    [{ _id: 'sell-iphone-17', model: 'iphone-17', variants: [{ storageLabel: '512 GB' }] }],
    [unavailableUnit, ...addedUnits],
    []
  );
  assert.equal(sellDevice.inventory.procuredUnits, 3);
  assert.equal(sellDevice.inventory.availableUnits, 2);
  assert.deepEqual(sellDevice.variants[0].inventory, { totalUnits: 3, availableUnits: 2 });
});

test('admin can change the storage variant of an available physical unit', async () => {
  const phone = {
    isAvailable: true,
    storage: '512 GB',
    model: 'iPhone 17',
    price: 78000,
    save: async () => {},
  };
  stub(Phone, 'findById', async () => phone);
  stub(Phone, 'findOneAndUpdate', async (filter, update) => ({ ...phone, ...update.$set }));

  const response = await invokeController(phoneAdminController.updatePhone, {
    params: { phoneId: '507f1f77bcf86cd799439011' },
    body: { storage: '1TB' },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.phone.storage, '1 TB');
});

test('admin cannot edit or mark an unavailable physical unit back in stock', async () => {
  const unavailableUnit = {
    isAvailable: false,
    save: async () => assert.fail('An unavailable unit must not be saved as available'),
  };
  stub(Phone, 'findById', async () => unavailableUnit);

  const editResponse = await invokeController(phoneAdminController.updatePhone, {
    params: { phoneId: '507f1f77bcf86cd799439012' },
    body: { storage: '1 TB' },
  });
  const restockResponse = await invokeController(phoneAdminController.updatePhone, {
    params: { phoneId: '507f1f77bcf86cd799439012' },
    body: { isAvailable: true },
  });

  assert.equal(editResponse.statusCode, 409);
  assert.equal(restockResponse.statusCode, 400);
  assert.equal(unavailableUnit.isAvailable, false);
});

test('admin batch stock rejects fractional, zero, and excessive quantities', async () => {
  let createCount = 0;
  stub(Phone, 'create', async () => { createCount += 1; return []; });
  const invoke = (quantity) => invokeController(phoneAdminController.addPhone, {
    headers: { 'content-type': 'application/json' },
    body: { model: 'iPhone 17', storage: '512 GB', condition: 'Good', price: '50000', quantity: String(quantity) },
  });

  const responses = await Promise.all([invoke(1.5), invoke(0), invoke(501)]);
  assert.ok(responses.every((response) => response.statusCode === 400));
  assert.equal(createCount, 0);
});

test('stock request keys reject objects and oversized uncontrolled strings before writes', async () => {
  stub(Phone, 'create', async () => assert.fail('Invalid request keys must not create stock'));
  for (const requestKey of [{ $ne: null }, '-'.repeat(100000)]) {
    const response = await invokeController(phoneAdminController.addPhone, {
      headers: { 'content-type': 'application/json' },
      body: { model: 'iPhone 17', storage: '512 GB', condition: 'New', price: 78000, requestKey },
    });
    assert.equal(response.statusCode, 400);
  }
});

test('customers cannot accept or counter unreleased or inconsistent offers', async () => {
  const orderId = '000000000000000000000002';
  const user = { id: '000000000000000000000001' };
  const expectedOffer = { offerCount: 1, amount: 7800, offeredBy: 'admin' };
  const makeOrder = () => ({
    _id: orderId, status: 'awaiting-customer-approval',
    tradeInDetails: {
      verification: { verifiedAt: new Date(), revisedPrice: 8000 },
      priceApproval: { approvalStatus: 'offer-sent' },
      negotiation: { isActive: true, status: 'admin-countered',
        history: [{ offeredBy: 'admin', amount: 7800, response: 'pending' }] },
    },
    async save() { assert.fail('An invalid offer must not be saved'); },
  });
  const changes = [
    (order) => { order.tradeInDetails.priceApproval.approvalStatus = 'pending'; },
    (order) => { order.tradeInDetails.priceApproval.approvalStatus = 'customer-agreed'; },
    (order) => { order.tradeInDetails.negotiation.status = 'admin-reviewing'; },
    (order) => { order.tradeInDetails.negotiation.history[0].response = 'accepted'; },
    (order) => { delete order.tradeInDetails.verification; },
    (order) => { order.tradeInDetails.cancellationRequest = { status: 'requested' }; },
  ];
  for (const change of changes) {
    for (const handler of [orderController.proposeNegotiation, orderController.acceptCounterOffer]) {
      const order = makeOrder();
      change(order);
      const before = JSON.stringify(order);
      stub(Order, 'findOne', async () => order);
      const result = await invokeController(handler, { user, body: { orderId, proposedAmount: 7700, expectedOffer } });
      assert.equal(result.statusCode, 409);
      assert.equal(JSON.stringify(order), before);
    }
  }
});

test('sell negotiation waits for final admin approval after customer accepts', async () => {
  const customerId = '000000000000000000000001';
  const proposalId = '000000000000000000000002';
  const counterId = '000000000000000000000003';
  const proposalOrder = {
    _id: proposalId,
    status: 'awaiting-customer-approval',
    tradeInDetails: {
      model: 'iPhone 12',
      storage: '128GB',
      verification: { verifiedAt: new Date(), revisedPrice: 35000, customerResponse: 'pending' },
      priceApproval: { approvalStatus: 'offer-sent' },
      negotiation: {
        isActive: true,
        status: 'admin-countered',
        history: [{ offeredBy: 'admin', amount: 35000, response: 'pending' }],
      },
    },
    async save() {},
  };
  stub(Order, 'findOne', async () => proposalOrder);

  const proposal = await invokeController(orderController.proposeNegotiation, {
    user: { id: customerId },
    body: { orderId: proposalId, proposedAmount: 33000, notes: 'Please review my offer', expectedOffer: { offerCount: 1, amount: 35000, offeredBy: 'admin' } },
  });
  assert.equal(proposal.statusCode, 200);
  assert.equal(proposalOrder.tradeInDetails.negotiation.status, 'admin-reviewing');
  assert.equal(proposalOrder.tradeInDetails.negotiation.history[1].amount, 33000);
  assert.equal(proposalOrder.tradeInDetails.verification.customerResponse, 'negotiating');

  const counterOrder = {
    _id: counterId,
    status: 'awaiting-customer-approval',
    tradeInDetails: {
      model: 'iPhone 12',
      storage: '128GB',
      customerName: 'Test Customer',
      contactEmail: '',
      verification: { verifiedAt: new Date(), revisedPrice: 34000, customerResponse: 'negotiating' },
      priceApproval: { approvalStatus: 'offer-sent' },
      negotiation: {
        isActive: true,
        status: 'admin-countered',
        history: [{ offeredBy: 'admin', amount: 33500, response: 'pending' }],
      },
    },
    async save() {},
  };
  stub(Order, 'findOne', async () => counterOrder);

  const acceptance = await invokeController(orderController.acceptCounterOffer, {
    user: { id: customerId },
    body: { orderId: counterId, expectedOffer: { offerCount: 1, amount: 33500, offeredBy: 'admin' } },
  });
  assert.equal(acceptance.statusCode, 200);
  assert.equal(acceptance.body.finalAmount, 33500);
  assert.match(acceptance.body.message, /final admin approval/i);
  assert.equal(counterOrder.tradeInDetails.negotiation.status, 'agreed');
  assert.equal(counterOrder.tradeInDetails.negotiation.isActive, false);
  assert.equal(counterOrder.tradeInDetails.priceApproval.approvalStatus, 'customer-agreed');
  assert.equal(counterOrder.tradeInDetails.verification.revisedPrice, 34000);
  assert.equal(counterOrder.status, 'awaiting-final-approval');
});

test('completed trade-in retains the inspected deduction after a negotiated agreement', async () => {
  const order = {
    _id: '000000000000000000000016', isTradeIn: true, status: 'assigned', executiveId: 'test-executive',
    customerId: { name: 'Synthetic Customer', email: '' },
    tradeInDetails: {
      model: 'iPhone 12', basePrice: 10000, calculatedPrice: 10000, declaredImeiNumber: '111111111111111',
      rawAnswers: { screen: 'good' },
      conditionRuleSnapshot: [{ key: 'screen', title: 'Screen', options: [
        { key: 'good', label: 'Good', penaltyType: 'flat', penaltyValue: 0 },
        { key: 'cracked', label: 'Cracked', penaltyType: 'percent', penaltyValue: 20 },
      ] }],
      priceApproval: { beforeVisitPrice: 10000, approvalStatus: 'pending' },
      negotiation: { isActive: false, status: 'none', history: [] },
    },
    async save() {},
  };
  stub(Order, 'findById', () => ({
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); },
  }));

  stub(Order, 'findOne', () => ({ populate: async () => order }));
  stub(User, 'find', async () => []);
  const inspection = await invokeController(executiveController.submitVerification, {
    user: { id: 'test-executive' },
    body: { orderId: order._id, imeiNumber: order.tradeInDetails.declaredImeiNumber, actualAnswers: { screen: 'cracked' }, actualConditionNotes: 'Synthetic cracked screen inspection' },
  });
  assert.equal(inspection.statusCode, 200);
  assert.equal(order.tradeInDetails.verification.revisedPrice, 8000);
  assert.equal(order.status, 'in-verification');
  assert.equal(explainValuation(order.tradeInDetails).inspected, null);
  assert.equal(explainValuation(order.tradeInDetails, { admin: true }).inspected, 8000);

  const offer = await invokeController(adminController.approveFinalPrice, {
    user: { id: 'test-admin' },
    body: { orderId: order._id, approved: true, finalApprovedPrice: 7800 },
  });
  assert.equal(offer.statusCode, 200);
  assert.equal(order.tradeInDetails.verification.revisedPrice, 8000);
  stub(Order, 'findOne', async () => order);
  const memberCounter = await invokeController(orderController.proposeNegotiation, {
    user: { id: '000000000000000000000001' },
    body: { orderId: order._id, proposedAmount: 7700, expectedOffer: { offerCount: 1, amount: 7800, offeredBy: 'admin' } },
  });
  assert.equal(memberCounter.statusCode, 200);
  assert.equal(memberCounter.body.order.valuation.inspected, 8000);
  assert.equal(memberCounter.body.order.valuation.currentOffer, 7700);

  const agreement = await invokeController(adminController.respondToNegotiation, {
    user: { id: 'test-admin' },
    body: { orderId: order._id, action: 'accept', expectedOffer: { offerCount: 2, amount: 7700, offeredBy: 'customer' } },
  });
  assert.equal(agreement.statusCode, 200);
  assert.equal(order.tradeInDetails.verification.revisedPrice, 8000);

  const approval = await invokeController(adminController.finalizeTradeInDeal, {
    user: { id: 'test-admin' }, body: { orderId: order._id },
  });
  assert.equal(approval.statusCode, 200);
  const valuation = explainValuation(order.tradeInDetails);
  assert.equal(valuation.initial, 10000);
  assert.equal(valuation.inspected, 8000);
  assert.equal(valuation.offered, 7800);
  assert.equal(valuation.agreed, 7700);
  assert.equal(valuation.approved, 7700);
  assert.equal(valuation.initialAdminOffer, 7800);
  const { presentOrder } = require('../src/services/orderPresentation');
  assert.equal(presentOrder(order).valuation.inspected, 8000);
  assert.equal(presentOrder(order, { admin: true }).valuation.approved, 7700);
  assert.deepEqual(valuation.changes, [{ question: 'Screen', before: ['Good'], after: ['Cracked'], deductionChange: 2000 }]);
});

test('trade-in final approval and inspection reject invalid IDs before querying orders', async () => {
  let queryCount = 0;
  const rejectQuery = () => { queryCount += 1; assert.fail('Invalid IDs must not reach MongoDB'); };
  stub(Order, 'findById', rejectQuery);
  stub(Order, 'findOne', rejectQuery);
  const invalidIds = [
    undefined, null, '', false, 123, { $ne: null }, { $gt: '' },
    { $regex: '.*' }, { _id: { $ne: null } }, [], ['000000000000000000000011'],
    'not-an-object-id', 'g'.repeat(24), 'a'.repeat(23), 'a'.repeat(25),
    'a'.repeat(100000), 'a'.repeat(23) + '\n',
  ];
  for (const orderId of invalidIds) {
    const adminResponse = await invokeController(adminController.finalizeTradeInDeal, {
      user: { id: 'test-admin' }, body: { orderId },
    });
    assert.equal(adminResponse.statusCode, 400);
    const executiveResponse = await invokeController(executiveController.submitVerification, {
      user: { id: 'test-executive' },
      body: { orderId, imeiNumber: '111111111111111', actualAnswers: {} },
    });
    assert.equal(executiveResponse.statusCode, 400);
  }
  assert.equal(queryCount, 0);
});

test('validated trade-in IDs are queried as ObjectIds and preserve executive assignment scoping', async () => {
  const orderId = 'ABCDEF000000000000000011';
  stub(Order, 'findById', (id) => {
    assert.ok(id instanceof mongoose.Types.ObjectId);
    assert.equal(id.toHexString(), orderId.toLowerCase());
    return { populate() { return this; }, then(resolve, reject) { return Promise.resolve(null).then(resolve, reject); } };
  });
  const adminResponse = await invokeController(adminController.finalizeTradeInDeal, {
    user: { id: 'test-admin' }, body: { orderId },
  });
  assert.equal(adminResponse.statusCode, 404);

  stub(Order, 'findOne', (filter) => {
    assert.ok(filter._id instanceof mongoose.Types.ObjectId);
    assert.equal(filter._id.toHexString(), orderId.toLowerCase());
    assert.equal(filter.executiveId, 'assigned-executive');
    assert.equal(filter.isTradeIn, true);
    assert.deepEqual(filter.status, { $in: ['assigned', 'picked-up', 'in-verification'] });
    return { populate: async () => null };
  });
  const executiveResponse = await invokeController(executiveController.submitVerification, {
    user: { id: 'assigned-executive' }, body: { orderId, imeiNumber: '111111111111111' },
  });
  assert.equal(executiveResponse.statusCode, 404);
});

test('executive trade-in order feed includes terminal orders for status-based Kanban columns', async () => {
  const orders = [{ _id: 'done', status: 'completed' }, { _id: 'closed', status: 'cancelled-by-customer' }];
  const expectedStatuses = ['pending', 'assigned', 'picked-up', 'in-verification', 'awaiting-customer-approval', 'awaiting-final-approval', 'completed', 'delivered', 'cancelled', 'cancelled-by-customer'];
  stub(Order, 'find', (filter) => {
    assert.equal(filter.executiveId, 'test-executive');
    assert.equal(filter.isTradeIn, true);
    assert.deepEqual(filter.status.$in, expectedStatuses);
    return {
      populate() { return this; },
      sort: async (sort) => { assert.deepEqual(sort, { createdAt: -1 }); return orders; },
    };
  });

  const response = await invokeController(executiveController.getVerificationOrders, { user: { id: 'test-executive' } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.orders.map((order) => order.status), ['completed', 'cancelled-by-customer']);
});

test('executive task list repairs a stale open task using its populated order status', async () => {
  let saves = 0;
  const task = {
    status: 'in-progress', taskType: 'pickup',
    orderId: { _id: 'order-closed', isTradeIn: true, status: 'completed' },
    async save() { saves += 1; },
  };
  stub(Task, 'find', (filter) => {
    assert.deepEqual(filter, { executiveId: 'test-executive' });
    return { populate() { return this; }, sort: async () => [task] };
  });

  const response = await invokeController(executiveController.getTasks, { user: { id: 'test-executive' } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.tasks[0].status, 'completed');
  assert.equal(saves, 1);
});

test('purchase reassignment leaves one open delivery task and retains cancelled task history', async () => {
  const orderId = '000000000000000000000021';
  const previousExecutive = '000000000000000000000022';
  const nextExecutive = '000000000000000000000023';
  const order = {
    _id: orderId, isTradeIn: false, status: 'assigned', executiveId: previousExecutive,
    customerId: { email: '' }, increment() {}, async save(options) { assert.equal(options.session, session); },
  };
  const tasks = [
    { orderId, executiveId: previousExecutive, taskType: 'delivery', status: 'pending', async save() {} },
    { orderId, executiveId: previousExecutive, taskType: 'pickup', status: 'pending', async save() {} },
  ];
  const session = { async withTransaction(work) { await work(); }, async endSession() {} };
  const originalStartSession = mongoose.startSession;
  const originalSettings = PickupScheduleSettings.findById;
  const originalDays = ExecutiveScheduleDay.find;
  const originalReserve = ExecutiveScheduleDay.findOneAndUpdate;
  const originalUserUpdate = User.updateOne;
  const originalNotify = delivery.notifyDeliveryAssignment;
  mongoose.startSession = async () => session;
  try {
    PickupScheduleSettings.findById = () => ({ lean: async () => ({ dailyLimit: 3, leadHours: 6 }) });
    ExecutiveScheduleDay.find = () => ({ session() { return this; }, lean: async () => [] });
    ExecutiveScheduleDay.findOneAndUpdate = async () => ({ _id: 'day', booked: 1 });
    stub(User, 'find', () => ({ select() { return this; }, session() { return this; }, lean: async () => [{ _id: nextExecutive }] }));
    User.updateOne = async () => ({ matchedCount: 1 });
    delivery.notifyDeliveryAssignment = async () => {};
    stub(Order, 'findById', () => ({
      populate() { return this; },
      session: async () => order,
      then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); },
    }));
    stub(User, 'findById', async (id) => ({ _id: id, role: 'executive' }));
    stub(Task, 'find', filter => filter.orderId?.$ne ? ({ select() { return this; }, session() { return this; }, lean: async () => [] }) : ({ session: async () => tasks.filter((task) => ['pending', 'in-progress'].includes(task.status)) }));
    stub(Task, 'create', async (records, options) => {
      assert.equal(options.session, session);
      tasks.push(records[0]);
      return records;
    });
    stub(Task, 'findOne', async () => ({ ...tasks[0], status: 'pending' }));

    const assignment = await invokeController(adminController.assignTask, {
      body: { orderId, executiveId: nextExecutive, taskType: 'delivery' },
    });
    assert.equal(assignment.statusCode, 201);
    assert.equal(order.status, 'assigned');
    assert.equal(String(order.executiveId), nextExecutive);
    assert.equal(tasks.length, 3);
    assert.equal(tasks.filter((task) => ['pending', 'in-progress'].includes(task.status)).length, 1);
    assert.equal(tasks.at(-1).taskType, 'delivery');
    assert.equal(tasks.at(-1).serviceDateKey, undefined);
    assert.equal(tasks.at(-1).scheduleMode, 'delivery-window');
    assert.deepEqual(tasks.slice(0, 2).map((task) => task.status), ['cancelled', 'cancelled']);

    const stale = await invokeController(executiveController.updateTaskStatus, {
      user: { id: previousExecutive },
      body: { taskId: '000000000000000000000024', status: 'completed' },
    });
    assert.equal(stale.statusCode, 409);
    assert.equal(order.status, 'assigned');
  } finally {
    mongoose.startSession = originalStartSession;
    PickupScheduleSettings.findById = originalSettings;
    ExecutiveScheduleDay.find = originalDays;
    ExecutiveScheduleDay.findOneAndUpdate = originalReserve;
    User.updateOne = originalUserUpdate;
    delivery.notifyDeliveryAssignment = originalNotify;
  }
});

test('executive inspection uses the saved deduction rules and ignores client price input', async () => {
  const order = {
    _id: '000000000000000000000011',
    executiveId: 'test-executive',
    isTradeIn: true,
    status: 'assigned',
    customerId: { name: 'Test Customer', email: '' },
    tradeInDetails: {
      model: 'iPhone 13',
      storage: '128 GB',
      basePrice: 100000,
      approxPrice: 100000,
      calculatedPrice: 100000,
      declaredImeiNumber: '111111111111111',
      rawAnswers: { battery: 'healthy' },
      conditionRuleSnapshot: [{
        key: 'battery',
        title: 'Battery',
        multiSelect: false,
        options: [
          { key: 'healthy', label: 'Healthy', penaltyType: 'flat', penaltyValue: 0 },
          { key: 'weak', label: 'Below 80%', penaltyType: 'percent', penaltyValue: 10 },
        ],
      }],
      priceApproval: {},
    },
    async save() {},
  };
  stub(Order, 'findOne', () => ({ populate: async () => order }));
  stub(User, 'find', async () => []);

  const unexplained = await invokeController(executiveController.submitVerification, {
    user: { id: 'test-executive' },
    body: { orderId: order._id, imeiNumber: order.tradeInDetails.declaredImeiNumber, actualAnswers: { battery: 'weak' } },
  });
  assert.equal(unexplained.statusCode, 400);
  assert.match(unexplained.body.message, /Explain/);

  const response = await invokeController(executiveController.submitVerification, {
    user: { id: 'test-executive' },
    body: {
      orderId: order._id,
      imeiNumber: order.tradeInDetails.declaredImeiNumber,
      actualAnswers: { battery: 'weak' },
      actualConditionNotes: 'Inspection found battery health below 80%.',
      revisedPrice: 999999,
    },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(order.tradeInDetails.verification.revisedPrice, 90000);
  assert.equal(order.tradeInDetails.verification.conditionMatchesDeclared, false);
  assert.equal(order.tradeInDetails.verification.imeiMatchesDeclared, true);
  assert.equal(order.tradeInDetails.priceApproval.afterVisitPrice, 90000);
  assert.equal(order.status, 'in-verification');
  assertTaskReconciliation(order._id, 'completed', 'pickup');
});

test('admin offer does not complete a trade-in; explicit final approval requires agreement', async () => {
  const order = {
    _id: '000000000000000000000012',
    isTradeIn: true,
    status: 'in-verification',
    customerId: { name: 'Test Customer', email: '' },
    tradeInDetails: {
      model: 'iPhone 13',
      storage: '128 GB',
      calculatedPrice: 90000,
      declaredImeiNumber: '111111111111111',
      verification: { imeiNumber: '111111111111111', imeiMatchesDeclared: true, revisedPrice: 90000 },
      priceApproval: { afterVisitPrice: 90000, approvalStatus: 'pending' },
      negotiation: { isActive: false, status: 'none', history: [] },
    },
    async save() {},
  };
  stub(Order, 'findById', () => ({
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); },
  }));

  const offer = await invokeController(adminController.approveFinalPrice, {
    user: { id: 'test-admin' },
    body: { orderId: order._id, approved: true, finalApprovedPrice: 88000 },
  });
  assert.equal(offer.statusCode, 200);
  assert.equal(order.status, 'awaiting-customer-approval');
  assert.equal(order.tradeInDetails.priceApproval.approvalStatus, 'offer-sent');
  assert.equal(order.tradeInDetails.priceApproval.finalApprovedPrice, undefined);

  const beforeAgreement = await invokeController(adminController.finalizeTradeInDeal, {
    user: { id: 'test-admin' },
    body: { orderId: order._id },
  });
  assert.equal(beforeAgreement.statusCode, 409);
  assert.notEqual(order.status, 'completed');

  order.tradeInDetails.negotiation = {
    isActive: false,
    status: 'agreed',
    finalAgreedAmount: 88000,
    history: [{ offeredBy: 'customer', amount: 88000, response: 'accepted' }],
  };
  order.status = 'awaiting-final-approval';
  const finalApproval = await invokeController(adminController.finalizeTradeInDeal, {
    user: { id: 'test-admin' },
    body: { orderId: order._id },
  });
  assert.equal(finalApproval.statusCode, 200);
  assert.equal(order.status, 'completed');
  assert.equal(order.tradeInDetails.priceApproval.finalApprovedPrice, 88000);
  assertTaskReconciliation(order._id, 'completed', undefined);
});

test('admin and member cancellation paths close every still-open executive task', async () => {
  const adminRejectedOrder = {
    _id: '000000000000000000000013',
    isTradeIn: true,
    status: 'awaiting-customer-approval',
    customerId: { name: 'Test Customer', email: '' },
    tradeInDetails: {
      model: 'iPhone 13', storage: '128 GB', customerName: 'Test Customer',
      verification: {}, priceApproval: {},
      negotiation: { isActive: true, status: 'admin-reviewing', history: [{ offeredBy: 'customer', amount: 85000, response: 'pending' }] },
    },
    async save() {},
  };
  stub(Order, 'findById', () => ({
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(adminRejectedOrder).then(resolve, reject); },
  }));
  const rejected = await invokeController(adminController.respondToNegotiation, {
    user: { id: 'test-admin' },
    body: { orderId: adminRejectedOrder._id, action: 'reject', expectedOffer: { offerCount: 1, amount: 85000, offeredBy: 'customer' } },
  });
  assert.equal(rejected.statusCode, 200);
  assert.equal(adminRejectedOrder.status, 'cancelled');
  assertTaskReconciliation(adminRejectedOrder._id, 'cancelled', undefined);

  taskReconciliationCalls = [];
  const approvedCancellationOrder = {
    _id: '000000000000000000000014',
    isTradeIn: true,
    status: 'awaiting-customer-approval',
    customerId: { name: 'Test Customer', email: '' },
    tradeInDetails: { model: 'iPhone 13', storage: '128 GB', cancellationRequest: { status: 'requested', reason: 'No longer selling' } },
    async save() {},
  };
  stub(Order, 'findById', () => ({
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(approvedCancellationOrder).then(resolve, reject); },
  }));
  const approved = await invokeController(adminController.approveCancellationRequest, { params: { orderId: approvedCancellationOrder._id }, user: { id: 'test-admin' } });
  assert.equal(approved.statusCode, 200);
  assert.equal(approvedCancellationOrder.status, 'cancelled');
  assertTaskReconciliation(approvedCancellationOrder._id, 'cancelled', undefined);

  taskReconciliationCalls = [];
  const memberCancelledOrder = {
    _id: '000000000000000000000015',
    customerId: 'test-customer',
    status: 'assigned',
    tradeInDetails: { model: 'iPhone 13', storage: '128 GB' },
    async save() {},
  };
  stub(Order, 'findById', async () => memberCancelledOrder);
  const cancelled = await invokeController(orderController.cancelByCustomer, {
    params: { orderId: memberCancelledOrder._id },
    user: { id: 'test-customer' },
    body: { feedback: 'Plans changed' },
  });
  assert.equal(cancelled.statusCode, 200);
  assert.equal(memberCancelledOrder.status, 'cancelled-by-customer');
  assertTaskReconciliation(memberCancelledOrder._id, 'cancelled', undefined);
});

test('member trade-in details query filters by customer, trade-in type, and selected order in MongoDB', async () => {
  const orderId = '507f1f77bcf86cd799439011';
  const selectedOrder = { _id: orderId, customerId: 'test-customer', isTradeIn: true, tradeInDetails: { model: 'iPhone 13' } };
  let databaseFilter;
  const populates = [];
  stub(Order, 'find', (filter) => {
    databaseFilter = filter;
    return {
      populate(...args) { populates.push(args); return this; },
      sort() { return Promise.resolve([selectedOrder]); },
    };
  });

  const response = await invokeController(orderController.getMyOrders, {
    user: { id: 'test-customer' },
    query: { orderId },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(databaseFilter.customerId, 'test-customer');
  assert.equal(databaseFilter._id.toString(), orderId);
  assert.equal(databaseFilter.isTradeIn, true);
  assert.deepEqual(populates.find(([path]) => path === 'executiveId'), ['executiveId', 'name']);
  assert.equal(response.body.orders[0]._id, selectedOrder._id);
  assert.equal(response.body.orders[0].tradeInDetails.model, selectedOrder.tradeInDetails.model);
  assert.equal(response.body.orders[0].valuation.inspected, null);
});

test('member trade-in details query rejects malformed order IDs before querying MongoDB', async () => {
  let queried = false;
  stub(Order, 'find', () => { queried = true; throw new Error('must not query with malformed ID'); });

  const response = await invokeController(orderController.getMyOrders, {
    user: { id: 'test-customer' },
    query: { orderId: 'not-an-order-id' },
  });

  assert.equal(response.statusCode, 400);
  assert.equal(queried, false);
});

test('an expired pickup cancellation request stays pending until admin approval', async () => {
  const order = {
    _id: '000000000000000000000016',
    customerId: 'test-customer',
    isTradeIn: true,
    status: 'pending',
    tradeInDetails: {
      model: 'iPhone 13',
      storage: '128 GB',
      pickupSlot: { date: new Date('2026-12-01T00:00:00.000Z') },
      cancellationRequest: { status: 'none' },
    },
    async save() {},
  };
  stub(Order, 'findById', async () => order);

  const response = await invokeController(orderController.requestCancellation, {
    params: { orderId: order._id },
    user: { id: 'test-customer' },
    body: { reason: 'Pickup date exceeded 2-day window' },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(order.tradeInDetails.cancellationRequest.status, 'requested');
  assert.equal(order.status, 'pending');
});

test('admin cannot approve or reject a pending cancellation request on a closed order', async () => {
  const order = {
    _id: '000000000000000000000018',
    isTradeIn: true,
    status: 'cancelled',
    customerId: { email: '' },
    tradeInDetails: { cancellationRequest: { status: 'requested', reason: 'No longer selling' } },
    async save() { throw new Error('closed orders must not be mutated'); },
  };
  stub(Order, 'findById', () => ({
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); },
  }));

  const request = { params: { orderId: order._id }, user: { id: 'test-admin' }, body: { rejectionNotes: 'Unable to proceed' } };
  const approval = await invokeController(adminController.approveCancellationRequest, request);
  const rejection = await invokeController(adminController.rejectCancellationRequest, request);

  assert.equal(approval.statusCode, 409);
  assert.equal(rejection.statusCode, 409);
  assert.equal(order.status, 'cancelled');
  assert.equal(order.tradeInDetails.cancellationRequest.status, 'requested');
  assert.equal(taskReconciliationCalls.length, 0);
});

test('pending cancellation review prevents pickup rescheduling and immediate cancellation', async () => {
  const order = {
    _id: '000000000000000000000017',
    customerId: 'test-customer',
    isTradeIn: true,
    status: 'pending',
    tradeInDetails: {
      pickupSlot: { date: new Date('2026-12-01T00:00:00.000Z') },
      cancellationRequest: { status: 'requested', reason: 'Pickup date exceeded 2-day window' },
    },
    async save() { throw new Error('pending requests must not mutate the order'); },
  };
  stub(Order, 'findById', async () => order);
  const pickupDate = getAvailablePickupDates(2).at(-1).date;

  const reschedule = await invokeController(orderController.updatePickupSlot, {
    params: { orderId: order._id },
    user: { id: 'test-customer' },
    body: { pickupDate },
  });
  assert.equal(reschedule.statusCode, 409);
  assert.equal(new Date(order.tradeInDetails.pickupSlot.date).toISOString(), '2026-12-01T00:00:00.000Z');

  const immediateCancel = await invokeController(orderController.cancelByCustomer, {
    params: { orderId: order._id },
    user: { id: 'test-customer' },
    body: { feedback: 'Cancel it now' },
  });
  assert.equal(immediateCancel.statusCode, 409);
  assert.equal(order.status, 'pending');
});

test('guest buy route stays public while the buy action sends guests to login', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../../frontend/src/App.jsx'), 'utf8');
  const buyPageSource = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/BuyPage.jsx'), 'utf8');
  const buyRoute = appSource.match(/<Route\s+path="\/buy"[\s\S]*?\/>/);

  assert.ok(buyRoute, 'buy route should exist');
  assert.doesNotMatch(buyRoute[0], /ProtectedRoute/, 'phone browsing should not require login');
  assert.match(buyPageSource, /if \(!user\)\s*\{\s*notify\('Please login to purchase'\);\s*navigate\('\/login'\);/);
});


test('inventory deletion protects order references and uses an atomic availability gate', async () => {
  const phoneId = '507f1f77bcf86cd799439011';
  let writes = 0;
  stub(Order, 'exists', async () => true);
  stub(Phone, 'findOneAndUpdate', async () => { writes += 1; });
  const linked = await invokeController(phoneAdminController.deletePhone, { params: { phoneId } });
  assert.equal(linked.statusCode, 409);
  assert.equal(writes, 0);
  stub(Order, 'exists', async () => false);
  stub(Phone, 'findOneAndUpdate', async (filter, update) => {
    assert.equal(filter.isAvailable, true);
    assert.equal(String(filter._id), phoneId);
    assert.equal(update.$set.inventoryRemoved, true);
    assert.equal(update.$set.isListed, false);
    return null; // checkout won the reservation
  });
  const reserved = await invokeController(phoneAdminController.deletePhone, { params: { phoneId } });
  assert.equal(reserved.statusCode, 409);
});

test('editing loses safely to a concurrent checkout and rejects query objects as IDs', async () => {
  stub(Phone, 'findById', async () => ({ isAvailable: true, price: 78000, condition: 'Good' }));
  stub(Phone, 'findOneAndUpdate', async (filter) => {
    assert.equal(filter.isAvailable, true);
    return null;
  });
  const result = await invokeController(phoneAdminController.updatePhone, {
    params: { phoneId: '507f1f77bcf86cd799439011' }, body: { condition: 'Excellent' },
  });
  assert.equal(result.statusCode, 409);
  for (const handler of [phoneAdminController.updatePhone, phoneAdminController.deletePhone]) {
    const malformed = await invokeController(handler, { params: { phoneId: { $ne: null } }, body: {} });
    assert.equal(malformed.statusCode, 400);
  }
});

test('generic admin transitions cannot bypass role-owned milestones and have no rejected side effects', async () => {
  const orderId = '000000000000000000000071';
  let saves = 0, releases = 0;
  const order = { _id: orderId, status: 'pending', isTradeIn: false, phoneId: 'phone', async save() { saves++; } };
  stub(Order, 'findById', async () => order);
  stub(Phone, 'updateOne', async () => { releases++; return { modifiedCount: 0 }; });
  for (const [isTradeIn, source, destination, pendingCancellation] of [
    [false, 'pending', 'assigned'], [false, 'assigned', 'in-verification'], [false, 'assigned', 'delivered'],
    [true, 'pending', 'picked-up'], [true, 'assigned', 'delivered'], [true, 'picked-up', 'in-verification'],
    [true, 'awaiting-customer-approval', 'pending'], [true, 'awaiting-final-approval', 'completed'],
    [true, 'in-verification', 'cancelled', true], [false, 'delivered', 'cancelled'],
  ]) {
    Object.assign(order, { isTradeIn, status: source, tradeInDetails: { cancellationRequest: { status: pendingCancellation ? 'requested' : 'none' } } });
    const response = await invokeController(adminController.updateOrderStatus, { body: { orderId, status: destination } });
    assert.equal(response.statusCode, 409);
    assert.equal(order.status, source);
  }
  assert.equal(saves, 0);
  assert.equal(releases, 0);
  assert.equal(taskReconciliationCalls.length, 0);
  Object.assign(order, { isTradeIn: false, status: 'assigned' });
  assert.equal((await invokeController(adminController.updateOrderStatus, { body: { orderId, status: 'cancelled' } })).statusCode, 200);
  assert.equal(order.status, 'cancelled');
  assert.equal(saves, 1);
  assert.equal(releases, 1);
  assertTaskReconciliation(orderId, 'cancelled', undefined);
  assert.equal((await invokeController(adminController.updateOrderStatus, { body: { orderId, status: 'cancelled' } })).statusCode, 409);
  assert.equal(releases, 1);
});

test('active negotiation cannot be reset using the initial inspection approval endpoint', async () => {
  const order = {
    _id: '000000000000000000000072', isTradeIn: true, status: 'awaiting-customer-approval',
    tradeInDetails: { verification: { revisedPrice: 8000 }, priceApproval: { approvalStatus: 'offer-sent' },
      negotiation: { isActive: true, history: [{ offeredBy: 'admin', amount: 7800, response: 'pending' }] } },
    async save() { assert.fail('rejected transition must not save'); },
  };
  stub(Order, 'findById', () => ({ populate() { return this; }, then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); } }));
  const before = JSON.stringify(order);
  for (const approved of [true, false]) {
    const response = await invokeController(adminController.approveFinalPrice, { user: { id: 'admin' },
      body: { orderId: order._id, approved, finalApprovedPrice: 7900 } });
    assert.equal(response.statusCode, 409);
    assert.equal(JSON.stringify(order), before);
  }
});

test('purchase must receive a delivery task and a stale pickup cannot complete it', async () => {
  const executiveId = '000000000000000000000073';
  const order = { _id: '000000000000000000000074', isTradeIn: false, status: 'assigned', executiveId,
    async save() { assert.fail('blocked task cannot save order'); } };
  stub(Order, 'findById', () => ({ populate() { return this; }, then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); } }));
  assert.equal((await invokeController(adminController.assignTask, { body: { orderId: order._id, executiveId, taskType: 'pickup' } })).statusCode, 400);
  const task = { orderId: order._id, executiveId, taskType: 'pickup', status: 'pending', async save() { assert.fail('blocked task cannot save'); } };
  stub(Task, 'findOne', async () => task);
  assert.equal((await invokeController(executiveController.updateTaskStatus, { user: { id: executiveId }, body: { taskId: '000000000000000000000075', status: 'completed' } })).statusCode, 409);
  assert.equal(order.status, 'assigned');
  assert.equal(task.status, 'pending');
  let orderSaves = 0;
  let taskSaves = 0;
  order.save = async () => { orderSaves++; };
  task.taskType = 'delivery';
  task.save = async () => { taskSaves++; };
  assert.equal((await invokeController(executiveController.updateTaskStatus, { user: { id: executiveId }, body: { taskId: '000000000000000000000075', status: 'completed' } })).statusCode, 200);
  assert.equal(order.status, 'delivered');
  assert.equal(task.status, 'completed');
  assert.equal(orderSaves, 1);
  assert.equal(taskSaves, 1);
});


test('executive open task metadata is admin-only, scoped by typed ID and limited to pending or in-progress tasks', async () => {
  const express = require('express');
  const adminRoutes = require('../src/routes/adminRoutes');
  const executiveId = '000000000000000000000321';
  const actorId = '000000000000000000000322';
  let role = 'admin';
  let taskQueries = 0;
  stub(User, 'findById', () => ({ select: () => ({ lean: async () => ({ role, isActive: true }) }) }));
  stub(Task, 'find', (filter) => {
    taskQueries++;
    assert.ok(filter.executiveId instanceof mongoose.Types.ObjectId);
    assert.equal(String(filter.executiveId), executiveId);
    assert.deepEqual(filter.status, { $in: ['pending', 'in-progress'] });
    return { select(fields) { assert.equal(fields, 'orderId taskType status serviceDateKey'); return this; }, sort() { return this; }, lean: async () => [{ orderId: 'test-order', taskType: 'pickup', status: 'pending', serviceDateKey: '2026-12-30' }] };
  });
  const app = express();
  app.use('/api/admin', adminRoutes);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = `http://127.0.0.1:${server.address().port}/api/admin/executives/`;
  const auth = () => ({ Authorization: `Bearer ${generateAccessToken({ userId: actorId, role })}` });
  try {
    const path = `${executiveId}/open-tasks`;
    assert.equal((await fetch(origin + path)).status, 401);
    for (role of ['customer', 'executive']) assert.equal((await fetch(origin + path, { headers: auth() })).status, 403);
    role = 'admin';
    assert.equal((await fetch(origin + 'invalid/open-tasks', { headers: auth() })).status, 400);
    assert.equal(taskQueries, 0);
    const response = await fetch(origin + path, { headers: auth() });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).tasks[0].status, 'pending');
    assert.equal(taskQueries, 1);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('admin cannot send or finalize an offer without physical IMEI; skipped declaration requires explicit review', async () => {
  const order = {
    _id: '000000000000000000000099', isTradeIn: true, status: 'in-verification',
    customerId: { name: 'Test Customer', email: '' },
    tradeInDetails: {
      model: 'iPhone 13', declaredImeiSkipped: true,
      verification: { revisedPrice: 10000 },
      priceApproval: { afterVisitPrice: 10000, approvalStatus: 'pending' },
      negotiation: { isActive: false, status: 'none', history: [] },
    },
    async save() {},
  };
  stub(Order, 'findById', () => ({
    populate() { return this; },
    then(resolve, reject) { return Promise.resolve(order).then(resolve, reject); },
  }));
  const request = { user: { id: 'test-admin' }, body: { orderId: order._id, approved: true, finalApprovedPrice: 9500 } };
  assert.equal((await invokeController(adminController.approveFinalPrice, request)).statusCode, 409);
  order.tradeInDetails.verification.imeiNumber = '111111111111111';
  assert.equal((await invokeController(adminController.approveFinalPrice, request)).statusCode, 409);
  assert.equal((await invokeController(adminController.approveFinalPrice, { ...request, body: { ...request.body, confirmImeiSkip: true } })).statusCode, 200);
  assert.equal(order.tradeInDetails.verification.imeiSkipReviewedBy, 'test-admin');
  order.status = 'awaiting-final-approval';
  order.tradeInDetails.negotiation = { isActive: false, status: 'agreed', finalAgreedAmount: 9500, history: [] };
  delete order.tradeInDetails.verification.imeiNumber;
  assert.equal((await invokeController(adminController.finalizeTradeInDeal, request)).statusCode, 409);
  order.tradeInDetails.verification.imeiNumber = '111111111111111';
  delete order.tradeInDetails.verification.imeiSkipReviewedBy;
  assert.equal((await invokeController(adminController.finalizeTradeInDeal, request)).statusCode, 409);
  assert.equal((await invokeController(adminController.finalizeTradeInDeal, { ...request, body: { ...request.body, confirmImeiSkip: true } })).statusCode, 200);
  assert.equal(order.status, 'completed');
});

test('admin order list attaches support notifications to the correct order and remains available if support lookup fails', async t => {
  const SupportConversation = require('../src/models/SupportConversation');
  const purchase = { _id: new mongoose.Types.ObjectId(), status: 'assigned', isTradeIn: false };
  const tradeIn = { _id: new mongoose.Types.ObjectId(), status: 'pending', isTradeIn: true, tradeInDetails: { model: 'Test phone' } };
  const conversationId = new mongoose.Types.ObjectId();
  stub(Order, 'find', () => ({ populate() { return this; }, sort: async () => [purchase, tradeIn] }));
  let unavailable = false;
  t.mock.method(SupportConversation, 'aggregate', async () => {
    if (unavailable) throw new Error('Synthetic support query failure');
    return [{ _id: conversationId, orderId: tradeIn._id, pendingMessages: 2 }];
  });
  const response = await invokeController(adminController.getAllOrders, { user: { role: 'admin' } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.orders[0].supportChat, null);
  assert.deepEqual(response.body.orders[1].supportChat, { conversationId: String(conversationId), pendingMessages: 2 });
  unavailable = true;
  const fallback = await invokeController(adminController.getAllOrders, { user: { role: 'admin' } });
  assert.equal(fallback.statusCode, 200);
  assert.equal(fallback.body.orders.length, 2);
  assert.equal(fallback.body.orders[1].supportChat, null);
});
