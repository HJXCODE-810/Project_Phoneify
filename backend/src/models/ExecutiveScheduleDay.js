const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  executiveId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  dateKey: { type: String, required: true },
  onDuty: { type: Boolean, default: false },
  booked: { type: Number, min: 0, default: 0 },
  lastAssignedAt: { type: Date },
}, { timestamps: true });

schema.index({ executiveId: 1, dateKey: 1 }, { unique: true });
schema.index({ dateKey: 1, onDuty: 1, booked: 1 });

module.exports = mongoose.model('ExecutiveScheduleDay', schema);
