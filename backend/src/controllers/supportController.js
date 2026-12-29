const mongoose = require('mongoose');
const Order = require('../models/Order');
const SupportConversation = require('../models/SupportConversation');
const SupportMessage = require('../models/SupportMessage');
const { isObjectId } = require('../utils/objectId');
const { notifySupportChange } = require('../services/supportRealtime');

const CATEGORIES = new Set(['pickup-delivery', 'payment-offer', 'order-status', 'other']);
const PAGE_SIZE = 30;
const MESSAGE_LIMIT = 2000;
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const orderContext = {
  path: 'orderId',
  select: 'isTradeIn status phoneId tradeInDetails.model tradeInDetails.storage',
  populate: { path: 'phoneId', select: 'model storage' },
};

function conversationView(conversation) {
  const value = conversation.toObject ? conversation.toObject() : conversation;
  const order = value.orderId && typeof value.orderId === 'object' && value.orderId.status !== undefined ? value.orderId : null;
  return {
    id: String(value._id),
    orderId: String(order?._id || value.orderId),
    customer: value.customerId && typeof value.customerId === 'object' && value.customerId.name !== undefined
      ? { id: String(value.customerId._id), name: value.customerId.name } : undefined,
    order: order ? {
      isTradeIn: order.isTradeIn,
      status: order.status,
      device: order.isTradeIn ? [order.tradeInDetails?.model, order.tradeInDetails?.storage].filter(Boolean).join(' ')
        : [order.phoneId?.model, order.phoneId?.storage].filter(Boolean).join(' '),
    } : undefined,
    category: value.category,
    status: value.status,
    createdAt: value.createdAt,
    lastActivityAt: value.lastActivityAt,
    closedAt: value.closedAt,
    purgeAt: value.purgeAt,
    messagesPurgedAt: value.messagesPurgedAt,
    resolutionSummary: value.resolutionSummary,
  };
}

function messageView(message) {
  const value = message.toObject ? message.toObject() : message;
  return {
    id: String(value._id),
    conversationId: String(value.conversationId),
    senderRole: value.senderRole,
    senderId: String(value.senderId),
    text: value.text,
    createdAt: value.createdAt,
    clientMessageId: value.clientMessageId,
  };
}

function parseCursor(raw) {
  if (typeof raw !== 'string' || raw.length > 120) return null;
  const parts = raw.split('|');
  if (parts.length !== 2 || !isObjectId(parts[1])) return null;
  const date = new Date(parts[0]);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== parts[0]) return null;
  return { date, id: new mongoose.Types.ObjectId(parts[1]) };
}

function makeCursor(item, dateField = 'createdAt') {
  return `${new Date(item[dateField]).toISOString()}|${item._id}`;
}

function cursorFilter(field, cursor, direction) {
  const op = direction === 'after' ? '$gt' : '$lt';
  return { $or: [{ [field]: { [op]: cursor.date } }, { [field]: cursor.date, _id: { [op]: cursor.id } }] };
}

async function authorizedConversation(req, res) {
  if (!isObjectId(req.params.id)) {
    res.status(400).json({ message: 'Invalid conversation ID' });
    return null;
  }
  const conversation = await SupportConversation.findById(req.params.id);
  if (!conversation || (req.user.role === 'customer' && String(conversation.customerId) !== req.user.id)) {
    res.status(404).json({ message: 'Conversation not found' });
    return null;
  }
  return conversation;
}

async function openConversation(req, res, next) {
  try {
    const { orderId, category } = req.body || {};
    if (!isObjectId(orderId) || !CATEGORIES.has(category)) {
      return res.status(400).json({ message: 'Valid order and issue category are required' });
    }
    const order = await Order.findOne({ _id: orderId, customerId: req.user.id }).select('_id');
    if (!order) return res.status(404).json({ message: 'Order not found' });

    let conversation = await SupportConversation.findOne({ orderId, status: 'open' });
    let created = false;
    if (!conversation) {
      try {
        conversation = await SupportConversation.create({ orderId, customerId: req.user.id, category });
        created = true;
      } catch (error) {
        if (error.code !== 11000) throw error;
        conversation = await SupportConversation.findOne({ orderId, status: 'open' });
        if (!conversation) throw error;
      }
    }
    if (created) notifySupportChange(String(conversation._id));
    return res.status(created ? 201 : 200).json({ conversation: conversationView(conversation) });
  } catch (error) { return next(error); }
}

