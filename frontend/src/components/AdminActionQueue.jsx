import { useState } from 'react';
import { ADMIN_ACTION_TYPES, buildAdminActionQueue } from '../utils/adminActionQueue';
import { ADMIN_ORDER_STATUS_OPTIONS } from './OrderStatusAction';
import { formatTradeInMoney } from '../utils/tradeInPresentation';

export default function AdminActionQueue({ orders, orderType, onAssign, onInspection, onCancellation, onCounter, onFinalize, onDetails }) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);
  const [busy, setBusy] = useState(null);
  const { queue, counts } = buildAdminActionQueue(orders);
  const visible = filter === 'all' ? queue : queue.filter(item => item.action === filter);
  const actionTypes = orderType === 'purchase' ? ADMIN_ACTION_TYPES.filter(type => type.key === 'assignment') : ADMIN_ACTION_TYPES;

  const handleAction = (order, action) => {
    if (action === 'assignment') return onAssign(order);
    if (action === 'inspection') return onInspection(order);
    if (action === 'cancellation') return onCancellation(order);
    setExpanded(current => current === order._id ? null : order._id);
  };
  const submit = async (order, callback) => {
    setBusy(order._id);
    try { await callback(); } finally { setBusy(null); }
  };

  return (
    <section aria-label="Action required queue" className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-gray-900">Action required</h2>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">{queue.length} orders</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Filter by action">
        {[{ key: 'all', label: 'All actions' }, ...actionTypes].map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setExpanded(null); }}
            className={`rounded-lg border px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 ${filter === key ? 'border-emerald-600 bg-emerald-700 text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
            {label} ({key === 'all' ? queue.length : counts[key]})
          </button>
        ))}
      </div>
      {visible.length === 0 ? <p className="mt-6 rounded-lg bg-gray-50 p-5 text-sm text-gray-600">No orders require this action.</p> : (
        <div className="mt-5 divide-y divide-gray-100 rounded-lg border border-gray-200">
          {visible.map(({ order, action }) => {
            const type = ADMIN_ACTION_TYPES.find(item => item.key === action);
            const device = order.isTradeIn ? order.tradeInDetails : order.phoneId;
            const orderLabel = order._id.slice(-8).toUpperCase();
            const statusLabel = ADMIN_ORDER_STATUS_OPTIONS.find(([value]) => value === order.status)?.[1] || order.status;
            const isExpanded = expanded === order._id;
            const canExpand = action === 'counter' || action === 'final';
            const latestOffer = order.tradeInDetails?.negotiation?.history?.at(-1);
            const isBusy = busy === order._id;
            return (
              <article key={order._id} aria-label={`Order ${orderLabel}`} className="min-w-0 p-4">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono text-gray-500">#{orderLabel}</span>
                      <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">{order.isTradeIn ? 'Trade-in' : 'Purchase'}</span>
                    </div>
                    <h3 className="mt-1 break-words font-semibold text-gray-900">{[device?.model, device?.storage].filter(Boolean).join(' · ') || 'Device not recorded'}</h3>
                    <p className="break-words text-sm text-gray-600">{order.customerId?.name || 'Customer'} · {statusLabel}</p>
                  </div>
                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900">{type.label}</span>
                    <button type="button" aria-expanded={canExpand ? isExpanded : undefined} disabled={isBusy}
                      onClick={() => handleAction(order, action)}
                      className="w-full rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-60 sm:w-auto">
                      {isExpanded && canExpand ? 'Close review' : type.action}
                    </button>
                    <button type="button" onClick={() => onDetails(order)} className="text-sm font-medium text-emerald-700 underline">View full order</button>
                  </div>
                </div>
                {isExpanded && canExpand && (
                  <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="font-semibold text-gray-900">{action === 'counter' ? 'Member counteroffer' : 'Agreed amount'}: {formatTradeInMoney(action === 'counter' ? latestOffer?.amount : order.tradeInDetails?.negotiation?.finalAgreedAmount)}</p>
                    {action === 'counter' ? (
                      <>
                        {latestOffer?.notes && <p className="mt-1 break-words text-sm text-gray-600">{latestOffer.notes}</p>}
                        <div className="mt-3 flex flex-wrap gap-2">
                          {[['accept', 'Accept'], ['counter', 'Counter'], ['reject', 'Decline request']].map(([key, label]) => (
                            <button key={key} type="button" disabled={isBusy} onClick={() => submit(order, () => onCounter(order, key))}
                              className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60 ${key === 'accept' ? 'bg-emerald-700 text-white' : 'border border-gray-300 bg-white text-gray-800'}`}>{label}</button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="mt-1 text-sm text-gray-600">Approval completes the deal, not the payout.</p>
                        <button type="button" disabled={isBusy} onClick={() => submit(order, () => onFinalize(order))}
                          className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">Final approve &amp; complete</button>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
