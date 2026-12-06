const Phone = require('../models/Phone');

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
    return res.json({ phones });
  } catch (err) {
    return next(err);
  }
}

module.exports = { listPhones };
