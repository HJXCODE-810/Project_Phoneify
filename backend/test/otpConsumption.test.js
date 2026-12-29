const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const Otp = require('../src/models/Otp');
const { verifyOtp } = require('../src/services/otpService');

test('a valid OTP can be consumed only once across concurrent requests', async (t) => {
  const code = '123456'; // Synthetic test value.
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  const record = { _id: 'synthetic', code: hash, attempts: 0, expiresAt: new Date(Date.now() + 60_000) };
  let available = true;
  t.mock.method(Otp, 'findOne', () => ({ sort: async () => record }));
  t.mock.method(Otp, 'findOneAndDelete', async (filter) => {
    assert.equal(filter._id, record._id);
    assert.equal(filter.code, hash);
    assert.ok(filter.expiresAt.$gt instanceof Date);
    if (!available) return null;
    available = false;
    return record;
  });
  const results = await Promise.all([verifyOtp(null, 'demo@example.test', code), verifyOtp(null, 'demo@example.test', code)]);
  assert.equal(results.filter(result => result.valid).length, 1);
});

test('incorrect OTP attempts are limited without deleting a replacement record', async (t) => {
  const record = {
    _id: 'synthetic', code: crypto.createHash('sha256').update('123456').digest('hex'),
    expiresAt: new Date(Date.now() + 60_000), attempts: 4,
  };
  t.mock.method(Otp, 'findOne', () => ({ sort: async () => record }));
  t.mock.method(Otp, 'findOneAndUpdate', async (filter) => {
    assert.equal(filter._id, record._id);
    assert.equal(filter.attempts.$lt, 5);
    return { attempts: 5 };
  });
  const deletion = t.mock.method(Otp, 'deleteOne', async (filter) => {
    assert.equal(filter._id, record._id);
    assert.equal(filter.attempts.$gte, 5);
  });
  const result = await verifyOtp(null, 'demo@example.test', '654321');
  assert.equal(result.valid, false);
  assert.equal(deletion.mock.callCount(), 1);
});
