const {
  validateSellAnswers,
  calculateConditionAdjustedQuote,
  snapshotSellQuestions,
} = require('./sellPricingService');
const { isTradeInPriceReleased, canRespondToTradeInOffer } = require('./tradeInOfferPolicy');

function shortLabel(value, fallback = 'Condition') {
  if (typeof value !== 'string') return fallback;
  return Array.from(value).filter((char) => char >= ' ' && char !== '\u007f').join('').slice(0, 70) || fallback;
}

function explainValuation(details = {}, { admin = false, status } = {}) {
  const approval = details.priceApproval || {};
  const verification = details.verification || {};
  const result = {
    initial: approval.beforeVisitPrice ?? details.calculatedPrice ?? null,
    inspected: null,
    offered: null,
    initialAdminOffer: null,
    currentOffer: null,
    currentOfferedBy: null,
    agreed: null,
    approved: null,
    changes: [],
    explanation: 'A complete saved inspection and pricing snapshot is not available.',
  };
  // Inspection results are reviewed by an admin before they are shared with the customer.
  const released = isTradeInPriceReleased(approval);
  if (status === 'completed' && Number.isFinite(approval.finalApprovedPrice)) result.approved = approval.finalApprovedPrice;
  if (!released && !admin) {
    result.explanation = result.approved === null ? 'The inspection offer has not been shared yet.' : 'A final approved amount is recorded; the inspection evidence is not available to share.';
    return result;
  }
  result.inspected = verification.verifiedAt ? verification.revisedPrice ?? null : null;
  const history = Array.isArray(details.negotiation?.history) ? details.negotiation.history : [];
  const last = history[history.length - 1];
  if (released) {
    result.offered = approval.afterVisitPrice ?? null;
    result.initialAdminOffer = history.find((offer) => offer.offeredBy === 'admin')?.amount ?? null;
    if (canRespondToTradeInOffer({ status, tradeInDetails: details })
      || (status === 'awaiting-customer-approval' && approval.approvalStatus === 'offer-sent'
        && Boolean(verification.verifiedAt) && Number.isFinite(verification.revisedPrice)
        && details.negotiation?.isActive && details.negotiation.status === 'admin-reviewing'
        && last?.offeredBy === 'customer' && last.response === 'pending' && Number.isFinite(last.amount) && last.amount >= 500
        && details.cancellationRequest?.status !== 'requested')) {
      result.currentOffer = last.amount;
      result.currentOfferedBy = last.offeredBy;
    }
  }
  if (['customer-agreed', 'approved'].includes(approval.approvalStatus)) result.agreed = details.negotiation?.finalAgreedAmount ?? null;
  if (approval.approvalStatus === 'approved') result.approved = approval.finalApprovedPrice ?? null;
  // Older orders may have had the inspection price replaced by an admin offer or agreed amount.
  const overwrittenInspection = Number.isFinite(result.inspected) && (
    (Number.isFinite(result.offered) && result.inspected === result.offered)
    || (Number.isFinite(result.agreed) && result.inspected === result.agreed)
  );
  const questions = snapshotSellQuestions(details.conditionRuleSnapshot || []);
  if (!questions.length || !verification.verifiedAt || !Number.isFinite(details.basePrice)
    || !Number.isFinite(result.initial) || !Number.isFinite(result.inspected)
    || validateSellAnswers(details.rawAnswers, questions).length
    || validateSellAnswers(verification.actualAnswers, questions).length) {
    if (overwrittenInspection) result.inspected = null;
    return result;
  }

  const quote = calculateConditionAdjustedQuote({
    basePrice: details.basePrice,
    originalPrice: result.initial,
    declaredAnswers: details.rawAnswers,
    actualAnswers: verification.actualAnswers,
    questions,
  });
  if (quote.declaredQuote.finalPrice !== result.initial) {
    result.inspected = null;
    result.explanation = 'The saved amounts differ from the reconstructed rules. Review the order for details.';
    return result;
  }
  const reconstructedInspection = quote.finalPrice !== result.inspected && overwrittenInspection;
  if (quote.finalPrice !== result.inspected && !reconstructedInspection) {
    result.inspected = null;
    result.explanation = 'The saved amounts differ from the reconstructed rules. Review the order for details.';
    return result;
  }
  if (reconstructedInspection) result.inspected = quote.finalPrice;

  for (const question of questions) {
    const before = quote.declaredQuote.answers[question.key];
    const after = quote.actualQuote.answers[question.key];
    const beforeKeys = (Array.isArray(before) ? [...before] : [before]).sort();
    const afterKeys = (Array.isArray(after) ? [...after] : [after]).sort();
    if (JSON.stringify(beforeKeys) === JSON.stringify(afterKeys)) continue;
    const labels = (keys) => keys.map((key) => shortLabel(question.options.find((option) => option.key === key)?.label, 'Recorded option'));
    const sum = (items) => items.filter((item) => item.questionKey === question.key).reduce((total, item) => total + item.deduction, 0);
    result.changes.push({
      question: shortLabel(question.title),
      before: labels(beforeKeys),
      after: labels(afterKeys),
      deductionChange: sum(quote.actualQuote.breakdown) - sum(quote.declaredQuote.breakdown),
    });
  }
  result.explanation = 'Calculated using the rules saved with this request. Positive deduction changes reduce the offer. A minimum payout can affect the final amount.';
  if (reconstructedInspection) result.explanation += ' The inspection value was reconstructed from the saved rules because the recorded value matched a later offer.';
  return result;
}

module.exports = { explainValuation, shortLabel };
