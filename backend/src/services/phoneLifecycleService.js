const OPERATIONS = ['refurbishing', 'refurbished', 'qc-passed'];

function lifecycleSummary(order) {
  const details = order.tradeInDetails || {};
  const events = order.lifecycleEvents || [];
  const cancelled = ['cancelled', 'cancelled-by-customer'].includes(order.status);
  const timeline = [
    { key: 'requested', label: 'Trade-in requested', at: order.createdAt },
    { key: 'inspected', label: 'Inspection recorded', at: details.verification?.verifiedAt },
    { key: 'offered', label: 'Admin offer sent', at: details.priceApproval?.offerSentAt },
    { key: 'agreed', label: 'Amount agreed', at: details.negotiation?.agreedAt },
    { key: 'approved', label: 'Final admin approval', at: details.priceApproval?.approvedAt },
  ].map((entry) => ({ ...entry, at: entry.at || null }));
  const operationLabels = { 'payout-demo': 'Payout simulation recorded', refurbishing: 'Refurbishment started', refurbished: 'Refurbishment completed', 'qc-passed': 'QC passed — ready for inventory' };
  return {
    id: String(order._id), model: details.model || 'Trade-in device', storage: details.storage || '',
    status: order.status, cancelled, revision: events.length, timeline,
    operations: events.map((event) => ({ stage: event.stage, label: operationLabels[event.stage], at: event.recordedAt, recordedBy: String(event.recordedBy) })),
    nextStage: order.status === 'completed' ? OPERATIONS.find((stage) => !events.some((event) => event.stage === stage)) || null : null,
    canSimulatePayout: order.status === 'completed' && !events.some((event) => event.stage === 'payout-demo'),
  };
}

function validateLifecycleAction(order, body) {
  if (!body || typeof body !== 'object' || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) {
    return { status: 400, message: 'A valid lifecycle revision is required.' };
  }
  if (!['payout-demo', ...OPERATIONS].includes(body.stage)) return { status: 400, message: 'Invalid lifecycle stage.' };
  if (!order.isTradeIn || order.status !== 'completed') return { status: 409, message: 'Operational tracking starts only after final trade-in completion.' };
  const summary = lifecycleSummary(order);
  if (summary.revision !== body.expectedRevision) return { status: 409, message: 'Lifecycle changed. Refresh before recording another step.' };
  if (body.stage === 'payout-demo' ? !summary.canSimulatePayout : body.stage !== summary.nextStage) {
    return { status: 409, message: 'Record the next pending step; completed steps cannot be overwritten.' };
  }
  return null;
}

module.exports = { lifecycleSummary, validateLifecycleAction };
