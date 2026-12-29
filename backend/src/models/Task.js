const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    taskType: { type: String, enum: ['pickup', 'delivery'], required: true },
    scheduleMode: { type: String, enum: ['delivery-window'] },
    serviceDateKey: { type: String },
    reservationState: { type: String, enum: ['held', 'consumed', 'released'] },
    status: {
      type: String,
      enum: ['pending', 'in-progress', 'completed', 'cancelled'],
      default: 'pending',
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

taskSchema.index({ executiveId: 1, status: 1, serviceDateKey: 1 });
taskSchema.index({ orderId: 1, status: 1 });

module.exports = mongoose.model('Task', taskSchema);
