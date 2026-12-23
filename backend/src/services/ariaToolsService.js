const Order = require('../models/Order');
const mongoose = require('mongoose');
const { explainValuation, shortLabel } = require('./ariaValuationService');

const { isObjectId } = require('../utils/objectId');

function validateAction(action, orderId) {
  return (action === 'list_orders' && orderId == null)
    || (['order_status', 'explain_valuation'].includes(action) && isObjectId(orderId));
}

const summaryFields = '_id customerId isTradeIn status createdAt tradeInDetails.model';
const valuationFields = [
  summaryFields,
  'tradeInDetails.basePrice', 'tradeInDetails.calculatedPrice', 'tradeInDetails.rawAnswers',
  'tradeInDetails.conditionRuleSnapshot', 'tradeInDetails.verification.actualAnswers',
  'tradeInDetails.verification.verifiedAt', 'tradeInDetails.verification.revisedPrice',
  'tradeInDetails.priceApproval.beforeVisitPrice', 'tradeInDetails.priceApproval.afterVisitPrice',
  'tradeInDetails.priceApproval.finalApprovedPrice', 'tradeInDetails.priceApproval.approvalStatus', 'tradeInDetails.negotiation.finalAgreedAmount',
  'tradeInDetails.negotiation.history.offeredBy', 'tradeInDetails.negotiation.history.amount',
  'tradeInDetails.negotiation.history.response', 'tradeInDetails.negotiation.isActive', 'tradeInDetails.cancellationRequest.status',
].join(' ');

function summary(order) {
  return {
    orderId: String(order._id),
    type: order.isTradeIn ? 'trade-in' : 'purchase',
    status: shortLabel(order.status, 'Unknown'),
    model: order.isTradeIn ? shortLabel(order.tradeInDetails?.model, 'Unknown model') : null,
    createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : null,
  };
}

async function runAriaTool(customerId, action, orderId, orders = Order) {
  if (!isObjectId(customerId) || !validateAction(action, orderId)) {
    return { error: 'Invalid request' };
  }
  const owner = new mongoose.Types.ObjectId(customerId);
  if (action === 'list_orders') {
    const records = await orders.find({ customerId: owner }).select(summaryFields)
      .sort({ createdAt: -1 }).limit(5).lean();
    return { orders: records.filter((record) => String(record.customerId).toLowerCase() === customerId.toLowerCase()).map(summary) };
  }
  const fields = action === 'order_status' ? summaryFields : valuationFields;
  const order = await orders.findOne({ _id: new mongoose.Types.ObjectId(orderId), customerId: owner }).select(fields).lean();
  if (!order || String(order.customerId).toLowerCase() !== customerId.toLowerCase()) return { error: 'Order not found' };
  if (action === 'order_status') return { order: summary(order) };
  if (!order.isTradeIn) return { error: 'This order is not a trade-in' };
  return { order: summary(order), valuation: explainValuation(order.tradeInDetails, { status: order.status }) };
}

module.exports = { isObjectId, validateAction, runAriaTool };
