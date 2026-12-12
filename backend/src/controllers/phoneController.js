const Phone = require('../models/Phone');
const { buildBuyCatalog } = require('../services/buyCatalogService');
const { toBuyerDetails } = require('../services/listingEvidenceService');

async function listPhones(req, res, next) {
  try {
    const phones = await Phone.find({
      $or: [
        { isListed: true },
        // Preserve pre-change behavior for legacy records: only their
        // available inventory was public before listing visibility existed.
        { isListed: { $exists: false }, isAvailable: true },
      ],
    })
      .select('model storage condition price images details isListed isAvailable createdAt updatedAt')
      .sort({ createdAt: -1 });
    const buyerPhones = phones.map((phone) => ({
      ...(typeof phone.toObject === 'function' ? phone.toObject() : phone),
      details: toBuyerDetails(phone.details),
    }));
    return res.json({ phones: buyerPhones, products: buildBuyCatalog(buyerPhones) });
  } catch (err) {
    return next(err);
  }
}

module.exports = { listPhones };