async function listConversations(req, res, next) {
  try {
    const status = req.query.status;
    if (status !== undefined && !['open', 'closed'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }
    const before = req.query.before === undefined ? null : parseCursor(req.query.before);
    if (req.query.before !== undefined && !before) return res.status(400).json({ message: 'Invalid cursor' });
    const orderId = req.query.orderId;
    if (orderId !== undefined && !isObjectId(orderId)) return res.status(400).json({ message: 'Invalid order ID' });
    const filter = {
      ...(req.user.role === 'customer' ? { customerId: req.user.id } : {}),
      ...(orderId ? { orderId } : {}),
      ...(status ? { status } : {}),
      ...(before ? cursorFilter('lastActivityAt', before, 'before') : {}),
    };
    const rows = await SupportConversation.find(filter)
      .sort({ lastActivityAt: -1, _id: -1 }).limit(PAGE_SIZE + 1)
      .populate(orderContext).populate({ path: 'customerId', select: 'name' });
    const page = rows.slice(0, PAGE_SIZE);
    return res.json({ conversations: page.map(conversationView), nextBefore: rows.length > PAGE_SIZE ? makeCursor(page.at(-1), 'lastActivityAt') : null });
  } catch (error) { return next(error); }
}

async function getConversation(req, res, next) {
  try {
    const conversation = await authorizedConversation(req, res);
    if (!conversation) return;
    await conversation.populate(orderContext);
    if (req.user.role === 'admin') await conversation.populate({ path: 'customerId', select: 'name' });
    return res.json({ conversation: conversationView(conversation) });
  } catch (error) { return next(error); }
}

async function getMessages(req, res, next) {
  try {
    const conversation = await authorizedConversation(req, res);
    if (!conversation) return;
    if (conversation.purgeAt && conversation.purgeAt <= new Date()) {
      return res.json({ messages: [], nextBefore: null, nextAfter: null, expired: true });
    }
    if (req.query.before !== undefined && req.query.after !== undefined) {
      return res.status(400).json({ message: 'Choose one cursor direction' });
    }
    const direction = req.query.after !== undefined ? 'after' : 'before';
    const rawCursor = req.query[direction];
    const cursor = rawCursor === undefined ? null : parseCursor(rawCursor);
    if (rawCursor !== undefined && !cursor) return res.status(400).json({ message: 'Invalid cursor' });
    const filter = { conversationId: conversation._id, ...(cursor ? cursorFilter('createdAt', cursor, direction) : {}) };
    const ascending = direction === 'after';
    const rows = await SupportMessage.find(filter)
      .sort({ createdAt: ascending ? 1 : -1, _id: ascending ? 1 : -1 }).limit(PAGE_SIZE + 1).lean();
    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    if (!ascending) page.reverse();
    return res.json({
      messages: page.map(messageView),
      nextBefore: !ascending && hasMore ? makeCursor(page[0]) : null,
      nextAfter: ascending && hasMore ? makeCursor(page.at(-1)) : null,
      expired: false,
    });
  } catch (error) { return next(error); }
}

function validClientMessageId(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 100) return false;
  for (const char of value) {
    if (!((char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') ||
      (char >= '0' && char <= '9') || char === '-')) return false;
  }
  return true;
}

async function sendMessage(req, res, next) {
  try {
    const conversation = await authorizedConversation(req, res);
    if (!conversation) return;
    if (conversation.purgeAt && conversation.purgeAt <= new Date()) {
      return res.status(409).json({ message: 'Conversation is closed and its messages have expired' });
    }
    const { text, clientMessageId } = req.body || {};
    const senderId = req.user.id;
    if (typeof senderId !== 'string' || !isObjectId(senderId)) return res.status(401).json({ message: 'Unauthorized' });
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (typeof clientMessageId !== 'string' || !cleanText || cleanText.length > MESSAGE_LIMIT || !validClientMessageId(clientMessageId)) {
      return res.status(400).json({ message: 'Message must be 1–2000 characters with a valid client message ID' });
    }
    const duplicateFilter = { conversationId: conversation._id, senderId: { $eq: senderId }, clientMessageId: { $eq: clientMessageId } };
    const existing = await SupportMessage.findOne(duplicateFilter);
    if (existing) return res.json({ message: messageView(existing), duplicate: true });
    if (conversation.status !== 'open') return res.status(409).json({ message: 'Conversation is closed' });

    let saved;
    try {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const updated = await SupportConversation.findOneAndUpdate(
            { _id: conversation._id, status: 'open' },
            { $set: { lastActivityAt: new Date() } },
            { session, returnDocument: 'after' }
          );
          if (!updated) {
            const error = new Error('Conversation is closed');
            error.statusCode = 409;
            throw error;
          }
          [saved] = await SupportMessage.create([{
            conversationId: conversation._id, senderId,
            senderRole: req.user.role, text: cleanText, clientMessageId,
          }], { session });
        });
      } finally { await session.endSession(); }
    } catch (error) {
      if (error.code === 11000) {
        const duplicate = await SupportMessage.findOne(duplicateFilter);
        if (duplicate) return res.json({ message: messageView(duplicate), duplicate: true });
      }
      if (error.statusCode === 409) return res.status(409).json({ message: error.message });
      throw error;
    }
    notifySupportChange(String(conversation._id));
    return res.status(201).json({ message: messageView(saved), duplicate: false });
  } catch (error) { return next(error); }
}

async function closeConversation(req, res, next) {
  try {
    const conversation = await authorizedConversation(req, res);
    if (!conversation) return;
    const summary = typeof req.body?.resolutionSummary === 'string' ? req.body.resolutionSummary.trim() : '';
    if (!summary || summary.length > 500) return res.status(400).json({ message: 'A resolution summary of 1–500 characters is required' });
    let closed;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const now = new Date();
        closed = await SupportConversation.findOneAndUpdate(
          { _id: conversation._id, status: 'open' },
          { $set: { status: 'closed', closedAt: now, purgeAt: new Date(now.getTime() + RETENTION_MS),
            closedBy: req.user.id, resolutionSummary: summary, lastActivityAt: now } },
          { session, returnDocument: 'after' }
        );
      });
    } finally { await session.endSession(); }
    if (!closed) return res.status(409).json({ message: 'Conversation is already closed' });
    notifySupportChange(String(conversation._id));
    return res.json({ conversation: conversationView(closed) });
  } catch (error) { return next(error); }
}

module.exports = { openConversation, listConversations, getConversation, getMessages, sendMessage, closeConversation,
  conversationView, messageView, parseCursor, validClientMessageId };
