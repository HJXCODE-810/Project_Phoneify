export const ADMIN_ACTION_TYPES = [
  { key: 'cancellation', label: 'Cancellation review', action: 'Review cancellation' },
  { key: 'final', label: 'Final approval', action: 'Review final approval' },
  { key: 'counter', label: 'Counteroffer review', action: 'Review counteroffer' },
  { key: 'inspection', label: 'Inspection review', action: 'Review and send offer' },
  { key: 'assignment', label: 'Assignment needed', action: 'Assign executive' },
];

export function getAdminOrderAction(order) {
  if (!order?._id || ['completed', 'delivered', 'cancelled', 'cancelled-by-customer'].includes(order.status)) return null;
  const details = order.tradeInDetails || {};
  if (order.isTradeIn && details.cancellationRequest?.status === 'requested') return 'cancellation';
  if (order.isTradeIn) {
    const negotiation = details.negotiation;
    const latest = negotiation?.history?.at(-1);
    if (order.status === 'awaiting-final-approval' && negotiation?.status === 'agreed'
        && Number.isFinite(negotiation.finalAgreedAmount) && negotiation.finalAgreedAmount >= 500
        && (details.verification?.imeiMatchesDeclared !== false || details.verification.imeiMismatchReviewedBy)) return 'final';
    if (order.status === 'awaiting-customer-approval' && negotiation?.isActive
        && latest?.offeredBy === 'customer' && latest.response === 'pending') return 'counter';
    if (order.status === 'in-verification' && Number.isFinite(details.verification?.revisedPrice)
        && ['pending', 'declined'].includes(details.priceApproval?.approvalStatus)
        && !negotiation?.isActive) return 'inspection';
  }
  if (['pending', 'assigned'].includes(order.status) && !order.executiveId) return 'assignment';
  return null;
}

export function buildAdminActionQueue(orders) {
  const queue = orders.map(order => ({ order, action: getAdminOrderAction(order) })).filter(item => item.action);
  const counts = Object.fromEntries(ADMIN_ACTION_TYPES.map(type => [type.key, 0]));
  for (const item of queue) counts[item.action]++;
  const priority = Object.fromEntries(ADMIN_ACTION_TYPES.map((type, index) => [type.key, index]));
  queue.sort((a, b) => priority[a.action] - priority[b.action]);
  return { queue, counts };
}
