export const formatTradeInMoney = (amount) => typeof amount === 'number' && Number.isFinite(amount)
  ? `₹${amount.toLocaleString('en-IN')}` : 'Not recorded';

export function expectedTradeInOffer(order) {
  const history = order?.tradeInDetails?.negotiation?.history || [];
  const latest = history[history.length - 1];
  return latest ? { offerCount: history.length, amount: latest.amount, offeredBy: latest.offeredBy } : null;
}

export function getTradeInPrices(order) {
  const details = order?.tradeInDetails || {};
  const approval = details.priceApproval || {};
  const negotiation = details.negotiation || {};
  const last = negotiation.history?.[negotiation.history.length - 1];
  const initialAdminOffer = negotiation.history?.find((offer) => offer.offeredBy === 'admin')?.amount;
  const inspection = order?.status !== 'completed' && !negotiation.history?.length
    ? approval.afterVisitPrice ?? details.verification?.revisedPrice
    : undefined;
  const stages = {
    base: details.basePrice ?? details.approxPrice,
    estimate: approval.beforeVisitPrice ?? details.calculatedPrice,
    inspection,
    initialAdminOffer,
    proposed: negotiation.isActive && last?.response === 'pending' ? last.amount : undefined,
    agreed: negotiation.finalAgreedAmount,
    approved: order?.status === 'completed' ? approval.finalApprovedPrice : undefined,
  };
  if (order?.status === 'completed') return { ...stages, label: 'Final approved amount', amount: stages.approved };
  if (order?.status === 'awaiting-final-approval') return { ...stages, label: 'Final agreed amount', amount: stages.agreed };
  if (stages.proposed !== undefined) return { ...stages, label: last.offeredBy === 'customer' ? 'Your counter offer' : 'Proposed offer', amount: stages.proposed };
  if (stages.inspection !== undefined) return { ...stages, label: 'Inspection value', amount: stages.inspection };
  return { ...stages, label: 'Estimated offer', amount: stages.estimate };
}

export function getIdVerificationLabel(verification = {}) {
  if (!verification.isUploaded) return 'ID not uploaded';
  return verification.verifiedByAdmin ? 'ID verified' : 'ID uploaded — awaiting verification';
}

export function getTradeInProgress(order) {
  const labels = {
    pending: 'Requested', assigned: 'Executive assigned', 'picked-up': 'Inspection in progress',
    'in-verification': 'Inspection review', 'awaiting-customer-approval': 'Offer review',
    'awaiting-final-approval': 'Awaiting final approval', completed: 'Completed',
    cancelled: 'Cancelled', 'cancelled-by-customer': 'Cancelled by customer', delivered: 'Delivered (legacy)',
  };
  return labels[order.status] || order.status;
}
