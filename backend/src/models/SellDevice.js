const mongoose = require('mongoose');
const { CACHE_KEYS } = require('../services/cache');
const { invalidateCacheOnWrite } = require('../services/cacheInvalidation');

const sellVariantSchema = new mongoose.Schema(
  {
    storageLabel: { type: String, required: true, trim: true },
    approxPrice: { type: Number, required: true, min: 0 },
    badge: { type: String, trim: true },
    heroImage: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    highlight: { type: String, trim: true },
  },
  { _id: true, timestamps: false }
);

const sellDeviceSchema = new mongoose.Schema(
  {
    brand: { type: String, default: 'Apple', trim: true },
    model: { type: String, required: true, trim: true },
    displayName: { type: String, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    coverImage: { type: String, trim: true },
    coverImagePublicId: { type: String, trim: true },
    haveImage: { type: Boolean, default: false },
    soldCount: { type: Number, default: 0 },
    tagline: { type: String, trim: true },
    highlightStats: [{ type: String, trim: true }],
    variants: { type: [sellVariantSchema], default: [] },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

sellDeviceSchema.pre('validate', function handleSlug() {
  if (!this.slug && this.model) {
    this.slug = this.model
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }
});

invalidateCacheOnWrite(sellDeviceSchema, CACHE_KEYS.sellCatalog);
module.exports = mongoose.model('SellDevice', sellDeviceSchema);
