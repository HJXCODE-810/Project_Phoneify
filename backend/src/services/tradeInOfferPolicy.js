function isTradeInPriceReleased(approval) {
  return ['offer-sent', 'customer-agreed', 'approved'].includes(approval?.approvalStatus);
}

function canRespondToTradeInOffer(order) {
  const details = order?.tradeInDetails;
  const negotiation = details?.negotiation;
  const history = negotiation?.history;
  const latest = Array.isArray(history) ? history[history.length - 1] : null;
  return order?.status === 'awaiting-customer-approval'
    && details?.priceApproval?.approvalStatus === 'offer-sent'
    && details?.cancellationRequest?.status !== 'requested'
    && Boolean(details?.verification?.verifiedAt) && Number.isFinite(details.verification.revisedPrice)
    && negotiation?.isActive === true && negotiation.status === 'admin-countered'
    && latest?.offeredBy === 'admin' && latest.response === 'pending'
    && Number.isFinite(latest.amount) && latest.amount >= 500;
}

function matchesExpectedOffer(negotiation, expected) {
  const history = Array.isArray(negotiation?.history) ? negotiation.history : [];
  const latest = history[history.length - 1];
  return Boolean(latest && expected && typeof expected === 'object' && !Array.isArray(expected)
    && Number.isSafeInteger(expected.offerCount) && expected.offerCount === history.length
    && expected.amount === latest.amount && expected.offeredBy === latest.offeredBy
    && latest.response === 'pending');
}

module.exports = { matchesExpectedOffer, isTradeInPriceReleased, canRespondToTradeInOffer };
