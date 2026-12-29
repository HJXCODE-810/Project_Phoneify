import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import SupportConversationPanel from '../components/SupportConversationPanel';
import { listSupportConversations, openSupportConversation } from '../api/support';

const categories = [
  ['pickup-delivery', 'Pickup or delivery'],
  ['payment-offer', 'Payment or offer'],
  ['order-status', 'Order status'],
  ['other', 'Other issue'],
];

export default function SupportPage() {
  const { orderId } = useParams();
  const { state } = useLocation();
  const [conversations, setConversations] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [category, setCategory] = useState('order-status');
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const result = await listSupportConversations({ orderId });
      setConversations((current) => [...result.conversations, ...current.filter((item) => !result.conversations.some((newItem) => newItem.id === item.id))]);
      setNextBefore(result.nextBefore);
      setSelectedId((current) => current || result.conversations.find((item) => item.status === 'open')?.id || result.conversations[0]?.id || null);
      setError('');
    } catch (cause) { setError(cause.response?.data?.message || 'Could not load support conversations.'); }
    finally { setLoading(false); }
  }, [orderId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const start = async (event) => {
    event.preventDefault();
    setOpening(true);
    try {
      const conversation = await openSupportConversation(orderId, category);
      setSelectedId(conversation.id);
      await refresh();
    } catch (cause) { setError(cause.response?.data?.message || 'Could not start support chat.'); }
    finally { setOpening(false); }
  };

  const selected = conversations.find((item) => item.id === selectedId);
  const hasOpen = conversations.some((item) => item.status === 'open');
  const loadMore = async () => {
    if (!nextBefore) return;
    try {
      const result = await listSupportConversations({ orderId, before: nextBefore });
      setConversations((current) => [...current, ...result.conversations.filter((item) => !current.some((old) => old.id === item.id))]);
      setNextBefore(result.nextBefore);
    } catch (cause) { setError(cause.response?.data?.message || 'Could not load older conversations.'); }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <section className="mx-auto max-w-4xl space-y-5 px-5 py-10">
        <Link to="/dashboard" className="text-sm font-semibold text-emerald-800 underline">← Back to orders</Link>
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Contact Support</h1>
          <p className="text-gray-600">{selected?.order?.device || conversations[0]?.order?.device || state?.deviceName || 'Your order'}</p>
        </div>
        {error && <div role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error} <button type="button" onClick={refresh} className="underline">Retry</button></div>}
        {loading ? <p role="status">Loading support…</p> : (
          <>
            {!hasOpen && (
              <form onSubmit={start} className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                <h2 className="text-lg font-bold text-gray-900">Start a new conversation</h2>
                <label htmlFor="support-category" className="block text-sm font-semibold text-gray-800">Issue category</label>
                <select id="support-category" value={category} onChange={(event) => setCategory(event.target.value)} className="w-full rounded-lg border border-gray-300 bg-white p-3 text-gray-900">
                  {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <button type="submit" disabled={opening} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{opening ? 'Opening…' : 'Start chat'}</button>
              </form>
            )}
            {conversations.length > 1 && (
              <div className="flex flex-wrap gap-2" aria-label="Conversations for this order">
                {conversations.map((item) => <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} aria-pressed={selectedId === item.id} className={`rounded-lg border px-3 py-2 text-sm ${selectedId === item.id ? 'border-emerald-700 bg-emerald-100' : 'border-gray-300 bg-white'}`}>{item.status === 'open' ? 'Open chat' : 'Closed chat'} · {new Date(item.createdAt).toLocaleDateString('en-IN')}</button>)}
              </div>
            )}
            {nextBefore && <button type="button" onClick={loadMore} className="text-sm font-semibold text-emerald-800 underline">Load older conversations</button>}
            {selected && <SupportConversationPanel key={selected.id} conversation={selected} onChange={refresh} />}
          </>
        )}
      </section>
    </div>
  );
}
