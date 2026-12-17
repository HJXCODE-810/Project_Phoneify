const assert = require('node:assert/strict');
const { test } = require('node:test');
const { validSourceId, validateTradeInSource } = require('../src/services/tradeInInventoryService');
const Phone = require('../src/models/Phone');

const source = { isTradeIn: true, status: 'completed', lifecycleEvents: [{ stage: 'qc-passed' }],
  tradeInDetails: { model: 'Apple iPhone 13', storage: '1024 GB' } };

test('only a completed, QC-passed matching trade-in can be linked', () => {
  assert.equal(validateTradeInSource(source, 'iPhone 13', '1 TB'), null);
  for (const order of [null, { ...source, isTradeIn: false }, { ...source, status: 'pending' }, { ...source, lifecycleEvents: [] }]) {
    assert.match(validateTradeInSource(order, 'iPhone 13', '1 TB'), /QC-passed/);
  }
  assert.match(validateTradeInSource(source, 'iPhone 14', '1 TB'), /match/);
  assert.match(validateTradeInSource(source, 'iPhone 13', '256 GB'), /match/);
  assert.equal(validSourceId('a'.repeat(24)), true);
  for (const id of [null, { $ne: null }, 'a'.repeat(100000), 'z'.repeat(24)]) assert.equal(validSourceId(id), false);
});

test('source links are private and unique even for retained inventory records', () => {
  assert.equal(Phone.schema.path('sourceTradeInOrderId').options.select, false);
  const index = Phone.schema.indexes().find(([, options]) => options.name === 'phone_source_trade_in_unique');
  assert.equal(index[1].unique, true);
  assert.deepEqual(index[1].partialFilterExpression, { sourceTradeInOrderId: { $type: 'objectId' } });
});
