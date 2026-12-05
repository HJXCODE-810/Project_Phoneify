const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema(
  {
    phoneNumber: { type: String, index: true, trim: true },
    email: { type: String, index: true, trim: true, lowercase: true },
    code: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Otp', otpSchema);
