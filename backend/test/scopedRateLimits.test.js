const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const express = require('express');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/phoneify_test';

const User = require('../src/models/User');
const { generateAccessToken } = require('../src/services/tokenService');
const { writeLimiter } = require('../src/middlewares/rateLimits');

async function withApp(app, run) {
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try { await run('http://127.0.0.1:' + server.address().port); }
  finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test('authenticated writes share one account budget across actual routes, without blocking reads', async t => {
  const ids = ['1', '2', '3', '4'].map(n => n.padStart(24, '0'));
  const roles = ['customer', 'customer', 'admin', 'executive'];
  const accounts = new Map(ids.map((id, i) => [id, { role: roles[i], isActive: true }]));
  const tokens = ids.map((userId, i) => generateAccessToken({ userId, role: roles[i] }));
  t.mock.method(User, 'findById', id => ({ select: () => ({ lean: async () => accounts.get(id) }) }));
  const ok = (_req, res) => res.json({ ok: true });
  for (const [moduleName, names] of [
    ['orderController', ['createOrder', 'getMyOrders']],
    ['sellController', ['getSellQuote', 'submitSellRequest']],
    ['supportController', ['sendMessage', 'listConversations']],
    ['adminController', ['getAllOrders', 'updateOrderStatus']],
    ['executiveController', ['getTasks', 'updateTaskStatus']],
  ]) {
    const controller = require('../src/controllers/' + moduleName);
    for (const name of names) t.mock.method(controller, name, ok);
  }
  const app = express();
  for (const [path, route] of [['orders', 'orderRoutes'], ['sell', 'sellRoutes'], ['support', 'supportRoutes'], ['admin', 'adminRoutes'], ['executive', 'executiveRoutes']]) {
    app.use('/api/' + path, require('../src/routes/' + route));
  }
  await withApp(app, async origin => {
    async function call(path, user, method = 'GET') {
      const res = await fetch(origin + path, { method, headers: { Authorization: 'Bearer ' + tokens[user] } });
      return { status: res.status, headers: res.headers, body: await res.json() };
    }
    try {
      for (let i = 0; i < 118; i++) assert.equal((await call('/api/orders', 0, 'POST')).status, 200);
      assert.equal((await call('/api/support/conversations/test/messages', 0, 'POST')).status, 200);
      assert.equal((await call('/api/sell/submit', 0, 'POST')).status, 200);
      const blocked = await call('/api/orders', 0, 'POST');
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.scope, 'write');
      assert.ok(Number(blocked.headers.get('retry-after')) > 0);
      assert.equal(blocked.headers.get('cache-control'), 'no-store');
      assert.equal((await call('/api/orders/my', 0)).status, 200);
      assert.equal((await call('/api/support/conversations', 0)).status, 200);
      assert.equal((await call('/api/sell/quote', 0, 'POST')).status, 200);
      assert.equal((await call('/api/orders', 1, 'POST')).status, 200);
      assert.equal((await call('/api/admin/orders', 0)).status, 403);
      assert.equal((await call('/api/admin/orders', 2)).status, 200);
      assert.equal((await call('/api/admin/orders/status', 2, 'PATCH')).status, 200);
      assert.equal((await call('/api/executive/tasks', 3)).status, 200);
      assert.equal((await call('/api/executive/update-task-status', 3, 'POST')).status, 200);
    } finally {
      for (let i = 0; i < ids.length; i++) writeLimiter.resetKey(roles[i] + ':' + ids[i]);
    }
  });
});

test('signup, OTP send and OTP verification have independent IP limits', async t => {
  const controller = require('../src/controllers/authController');
  for (const name of ['signup', 'sendOtp', 'validateLoginInput', 'verifyOtp']) {
    t.mock.method(controller, name, name === 'validateLoginInput' ? (_req, _res, next) => next() : (_req, res) => res.json({ ok: true }));
  }
  const app = express();
  app.use('/api/auth', require('../src/routes/authRoutes'));
  await withApp(app, async origin => {
    async function post(path) {
      const res = await fetch(origin + '/api/auth/' + path, { method: 'POST' });
      return { status: res.status, body: await res.json() };
    }
    for (const [endpoint, limit, scope] of [['send-otp', 10, 'auth-send'], ['signup', 10, 'auth-signup'], ['verify-otp', 20, 'auth-verify']]) {
      for (let i = 0; i < limit; i++) assert.equal((await post(endpoint)).status, 200);
      const blocked = await post(endpoint);
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.scope, scope);
    }
  });
});
