const Order = require('../models/Order');
const Phone = require('../models/Phone');
const { lifecycleSummary, validateLifecycleAction } = require('../services/phoneLifecycleService');

async function listPhoneLifecycles(req, res, next) {
  try {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return res.status(400).json({ message: 'Invalid page.' });
    const orders = await Order.find({ isTradeIn: true })
      .select('_id createdAt status isTradeIn tradeInDetails.model tradeInDetails.storage tradeInDetails.verification.verifiedAt tradeInDetails.priceApproval.offerSentAt tradeInDetails.priceApproval.approvedAt tradeInDetails.negotiation.agreedAt +lifecycleEvents')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(26).lean();
    const current = orders.slice(0, 25);
    const units = current.length ? await Phone.find({ sourceTradeInOrderId: { $in: current.map((order) => order._id) } })
      .select('+sourceTradeInOrderId _id isAvailable inventoryRemoved').lean() : [];
    const linked = new Map(units.map((unit) => [String(unit.sourceTradeInOrderId), {
      id: String(unit._id), state: unit.inventoryRemoved ? 'Removed' : unit.isAvailable ? 'Available' : 'Unavailable',
    }]));
    return res.json({ lifecycles: current.map((order) => ({ ...lifecycleSummary(order), inventoryUnit: linked.get(String(order._id)) || null })), page, hasMore: orders.length > 25 });
  } catch (error) { return next(error); }
}

async function recordPhoneLifecycle(req, res, next) {
  try {
    if (typeof req.params.orderId !== 'string' || !/^[a-f0-9]{24}$/i.test(req.params.orderId)) return res.status(400).json({ message: 'Invalid order ID.' });
    const order = await Order.findById(req.params.orderId).select('+lifecycleEvents');
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    const problem = validateLifecycleAction(order, req.body);
    if (problem) return res.status(problem.status).json({ message: problem.message });
    if (!order.lifecycleEvents) order.lifecycleEvents = [];
    order.lifecycleEvents.push({ stage: req.body.stage, recordedAt: new Date(), recordedBy: req.user.id });
    // Optimistic concurrency rejects another admin's simultaneous update.
    await order.save();
    return res.json({ lifecycle: lifecycleSummary(order) });
  } catch (error) {
    if (error.name === 'VersionError') return res.status(409).json({ message: 'Order changed. Refresh before recording another step.' });
    return next(error);
  }
}

module.exports = { listPhoneLifecycles, recordPhoneLifecycle };
