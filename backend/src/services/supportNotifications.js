const SupportConversation = require('../models/SupportConversation');
const SupportMessage = require('../models/SupportMessage');

// A shared support queue, not per-admin read receipts: count customer messages
// following the last support reply. No message text is returned to order management.
async function getOpenSupportNotifications(orderIds) {
  if (!orderIds.length) return new Map();
  const from = SupportMessage.collection.name;
  const rows = await SupportConversation.aggregate([
    { $match: { status: 'open', orderId: { $in: orderIds } } },
    { $lookup: {
      from, localField: '_id', foreignField: 'conversationId', as: 'lastReply',
      pipeline: [{ $match: { senderRole: 'admin' } }, { $sort: { createdAt: -1, _id: -1 } }, { $limit: 1 }, { $project: { createdAt: 1 } }],
    } },
    { $lookup: {
      from, localField: '_id', foreignField: 'conversationId', as: 'pending',
      let: { noReply: { $eq: [{ $size: '$lastReply' }, 0] }, replyAt: { $ifNull: [{ $arrayElemAt: ['$lastReply.createdAt', 0] }, null] }, replyId: { $ifNull: [{ $arrayElemAt: ['$lastReply._id', 0] }, null] } },
      pipeline: [
        { $match: { senderRole: 'customer', $expr: { $or: [
          '$$noReply', { $gt: ['$createdAt', '$$replyAt'] },
          { $and: [{ $eq: ['$createdAt', '$$replyAt'] }, { $gt: ['$_id', '$$replyId'] }] },
        ] } } },
        { $count: 'count' },
      ],
    } },
    { $project: { orderId: 1, pendingMessages: { $ifNull: [{ $arrayElemAt: ['$pending.count', 0] }, 0] } } },
  ], { maxTimeMS: 3000 });
  return new Map(rows.map(row => [String(row.orderId), { conversationId: String(row._id), pendingMessages: row.pendingMessages }]));
}

module.exports = { getOpenSupportNotifications };
