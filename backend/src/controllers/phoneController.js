const Phone = require('../models/Phone');

async function listPhones(req, res, next) {
  try {
    const phones = await Phone.find({ isAvailable: true })
      .select('model storage condition price images isAvailable createdAt updatedAt')
      .sort({ createdAt: -1 });
    return res.json({ phones });
  } catch (err) {
    return next(err);
  }
}

module.exports = { listPhones };
