import { formatTradeInMoney, getTradeInPrices, getTradeInProgress } from '../utils/tradeInPresentation';

export default function TradeInPriceSummary({ order, compact = false }) {
  const prices = getTradeInPrices(order);
  return <div className="space-y-2 text-sm text-gray-900">
    <p><span className="font-medium">{prices.label}:</span> <strong>{formatTradeInMoney(prices.amount)}</strong></p>
    <p className="text-xs text-gray-600">{getTradeInProgress(order)}</p>
    {compact && (prices.initialAdminOffer !== undefined || prices.agreed !== undefined || prices.approved !== undefined) && <dl className="mt-2 grid gap-2 rounded-lg bg-gray-50 p-3 text-xs sm:grid-cols-3">
      {[
        ['Original admin offer', prices.initialAdminOffer],
        ['Member-agreed amount', prices.agreed],
        ['Final approved amount', prices.approved],
      ].filter(([, value]) => value !== undefined).map(([label, value]) => <div key={label} className="flex flex-col gap-1"><dt className="text-gray-600">{label}</dt><dd className="font-semibold text-gray-900">{formatTradeInMoney(value)}</dd></div>)}
    </dl>}
    {!compact && <dl className="space-y-2 rounded-xl bg-gray-50 p-4">
      {[
        ['Base trade-in offer', prices.base], ['Estimated offer', prices.estimate],
        ['Inspection value', prices.inspection], ['Original admin offer', prices.initialAdminOffer],
        ['Proposed offer', prices.proposed], ['Member-agreed amount', prices.agreed],
        ['Final approved amount', prices.approved],
      ].filter(([label, value]) => value !== undefined || label === 'Estimated offer').map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-2"><dt className="text-gray-600">{label}</dt><dd className="font-semibold">{formatTradeInMoney(value)}</dd></div>)}
    </dl>}
    {order.status !== 'completed' && !['cancelled', 'cancelled-by-customer', 'delivered'].includes(order.status) && <p className="text-xs text-gray-600">Final approval follows inspection and agreement. An estimate or proposed offer is not a completed deal.</p>}
  </div>;
}
