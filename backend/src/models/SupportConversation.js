const mongoose = require('mongoose');

const supportConversationSchema = new mongoose.Schema({
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  category: { type: String, enum: ['pickup-delivery', 'payment-offer', 'order-status', 'other'], required: true },
  status: { type: String, enum: ['open', 'closed'], default: 'open', required: true },
  lastActivityAt: { type: Date, default: Date.now },
  closedAt: Date,
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  purgeAt: Date,
  messagesPurgedAt: Date,
  resolutionSummary: { type: String, trim: true, maxlength: 500 },
}, { timestamps: true });

supportConversationSchema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });
supportConversationSchema.index({ customerId: 1, lastActivityAt: -1, _id: -1 });
supportConversationSchema.index({ customerId: 1, orderId: 1, lastActivityAt: -1, _id: -1 });
supportConversationSchema.index({ status: 1, lastActivityAt: -1, _id: -1 });
supportConversationSchema.index({ status: 1, purgeAt: 1, messagesPurgedAt: 1 });

module.exports = mongoose.model('SupportConversation', supportConversationSchema);
