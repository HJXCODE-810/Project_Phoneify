const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { after, afterEach, test } = require('node:test');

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
const phoneRoutes = require('../src/routes/phoneRoutes');
const orderRoutes = require('../src/routes/orderRoutes');
const phoneAdminController = require('../src/controllers/phoneAdminController');
const orderController = require('../src/controllers/orderController');
const { generateAccessToken } = require('../src/services/tokenService');

const originalMethods = new Map([
  [Phone, { find: Phone.find, create: Phone.create, findOneAndUpdate: Phone.findOneAndUpdate, updateOne: Phone.updateOne }],
  [User, { findById: User.findById }],
  [Order, { create: Order.create, findOne: Order.findOne }],
]);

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
    { _id: 'legacy-available', model: 'iPhone 13', isAvailable: true },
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
  assert.equal(route.route.stack.length, 1, 'guest listing should not have authentication middleware');
  const response = await invokeController(route.route.stack[0].handle, {});
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.phones.length, 2);
  assert.equal(response.body.phones[0].isAvailable, false);
  assert.deepEqual(response.body.phones[0].details, [{ label: 'Battery health', value: '86%' }]);
  assert.equal(response.body.products.length, 2);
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
  assert.equal(purchaseRoute.route.stack[0].name, 'authenticate');
  assert.equal(purchaseRoute.route.stack[2].name, 'createOrder');

  const anonymousResponse = createResponse();
  purchaseRoute.route.stack[0].handle({ headers: {} }, anonymousResponse, () => assert.fail('anonymous purchase must not continue'));
  assert.equal(anonymousResponse.statusCode, 401);

  assert.equal(idStatusRoute.route.stack[0].name, 'authenticate');
  const roleGuard = idStatusRoute.route.stack[1].handle;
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

test('only one concurrent buyer reserves a listed phone', async () => {
  let available = true;
  let ordersCreated = 0;
  const phoneId = '507f1f77bcf86cd799439011';
  const phone = { _id: 'phone-1', model: 'iPhone 14', storage: '128GB', condition: 'Good', price: 35000 };

  stub(User, 'findById', async () => ({ email: '' }));
  stub(Phone, 'findOneAndUpdate', async (filter, update, options) => {
    assert.deepEqual({ ...filter, _id: filter._id.toString() }, { _id: phoneId, isAvailable: true, isListed: { $ne: false } });
    assert.deepEqual(update, { $set: { isAvailable: false } });
    assert.deepEqual(options, { new: true });
    if (!available) return null;
    available = false;
    return phone;
  });
  stub(Order, 'create', async (order) => {
    ordersCreated += 1;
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

test('sell quote and negotiation preserve the negotiated amount and indicate pending ID verification', async () => {
  const quote = orderController.calculateTradeInPrice({
    basePrice: 100000,
    deviceAge: '1-2-years',
    batteryReplaced: true,
    screenDamage: true,
    bodyDamage: true,
  });
  assert.equal(quote.amount, 35000);

  const proposalOrder = {
    _id: 'trade-in-1',
    status: 'awaiting-customer-approval',
    tradeInDetails: {
      model: 'iPhone 12',
      storage: '128GB',
      verification: { revisedPrice: 35000, customerResponse: 'pending' },
    },
    async save() {},
  };
  stub(Order, 'findOne', async () => proposalOrder);

  const proposal = await invokeController(orderController.proposeNegotiation, {
    user: { id: 'test-customer' },
    body: { orderId: 'trade-in-1', proposedAmount: 33000, notes: 'Please review my offer' },
  });
  assert.equal(proposal.statusCode, 200);
  assert.equal(proposalOrder.tradeInDetails.negotiation.status, 'admin-reviewing');
  assert.equal(proposalOrder.tradeInDetails.negotiation.history[0].amount, 33000);
  assert.equal(proposalOrder.tradeInDetails.verification.customerResponse, 'negotiating');

  const counterOrder = {
    _id: 'trade-in-2',
    status: 'awaiting-customer-approval',
    tradeInDetails: {
      model: 'iPhone 12',
      storage: '128GB',
      customerName: 'Test Customer',
      contactEmail: '',
      verification: { revisedPrice: 34000, customerResponse: 'negotiating' },
      negotiation: {
        isActive: true,
        status: 'admin-countered',
        history: [{ offeredBy: 'admin', amount: 33500, response: 'pending' }],
      },
    },
    async save() {},
  };
  stub(Order, 'findOne', async () => counterOrder);
  stub(User, 'findById', async () => ({ name: 'Test Customer', email: '', idVerification: { isUploaded: false } }));

  const acceptance = await invokeController(orderController.acceptCounterOffer, {
    user: { id: 'test-customer' },
    body: { orderId: 'trade-in-2' },
  });
  assert.equal(acceptance.statusCode, 200);
  assert.equal(acceptance.body.finalAmount, 33500);
  assert.equal(acceptance.body.needsIdUpload, true);
  assert.equal(counterOrder.tradeInDetails.negotiation.status, 'agreed');
  assert.equal(counterOrder.tradeInDetails.negotiation.isActive, false);
  assert.equal(counterOrder.status, 'completed');
});

test('guest buy route stays public while the buy action sends guests to login', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../../frontend/src/App.jsx'), 'utf8');
  const buyPageSource = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/BuyPage.jsx'), 'utf8');
  const buyRoute = appSource.match(/<Route\s+path="\/buy"[\s\S]*?\/>/);

  assert.ok(buyRoute, 'buy route should exist');
  assert.doesNotMatch(buyRoute[0], /ProtectedRoute/, 'phone browsing should not require login');
  assert.match(buyPageSource, /if \(!user\)\s*\{\s*alert\('Please login to purchase'\);\s*navigate\('\/login'\);/);
});
