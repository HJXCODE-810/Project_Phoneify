import { confirmDialog } from '../utils/dialogs';
import React, { useEffect, useRef, useState } from 'react';
import { getPhoneLifecycles, recordPhoneLifecycle } from '../api/admin';

const actions = { refurbishing: 'Start refurbishment', refurbished: 'Complete refurbishment', 'qc-passed': 'Record QC passed' };
const dateText = (value) => value ? new Date(value).toLocaleString('en-IN') : 'Not recorded';

export default function AdminPhoneLifecycle({ onOpenInventory }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const saving = useRef(false);
  const request = useRef(0);

  const load = async (selectedPage) => {
    const id = ++request.current;
    setLoading(true);
    setError('');
    try {
      const result = await getPhoneLifecycles(selectedPage);
      if (request.current === id) setData(result);
    } catch (err) {
      if (request.current === id) { setData(null); setError(err.response?.data?.message || 'Could not load phone lifecycles.'); }
    } finally { if (request.current === id) setLoading(false); }
  };
  useEffect(() => { load(page); return () => { request.current += 1; }; }, [page]);

  const record = async (phone, stage) => {
    if (saving.current) return;
    const prompt = stage === 'payout-demo'
      ? 'Record a payout simulation for this project demo? This does not record a real payment.'
      : `Confirm: ${actions[stage]} for ${phone.model}? This checkpoint will be recorded with your admin ID and time.`;
    if (!await confirmDialog(prompt)) return;
    saving.current = true;
    setBusy(phone.id);
    setError('');
    setMessage('');
    try {
      const result = await recordPhoneLifecycle(phone.id, stage, phone.revision);
      setData((current) => current ? { ...current, lifecycles: current.lifecycles.map((entry) => entry.id === phone.id ? { ...result.lifecycle, inventoryUnit: entry.inventoryUnit } : entry) } : current);
      setMessage(stage === 'payout-demo' ? 'Payout simulation recorded. No payment was made.' : 'Lifecycle checkpoint recorded.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record this checkpoint. Refresh before retrying.');
    } finally { saving.current = false; setBusy(''); }
  };

  return <section className="space-y-5 text-gray-900" aria-labelledby="phone-lifecycle-title">
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h2 id="phone-lifecycle-title" className="text-xl font-bold">Phone lifecycle</h2>
          <p className="mt-2 max-w-2xl text-sm text-gray-600">Follow each trade-in through approval, refurbishment and QC. Add ready phones through Buy Inventory when you complete intake.</p></div>
        <button type="button" disabled={loading || Boolean(busy)} onClick={() => load(page)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Refresh</button>
      </div>
      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Payout simulation is a project demonstration only. It does not confirm a payment or ID verification.</p>
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">{message}</p>}
    {loading ? <p role="status">Loading phone lifecycles…</p> : data && <>
      {data.lifecycles.length === 0 && <p className="rounded-xl bg-white p-6 text-gray-600">No trade-ins on this page.</p>}
      {data.lifecycles.map((phone) => <article key={phone.id} className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-bold">{phone.model} · {phone.storage || 'Storage not recorded'}</h3><p className="mt-1 text-xs text-gray-500">Order #{phone.id.slice(-8).toUpperCase()}</p></div><p className="text-sm font-medium capitalize">{phone.status.replaceAll('-', ' ')}</p></div>
        {phone.cancelled && <p className="mt-3 text-sm text-red-800">Cancelled — operational checkpoints are unavailable.</p>}
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Recorded trade-in milestones">
          {phone.timeline.map((entry) => <li key={entry.key} className={`rounded-xl border p-3 ${entry.at ? 'border-emerald-200 bg-emerald-50' : 'border-gray-200 bg-gray-50'}`}><p className="text-sm font-semibold">{entry.label}</p><p className="mt-1 text-xs text-gray-600">{dateText(entry.at)}</p></li>)}
        </ol>
        <p className="mt-3 text-xs text-gray-500">Historical milestones without timestamps remain “Not recorded”. Use Orders Management for inspection, offers and approval actions.</p>
        {phone.operations.length > 0 && <ol className="mt-4 space-y-2" aria-label="Admin operational checkpoints">{phone.operations.map((entry) => <li key={entry.stage} className="rounded-lg bg-gray-50 p-3 text-sm"><strong>{entry.label}</strong><p className="mt-1 text-xs text-gray-600">{dateText(entry.at)} · Admin {entry.recordedBy}</p></li>)}</ol>}
        {phone.inventoryUnit && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Resale unit #{phone.inventoryUnit.id.slice(-8).toUpperCase()} · {phone.inventoryUnit.state}</p>}
        {phone.status === 'completed' && <div className="mt-5 flex flex-wrap gap-3">
          {phone.nextStage && <button type="button" disabled={Boolean(busy) || loading} onClick={() => record(phone, phone.nextStage)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{busy === phone.id ? 'Saving…' : actions[phone.nextStage]}</button>}
          {phone.canSimulatePayout && <button type="button" disabled={Boolean(busy) || loading} onClick={() => record(phone, 'payout-demo')} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">Record payout simulation</button>}
          {phone.operations.some((entry) => entry.stage === 'qc-passed') && !phone.inventoryUnit && <button type="button" onClick={() => onOpenInventory(phone)} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white">Add linked resale unit</button>}
          {!phone.nextStage && <button type="button" onClick={() => onOpenInventory(null)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold">Open Buy Inventory</button>}
        </div>}
      </article>)}
      <nav className="flex items-center justify-between gap-3" aria-label="Lifecycle pages">
        <button type="button" disabled={page === 1 || Boolean(busy)} onClick={() => { setMessage(''); setPage(page - 1); }} className="rounded-lg border border-gray-300 bg-white px-4 py-2 disabled:opacity-50">Previous</button>
        <span className="text-sm">Page {page}</span>
        <button type="button" disabled={!data.hasMore || Boolean(busy)} onClick={() => { setMessage(''); setPage(page + 1); }} className="rounded-lg border border-gray-300 bg-white px-4 py-2 disabled:opacity-50">Next</button>
      </nav>
    </>}
  </section>;
}
