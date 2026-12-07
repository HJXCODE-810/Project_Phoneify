const assert = require('node:assert/strict');
const { test } = require('node:test');
const { matchesExpectedOffer } = require('../src/services/tradeInOfferPolicy');
const errorHandler = require('../src/middlewares/errorHandler');

test('responses require the exact pending offer the user reviewed', () => {
  const negotiation = { history: [{ offeredBy: 'admin', amount: 25000, response: 'pending' }] };
  const expected = { offerCount: 1, offeredBy: 'admin', amount: 25000 };
  assert.equal(matchesExpectedOffer(negotiation, expected), true);
  for (const value of [null, [], {}, { ...expected, amount: 26000 }, { ...expected, offeredBy: 'customer' }, { ...expected, offerCount: 2 }]) assert.equal(matchesExpectedOffer(negotiation, value), false);
  negotiation.history[0].response = 'accepted';
  assert.equal(matchesExpectedOffer(negotiation, expected), false);
  negotiation.history.push({ offeredBy: 'admin', amount: 25000, response: 'pending' });
  assert.equal(matchesExpectedOffer(negotiation, expected), false);
});

test('concurrent order changes return a reviewable conflict instead of a generic error', () => {
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  errorHandler({ name: 'VersionError' }, {}, res, () => assert.fail('Conflict must be handled'));
  assert.equal(res.code, 409);
  assert.match(res.body.message, /Refresh and review/);
});
