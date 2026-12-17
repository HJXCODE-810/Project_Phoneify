const { normalizeModelKey } = require('./buyCatalogService');
const { normalizeStorageLabel } = require('./phoneStorage');

const { isObjectId: validSourceId } = require('../utils/objectId');

function validateTradeInSource(order, model, storage) {
  if (!order || !order.isTradeIn || order.status !== 'completed'
    || !order.lifecycleEvents?.some((event) => event.stage === 'qc-passed')) {
    return 'Only completed, QC-passed trade-ins can be linked.';
  }
  const details = order.tradeInDetails || {};
  const sourceStorage = normalizeStorageLabel(details.storage);
  if (!normalizeModelKey(details.model) || normalizeModelKey(details.model) !== normalizeModelKey(model)
    || !sourceStorage || sourceStorage !== normalizeStorageLabel(storage)) {
    return 'The inventory model and storage must match the trade-in.';
  }
  return null;
}

module.exports = { validSourceId, validateTradeInSource };
