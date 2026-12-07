function modelKey(value) {
  return String(value || '').slice(0, 200).toLowerCase().replace(/\bapple\b/g, '').replace(/[^a-z0-9]/g, '');
}

export function getModelTradeIns(device, orders) {
  const keys = new Set([device.model, device.displayName, device.slug].map(modelKey).filter(Boolean));
  return orders.filter((order) => {
    if (!order.isTradeIn) return false;
    const reference = order.tradeInDetails?.deviceId;
    if (reference) return String(reference._id || reference) === String(device._id);
    return keys.has(modelKey(order.tradeInDetails?.model));
  });
}

export function getCompletedDealPrice(order) {
  if (order.status !== 'completed') return null;
  const amount = order.tradeInDetails?.priceApproval?.finalApprovedPrice;
  return typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
}
