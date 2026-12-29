const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    phoneNumber: { type: String, trim: true, sparse: true, unique: true },
    email: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    name: { type: String, trim: true },
    // Signup address disabled: do not validate/save signup address anymore
    // address: { type: String, trim: true },
    role: {
      type: String,
      enum: ['customer', 'admin', 'executive'],
      default: 'customer',
    },
    isActive: { type: Boolean, default: true },
    deliveryAssignmentRevision: { type: Number, default: 0, select: false },
    lastDeliveryAssignedAt: { type: Date, select: false },
    emailNotifications: {
      dailySummary: { type: Boolean, default: false },
      lastSummaryDate: { type: Date },
      summaryLockToken: { type: String },
      lastSummaryJobId: { type: String },
      summaryLockedUntil: { type: Date },
    },
    idVerification: {
      isUploaded: { type: Boolean, default: false },
      idType: { type: String, enum: ['aadhar'], default: 'aadhar' },
      idNumber: { type: String, trim: true },
      uploadedAt: { type: Date },
      documentUrl: { type: String, trim: true },
      verifiedByAdmin: { type: Boolean, default: false },
      verifiedAt: { type: Date },
    },
  },
  { timestamps: true }
);

// Ensure at least one of phoneNumber or email exists
userSchema.pre('save', function() {
  if (!this.phoneNumber && !this.email) {
    throw new Error('Either phoneNumber or email is required');
  }
});

module.exports = mongoose.model('User', userSchema);
