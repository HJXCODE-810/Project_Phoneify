const mongoose = require('mongoose');

const supportMessageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'SupportConversation', required: true },
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  senderRole: { type: String, enum: ['customer', 'admin'], required: true },
  text: { type: String, required: true, maxlength: 2000 },
  clientMessageId: { type: String, required: true, maxlength: 100 },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

supportMessageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
supportMessageSchema.index({ conversationId: 1, senderId: 1, clientMessageId: 1 }, { unique: true });

module.exports = mongoose.model('SupportMessage', supportMessageSchema);
