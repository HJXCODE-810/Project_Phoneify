const mongoose = require('mongoose');

const phoneSchema = new mongoose.Schema(
  {
    model: { type: String, required: true, trim: true },
    storage: { type: String, required: true, trim: true },
    condition: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    images: [{ type: String }],
    imagePublicId: { type: String, default: '' },
    stockRequestHash: { type: String },
    inventoryRemoved: { type: Boolean, default: false },
    // Optional, admin-defined details for this specific refurbished unit.
    details: [{
      label: { type: String, trim: true, maxlength: 60 },
      value: { type: String, trim: true, maxlength: 300 },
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

module.exports = mongoose.model('Phone', phoneSchema);
