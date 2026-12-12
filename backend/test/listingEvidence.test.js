const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeDetails, recordDetailChecks, toBuyerDetails } = require('../src/services/listingEvidenceService');
const { buildBuyCatalog } = require('../src/services/buyCatalogService');

test('legacy details stay unverified; explicit checks require a bounded method and ignore forged audit fields', () => {
  const legacy = [{ label: 'Battery health', value: '86%' }];
  assert.deepEqual(normalizeDetails(legacy).details, legacy);
  for (const checkMethod of [undefined, '', '   ', 'a'.repeat(161), {}]) {
    assert.ok(normalizeDetails([{ ...legacy[0], evidence: 'admin-checked', checkMethod }]).error);
  }
  assert.ok(normalizeDetails([{ ...legacy[0], evidence: 'certified' }]).error);
  const details = normalizeDetails([{ ...legacy[0], evidence: 'admin-checked', checkMethod: ' Settings ', checkedAt: 'forged', checkedBy: 'forged' }]).details;
  assert.deepEqual(details, [{ ...legacy[0], evidence: 'admin-checked', checkMethod: 'Settings' }]);
  const now = new Date('2026-12-12T08:00:00Z');
  const recorded = recordDetailChecks(details, 'real-admin', now);
  assert.equal(recorded[0].checkedAt, now);
  assert.equal(recorded[0].checkedBy, 'real-admin');
  assert.deepEqual(recordDetailChecks(legacy, 'real-admin', now), legacy);
});

test('buyer details omit admin identity and ignore incomplete check provenance', () => {
  const detail = { label: 'Battery health', value: '86%', evidence: 'admin-checked', checkMethod: 'Read Settings', checkedBy: 'PRIVATE', checkedAt: new Date() };
  const result = toBuyerDetails([detail]);
  assert.equal(result[0].evidence, 'admin-checked');
  assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  assert.deepEqual(toBuyerDetails([{ ...detail, checkedAt: undefined }]), [{ label: detail.label, value: detail.value }]);
});

test('catalog does not mix checked and entered units in one offer', () => {
  const base = { model: 'iPhone 13', storage: '128GB', condition: 'Good', price: 25000, isListed: true, isAvailable: true };
  const entered = { label: 'Battery health', value: '86%' };
  const checked = { ...entered, evidence: 'admin-checked', checkMethod: 'Read Settings', checkedAt: new Date(), checkedBy: 'PRIVATE' };
  const products = buildBuyCatalog([{ ...base, _id: 'entered', details: [entered] }, { ...base, _id: 'checked', details: [checked] }]);
  const offers = products[0].variants[0].offers;
  assert.equal(offers.length, 2);
  assert.ok(offers.every((offer) => offer.availableUnits === 1));
  assert.equal(JSON.stringify(products).includes('PRIVATE'), false);
});

test('audit timestamps do not become part of the restock request fingerprint input', () => {
  const input = [{ label: 'Accessories', value: 'Charger', evidence: 'admin-checked', checkMethod: 'Visual check' }];
  const first = recordDetailChecks(normalizeDetails(input).details, 'admin', new Date('2026-01-01'));
  const retry = recordDetailChecks(normalizeDetails(input).details, 'admin', new Date('2026-01-02'));
  assert.notDeepEqual(first, retry);
  assert.deepEqual(normalizeDetails(first).details, normalizeDetails(retry).details);
});
