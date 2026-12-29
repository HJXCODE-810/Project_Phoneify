const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  _id: { type: String, default: 'pickup' },
  dailyLimit: { type: Number, min: 1, max: 20, default: 3 },
  leadHours: { type: Number, min: 0, max: 24, default: 6 },
}, { timestamps: true });

module.exports = mongoose.model('PickupScheduleSettings', schema);
