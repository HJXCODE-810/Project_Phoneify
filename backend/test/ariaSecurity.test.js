const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sanitizeRequest } = require('../src/utils/sanitizeRequest');
const { isSupabaseSessionPooler } = require('../src/utils/databaseUrl');

test('request sanitization strips operator and prototype keys at every depth', () => {
  const input = JSON.parse('{"__proto__":{"polluted":true},"nested":{"constructor":{},"$ne":1,"a.b":2,"safe":"<hello>"}}');
  const result = sanitizeRequest(input);
  assert.deepEqual(result, { nested: { safe: '&lt;hello&gt;' } });
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(input, '__proto__'), true);
});

test('request sanitization rejects excessive depth and size', () => {
  let nested = 'value';
  for (let i = 0; i < 40; i++) nested = { nested };
  assert.throws(() => sanitizeRequest(nested), RangeError);
  assert.throws(() => sanitizeRequest(Array(50001).fill('x')), RangeError);
  assert.deepEqual(sanitizeRequest({ ['x'.repeat(257)]: 1, safe: ['value'] }), { safe: ['value'] });
});

test('pooler detection checks the actual URL host and port', () => {
  assert.equal(isSupabaseSessionPooler('postgresql://db.example.pooler.supabase.com:5432/db'), true);
  for (const value of [null, 'not a URL', 'postgresql://pooler.supabase.com.evil.test:5432/db',
    'postgresql://pooler.supabase.com@evil.test:5432/db', 'postgresql://pooler.supabase.com:6543/db',
    'https://pooler.supabase.com:5432/db', 'x'.repeat(100000)]) {
    assert.equal(isSupabaseSessionPooler(value), false);
  }
});

test('shared pricing rejects query objects and oversized identifiers before database access', async () => {
  const { calculateSellQuote } = require('../src/services/sellPricingService');
  const id = '0123456789abcdef01234567';
  for (const input of [{ deviceId: { $ne: null }, variantId: id },
    { deviceId: id, variantId: { $ne: null } }, { deviceId: 'a'.repeat(100000), variantId: id }]) {
    await assert.rejects(calculateSellQuote(input), { statusCode: 400 });
  }
});

test('login only issues a token for the verified email and matching role', async (t) => {
  process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  const otpService = require('../src/services/otpService');
  const tokenService = require('../src/services/tokenService');
  const User = require('../src/models/User');
  const verify = t.mock.method(otpService, 'verifyOtp', async () => ({ valid: true }));
  const find = t.mock.method(User, 'findOne', async () => ({
    _id: '0123456789abcdef01234567', role: 'customer', email: 'member@example.test',
  }));
  const issue = t.mock.method(tokenService, 'generateAccessToken', () => 'synthetic-token');
  const { validateLoginInput, verifyOtp } = require('../src/controllers/authController');
  async function login(body) {
    const res = {
      code: 200, body: null,
      status(code) { this.code = code; return this; },
      json(value) { this.body = value; return this; },
    };
    const req = { body };
    let valid = false;
    validateLoginInput(req, res, () => { valid = true; });
    return valid ? verifyOtp(req, res) : res;
  }

  for (const body of [
    { email: { $ne: null }, otp: '123456' },
    { email: 'member@example.test', otp: { $ne: null } },
    { email: 'member@example.test', otp: '123456', role: 'unknown' },
  ]) assert.equal((await login(body)).code, 400);
  assert.equal(verify.mock.callCount(), 0);
  assert.equal((await login({ email: 'member@example.test', otp: '123456', role: 'admin' })).code, 403);
  assert.equal(issue.mock.callCount(), 0);
  find.mock.mockImplementation(async () => null);
  assert.equal((await login({ email: 'missing@example.test', otp: '123456' })).code, 404);
  assert.equal(issue.mock.callCount(), 0);
  find.mock.mockImplementation(async () => ({ _id: '0123456789abcdef01234567', role: 'customer', email: 'member@example.test' }));
  assert.equal((await login({ email: ' Member@Example.test ', otp: '123456', phoneNumber: 'unverified' })).body.token, 'synthetic-token');
  assert.deepEqual(find.mock.calls.at(-1).arguments, [{ email: 'member@example.test' }]);
});
