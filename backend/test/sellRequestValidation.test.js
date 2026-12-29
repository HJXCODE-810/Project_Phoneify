const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const SellDevice = require('../src/models/SellDevice');
const SellQuestion = require('../src/models/SellQuestion');
const User = require('../src/models/User');
const Order = require('../src/models/Order');
const { getSellQuote, submitSellRequest } = require('../src/controllers/sellController');
const { getAvailablePickupDates } = require('../src/utils/slotUtils');
const deviceId = '0123456789abcdef01234567';
const variantId = 'abcdef0123456789abcdef01';
const originals = [
  [SellDevice, 'countDocuments', SellDevice.countDocuments], [SellDevice, 'findOne', SellDevice.findOne],
  [SellQuestion, 'countDocuments', SellQuestion.countDocuments], [SellQuestion, 'find', SellQuestion.find],
  [User, 'findById', User.findById], [Order, 'create', Order.create],
];
after(() => originals.forEach(([target, key, value]) => { target[key] = value; }));
SellDevice.countDocuments = SellQuestion.countDocuments = async () => 1;
SellDevice.findOne = async () => ({ displayName: 'Test phone', variants: { id: () => ({ isActive: true, approxPrice: 10000, storageLabel: '64 GB' }) } });
SellQuestion.find = () => ({ sort: async () => [{ key: 'condition', title: 'Condition', multiSelect: false, options: [{ key: 'good', label: 'Good', penaltyValue: 0 }, { key: 'fault', label: 'Fault', penaltyType: 'percent', penaltyValue: 10 }] }] });
User.findById = async () => ({ _id: 'test-customer', email: '' });
Order.create = async () => assert.fail('Rejected submissions must never create orders');

async function invoke(handler, body) {
  const res = { code: 200, status(value) { this.code = value; return this; }, json(value) { this.body = value; return this; } };
  await handler({ body, user: { id: 'test-customer' } }, res, (error) => { throw error; });
  return res;
}

test('quote endpoint rejects missing or invalid answers and calculates explicit healthy and faulty answers', async () => {
  for (const answers of [{}, { condition: 'unknown' }, { condition: ['good', 'fault'] }]) {
    const res = await invoke(getSellQuote, { deviceId, variantId, answers });
    assert.equal(res.code, 400);
    assert.equal(res.body.issues[0].questionKey, 'condition');
  }
  for (const [answer, amount] of [['good', 10000], ['fault', 9000]]) {
    const res = await invoke(getSellQuote, { deviceId, variantId, answers: { condition: answer } });
    assert.equal(res.code, 200);
    assert.equal(res.body.quote.calculatedPrice, amount);
  }
});

test('submission endpoint independently rejects skipped answers, missing pickup date and changed estimates', async () => {
  const body = { deviceId, variantId, customerName: 'Test customer', pickupAddress: 'Test address', declaredImeiNumber: '000000000000000', pickupDate: getAvailablePickupDates(2)[0].date, answers: { condition: 'good' }, expectedEstimate: { basePrice: 10000, calculatedPrice: 10000 } };
  const missingAnswers = await invoke(submitSellRequest, { ...body, answers: {} });
  assert.equal(missingAnswers.code, 400);
  const missingDate = await invoke(submitSellRequest, { ...body, pickupDate: undefined });
  assert.equal(missingDate.code, 400);
  const stale = await invoke(submitSellRequest, { ...body, expectedEstimate: { basePrice: 10000, calculatedPrice: 9000 } });
  assert.equal(stale.code, 409);
});

test('submission keys reject query operators and oversized strings', async () => {
  const body = { deviceId, variantId, customerName: 'Test customer', pickupAddress: 'Test address', declaredImeiNumber: '000000000000000', pickupDate: getAvailablePickupDates(2)[0].date };
  for (const submissionKey of [{ $ne: null }, ['valid-key'], 'x'.repeat(100000), 'a'.repeat(15) + '!']) {
    const result = await invoke(submitSellRequest, { ...body, submissionKey });
    assert.equal(result.code, 400);
    assert.equal(result.body.message, 'Invalid submission key.');
  }
});

test('customer IMEI omission requires an explicit boolean skip and never accepts conflicting or oversized input', async t => {
  const body = { deviceId, variantId, customerName: 'Test customer', pickupAddress: 'Test address', pickupDate: getAvailablePickupDates(2)[0].date, answers: { condition: 'good' }, expectedEstimate: { basePrice: 10000, calculatedPrice: 10000 } };
  for (const fields of [{}, { declaredImeiSkipped: 'true' }, { declaredImeiSkipped: true, declaredImeiNumber: '111111111111111' }, { declaredImeiNumber: '1'.repeat(100000) }, { declaredImeiNumber: '11111111111111x' }, { declaredImeiNumber: { $ne: null } }]) {
    const response = await invoke(submitSellRequest, { ...body, ...fields });
    assert.equal(response.code, 400);
    assert.match(response.body.message, /IMEI/);
  }
  const Settings = require('../src/models/PickupScheduleSettings');
  t.mock.method(Settings, 'findById', () => ({ lean: async () => ({ leadHours: 0 }) }));
  let submitted;
  const captured = new Error('captured mocked submission');
  t.mock.method(Order, 'create', async data => { submitted = data; throw captured; });
  await assert.rejects(invoke(submitSellRequest, { ...body, declaredImeiSkipped: true }), error => error === captured);
  assert.equal(submitted.tradeInDetails.declaredImeiSkipped, true);
  assert.equal(submitted.tradeInDetails.declaredImeiNumber, undefined);
});
