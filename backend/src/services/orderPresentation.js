const { explainValuation } = require('./ariaValuationService');

// Derive one display-only valuation from the saved evidence; never alter the stored order.
function presentOrder(order, { admin = false } = {}) {
  if (!order.isTradeIn || !order.tradeInDetails) return order;
  const plain = order.toObject ? order.toObject() : { ...order };
  const details = { ...plain.tradeInDetails };
  const approval = details.priceApproval || {};
  const released = ['offer-sent', 'customer-agreed', 'approved'].includes(approval.approvalStatus);
  const valuation = explainValuation(details, { admin, status: order.status });
  if (!admin && !released) {
    delete details.verification;
    details.priceApproval = {
      beforeVisitPrice: approval.beforeVisitPrice,
      approvalStatus: approval.approvalStatus,
      ...(order.status === 'completed' && Number.isFinite(approval.finalApprovedPrice) ? { finalApprovedPrice: approval.finalApprovedPrice, approvedAt: approval.approvedAt } : {}),
    };
  }
  return { ...plain, tradeInDetails: details, valuation };
}

module.exports = { presentOrder };
