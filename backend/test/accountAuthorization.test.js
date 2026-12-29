const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { authFailureLimiter } = require('../src/middlewares/rateLimits');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

const User = require('../src/models/User');
const { authenticate } = require('../src/middlewares/authMiddleware');
const { generateAccessToken } = require('../src/services/tokenService');

test('signed tokens are rejected after account deletion, deactivation or role change', async (t) => {
  const id = '000000000000000000000123';
  const token = generateAccessToken({ userId: id, role: 'executive' });
  let account;
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => account }) }));
  const app = express();
  app.use(rateLimit({ windowMs: 60000, limit: 1000, standardHeaders: false, legacyHeaders: false }));
  app.get('/', authenticate, (_req, res) => res.json({ ok: true }));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    for (const [record, expected] of [
      [{ role: 'executive', isActive: true }, 200],
      [null, 401],
      [{ role: 'executive', isActive: false }, 401],
      [{ role: 'customer', isActive: true }, 401],
    ]) {
      account = record;
      const response = await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(response.status, expected);
      await response.text();
    }
  } finally {
    authFailureLimiter.resetKey('127.0.0.1');
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('account lookup failures do not authorize a request', async (t) => {
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => { throw new Error('Database unavailable'); } }) }));
  const token = generateAccessToken({ userId: '000000000000000000000123', role: 'admin' });
  let failure;
  await authenticate({ headers: { authorization: `Bearer ${token}` } }, {}, (error) => { failure = error; });
  assert.equal(failure?.message, 'Database unavailable');
});

test('invalid credential IP budget cannot block valid sessions', async t => {
  const token = generateAccessToken({ userId: '000000000000000000000123', role: 'customer' });
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => ({ role: 'customer', isActive: true }) }) }));
  const app = express();
  app.use(rateLimit({ windowMs: 60000, limit: 1000, standardHeaders: false, legacyHeaders: false }));
  app.get('/', authenticate, (_req, res) => res.json({ ok: true }));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = `http://127.0.0.1:${server.address().port}/`;
  authFailureLimiter.resetKey('127.0.0.1');
  try {
    for (let i = 0; i < 100; i++) {
      const response = await fetch(origin);
      assert.equal(response.status, 401);
      await response.text();
    }
    const blocked = await fetch(origin, { headers: { Authorization: 'Bearer invalid' } });
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).scope, 'auth-fail');
    const valid = await fetch(origin, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(valid.status, 200);
    await valid.text();
  } finally {
    authFailureLimiter.resetKey('127.0.0.1');
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
