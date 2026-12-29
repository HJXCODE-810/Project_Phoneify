import { promptDialog } from '../utils/dialogs';
import { useEffect, useState } from 'react';
import { getPickupSchedule, moveWaitingPickup, retryPickupSchedule, setExecutiveDuty, setPickupDailyLimit, setPickupPriority } from '../api/admin';

function todayInIndia() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export default function AdminPickupSchedule({ onChanged }) {
  const [dateKey, setDateKey] = useState(todayInIndia);
  const [board, setBoard] = useState(null);
  const [limit, setLimit] = useState('3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [moveDates, setMoveDates] = useState({});

  async function load() {
    const data = await getPickupSchedule(dateKey);
    setBoard(data);
    setLimit(String(data.settings.dailyLimit));
  }
  useEffect(() => { load().catch((err) => setError(err.response?.data?.message || 'Could not load schedule.')); }, [dateKey]);

  async function act(action) {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await action();
      await load();
      await onChanged?.();
      setMessage(result?.message || (result?.assigned ? `${result.assigned} waiting order(s) assigned.` : 'Schedule saved.'));
    } catch (err) { setError(err.response?.data?.message || 'Schedule update failed.'); await load().catch(() => {}); }
    finally { setBusy(false); }
  }

  return <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 text-gray-900">
    <div>
      <h2 className="text-xl font-bold">Pickup schedule</h2>
      <p className="text-sm text-gray-600">Active executives are on duty by default every day. Uncheck a member for leave or half-day unavailability. Reassign existing tasks if needed. Hours: 8 AM–8 PM IST.</p>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-semibold">Service day <input type="date" value={dateKey} min={todayInIndia()} onChange={(event) => setDateKey(event.target.value)} className="mt-1 block rounded border p-2" /></label>
      <label className="text-sm font-semibold">Tasks per executive per day <input type="number" min="1" max="20" value={limit} onChange={(event) => setLimit(event.target.value)} className="mt-1 block w-28 rounded border p-2" /></label>
      <button disabled={busy} onClick={() => act(() => setPickupDailyLimit(Number(limit)))} className="rounded bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">Save limit</button>
      <button disabled={busy} onClick={() => act(() => retryPickupSchedule(dateKey))} className="rounded border px-4 py-2 disabled:opacity-50">Assign waiting</button>
    </div>
    {error && <p role="alert" className="text-red-700">{error}</p>}{message && <p role="status" className="text-emerald-700">{message}</p>}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {board?.executives.map((executive) => <div key={executive._id} className="rounded-lg border p-4">
        <div className="font-semibold">{executive.name || executive.email}</div>
        <div className="text-sm text-gray-600">{executive.email} · {executive.booked}/{board.settings.dailyLimit} tasks</div>
        {executive.hasLegacyTasks && <p className="text-xs text-amber-700">Older undated task: complete or reconcile it before automatic booking.</p>}
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={executive.onDuty} disabled={busy || !executive.isActive || board.dateKey !== dateKey} onChange={(event) => {
          const nextDuty = event.target.checked;
          setBoard((current) => ({ ...current, executives: current.executives.map((item) => item._id === executive._id ? { ...item, onDuty: nextDuty } : item) }));
          void act(() => setExecutiveDuty(executive._id, dateKey, nextDuty));
        }} /> On duty {executive.isActive ? '' : '(inactive)'}</label>
      </div>)}
    </div>
    <div>
      <h3 className="font-bold">Awaiting scheduling ({(board?.waiting.length || 0) + (board?.overdue.length || 0)})</h3>
      <p className="text-sm text-gray-600">Urgent orders are tried first; other requests follow submission time. Existing assignments are never displaced.</p>
      <div className="mt-2 space-y-2">{[...(board?.overdue || []), ...(board?.waiting || [])].map((order) => <div key={order._id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
        <span>#{order._id.slice(-8)} · {order.tradeInDetails?.customerName || 'Customer'} · requested {order.tradeInDetails?.schedule?.dateKey} · {new Date(order.createdAt).toLocaleString('en-IN')}</span>
        <div className="flex items-center gap-2"><input aria-label={`New pickup day for order ${order._id.slice(-8)}`} type="date" min={todayInIndia()} value={moveDates[order._id] || ''} onChange={(event) => setMoveDates((current) => ({ ...current, [order._id]: event.target.value }))} className="rounded border p-1" />
          <button disabled={busy || !moveDates[order._id]} className="rounded border px-3 py-1 disabled:opacity-50" onClick={async () => {
            const reason = await promptDialog('Confirm the customer agreed to this new day. Record the reason:');
            if (!reason?.trim()) return;
            act(() => moveWaitingPickup(order._id, moveDates[order._id], reason.trim()));
          }}>Move day</button></div>
        <button disabled={busy} className="rounded border px-3 py-1" onClick={async () => {
          const priority = !order.tradeInDetails?.schedule?.priority;
          const reason = priority ? await promptDialog('Why is this pickup urgent?') : '';
          if (priority && !reason?.trim()) return;
          act(() => setPickupPriority(order._id, priority, reason));
        }}>{order.tradeInDetails?.schedule?.priority ? 'Remove urgent' : 'Mark urgent'}</button>
      </div>)}</div>
    </div>
  </section>;
}
