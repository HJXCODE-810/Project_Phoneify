import React, { useEffect, useRef, useState } from 'react';
import SellPricingPage from '../pages/SellPricingPage';
import { getModelTradeIns, getCompletedDealPrice } from '../utils/tradeInInventory';
import PhoneCatalogImage from './PhoneCatalogImage';

const money = (value) => `₹${value.toLocaleString('en-IN')}`;
const closed = new Set(['completed', 'cancelled', 'cancelled-by-customer', 'delivered']);

export default function TradeInManagement({ devices, orders, onRefresh, onAdd, onEdit, onRemove }) {
  const [panel, setPanel] = useState('inventory');
  const [selected, setSelected] = useState(null);
  const closeRef = useRef(null);
  useEffect(() => {
    if (!selected) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') setSelected(null);
      // The dialog has one focusable control.
      if (event.key === 'Tab') { event.preventDefault(); closeRef.current?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [selected]);
  const catalog = devices.filter((device) => device.hasSellCatalogEntry !== false);
  const history = selected ? getModelTradeIns(selected, orders) : [];
  return (
    <section className="min-w-0 space-y-5 text-gray-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div><h2 className="text-2xl font-bold text-gray-900">Trade-in Management</h2><p className="mt-1 text-sm text-gray-600">Manage phones received from customers, eligible models, base offers and condition deductions.</p></div>
        <div className="flex flex-wrap gap-2"><button onClick={onRefresh} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50">Refresh</button><button onClick={onAdd} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">Add trade-in model</button></div>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1" aria-label="Trade-in sections">
        {[['inventory', 'Models & received phones'], ['pricing', 'Base offers & deduction rules']].map(([key, label]) => <button key={key} aria-pressed={panel === key} onClick={() => setPanel(key)} className={`min-w-0 rounded-lg px-3 py-3 text-sm font-semibold ${panel === key ? 'bg-white text-emerald-800 shadow-sm' : 'text-gray-600'}`}>{label}</button>)}
      </div>
      {panel === 'pricing' ? <SellPricingPage embedded /> : <>
        <p className="text-sm text-gray-500">Completed deals count phones acquired through trade-in. Resale stock is managed in Buy Inventory.</p>
        {!catalog.length && <p className="rounded-xl border bg-white p-6 text-gray-600">No trade-in models yet. Add a model to accept phones from customers.</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {catalog.map((device) => {
            const matching = getModelTradeIns(device, orders);
            const completed = matching.filter((order) => order.status === 'completed');
            const pending = matching.filter((order) => !closed.has(order.status));
            const recorded = completed.map(getCompletedDealPrice).filter((amount) => amount !== null);
            return <article key={device._id} className="min-w-0 rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="flex items-center gap-3"><PhoneCatalogImage model={device.model} coverImage={device.coverImage} label={device.displayName || device.model} width={240} className="h-16 w-16 shrink-0 rounded-lg bg-gray-50 object-contain p-1" /><h3 className="text-lg font-bold text-gray-900">{device.displayName || device.model}</h3></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${device.isActive === false ? 'bg-gray-100 text-gray-600' : 'bg-emerald-50 text-emerald-800'}`}>{device.isActive === false ? 'Disabled' : 'Accepting trade-ins'}</span></div>
              <p className="mt-2 text-sm text-gray-500">{(device.variants || []).map((variant) => variant.storageLabel).join(' · ') || 'No storage variants'}</p>
              <dl className="my-4 grid grid-cols-3 gap-2"><div><dt className="text-xs text-gray-500">Requests placed</dt><dd className="text-xl font-bold text-gray-900">{matching.length}</dd></div><div><dt className="text-xs text-gray-500">In progress</dt><dd className="text-xl font-bold text-gray-900">{pending.length}</dd></div><div><dt className="text-xs text-gray-500">Phones acquired</dt><dd className="text-xl font-bold text-emerald-700">{completed.length}</dd></div></dl>
              <p className="text-sm text-gray-600">Recorded acquisition value: <strong>{money(recorded.reduce((sum, amount) => sum + amount, 0))}</strong>{recorded.length < completed.length && <span className="block text-xs">{completed.length - recorded.length} completed deal(s) have no recorded final price.</span>}</p>
              <div className="mt-4 flex flex-wrap gap-2 border-t pt-4"><button onClick={() => setSelected(device)} className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">View orders & deals</button><button onClick={() => onEdit(device)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50">Edit model</button><button onClick={() => onRemove(device)} className="rounded-lg px-3 py-2 text-sm font-medium text-red-700">Remove model</button></div>
            </article>;
          })}
        </div>
      </>}
      {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={() => setSelected(null)}><div role="dialog" aria-modal="true" aria-labelledby="trade-in-history-title" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 text-gray-900 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3"><div><h3 id="trade-in-history-title" className="text-xl font-bold text-gray-900">{selected.displayName || selected.model}</h3><p className="mt-1 text-sm text-gray-500">{history.length} trade-in requests · {history.filter((order) => order.status === 'completed').length} completed deals</p></div><button ref={closeRef} onClick={() => setSelected(null)} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50">Close</button></div>
        <div className="mt-5 space-y-3">{!history.length && <p className="text-sm text-gray-500">No trade-in orders for this model yet.</p>}{history.map((order) => {
          const price = getCompletedDealPrice(order);
          return <article key={order._id} className="rounded-xl border border-gray-200 bg-white p-4 text-gray-900"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm text-gray-900">Order #{String(order._id).slice(-8)}</strong><span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium capitalize text-gray-800">{order.status.replaceAll('-', ' ')}</span></div><p className="mt-2 text-sm text-gray-600">{order.tradeInDetails?.storage || 'Storage not recorded'} · {order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-IN') : 'Date not recorded'}</p><p className="mt-2 font-semibold text-gray-900">{order.status === 'completed' ? `Final purchase price: ${price === null ? 'Not recorded' : money(price)}` : 'Deal not completed'}</p>{order.tradeInDetails?.priceApproval?.approvedAt && order.status === 'completed' && <p className="mt-1 text-xs text-gray-500">Approved {new Date(order.tradeInDetails.priceApproval.approvedAt).toLocaleDateString('en-IN')}</p>}</article>;
        })}</div>
      </div></div>}
    </section>
  );
}
