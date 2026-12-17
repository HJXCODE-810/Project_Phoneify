const {
  validateSellAnswers,
  calculateConditionAdjustedQuote,
  snapshotSellQuestions,
} = require('./sellPricingService');

function shortLabel(value, fallback = 'Condition') {
  if (typeof value !== 'string') return fallback;
  return Array.from(value).filter((char) => char >= ' ' && char !== '\u007f').join('').slice(0, 70) || fallback;
}

function explainValuation(details = {}) {
  const approval = details.priceApproval || {};
  const verification = details.verification || {};
  const result = {
    initial: approval.beforeVisitPrice ?? details.calculatedPrice ?? null,
    inspected: null,
    offered: null,
    agreed: null,
    approved: null,
    changes: [],
    explanation: 'A complete saved inspection and pricing snapshot is not available.',
  };
  // Inspection results are reviewed by an admin before they are shared with the customer.
  if (!['offer-sent', 'customer-agreed', 'approved'].includes(approval.approvalStatus)) {
    result.explanation = 'The inspection offer has not been shared yet.';
    return result;
  }
  result.inspected = verification.verifiedAt ? verification.revisedPrice ?? null : null;
  result.offered = approval.afterVisitPrice ?? null;
  if (['customer-agreed', 'approved'].includes(approval.approvalStatus)) result.agreed = details.negotiation?.finalAgreedAmount ?? null;
  if (approval.approvalStatus === 'approved') result.approved = approval.finalApprovedPrice ?? null;
  const questions = snapshotSellQuestions(details.conditionRuleSnapshot || []);
  if (!questions.length || !verification.verifiedAt || !Number.isFinite(details.basePrice)
    || !Number.isFinite(result.initial) || !Number.isFinite(result.inspected)
    || validateSellAnswers(details.rawAnswers, questions).length
    || validateSellAnswers(verification.actualAnswers, questions).length) return result;

  const quote = calculateConditionAdjustedQuote({
    basePrice: details.basePrice,
    originalPrice: result.initial,
    declaredAnswers: details.rawAnswers,
    actualAnswers: verification.actualAnswers,
    questions,
  });
  if (quote.declaredQuote.finalPrice !== result.initial || quote.finalPrice !== result.inspected) {
    result.explanation = 'The saved amounts differ from the reconstructed rules. Review the order for details.';
    return result;
  }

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
  return result;
}

module.exports = { explainValuation, shortLabel };
