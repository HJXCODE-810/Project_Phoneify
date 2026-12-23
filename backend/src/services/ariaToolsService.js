const Order = require('../models/Order');
// Register the referenced model even when the tool service is loaded independently.
require('../models/Phone');
const mongoose = require('mongoose');
const { explainValuation, shortLabel } = require('./ariaValuationService');

const { isObjectId } = require('../utils/objectId');

function validateAction(action, orderId) {
  return (action === 'list_orders' && orderId == null)
    || (['order_status', 'explain_valuation'].includes(action) && isObjectId(orderId));
}

const summaryFields = '_id customerId isTradeIn status createdAt phoneId tradeInDetails.model tradeInDetails.storage';
const purchaseDevice = { path: 'phoneId', select: 'model storage -_id' };
const valuationFields = [
  summaryFields,
  'tradeInDetails.basePrice', 'tradeInDetails.calculatedPrice', 'tradeInDetails.rawAnswers',
  'tradeInDetails.conditionRuleSnapshot', 'tradeInDetails.verification.actualAnswers',
  'tradeInDetails.verification.verifiedAt', 'tradeInDetails.verification.revisedPrice',
  'tradeInDetails.priceApproval.beforeVisitPrice', 'tradeInDetails.priceApproval.afterVisitPrice',
  'tradeInDetails.priceApproval.finalApprovedPrice', 'tradeInDetails.priceApproval.approvalStatus', 'tradeInDetails.negotiation.finalAgreedAmount',
  'tradeInDetails.negotiation.history.offeredBy', 'tradeInDetails.negotiation.history.amount',
  'tradeInDetails.negotiation.history.response', 'tradeInDetails.negotiation.isActive',
  'tradeInDetails.negotiation.status', 'tradeInDetails.cancellationRequest.status',
].join(' ');

function summary(order) {
  const device = order.isTradeIn ? order.tradeInDetails : order.phoneId;
  const date = order.createdAt ? new Date(order.createdAt) : null;
  return {
    orderId: String(order._id),
    type: order.isTradeIn ? 'trade-in' : 'purchase',
    status: shortLabel(order.status, 'Unknown'),
    model: shortLabel(device?.model, null),
    storage: shortLabel(device?.storage, null),
    createdAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : null,
  };
}

async function runAriaTool(customerId, action, orderId, orders = Order) {
  if (!isObjectId(customerId) || !validateAction(action, orderId)) {
    return { error: 'Invalid request' };
  }
  const owner = new mongoose.Types.ObjectId(customerId);
  if (action === 'list_orders') {
    const records = await orders.find({ customerId: owner }).select(summaryFields)
      .sort({ createdAt: -1, _id: -1 }).limit(5).populate(purchaseDevice).lean();
    return { orders: records.filter((record) => String(record.customerId).toLowerCase() === customerId.toLowerCase()).map(summary) };
  }
  const fields = action === 'order_status' ? summaryFields : valuationFields;
  const order = await orders.findOne({ _id: new mongoose.Types.ObjectId(orderId), customerId: owner }).select(fields).populate(purchaseDevice).lean();
  if (!order || String(order.customerId).toLowerCase() !== customerId.toLowerCase()) return { error: 'Order not found' };
  if (action === 'order_status') return { order: summary(order) };
  if (!order.isTradeIn) return { error: 'This order is not a trade-in' };
  return { order: summary(order), valuation: explainValuation(order.tradeInDetails, { status: order.status }) };
}

module.exports = { isObjectId, validateAction, runAriaTool };
