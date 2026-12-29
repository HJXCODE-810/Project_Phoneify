const mongoose = require('mongoose');
const { CACHE_KEYS } = require('../services/cache');
const { invalidateCacheOnWrite } = require('../services/cacheInvalidation');

const phoneSchema = new mongoose.Schema(
  {
    model: { type: String, required: true, trim: true },
    storage: { type: String, required: true, trim: true },
    condition: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    images: [{ type: String }],
    imagePublicId: { type: String, default: '' },
    stockRequestHash: { type: String },
    sourceTradeInOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', select: false },
    inventoryRemoved: { type: Boolean, default: false },
    // Optional, admin-defined details for this specific refurbished unit.
    details: [{
      label: { type: String, trim: true, maxlength: 60 },
      value: { type: String, trim: true, maxlength: 300 },
      evidence: { type: String, enum: ['admin-entered', 'admin-checked'] },
      checkMethod: { type: String, trim: true, maxlength: 160 },
      checkedAt: { type: Date },
      checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', select: false },
    }],
    // Listing visibility is separate from purchasable stock. Older records
    // without this field keep their existing visibility behavior.
    isListed: { type: Boolean },
    isAvailable: { type: Boolean, default: true },
    idVerification: {
      idNumber: { type: String },
      filePath: { type: String },
    },
  },
  { timestamps: true }
);

// Keep the link on retained inventory records, including removed units.
phoneSchema.index({ sourceTradeInOrderId: 1 }, {
  name: 'phone_source_trade_in_unique', unique: true,
  partialFilterExpression: { sourceTradeInOrderId: { $type: 'objectId' } },
});

invalidateCacheOnWrite(phoneSchema, CACHE_KEYS.phones);
module.exports = mongoose.model('Phone', phoneSchema);
