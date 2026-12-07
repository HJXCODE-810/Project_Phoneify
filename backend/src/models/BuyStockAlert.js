const mongoose = require('mongoose');

const buyStockAlertSchema = new mongoose.Schema({
  variantKey: { type: String, required: true, unique: true, index: true },
  model: { type: String, required: true, trim: true },
  storage: { type: String, required: true, trim: true },
  isActive: { type: Boolean, default: false },
  availableUnits: { type: Number, min: 0, default: 0 },
  lastNotifiedAt: { type: Date },
  resolvedAt: { type: Date },
  notificationError: { type: String, trim: true, maxlength: 300 },
}, { timestamps: true });

module.exports = mongoose.model('BuyStockAlert', buyStockAlertSchema);
