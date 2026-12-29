import { useCallback, useEffect, useRef, useState } from 'react';
import { closeSupportConversation, getSupportConversation, getSupportMessages, listenSupportEvents, sendSupportMessage } from '../api/support';

const cursorFor = (message) => `${new Date(message.createdAt).toISOString()}|${message.id}`;
const sortMessages = (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export default function SupportConversationPanel({ conversation: initialConversation, admin = false, onChange, onMutation }) {
  const [conversation, setConversation] = useState(initialConversation);
  const [messages, setMessages] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [summary, setSummary] = useState('');
  const [closing, setClosing] = useState(false);
  const messagesRef = useRef([]);
  const sendIdRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const mergeMessages = useCallback((incoming) => {
    const merged = new Map(messagesRef.current.map((message) => [message.id, message]));
    for (const message of incoming) merged.set(message.id, message);
    messagesRef.current = [...merged.values()].sort(sortMessages);
    setMessages(messagesRef.current);
  }, []);

  const refresh = useCallback(async () => {
    const id = initialConversation.id;
    try {
      const latest = messagesRef.current.at(-1);
      let result = await getSupportMessages(id, latest ? { after: cursorFor(latest) } : {});
      if (result.expired) {
        messagesRef.current = [];
        setMessages([]);
        setNextBefore(null);
        setExpired(true);
      } else {
        if (!latest) setNextBefore(result.nextBefore);
        mergeMessages(result.messages);
        while (result.nextAfter) {
          result = await getSupportMessages(id, { after: result.nextAfter });
          mergeMessages(result.messages);
        }
      }
      const updated = await getSupportConversation(id);
      setConversation(updated);
      onChangeRef.current?.(updated);
      setError('');
    } catch (cause) {
      setError(cause.response?.data?.message || 'Unable to load support messages. Retry shortly.');
    } finally {
      setLoading(false);
    }
  }, [initialConversation.id, mergeMessages]);

  useEffect(() => {
    messagesRef.current = [];
    setMessages([]);
    setNextBefore(null);
    setExpired(false);
    setLoading(true);
    setConversation(initialConversation);
    const controller = new AbortController();
    void refresh();
    void listenSupportEvents(`/api/support/conversations/${encodeURIComponent(initialConversation.id)}/events`, refresh, controller.signal);
    return () => controller.abort();
  }, [initialConversation.id, refresh]);

  const loadOlder = async () => {
    if (!nextBefore || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await getSupportMessages(conversation.id, { before: nextBefore });
      if (result.expired) {
        messagesRef.current = [];
        setMessages([]);
        setExpired(true);
        setNextBefore(null);
      } else {
        mergeMessages(result.messages);
        setNextBefore(result.nextBefore);
      }
    } catch (cause) { setError(cause.response?.data?.message || 'Could not load older messages.'); }
    finally { setLoadingOlder(false); }
  };

  const send = async (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    if (!sendIdRef.current) sendIdRef.current = crypto.randomUUID();
    try {
      const result = await sendSupportMessage(conversation.id, text, sendIdRef.current);
      mergeMessages([result.message]);
      setDraft('');
      sendIdRef.current = null;
      setError('');
      onChange?.(conversation);
      onMutation?.();
    } catch (cause) { setSendError(cause.response?.data?.message || 'Message was not confirmed. You can retry.'); }
    finally { setSending(false); }
  };

  const close = async (event) => {
    event.preventDefault();
    if (!summary.trim() || closing) return;
    setClosing(true);
    try {
      const updated = await closeSupportConversation(conversation.id, summary.trim());
      setConversation(updated);
      onChange?.(updated);
      onMutation?.();
      setError('');
    } catch (cause) { setError(cause.response?.data?.message || 'Could not close the conversation.'); }
    finally { setClosing(false); }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" aria-label="Support conversation">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{admin ? conversation.customer?.name || 'Customer' : conversation.order?.device || 'Order support'}</h2>
          {admin && <p className="text-sm text-gray-600">Order #{conversation.orderId.slice(-8).toUpperCase()}</p>}
          <p className="text-sm text-gray-600">{admin && `${conversation.order?.device || 'Order support'} · `}{conversation.category.replaceAll('-', ' ')}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${conversation.status === 'open' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>
          {conversation.status === 'open' ? 'Open' : 'Closed'}
        </span>
      </div>
      {conversation.status === 'closed' && (
        <div className="mb-4 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">
          <p className="font-semibold">Resolution</p>
          <p className="whitespace-pre-wrap">{conversation.resolutionSummary || 'No summary available.'}</p>
        </div>
      )}
      {error && <div role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" className="underline" onClick={refresh}>Retry</button></div>}
      {sendError && <div role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{sendError}</div>}
      {loading ? <p role="status" className="py-8 text-center text-gray-600">Loading messages…</p> : (
        <>
          {nextBefore && <button type="button" onClick={loadOlder} disabled={loadingOlder} className="mb-3 text-sm font-semibold text-emerald-800 underline">{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}
          {expired ? <p role="status" className="py-8 text-center text-gray-600">Messages were removed 30 days after closure.</p> : (
            <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl bg-gray-50 p-3" aria-live="polite">
              {messages.length === 0 && <p className="py-6 text-center text-sm text-gray-500">No messages yet.</p>}
              {messages.map((message) => (
                <div key={message.id} className={`max-w-[85%] rounded-xl p-3 text-sm ${message.senderRole === (admin ? 'admin' : 'customer') ? 'ml-auto bg-emerald-100 text-emerald-950' : 'bg-white text-gray-900'}`}>
                  <p className="mb-1 text-xs font-semibold">{message.senderRole === 'admin' ? 'Support' : 'Customer'} · {new Date(message.createdAt).toLocaleString('en-IN')}</p>
                  <p className="whitespace-pre-wrap break-words">{message.text}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {conversation.status === 'open' && (
        <form onSubmit={send} className="mt-4 space-y-2">
          <label htmlFor={`support-message-${conversation.id}`} className="text-sm font-semibold text-gray-800">Message</label>
          <textarea id={`support-message-${conversation.id}`} value={draft} disabled={sending} onChange={(event) => { setDraft(event.target.value); sendIdRef.current = null; }} maxLength={2000} rows={3} className="w-full rounded-lg border border-gray-300 p-3 text-gray-900" placeholder="Write your message" />
          <button type="submit" disabled={!draft.trim() || sending} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{sending ? 'Sending…' : 'Send message'}</button>
        </form>
      )}
      {admin && conversation.status === 'open' && (
        <form onSubmit={close} className="mt-6 space-y-2 border-t pt-4">
          <label htmlFor={`support-summary-${conversation.id}`} className="text-sm font-semibold text-gray-800">Resolution summary</label>
          <textarea id={`support-summary-${conversation.id}`} value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={500} rows={2} className="w-full rounded-lg border border-gray-300 p-3 text-gray-900" placeholder="Describe the outcome without copying the chat" />
          <button type="submit" disabled={!summary.trim() || closing} className="rounded-lg border border-gray-400 px-4 py-2 font-semibold text-gray-900 disabled:opacity-50">{closing ? 'Closing…' : 'Close conversation'}</button>
        </form>
      )}
    </section>
  );
}
