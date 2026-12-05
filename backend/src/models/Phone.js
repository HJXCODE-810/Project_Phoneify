const mongoose = require('mongoose');

const phoneSchema = new mongoose.Schema(
  {
    model: { type: String, required: true, trim: true },
    storage: { type: String, required: true, trim: true },
    condition: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    images: [{ type: String }],
    imagePublicId: { type: String, default: '' },
    isAvailable: { type: Boolean, default: true },
    idVerification: {
      idNumber: { type: String },
      filePath: { type: String },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Phone', phoneSchema);
