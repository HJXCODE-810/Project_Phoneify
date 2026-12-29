const Phone = require('../models/Phone');
const { buildBuyCatalog } = require('../services/buyCatalogService');
const { toBuyerDetails } = require('../services/listingEvidenceService');
const { CACHE_KEYS, getOrSet } = require('../services/cache');

async function listPhones(req, res, next) {
  try {
    const result = await getOrSet(CACHE_KEYS.phones, 60, async () => {
      const phones = await Phone.find({
        $or: [
          { isListed: true },
          // Legacy records were public only while available.
          { isListed: { $exists: false }, isAvailable: true },
        ],
      })
        .select('model storage condition price images details isListed isAvailable createdAt updatedAt')
        .sort({ createdAt: -1 });
      const buyerPhones = phones.map((phone) => ({
        ...(typeof phone.toObject === 'function' ? phone.toObject() : phone),
        details: toBuyerDetails(phone.details),
      }));
      return { phones: buyerPhones, products: buildBuyCatalog(buyerPhones) };
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = { listPhones };
