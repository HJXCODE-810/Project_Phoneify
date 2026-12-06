const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildBuyCatalog } = require('../src/services/buyCatalogService');
const { getStorageKey, normalizeStorageLabel, parseStorageLabel } = require('../src/services/phoneStorage');

test('storage values normalize numeric GB/TB input and equivalent 1024 GB labels', () => {
  assert.equal(normalizeStorageLabel('512', 'GB'), '512 GB');
  assert.equal(normalizeStorageLabel('1', 'TB'), '1 TB');
  assert.equal(normalizeStorageLabel('1024GB'), '1 TB');
  assert.equal(getStorageKey('1 TB'), getStorageKey('1024 GB'));
  assert.deepEqual(parseStorageLabel('512GB'), { amount: '512', unit: 'GB' });
  assert.deepEqual(parseStorageLabel('1TB'), { amount: '1', unit: 'TB' });
  assert.equal(normalizeStorageLabel('0 GB'), null);
  assert.equal(normalizeStorageLabel('512 MB'), null);
  assert.equal(normalizeStorageLabel(`9${' '.repeat(10000)}GB`), null);
});

test('Buy catalog groups one model with storage variants and counts matching physical units', () => {
  const phones = [
    { _id: '512-a', model: 'iPhone 17', storage: '512GB', condition: 'Like New', price: 78000, details: [{ _id: 'detail-a', label: 'Battery health', value: '90%' }], isListed: true, isAvailable: true },
    { _id: '512-b', model: 'Apple iPhone 17', storage: '512 GB', condition: 'Like New', price: 78000, details: [{ _id: 'detail-b', label: 'Battery health', value: '90%' }], isListed: true, isAvailable: false },
    { _id: '512-c', model: 'iPhone 17', storage: '512 GB', condition: 'Good', price: 74000, details: [], isListed: true, isAvailable: true },
    { _id: '1tb-a', model: 'iPhone 17', storage: '1TB', condition: 'Good', price: 82000, details: [], isListed: true, isAvailable: true },
    { _id: 'hidden', model: 'iPhone 17', storage: '256 GB', condition: 'Good', price: 70000, details: [], isListed: false, isAvailable: false },
  ];

  const [product] = buildBuyCatalog(phones);
  assert.equal(buildBuyCatalog(phones).length, 1);
  assert.equal(product.model, 'iPhone 17');
  assert.equal(product.availableUnits, 3);
  assert.deepEqual(product.variants.map((variant) => variant.storageLabel).sort(), ['1 TB', '512 GB']);

  const halfTerabyte = product.variants.find((variant) => variant.storageLabel === '512 GB');
  assert.equal(halfTerabyte.totalUnits, 3);
  assert.equal(halfTerabyte.availableUnits, 2);
  assert.equal(halfTerabyte.offers.length, 2);
  const likeNewOffer = halfTerabyte.offers.find((offer) => offer.condition === 'Like New');
  assert.equal(likeNewOffer.totalUnits, 2);
  assert.equal(likeNewOffer.availableUnits, 1);
  assert.equal(likeNewOffer.samplePhone._id, '512-a');
});

test('admin Buy catalog grouping reports hidden units without counting them as listed stock', () => {
  const products = buildBuyCatalog([
    { _id: 'listed', model: 'iPhone 17', storage: '512 GB', isListed: true, isAvailable: false },
    { _id: 'hidden', model: 'Apple iPhone 17', storage: '1 TB', isListed: false, isAvailable: false },
  ], { includeHidden: true });

  assert.equal(products.length, 1);
  assert.equal(products[0].totalUnits, 1);
  assert.equal(products[0].availableUnits, 0);
  const hiddenVariant = products[0].variants.find((variant) => variant.storageLabel === '1 TB');
  assert.equal(hiddenVariant.totalUnits, 0);
  assert.equal(hiddenVariant.hiddenUnits, 1);
});
