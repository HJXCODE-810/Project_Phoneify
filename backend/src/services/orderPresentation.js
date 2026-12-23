const { explainValuation } = require('./ariaValuationService');
const { isTradeInPriceReleased } = require('./tradeInOfferPolicy');

// Derive one display-only valuation from the saved evidence; never alter the stored order.
function presentOrder(order, { admin = false } = {}) {
  if (!order.isTradeIn || !order.tradeInDetails) return order;
  const plain = order.toObject ? order.toObject() : { ...order };
  const details = { ...plain.tradeInDetails };
  const approval = details.priceApproval || {};
  const released = isTradeInPriceReleased(approval);
  const valuation = explainValuation(details, { admin, status: order.status });
  if (!admin) {
    // Inspection evidence and operational notes stay on the server for every stage.
    delete details.verification;
    delete details.conditionRuleSnapshot;
    delete details.declaredImeiNumber;
    if (details.idDocument) {
      const { haveId, uploadedAt, idType, verifiedByAdmin } = details.idDocument;
      details.idDocument = { haveId, uploadedAt, idType, verifiedByAdmin };
    }
    details.priceApproval = {
      beforeVisitPrice: approval.beforeVisitPrice,
      approvalStatus: approval.approvalStatus,
      ...(released ? { afterVisitPrice: approval.afterVisitPrice, offerSentAt: approval.offerSentAt } : {}),
      ...(order.status === 'completed' && Number.isFinite(approval.finalApprovedPrice) ? { finalApprovedPrice: approval.finalApprovedPrice, approvedAt: approval.approvedAt } : {}),
    };
    if (!released) {
      delete details.negotiation;
    } else if (details.negotiation) {
      const { isActive, status, finalAgreedAmount, agreedAt, history } = details.negotiation;
      details.negotiation = {
        isActive, status,
        ...(['customer-agreed', 'approved'].includes(approval.approvalStatus) ? { finalAgreedAmount, agreedAt } : {}),
        history: Array.isArray(history) ? history.map(({ offeredBy, amount, notes, offeredAt, respondedAt, response }) => (
          { offeredBy, amount, notes, offeredAt, respondedAt, response }
        )) : [],
      };
    }
  }
  return { ...plain, tradeInDetails: details, valuation };
}

module.exports = { presentOrder };
