import { useState } from 'react';
import { queryAria } from '../api/aria';

import useAriaCall from '../hooks/useAriaCall';
import './AriaPage.css';

function requestMessage(error, fallback) {
  return error.response?.data?.message || fallback;
}

function Valuation({ valuation }) {
  const amount = (value) => Number.isFinite(value) ? `₹${value.toLocaleString('en-IN')}` : 'Not recorded';
  return (
    <div className="aria-valuation">
      <h3 className="font-semibold">Valuation explanation</h3>
      <p>Original estimate {amount(valuation.initial)}</p>
      {valuation.inspected != null && <p>Inspection value {amount(valuation.inspected)}</p>}
      {valuation.initialAdminOffer != null && <p>Original admin offer {amount(valuation.initialAdminOffer)}</p>}
      {valuation.offered != null && valuation.offered !== valuation.initialAdminOffer && <p>Latest admin offer {amount(valuation.offered)}</p>}
      {valuation.currentOffer != null && <p>{valuation.currentOfferedBy === 'customer' ? 'Member counter offer' : 'Current admin offer'} {amount(valuation.currentOffer)}</p>}
      {valuation.agreed != null && <p>Member-agreed amount {amount(valuation.agreed)}</p>}
      {valuation.approved != null && <><p>Final approved amount {amount(valuation.approved)}</p><p>Approval is not confirmation of payment. Payout is handled manually.</p></>}
      <p>{valuation.explanation}</p>
      {valuation.changes.map((change, index) => (
        <p key={index}>{change.question} changed from {change.before.join(', ')} to {change.after.join(', ')}. Deduction change {amount(change.deductionChange)}.</p>
      ))}
    </div>
  );
}

export default function AriaPage() {
  const [dial, setDial] = useState('1800');
  const [message, setMessage] = useState('');
  const { callState, playbackBlocked, audioRef, call, endCall, enableAudio } = useAriaCall(setMessage);
  const [orders, setOrders] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);
  async function query(action, orderId) {
    setBusy(true);
    setMessage('');
    setDetail(null);
    try {
      const result = await queryAria(action, orderId);
      if (action === 'list_orders') setOrders(result.orders);
      else setDetail(result);
    } catch (error) {
      setMessage(requestMessage(error, 'Order information is unavailable.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="aria-desk">
      <header className="aria-hero">
        <div className="aria-eyebrow"><span className="aria-wave" aria-hidden="true">▂▅▃▆▂</span> Phoneify support</div>
        <h1>ARIA voice desk</h1>
        <p>Get help with your orders and trade-ins by voice or text.</p>
      </header>
      <div className="aria-columns">
      <div className="aria-card aria-dial-card">
        <div className="aria-card-heading"><span className="aria-kicker">VOICE SUPPORT</span><h2>Dial ARIA</h2></div>
        <p className="aria-muted">Enter extension 1800 to start a voice session.</p>
        <label htmlFor="aria-dial" className="aria-label">Extension</label>
        <input id="aria-dial" value={dial} maxLength={4} inputMode="numeric" disabled={callState !== 'idle'}
          onChange={(event) => setDial(event.target.value.split('').filter((c) => '0123456789'.includes(c)).join('').slice(0, 4))}
          className="aria-dial-input" />
        <div className="aria-keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', '⌫'].map((key) => (
            <button key={key} className="aria-key" aria-label={key === '⌫' ? 'Backspace' : key} disabled={callState !== 'idle'} onClick={() => setDial((value) =>
              key === 'Clear' ? '' : key === '⌫' ? value.slice(0, -1) : (value + key).slice(0, 4))}>{key}</button>
          ))}
        </div>
        <div className="aria-actions">
          {callState === 'idle' ? <button className="aria-call" disabled={dial !== '1800'} onClick={() => call(dial)}>Call 1800</button>
            : <button className="aria-end" onClick={() => endCall()}>End call</button>}
          {playbackBlocked && <button className="aria-outline" onClick={enableAudio}>Enable audio</button>}
        </div>
        <p className="aria-call-status" role="status">
          <span className={`aria-dot ${callState === 'connected' ? 'is-connected' : ''}`} aria-hidden="true" />
          {callState === 'connecting' ? 'Connecting to ARIA. Waking the service may take a minute…' : callState === 'connected' ? 'Connected · up to 2 minutes' : 'Ready to dial'}
        </p>
        <div ref={audioRef} />
      </div>
      <div className="aria-card aria-text-card">
        <div className="aria-card-heading"><span className="aria-kicker">TEXT SUPPORT</span><h2>Recent orders</h2></div>
        <p className="aria-muted">View your order status and trade-in valuations at your own pace.</p>
        <button className="aria-outline" disabled={busy} onClick={() => query('list_orders')}>List recent orders</button>
        {orders?.length === 0 && <p className="aria-empty">No orders found.</p>}
        <div className="aria-orders">
          {orders?.map((order, index) => (
            <div key={order.orderId} className="aria-order">
              <div className="aria-order-top">
                <span className="aria-order-type">{order.type}</span>
                <span className="aria-badge">{(order.status || 'Unknown').replaceAll('-', ' ')}</span>
              </div>
              <h3>{order.model || 'Phone order'}</h3>
              <p className="aria-order-meta">Order {index + 1}{order.createdAt && ` · ${new Date(order.createdAt).toLocaleDateString('en-IN')}`}</p>
              <div className="aria-order-actions">
                <button className="aria-outline" disabled={busy} onClick={() => query('order_status', order.orderId)}>Status</button>
                {order.type === 'trade-in' && <button className="aria-outline" disabled={busy} onClick={() => query('explain_valuation', order.orderId)}>Valuation</button>}
              </div>
            </div>
          ))}
        </div>
        {detail?.order && <p className="aria-result">{detail.order.type} · {detail.order.status}</p>}
        {detail?.valuation && <Valuation valuation={detail.valuation} />}
      </div>
      </div>
      {message && <p role="status" className="aria-message">{message}</p>}
      <p className="aria-footnote">Voice audio is processed by LiveKit and Groq. Avoid sharing passwords, OTPs or identity numbers.</p>
    </section>
  );
}
