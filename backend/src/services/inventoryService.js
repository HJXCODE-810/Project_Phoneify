const Phone = require('../models/Phone');
const { refreshBuyStockAlert } = require('./buyStockAlertService');

async function releasePurchaseReservation(order) {
  if (!order || order.isTradeIn || !order.phoneId) return;
  const phoneId = order.phoneId._id || order.phoneId;
  const result = await Phone.updateOne(
    { _id: phoneId, isAvailable: false },
    { $set: { isAvailable: true } }
  );
  if (result?.modifiedCount !== 1) return;

  let phone = typeof order.phoneId === 'object' ? order.phoneId : null;
  if (!phone?.model || !phone?.storage) {
    phone = await Phone.findById(phoneId).select('model storage').lean();
  }
  if (phone?.model && phone?.storage) {
    void refreshBuyStockAlert({ model: phone.model, storage: phone.storage });
  }
}

module.exports = { releasePurchaseReservation };
