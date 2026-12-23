import { formatTradeInMoney, getTradeInPrices, getTradeInProgress } from '../utils/tradeInPresentation';

export default function TradeInPriceSummary({ order, compact = false, admin = false }) {
  const prices = getTradeInPrices(order, { admin });
  const released = ['offer-sent', 'customer-agreed', 'approved'].includes(order.tradeInDetails?.priceApproval?.approvalStatus);
  return <div className="space-y-2 text-sm text-gray-900">
    <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
      <p className="text-xs font-medium text-emerald-900">{admin && prices.label === 'Your counter offer' ? 'Member counter offer' : prices.label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{formatTradeInMoney(prices.amount)}</p>
      <p className="mt-1 text-xs text-gray-600">{getTradeInProgress(order)}</p>
    </div>
    {compact && (prices.inspection !== undefined || prices.initialAdminOffer !== undefined || prices.agreed !== undefined || prices.approved !== undefined) && <dl className="mt-2 grid gap-2 rounded-lg bg-gray-50 p-3 text-xs sm:grid-cols-3">
      {[
        ['Inspection value', prices.inspection],
        ['Original admin offer', prices.initialAdminOffer],
        ['Member-agreed amount', prices.agreed],
        ['Final approved amount', prices.approved],
      ].filter(([, value]) => value !== undefined).map(([label, value]) => <div key={label} className="flex flex-col gap-1"><dt className="text-gray-600">{label}</dt><dd className="font-semibold text-gray-900">{formatTradeInMoney(value)}</dd></div>)}
    </dl>}
    {!compact && <dl className="space-y-2 rounded-xl bg-gray-50 p-4">
      {[
        ['Base trade-in offer', prices.base], ['Estimated offer', prices.estimate],
        ['Inspection value', prices.inspection], ['Original admin offer', prices.initialAdminOffer],
        [prices.label === 'Your counter offer' ? 'Member counter offer' : 'Current admin offer', prices.proposed], ['Member-agreed amount', prices.agreed],
        ['Final approved amount', prices.approved],
      ].filter(([label, value]) => value !== undefined || label === 'Estimated offer').map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-2"><dt className="text-gray-600">{label}</dt><dd className="font-semibold">{formatTradeInMoney(value)}</dd></div>)}
    </dl>}
    {!compact && (admin || released) && order.valuation?.changes?.length > 0 && <div className="rounded-lg border border-gray-200 p-3">
      <p className="font-semibold">Inspection changes</p>
      {order.valuation.changes.map((change, index) => <div key={index} className="mt-2 text-xs text-gray-700">
        <span className="font-medium">{change.question}:</span> {change.before.join(', ')} to {change.after.join(', ')}
        <span className="block">{change.deductionChange > 0 ? 'Additional deduction' : change.deductionChange < 0 ? 'Reduced deduction' : 'No deduction change'}: {formatTradeInMoney(Math.abs(change.deductionChange))}</span>
      </div>)}
    </div>}
    {order.status === 'completed' && <p className="text-xs text-gray-600">Approval confirms the deal amount, not payment. Payout is handled manually; payment is not verified here.</p>}
    {order.status !== 'completed' && !['cancelled', 'cancelled-by-customer', 'delivered'].includes(order.status) && <p className="text-xs text-gray-600">Final approval follows inspection and agreement. An estimate or proposed offer is not a completed deal.</p>}
  </div>;
}
