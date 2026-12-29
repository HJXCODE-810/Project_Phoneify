const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

const User = require('../src/models/User');
const { authenticate } = require('../src/middlewares/authMiddleware');
const { generateAccessToken } = require('../src/services/tokenService');

test('signed tokens are rejected after account deletion, deactivation or role change', async (t) => {
  const id = '000000000000000000000123';
  const token = generateAccessToken({ userId: id, role: 'executive' });
  let account;
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => account }) }));
  for (const [record, expected] of [
    [{ role: 'executive', isActive: true }, 200],
    [null, 401],
    [{ role: 'executive', isActive: false }, 401],
    [{ role: 'customer', isActive: true }, 401],
  ]) {
    account = record;
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() { return this; } };
    let continued = false;
    await authenticate({ headers: { authorization: `Bearer ${token}` } }, res, (error) => {
      assert.ifError(error);
      continued = true;
    });
    assert.equal(res.statusCode, expected);
    assert.equal(continued, expected === 200);
  }
});

test('account lookup failures do not authorize a request', async (t) => {
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => { throw new Error('Database unavailable'); } }) }));
  const token = generateAccessToken({ userId: '000000000000000000000123', role: 'admin' });
  let failure;
  await authenticate({ headers: { authorization: `Bearer ${token}` } }, {}, (error) => { failure = error; });
  assert.equal(failure?.message, 'Database unavailable');
});
