const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildCustomerSellCatalog } = require('../src/services/customerSellCatalog');

test('member sell catalog only includes admin-enabled models and storage variants', () => {
  const devices = [
    {
      _id: 'active-device',
      isActive: true,
      coverImage: 'https://res.cloudinary.com/phoneify/image/upload/iphone-15.jpg',
      variants: [
        { _id: 'active-variant', storageLabel: '128 GB', isActive: true },
        { _id: 'hidden-variant', storageLabel: '256 GB', isActive: false },
        { _id: 'legacy-variant', storageLabel: '512 GB' },
      ],
    },
    { _id: 'disabled-device', isActive: false, variants: [{ _id: 'variant', isActive: true }] },
    { _id: 'no-active-variants', isActive: true, variants: [{ _id: 'hidden-only', isActive: false }] },
  ];

  const catalog = buildCustomerSellCatalog(devices);

  assert.deepEqual(catalog.map((device) => device._id), ['active-device']);
  assert.deepEqual(catalog[0].variants.map((variant) => variant._id), ['active-variant', 'legacy-variant']);
  assert.equal(catalog[0].coverImage, devices[0].coverImage);
  assert.equal(devices[0].variants.length, 3, 'filtering does not mutate the stored catalog data');
});

test('member sell catalog returns an empty list when there are no devices or active variants', () => {
  assert.deepEqual(buildCustomerSellCatalog([]), []);
  assert.deepEqual(buildCustomerSellCatalog([{ isActive: true, variants: [] }]), []);
  assert.deepEqual(buildCustomerSellCatalog([{ isActive: true, variants: [{ isActive: false }] }]), []);
});
