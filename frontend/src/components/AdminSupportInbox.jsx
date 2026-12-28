import { useCallback, useEffect, useState } from 'react';
import { listSupportConversations, listenSupportEvents } from '../api/support';
import SupportConversationPanel from './SupportConversationPanel';

export default function AdminSupportInbox() {
  const [status, setStatus] = useState('open');
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [nextBefore, setNextBefore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const result = await listSupportConversations({ status });
      setConversations(result.conversations);
      setNextBefore(result.nextBefore);
      setError('');
    } catch (cause) { setError(cause.response?.data?.message || 'Could not load support inbox.'); }
    finally { setLoading(false); }
  }, [status]);

  useEffect(() => {
    setLoading(true);
    void refresh();
    const controller = new AbortController();
    void listenSupportEvents('/api/support/events/inbox', refresh, controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const loadMore = async () => {
    if (!nextBefore) return;
    try {
      const result = await listSupportConversations({ status, before: nextBefore });
      setConversations((current) => [...current, ...result.conversations.filter((item) => !current.some((old) => old.id === item.id))]);
      setNextBefore(result.nextBefore);
    } catch (cause) { setError(cause.response?.data?.message || 'Could not load more conversations.'); }
  };

  const selected = conversations.find((item) => item.id === selectedId);
  return (
    <section className="space-y-4" aria-label="Support inbox">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-gray-900">Support inbox</h2>
        <div className="flex gap-2">
          {['open', 'closed'].map((item) => <button type="button" key={item} onClick={() => setStatus(item)} aria-pressed={status === item} className={`rounded-lg border px-4 py-2 font-semibold ${status === item ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-gray-300 bg-white text-gray-800'}`}>{item === 'open' ? 'Open' : 'Closed'}</button>)}
        </div>
      </div>
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error} <button type="button" onClick={refresh} className="underline">Retry</button></div>}
      <div className="grid gap-4 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]">
        <div className="space-y-2">
          {loading ? <p role="status">Loading conversations…</p> : conversations.length === 0 ? <p className="rounded-xl bg-white p-5 text-gray-600">No {status} conversations.</p> : conversations.map((item) => (
            <button type="button" key={item.id} onClick={() => setSelectedId(item.id)} className={`w-full rounded-xl border bg-white p-4 text-left ${selectedId === item.id ? 'border-emerald-700' : 'border-gray-200'}`}>
              <p className="font-semibold text-gray-900">Order #{item.orderId.slice(-8).toUpperCase()}</p>
              <p className="text-sm text-gray-700">{item.customer?.name || 'Customer'} · {item.order?.device || 'Order'}</p>
              <p className="text-xs text-gray-600">{item.category.replaceAll('-', ' ')} · {new Date(item.lastActivityAt).toLocaleString('en-IN')}</p>
            </button>
          ))}
          {nextBefore && <button type="button" onClick={loadMore} className="text-sm font-semibold text-emerald-800 underline">Load more conversations</button>}
        </div>
        <div>{selected ? <SupportConversationPanel key={selected.id} conversation={selected} admin onChange={(updated) => {
          if (updated.status !== status) { setSelectedId(updated.id); setStatus(updated.status); }
          else void refresh();
        }} /> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-gray-600">Select a conversation to read and reply.</p>}</div>
      </div>
    </section>
  );
}
