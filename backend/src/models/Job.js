const mongoose = require('mongoose');

const jobSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
    status: { type: String, enum: ['pending', 'in-progress', 'completed', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    payload: { type: Object, default: {} },
    payloads: { type: Array, default: [] },
    result: { type: Object, default: null },
    error: { type: String, default: null },
    lockedAt: { type: Date, default: null },
    retryAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Job', jobSchema);
