const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  MAX_SELL_MODEL_LENGTH,
  buildSellDisplayName,
  getLegacySellModelNames,
  normalizeSellModel,
  slugifySellModel,
} = require('../src/services/sellDeviceName');

test('sell model normalization and slug generation preserve expected Apple and Android names', () => {
  const model = normalizeSellModel('  Apple   iPhone 17 Pro  ');
  assert.equal(model, 'Apple iPhone 17 Pro');
  assert.equal(slugifySellModel(model), 'apple-iphone-17-pro');
  assert.equal(buildSellDisplayName('Apple', 'iphone-17'), 'Apple iPhone-17');
  assert.equal(buildSellDisplayName('Android', 'Samsung   Galaxy S25'), 'Samsung Galaxy S25');
  assert.equal(slugifySellModel('Écho---Phone'), 'echo-phone');
});

test('legacy sell model lookup uses bounded literal names, including regex characters', () => {
  assert.deepEqual(getLegacySellModelNames({ displayName: 'Apple iPhone (15)+', model: 'iPhone (15)+' }),
    ['Apple iPhone (15)+', 'iPhone (15)+']);
  assert.deepEqual(getLegacySellModelNames({ displayName: 'x'.repeat(100000), model: { $ne: null } }), []);
  assert.deepEqual(getLegacySellModelNames({ displayName: ' iPhone 15 ', model: 'iPhone 15' }), ['iPhone 15']);
});

test('sell model normalization rejects excessively long uncontrolled values in bounded work', () => {
  const maliciousModel = `iPhone${'-'.repeat(100000)}`;
  assert.equal(normalizeSellModel(maliciousModel), null);
  assert.equal(slugifySellModel(maliciousModel), '');
  assert.equal(normalizeSellModel('A'.repeat(MAX_SELL_MODEL_LENGTH)), 'A'.repeat(MAX_SELL_MODEL_LENGTH));
  assert.equal(normalizeSellModel('A'.repeat(MAX_SELL_MODEL_LENGTH + 1)), null);
});
