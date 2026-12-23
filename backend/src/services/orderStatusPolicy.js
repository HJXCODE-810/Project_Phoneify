const manualTransitions = require('../../../shared/adminManualOrderTransitions.json');

const TERMINAL_ORDER_STATUSES = new Set([
  'completed',
  'delivered',
  'cancelled',
  'cancelled-by-customer',
]);

const CANCELLED_ORDER_STATUSES = new Set(['cancelled', 'cancelled-by-customer']);

const VALID_ORDER_STATUSES = [
  'pending',
  'assigned',
  'picked-up',
  'in-verification',
  'awaiting-customer-approval',
  'awaiting-final-approval',
  'completed',
  'delivered',
  'cancelled',
  'cancelled-by-customer',
];

// Assignment, pickup, delivery, inspection and agreement have dedicated owners.
function getAdminManualTransitions(order) {
  if (!order || isTerminalOrderStatus(order) || hasPendingCancellationRequest(order)) return [];
  return manualTransitions[order.isTradeIn ? 'tradeIn' : 'purchase'][order.status] || [];
}

function isTerminalOrderStatus(order) {
  return TERMINAL_ORDER_STATUSES.has(order?.status);
}

function isCancelledStatus(status) {
  return CANCELLED_ORDER_STATUSES.has(status);
}

function hasPendingCancellationRequest(order) {
  return order?.isTradeIn === true && order.tradeInDetails?.cancellationRequest?.status === 'requested';
}

module.exports = {
  getAdminManualTransitions,
  hasPendingCancellationRequest,
  isCancelledStatus,
  isTerminalOrderStatus,
  VALID_ORDER_STATUSES,
};
