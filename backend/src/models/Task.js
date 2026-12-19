const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    taskType: { type: String, enum: ['pickup', 'delivery'], required: true },
    status: {
      type: String,
      enum: ['pending', 'in-progress', 'completed', 'cancelled'],
      default: 'pending',
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

module.exports = mongoose.model('Task', taskSchema);
