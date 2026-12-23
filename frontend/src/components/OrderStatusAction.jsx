import React, { useState } from 'react';
import manualTransitions from '../../../shared/adminManualOrderTransitions.json';

export const ADMIN_ORDER_STATUS_OPTIONS = [
  ['pending', 'Pending'],
  ['assigned', 'Assigned'],
  ['picked-up', 'Picked Up'],
  ['in-verification', 'In Verification'],
  ['awaiting-customer-approval', 'Awaiting Approval'],
  ['awaiting-final-approval', 'Awaiting Final Approval'],
  ['completed', 'Completed'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
  ['cancelled-by-customer', 'Cancelled by Customer'],
];

export function getOrderStatusLockReason(order) {
  if (['cancelled', 'cancelled-by-customer'].includes(order.status)) return 'Cancelled status is locked';
  if (order.status === 'completed') return 'Completed status is locked';
  if (order.status === 'delivered') return 'Delivered status is locked';
  if (order.isTradeIn && order.tradeInDetails?.cancellationRequest?.status === 'requested') {
    return 'Review the pending cancellation request first';
  }
  if (order.isTradeIn && order.status === 'awaiting-final-approval') return 'The agreed trade-in amount is waiting for final admin approval';
  return null;
}

export default function OrderStatusAction({ order, onChange }) {
  const [busy, setBusy] = useState(false);
  const lockReason = getOrderStatusLockReason(order);
  const allowed = lockReason ? [] : manualTransitions[order.isTradeIn ? 'tradeIn' : 'purchase'][order.status] || [];
  const options = ADMIN_ORDER_STATUS_OPTIONS.filter(([status]) => status === order.status || allowed.includes(status));
  const reason = lockReason || (!allowed.length ? 'Use the dedicated workflow actions to advance this order' : null);
  return (
    <div className="space-y-1">
    <select
      value={order.status}
      disabled={Boolean(reason) || busy}
      onChange={async (event) => {
        setBusy(true);
        try { await onChange(order._id, event.target.value); }
        finally { setBusy(false); }
      }}
      aria-label={`Update ${order.isTradeIn ? 'trade-in' : 'purchase'} order status`}
      title={reason || undefined}
      className={`text-sm text-gray-900 border border-gray-300 rounded-lg px-3 py-1 focus:ring-2 focus:ring-emerald-500 focus:border-transparent ${
        reason || busy ? 'opacity-70 cursor-not-allowed bg-gray-100' : ''
      }`}
    >
      {options.map(([status, label]) => <option key={status} value={status}>{label}</option>)}
    </select>
    {reason && <p className="max-w-48 text-xs text-gray-600">{reason}</p>}
    </div>
  );
}

