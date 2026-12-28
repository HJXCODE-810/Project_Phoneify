const SupportConversation = require('../models/SupportConversation');
const SupportMessage = require('../models/SupportMessage');

// Closed conversation records keep their minimal resolution summary. Summary deletion
// is deliberately outside this job until the business chooses a retention period.
async function purgeExpiredSupportMessages({ now = new Date(), batchSize = 25 } = {}) {
  const conversations = await SupportConversation.find({
    status: 'closed', purgeAt: { $lte: now }, messagesPurgedAt: { $exists: false },
  }).sort({ purgeAt: 1 }).limit(batchSize).select('_id');
  let purged = 0;
  for (const conversation of conversations) {
    // A retry after a partial failure may delete zero messages; that is safe.
    await SupportMessage.deleteMany({ conversationId: conversation._id });
    await SupportConversation.updateOne(
      { _id: conversation._id, status: 'closed', purgeAt: { $lte: now }, messagesPurgedAt: { $exists: false } },
      { $set: { messagesPurgedAt: now } }
    );
    purged += 1;
  }
  return purged;
}

module.exports = { purgeExpiredSupportMessages };
