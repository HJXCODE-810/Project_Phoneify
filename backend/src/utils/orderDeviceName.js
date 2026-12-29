// Device names are used in email subjects; strip controls and bound input length.
function cleanLabel(value, limit) {
  if (typeof value !== 'string') return '';
  return Array.from(value.slice(0, limit), char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char).join('').trim();
}

function orderDeviceName(order) {
  const details = order?.isTradeIn ? order.tradeInDetails : order?.phoneId;
  const model = cleanLabel(details?.model, 100);
  const storage = cleanLabel(details?.storage, 32);
  return [model, storage].filter(Boolean).join(' · ') || (order?.isTradeIn ? 'Your trade-in' : 'Your phone purchase');
}

module.exports = { orderDeviceName };
