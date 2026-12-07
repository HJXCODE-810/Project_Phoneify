const assert = require('node:assert/strict');
const { test } = require('node:test');
const { refreshBuyStockAlert, variantKeyFor } = require('../src/services/buyStockAlertService');

process.env.ADMIN_NOTIFICATION_EMAIL = '';

function createHarness(initialUnits) {
  let units = initialUnits;
  const records = new Map();
  const emails = [];
  const PhoneModel = {
    find(filter) {
      assert.deepEqual(filter, { inventoryRemoved: { $ne: true } });
      return { select() { return this; }, lean: async () => units };
    },
  };
  const AlertModel = {
    async findOne({ variantKey }) { return records.get(variantKey) || null; },
    async create(record) {
      if (records.has(record.variantKey)) {
        const error = new Error('duplicate');
        error.code = 11000;
        throw error;
      }
      const created = { ...record };
      records.set(record.variantKey, created);
      return created;
    },
    async findOneAndUpdate(filter, update) {
      const record = records.get(filter.variantKey);
      if (!record) return null;
      if (filter.isActive !== undefined && record.isActive !== filter.isActive) return null;
      if (filter.notificationError?.$ne === '' && !record.notificationError) return null;
      Object.assign(record, update.$set);
      return record;
    },
    async updateOne(filter, update, options = {}) {
      let record = records.get(filter.variantKey);
      if (!record && options.upsert) {
        record = { variantKey: filter.variantKey };
        records.set(filter.variantKey, record);
      }
      if (record) Object.assign(record, update.$set);
      return { acknowledged: true };
    },
  };
  const UserModel = { find: async () => [{ email: 'admin@example.test' }] };
  const sendEmailFn = async (...args) => { emails.push(args); };
  return {
    records,
    emails,
    setUnits(nextUnits) { units = nextUnits; },
    refresh: (model = 'iPhone 17', storage = '512 GB', send = sendEmailFn) => refreshBuyStockAlert({
      model, storage, PhoneModel, AlertModel, UserModel, sendEmailFn: send,
    }),
  };
}

test('buy stockout email is deduplicated until a restock resolves the alert', async () => {
  const soldUnit = { model: 'iPhone 17', storage: '512 GB', isListed: true, isAvailable: false };
  const harness = createHarness([soldUnit]);
  const first = await harness.refresh();
  const second = await harness.refresh();

  assert.equal(first.alerted, true);
  assert.equal(second.alerted, false);
  assert.equal(harness.emails.length, 1);
  assert.equal(harness.emails[0].length, 4);
  assert.match(harness.emails[0][1], /iPhone 17 512 GB/);
  assert.match(harness.emails[0][3], /Buy Inventory Management/);

  harness.setUnits([{ ...soldUnit, isAvailable: true }]);
  await harness.refresh();
  assert.equal(harness.records.get(variantKeyFor('iPhone 17', '512 GB')).isActive, false);

  harness.setUnits([soldUnit]);
  const afterRestockSellout = await harness.refresh();
  assert.equal(afterRestockSellout.alerted, true);
  assert.equal(harness.emails.length, 2);
});

test('hidden stock does not trigger a Buy stockout notification', async () => {
  const harness = createHarness([{ model: 'iPhone 17', storage: '512 GB', isListed: false, isAvailable: false }]);
  const result = await harness.refresh();

  assert.equal(result.alerted, false);
  assert.equal(harness.emails.length, 0);
});

test('variant keys match catalog model and storage normalization', () => {
  assert.equal(variantKeyFor('Apple iPhone 17', '512 GB'), variantKeyFor('iPhone 17 Apple', '512GB'));
});

test('failed stockout email is retried on a later inventory refresh', async () => {
  const harness = createHarness([{ model: 'iPhone 17', storage: '512 GB', isListed: true, isAvailable: false }]);
  let attempts = 0;
  const failOnce = async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('temporary mail failure');
  };

  await harness.refresh('iPhone 17', '512 GB', failOnce);
  const retry = await harness.refresh('iPhone 17', '512 GB', failOnce);

  assert.equal(retry.alerted, true);
  assert.equal(attempts, 2);
});
