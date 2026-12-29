import React, { useState } from 'react';
import PhoneCatalogImage from './PhoneCatalogImage';
import TradeInPriceSummary from './TradeInPriceSummary';
import { formatTradeInMoney } from '../utils/tradeInPresentation';

const statusLabels = {
  pending: 'Pending', assigned: 'Assigned', 'in-progress': 'In progress',
  'picked-up': 'Ready for inspection', 'in-verification': 'Admin review',
  'awaiting-customer-approval': 'Customer review', 'awaiting-final-approval': 'Final approval',
  completed: 'Completed', delivered: 'Delivered', cancelled: 'Cancelled',
  'cancelled-by-customer': 'Cancelled', reassigned: 'Reassigned', unavailable: 'Order unavailable',
};
const success = new Set(['completed', 'delivered']);

export default function ExecutiveWorklistCard({ item, busy, onTaskStatus, onUnavailable, onInspect, onSchedule, selected }) {
  const { order, task, status, isCurrent, history, canAct, canInspect, needsReview, cancellationRequested } = item;
  const tradeIn = Boolean(order?.isTradeIn);
  const delivery = order?.deliverySchedule;
  const managed = !tradeIn && task?.scheduleMode === 'delivery-window';
  const scheduled = Boolean(managed && delivery?.dateKey && delivery?.tentativeTime);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const [showSchedule, setShowSchedule] = useState(false);
  const [date, setDate] = useState(delivery?.dateKey || '');
  const [time, setTime] = useState(delivery?.tentativeTime || '');
  const pendingManaged = managed && canAct && task.status === 'pending';
  const mustSchedule = pendingManaged && (!scheduled || delivery.dateKey !== today);
  const overdue = managed && !history && delivery?.dueDateKey < today;
  const displayStatus = managed && !history && canAct ? (task.status === 'in-progress' ? 'Out for delivery' : overdue ? 'Delivery overdue' : scheduled ? 'Scheduled' : 'Awaiting schedule') : statusLabels[status] || status;
  const details = order?.tradeInDetails || {};
  const model = tradeIn ? details.deviceId?.displayName || details.model : order?.phoneId?.model;
  const storage = tradeIn ? details.storage : order?.phoneId?.storage;
  const pickupDate = details.pickupSlot?.date ? new Date(details.pickupSlot.date).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }) : null;
  const serviceDate = task?.serviceDateKey || (tradeIn ? pickupDate : null);
  const address = tradeIn ? details.pickupAddress : order?.deliveryAddress;
  const phone = order?.customerId?.phoneNumber;
  const isPending = canAct && task.status === 'pending';
  const completeLabel = tradeIn ? 'Mark picked up' : 'Mark delivered';
  const buttonStyle = 'rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50';
  const secondaryStyle = 'rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';
  const tone = success.has(status) ? 'bg-emerald-100 text-emerald-800' : ['cancelled', 'cancelled-by-customer'].includes(status) ? 'bg-red-100 text-red-700' : history ? 'bg-gray-100 text-gray-700' : status === 'pending' || needsReview ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-800';
  const showDetails = (isCurrent && tradeIn) || (isPending && !mustSchedule) || (canAct && canInspect);

  return <article className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {order && <PhoneCatalogImage model={model} coverImage={tradeIn ? details.deviceId?.coverImage : order.phoneId?.images?.[0]} label={model || 'Device'} width={160} className="h-14 w-14 shrink-0 rounded-lg bg-gray-50 object-contain p-1" />}
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-500">{order ? (tradeIn ? 'Pickup' : 'Delivery') : 'Task'} · #{String(order?._id || task?._id || '').slice(-8).toUpperCase()}</p>
          <h3 className="mt-0.5 break-words text-base font-semibold text-gray-900">{model || 'Order unavailable'}{storage ? ` · ${storage}` : ''}</h3>
        </div>
      </div>
      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{needsReview ? 'Needs admin review' : cancellationRequested && !history ? 'Cancellation review' : displayStatus}</span>
    </div>
    {isCurrent && !history && <div className="mt-3 space-y-1 text-sm text-gray-700">
      <p className="break-words"><span className="font-medium">{order.customerId?.name || details.customerName || 'Customer'}</span>{phone && <> · <a href={`tel:${phone}`} className="text-emerald-700 hover:underline">{phone}</a></>}</p>
      {address && <p className="break-words text-gray-600">{address}</p>}
      <p className="text-gray-600">{managed ? (scheduled ? `Tentative delivery: ${delivery.dateKey} at ${delivery.tentativeTime} IST` : `Deliver by ${delivery?.dueDateKey || 'Not recorded'} (IST)`) : serviceDate ? `Service day: ${serviceDate}` : 'Service day not recorded'}</p>
    </div>}
    {overdue && <p className="mt-2 text-sm text-amber-800">Delivery deadline has passed. Contact admin.</p>}
    {needsReview && <p className="mt-3 text-sm text-amber-800">Ask admin to reconcile this assignment before proceeding.</p>}
    {!order && <p className="mt-3 text-sm text-gray-600">Contact admin to review the missing order.</p>}
    {(canAct || canInspect) && <div className="mt-4 flex flex-wrap gap-2">
      {canAct ? <button type="button" disabled={busy || (mustSchedule && overdue)} className={buttonStyle} onClick={() => { if (mustSchedule) { setDate(delivery?.dateKey || ''); setTime(delivery?.tentativeTime || ''); setShowSchedule(true); } else onTaskStatus(task, isPending ? 'in-progress' : 'completed'); }}>{busy ? 'Saving...' : mustSchedule ? (scheduled ? 'Change schedule' : 'Schedule delivery') : isPending ? (tradeIn ? 'Start pickup' : 'Start delivery') : completeLabel}</button>
        : canInspect && <button type="button" disabled={busy || selected} className={buttonStyle} onClick={() => onInspect(order)}>Inspect device</button>}
    </div>}
    {showSchedule && pendingManaged && <form className="mt-3 space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3" onSubmit={async event => {
      event.preventDefault();
      if (await onSchedule(task, date, time)) setShowSchedule(false);
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold text-gray-800">Delivery day<input type="date" value={date} min={today} max={delivery?.dueDateKey} required onChange={event => setDate(event.target.value)} className="mt-1 block w-full rounded border border-gray-300 bg-white p-2 text-gray-900 [color-scheme:light]" /></label>
        <label className="text-sm font-semibold text-gray-800">Tentative time (IST)<input type="time" min="08:00" max="19:59" value={time} required onChange={event => setTime(event.target.value)} className="mt-1 block w-full rounded border border-gray-300 bg-white p-2 text-gray-900 [color-scheme:light]" /></label>
      </div>
      <p className="text-xs text-gray-600">The customer will receive this tentative day and time.</p>
      <div className="flex gap-2"><button type="submit" disabled={busy || overdue} className={buttonStyle}>Save schedule</button><button type="button" onClick={() => setShowSchedule(false)} className={secondaryStyle}>Cancel</button></div>
    </form>}
    {showDetails && <details className="mt-3 border-t border-gray-100 pt-3">
      <summary className="cursor-pointer text-sm font-semibold text-gray-600 hover:text-gray-900">{isPending || canAct && canInspect ? 'Details & actions' : 'Order details'}</summary>
      <div className="mt-3 space-y-3 text-sm text-gray-700">
        {isPending && <div className="flex flex-wrap gap-2">
          {!managed && !mustSchedule && <button type="button" disabled={busy} className={secondaryStyle} onClick={() => onTaskStatus(task, 'completed')}>{completeLabel}</button>}
          {pendingManaged && !mustSchedule && <button type="button" disabled={busy} className={secondaryStyle} onClick={() => { setDate(delivery.dateKey); setTime(delivery.tentativeTime); setShowSchedule(true); }}>Change schedule</button>}
          {tradeIn && task.reservationState === 'held' && <button type="button" disabled={busy} className={secondaryStyle} onClick={() => onUnavailable(task)}>Report unavailable</button>}
        </div>}
        {canAct && canInspect && <button type="button" disabled={busy || selected} className={secondaryStyle} onClick={() => onInspect(order)}>Inspect device</button>}
        {isCurrent && tradeIn && <>
          <TradeInPriceSummary order={order} compact />
          {details.notes && <p className="whitespace-pre-wrap break-words"><span className="font-semibold">Pickup instructions: </span>{details.notes}</p>}
          {details.verification?.imeiNumber && <div className="space-y-1 rounded-lg bg-gray-50 p-3">
            <p className="font-semibold">Saved inspection</p>
            <p>Inspected IMEI: <span className="font-mono">{details.verification.imeiNumber}</span></p>
            {Number.isFinite(details.verification.revisedPrice) && <p>Inspection value: {formatTradeInMoney(details.verification.revisedPrice)}</p>}
            {details.verification.actualConditionNotes && <p className="whitespace-pre-wrap break-words">{details.verification.actualConditionNotes}</p>}
            {details.verification.additionalDamages?.length > 0 && <p className="break-words">Additional findings: {details.verification.additionalDamages.join(', ')}</p>}
          </div>}
        </>}
      </div>
    </details>}
  </article>;
}
