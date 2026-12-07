function matchesExpectedOffer(negotiation, expected) {
  const history = negotiation?.history || [];
  const latest = history[history.length - 1];
  return Boolean(latest && expected && typeof expected === 'object' && !Array.isArray(expected)
    && Number.isSafeInteger(expected.offerCount) && expected.offerCount === history.length
    && expected.amount === latest.amount && expected.offeredBy === latest.offeredBy
    && latest.response === 'pending');
}

module.exports = { matchesExpectedOffer };
