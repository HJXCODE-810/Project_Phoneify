const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
const Phone = require('../src/models/Phone');
const { releasePurchaseReservation } = require('../src/services/inventoryService');

const originalUpdateOne = Phone.updateOne;

afterEach(() => {
  Phone.updateOne = originalUpdateOne;
});

test('cancelling a purchase releases only its unavailable physical unit', async () => {
  let call;
  Phone.updateOne = async (...args) => { call = args; };

  await releasePurchaseReservation({ isTradeIn: false, phoneId: { _id: 'phone-unit-1' } });

  assert.deepEqual(call, [
    { _id: 'phone-unit-1', isAvailable: false },
    { $set: { isAvailable: true } },
  ]);
});

test('trade-in cancellations do not change resale inventory', async () => {
  let calls = 0;
  Phone.updateOne = async () => { calls += 1; };

  await releasePurchaseReservation({ isTradeIn: true, phoneId: 'phone-unit-2' });

  assert.equal(calls, 0);
});
