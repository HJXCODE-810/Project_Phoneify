const Phone = require('../models/Phone');

async function releasePurchaseReservation(order) {
  if (!order || order.isTradeIn || !order.phoneId) return;
  const phoneId = order.phoneId._id || order.phoneId;
  await Phone.updateOne(
    { _id: phoneId, isAvailable: false },
    { $set: { isAvailable: true } }
  );
}

module.exports = { releasePurchaseReservation };
