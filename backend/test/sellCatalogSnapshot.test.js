const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSellCatalogSnapshot } = require('../src/services/sellCatalogSnapshot');

test('sell catalog shows live matching buy stock and trade-in order counts', () => {
  const devices = [{
    _id: 'sell-device-1',
    model: 'iphone-15-pro',
    displayName: 'iPhone 15 Pro',
    slug: 'iphone-15-pro',
    variants: [{ storageLabel: '128 GB', approxPrice: 50000 }],
  }];
  const phones = [
    { model: 'Apple iPhone 15 Pro', storage: '128GB', isAvailable: true, isListed: true },
    { model: 'iPhone 15 Pro', storage: '128 GB', isAvailable: false, isListed: true },
    { model: 'iPhone 15 Pro', storage: '128GB', isAvailable: true, isListed: false },
    { model: 'iPhone 15', storage: '128GB', isAvailable: true, isListed: true },
  ];
  const orders = [
    { _id: 'trade-1', isTradeIn: true, status: 'completed', tradeInDetails: { deviceId: 'sell-device-1' } },
    { _id: 'trade-2', isTradeIn: true, status: 'pending', tradeInDetails: { deviceId: 'sell-device-1' } },
    { _id: 'trade-3', isTradeIn: true, status: 'cancelled', tradeInDetails: { deviceId: 'sell-device-1' } },
    { _id: 'legacy-1', isTradeIn: true, status: 'completed', tradeInDetails: { model: 'Apple iPhone 15 Pro' } },
    { _id: 'purchase-1', isTradeIn: false, status: 'completed', tradeInDetails: { deviceId: 'sell-device-1' } },
  ];

  const [device] = buildSellCatalogSnapshot(devices, phones, orders);

  assert.equal(device.soldCount, 2);
  assert.equal(device.tradeInOrderCount, 3);
  assert.deepEqual(device.inventory, {
    procuredUnits: 3,
    totalUnits: 2,
    hiddenUnits: 1,
    availableUnits: 1,
    isAvailable: true,
    variants: [{ storageLabel: '128 GB', approxPrice: 50000, inventory: { totalUnits: 2, availableUnits: 1 } }],
  });
});

test('buy-only models are surfaced in sell management without creating trade-in catalog entries', () => {
  const [device] = buildSellCatalogSnapshot(
    [],
    [
      { model: 'iPhone 13 mini', storage: '128GB', isAvailable: false, isListed: true },
      { model: 'Apple iPhone 13 mini', storage: '256 GB', isAvailable: true, isListed: true },
    ],
    [],
    { includeBuyOnlyModels: true }
  );

  assert.equal(device.hasSellCatalogEntry, false);
  assert.equal(device.inventory.procuredUnits, 2);
  assert.equal(device.inventory.availableUnits, 1);
  assert.equal(device.variants.length, 2);
});

test('hidden legacy and availability-unset records follow Buy page stock rules', () => {
  const [device] = buildSellCatalogSnapshot(
    [{ _id: 'sell-device-3', model: 'iphone-12' }],
    [
      { model: 'iPhone 12', storage: '64GB', isAvailable: false },
      { model: 'iPhone 12', storage: '128GB', isListed: true },
    ],
    []
  );

  assert.equal(device.inventory.procuredUnits, 2);
  assert.equal(device.inventory.totalUnits, 1);
  assert.equal(device.inventory.hiddenUnits, 1);
  assert.equal(device.inventory.availableUnits, 0);
});

test('public sell catalog counts stay live without exposing buy inventory details', () => {
  const [device] = buildSellCatalogSnapshot(
    [{ _id: 'sell-device-4', model: 'iphone-11', soldCount: 9, variants: [{ storageLabel: '64GB', approxPrice: 10000 }] }],
    [],
    [
      { isTradeIn: true, status: 'completed', tradeInDetails: { deviceId: 'sell-device-4' } },
      { isTradeIn: true, status: 'pending', tradeInDetails: { deviceId: 'sell-device-4' } },
    ],
    { includeInventory: false }
  );

  assert.equal(device.soldCount, 1);
  assert.equal(device.tradeInOrderCount, 2);
  assert.equal(Object.hasOwn(device, 'inventory'), false);
});

test('sell catalog marks the model out of stock when every listed unit is unavailable', () => {
  const [device] = buildSellCatalogSnapshot(
    [{ _id: 'sell-device-2', model: 'iphone-14', variants: [{ storageLabel: '256GB' }] }],
    [{ model: 'iPhone 14', storage: '256 GB', isAvailable: false, isListed: true }],
    []
  );

  assert.equal(device.inventory.totalUnits, 1);
  assert.equal(device.inventory.availableUnits, 0);
  assert.equal(device.inventory.isAvailable, false);
});



test('buy-only storage appears in admin inventory without becoming a trade-in quote variant', () => {
  const [row] = buildSellCatalogSnapshot(
    [{ _id: 'sell-17', model: 'iPhone 17', variants: [{ storageLabel: '512 GB' }] }],
    [{ model: 'iPhone 17', storage: '1TB', isListed: true, isAvailable: true }], []
  );
  assert.equal(row.variants.length, 1);
  assert.equal(row.inventory.variants.length, 2);
  const variant = row.inventory.variants.find((entry) => entry.storageLabel === '1 TB');
  assert.deepEqual(variant.inventory, { totalUnits: 1, availableUnits: 1 });
});
