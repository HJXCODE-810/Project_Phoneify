const mongoose = require('mongoose');
const { CACHE_KEYS } = require('../services/cache');
const { invalidateCacheOnWrite } = require('../services/cacheInvalidation');

const optionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    penaltyType: { type: String, enum: ['flat', 'percent'], default: 'flat' },
    penaltyValue: { type: Number, default: 0, min: 0 },
    badge: { type: String, trim: true },
    icon: { type: String, trim: true },
    accent: { type: String, trim: true },
  },
  { _id: false }
);

const sellQuestionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    sortOrder: { type: Number, default: 0 },
    multiSelect: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    options: { type: [optionSchema], default: [] },
  },
  { timestamps: true }
);

invalidateCacheOnWrite(sellQuestionSchema, CACHE_KEYS.sellQuestions);
module.exports = mongoose.model('SellQuestion', sellQuestionSchema);
