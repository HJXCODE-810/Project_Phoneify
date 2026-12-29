const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { afterEach, test } = require('node:test');
const express = require('express');
const mongoose = require('mongoose');

process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

const Order = require('../src/models/Order');
const User = require('../src/models/User');
const SupportConversation = require('../src/models/SupportConversation');
const SupportMessage = require('../src/models/SupportMessage');
const support = require('../src/controllers/supportController');
const { purgeExpiredSupportMessages } = require('../src/services/supportRetentionService');
const supportRoutes = require('../src/routes/supportRoutes');
const { generateAccessToken } = require('../src/services/tokenService');
const { streamConversation, streamInbox, notifySupportChange } = require('../src/services/supportRealtime');

const original = {
  orderFindOne: Order.findOne,
  userFindById: User.findById,
  conversationFindOne: SupportConversation.findOne,
  conversationFindById: SupportConversation.findById,
  conversationCreate: SupportConversation.create,
  conversationFind: SupportConversation.find,
  conversationUpdateOne: SupportConversation.updateOne,
  conversationFindOneAndUpdate: SupportConversation.findOneAndUpdate,
  messageFindOne: SupportMessage.findOne,
  messageFind: SupportMessage.find,
  messageCreate: SupportMessage.create,
  messageDeleteMany: SupportMessage.deleteMany,
  startSession: mongoose.startSession,
};

afterEach(() => {
  Order.findOne = original.orderFindOne;
  User.findById = original.userFindById;
  SupportConversation.findOne = original.conversationFindOne;
  SupportConversation.findById = original.conversationFindById;
  SupportConversation.create = original.conversationCreate;
  SupportConversation.find = original.conversationFind;
  SupportConversation.updateOne = original.conversationUpdateOne;
  SupportConversation.findOneAndUpdate = original.conversationFindOneAndUpdate;
  SupportMessage.findOne = original.messageFindOne;
  SupportMessage.find = original.messageFind;
  SupportMessage.create = original.messageCreate;
  SupportMessage.deleteMany = original.messageDeleteMany;
  mongoose.startSession = original.startSession;
});

const id = () => new mongoose.Types.ObjectId().toString();
function invoke(handler, { user, params = {}, body = {}, query = {} }) {
  return new Promise((resolve, reject) => {
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(value) { resolve({ status: this.statusCode, body: value }); return this; },
    };
    Promise.resolve(handler({ user, params, body, query }, response, reject)).catch(reject);
  });
}

test('indexes enforce one open conversation and idempotent messages', () => {
  const conversations = SupportConversation.schema.indexes();
  assert.ok(conversations.some(([fields, options]) => fields.orderId === 1 && options.unique && options.partialFilterExpression?.status === 'open'));
  const messages = SupportMessage.schema.indexes();
  assert.ok(messages.some(([fields, options]) => fields.conversationId === 1 && fields.senderId === 1 && fields.clientMessageId === 1 && options.unique));
});

test('order support notifications use one bounded query for open chats and count customer messages after the last admin reply', async t => {
  const { getOpenSupportNotifications } = require('../src/services/supportNotifications');
  const firstOrder = new mongoose.Types.ObjectId();
  const secondOrder = new mongoose.Types.ObjectId();
  const firstChat = new mongoose.Types.ObjectId();
  const secondChat = new mongoose.Types.ObjectId();
  const aggregate = t.mock.method(SupportConversation, 'aggregate', async (pipeline, options) => {
    assert.deepEqual(pipeline[0].$match, { status: 'open', orderId: { $in: [firstOrder, secondOrder] } });
    const [lastReply, pending] = pipeline.slice(1, 3).map(stage => stage.$lookup);
    assert.deepEqual(lastReply.pipeline.slice(0, 3), [{ $match: { senderRole: 'admin' } }, { $sort: { createdAt: -1, _id: -1 } }, { $limit: 1 }]);
    assert.equal(pending.pipeline[0].$match.senderRole, 'customer');
    assert.deepEqual(pending.pipeline[0].$match.$expr.$or, [
      '$$noReply', { $gt: ['$createdAt', '$$replyAt'] },
      { $and: [{ $eq: ['$createdAt', '$$replyAt'] }, { $gt: ['$_id', '$$replyId'] }] },
    ]);
    assert.deepEqual(pending.pipeline[1], { $count: 'count' });
    assert.equal(options.maxTimeMS, 3000);
    return [{ _id: firstChat, orderId: firstOrder, pendingMessages: 2 }, { _id: secondChat, orderId: secondOrder, pendingMessages: 0 }];
  });
  assert.equal((await getOpenSupportNotifications([])).size, 0);
  const result = await getOpenSupportNotifications([firstOrder, secondOrder]);
  assert.equal(aggregate.mock.callCount(), 1);
  assert.deepEqual(result.get(String(firstOrder)), { conversationId: String(firstChat), pendingMessages: 2 });
  assert.deepEqual(result.get(String(secondOrder)), { conversationId: String(secondChat), pendingMessages: 0 });
  assert.equal(result.has(id()), false);
});

test('customer open checks order ownership and concurrent retries reuse one open chat', async () => {
  const customerId = id();
  const orderId = id();
  let owned = false;
  let created = null;
  let writes = 0;
  Order.findOne = (filter) => {
    assert.equal(filter.customerId, customerId);
    return { select: async () => owned ? { _id: orderId } : null };
  };
  SupportConversation.findOne = async () => created;
  SupportConversation.create = async (value) => {
    await Promise.resolve();
    if (created) throw Object.assign(new Error('duplicate'), { code: 11000 });
    writes += 1;
    created = { _id: id(), createdAt: new Date(), ...value, status: 'open' };
    return created;
  };
  const request = { user: { id: customerId, role: 'customer' }, body: { orderId, category: 'order-status' } };
  assert.equal((await invoke(support.openConversation, request)).status, 404);
  owned = true;
  const results = await Promise.all([invoke(support.openConversation, request), invoke(support.openConversation, request)]);
  assert.deepEqual(results.map((item) => item.body.conversation.id), [String(created._id), String(created._id)]);
  assert.equal(writes, 1);
});

test('another customer cannot read a conversation; expiry hides messages before cleanup', async () => {
  const customerId = id();
  const conversationId = id();
  let expired = false;
  SupportConversation.findById = async () => ({
    _id: conversationId, customerId, status: 'closed',
    purgeAt: expired ? new Date(Date.now() - 1000) : new Date(Date.now() + 100000),
  });
  SupportMessage.find = () => {
    if (expired) throw new Error('Expired messages must not be queried');
    return { sort() { return this; }, limit() { return this; }, lean: async () => [] };
  };
  assert.equal((await invoke(support.getMessages, { user: { id: id(), role: 'customer' }, params: { id: conversationId } })).status, 404);
  assert.equal((await invoke(support.getMessages, { user: { id: customerId, role: 'customer' }, params: { id: conversationId } })).body.expired, false);
  expired = true;
  const result = await invoke(support.getMessages, { user: { id: customerId, role: 'customer' }, params: { id: conversationId } });
  assert.equal(result.body.expired, true);
  assert.deepEqual(result.body.messages, []);
});

test('duplicate send returns the stored message, and closure winning rejects a new send', async () => {
  const customerId = id();
  const conversationId = id();
  const clientMessageId = crypto.randomUUID();
  const saved = { _id: id(), conversationId, senderId: customerId, senderRole: 'customer', text: 'Help', clientMessageId, createdAt: new Date() };
  SupportConversation.findById = async () => ({ _id: conversationId, customerId, status: 'open' });
  SupportMessage.findOne = async (filter) => {
    assert.deepEqual(filter, { conversationId, senderId: { $eq: customerId }, clientMessageId: { $eq: clientMessageId } });
    return saved;
  };
  let sessions = 0;
  mongoose.startSession = async () => { sessions++; throw new Error('Should not start a transaction for a retry'); };
  const request = { user: { id: customerId, role: 'customer' }, params: { id: conversationId }, body: { text: 'Help', clientMessageId } };
  assert.equal((await invoke(support.sendMessage, request)).body.duplicate, true);
  assert.equal(sessions, 0);

  SupportMessage.findOne = async () => null;
  SupportConversation.findOneAndUpdate = async () => null; // Admin closure won the conditional update.
  SupportMessage.create = async () => { throw new Error('Must not insert after closure'); };
  mongoose.startSession = async () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} });
  const rejected = await invoke(support.sendMessage, request);
  assert.equal(rejected.status, 409);
});

test('message IDs reject query objects and oversized strings before duplicate lookup', async () => {
  const customerId = id();
  const conversationId = id();
  SupportConversation.findById = async () => ({ _id: conversationId, customerId, status: 'open' });
  SupportMessage.findOne = async () => { throw new Error('Invalid IDs must not be queried'); };
  for (const clientMessageId of [{ $ne: null }, ['valid-id'], 'x'.repeat(100000)]) {
    const result = await invoke(support.sendMessage, {
      user: { id: customerId, role: 'customer' }, params: { id: conversationId }, body: { text: 'Help', clientMessageId },
    });
    assert.equal(result.status, 400);
  }
});

test('expired transcript cannot be returned by a duplicate send', async () => {
  const customerId = id();
  const conversationId = id();
  SupportConversation.findById = async () => ({ _id: conversationId, customerId, status: 'closed', purgeAt: new Date(Date.now() - 1000) });
  SupportMessage.findOne = async () => { throw new Error('Expired message must not be read'); };
  const result = await invoke(support.sendMessage, {
    user: { id: customerId, role: 'customer' }, params: { id: conversationId },
    body: { text: 'Help', clientMessageId: crypto.randomUUID() },
  });
  assert.equal(result.status, 409);
});

test('message cursor orders equal timestamps by document ID', async () => {
  const customerId = id();
  const conversationId = id();
  const time = new Date('2025-01-01T12:00:00.000Z');
  const firstId = id();
  SupportConversation.findById = async () => ({ _id: conversationId, customerId, status: 'open' });
  let filter;
  SupportMessage.find = (query) => {
    filter = query;
    return { sort() { return this; }, limit() { return this; }, lean: async () => [] };
  };
  const result = await invoke(support.getMessages, {
    user: { id: customerId, role: 'customer' }, params: { id: conversationId },
    query: { after: `${time.toISOString()}|${firstId}` },
  });
  assert.equal(result.status, 200);
  assert.equal(filter.$or[0].createdAt.$gt.getTime(), time.getTime());
  assert.equal(String(filter.$or[1]._id.$gt), firstId);
  assert.equal((await invoke(support.getMessages, {
    user: { id: customerId, role: 'customer' }, params: { id: conversationId }, query: { after: 'invalid' },
  })).status, 400);
});

test('admin reply is stored before acknowledgement and closure sets a 30-day purge date', async () => {
  const customerId = id();
  const adminId = id();
  const conversationId = id();
  let status = 'open';
  let transactionCount = 0;
  let inserted = 0;
  SupportConversation.findById = async () => ({ _id: conversationId, customerId, status });
  SupportMessage.findOne = async () => null;
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => { transactionCount++; await callback(); },
    endSession: async () => {},
  });
  SupportConversation.findOneAndUpdate = async (filter, update) => {
    if (filter.status !== status) return null;
    if (update.$set.status) status = update.$set.status;
    return { _id: conversationId, customerId, category: 'other', status,
      ...update.$set };
  };
  SupportMessage.create = async ([value]) => {
    inserted++;
    return [{ _id: id(), ...value, createdAt: new Date() }];
  };
  const sent = await invoke(support.sendMessage, {
    user: { id: adminId, role: 'admin' }, params: { id: conversationId },
    body: { text: 'We can help', clientMessageId: crypto.randomUUID() },
  });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.message.senderRole, 'admin');
  assert.equal(inserted, 1);
  const closed = await invoke(support.closeConversation, {
    user: { id: adminId, role: 'admin' }, params: { id: conversationId },
    body: { resolutionSummary: 'Pickup arranged with customer.' },
  });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.conversation.status, 'closed');
  assert.equal(closed.body.conversation.resolutionSummary, 'Pickup arranged with customer.');
  assert.equal(new Date(closed.body.conversation.purgeAt) - new Date(closed.body.conversation.closedAt), 30 * 24 * 60 * 60 * 1000);
  assert.equal(transactionCount, 2);
});

test('cleanup retries after deletion failure and leaves the conversation summary intact', async () => {
  const conversationId = id();
  let deletions = 0;
  let marks = 0;
  SupportConversation.find = () => ({ sort() { return this; }, limit() { return this; }, select: async () => [{ _id: conversationId }] });
  SupportMessage.deleteMany = async () => {
    deletions += 1;
    if (deletions === 1) throw new Error('temporary storage failure');
  };
  SupportConversation.updateOne = async (_filter, update) => {
    assert.ok(update.$set.messagesPurgedAt);
    assert.equal(update.$set.resolutionSummary, undefined);
    marks += 1;
  };
  await assert.rejects(purgeExpiredSupportMessages(), /temporary storage failure/);
  assert.equal(marks, 0);
  assert.equal(await purgeExpiredSupportMessages(), 1);
  assert.equal(deletions, 2);
  assert.equal(marks, 1);
});

test('support routes deny unauthenticated users and executives', async () => {
  User.findById = () => ({ select: () => ({ lean: async () => ({ role: 'executive', isActive: true }) }) });
  const app = express();
  app.use(express.json());
  app.use('/api/support', supportRoutes);
  const server = await new Promise((resolve) => { const value = app.listen(0, '127.0.0.1', () => resolve(value)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const executiveToken = generateAccessToken({ userId: id(), role: 'executive' });
  try {
    for (const path of ['/api/support/conversations', `/api/support/conversations/${id()}/events`, '/api/support/events/inbox']) {
      assert.equal((await fetch(origin + path)).status, 401);
      assert.equal((await fetch(origin + path, { headers: { Authorization: `Bearer ${executiveToken}` } })).status, 403);
    }
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('live conversation stream checks ownership and stops delivering after disconnect', async () => {
  const customerId = id();
  const conversationId = id();
  SupportConversation.findById = () => ({ select: async () => ({ _id: conversationId, customerId }) });
  const makeResponse = () => {
    const response = new EventEmitter();
    response.statusCode = 200;
    response.writes = [];
    response.status = (code) => { response.statusCode = code; return response; };
    response.json = (body) => { response.body = body; return response; };
    response.set = () => response;
    response.flushHeaders = () => {};
    response.write = (value) => response.writes.push(value);
    response.end = () => response.emit('close');
    return response;
  };
  const other = makeResponse();
  await streamConversation({ user: { id: id(), role: 'customer' }, params: { id: conversationId } }, other, (error) => { throw error; });
  assert.equal(other.statusCode, 404);
  assert.equal(other.writes.length, 0);

  const own = makeResponse();
  const token = generateAccessToken({ userId: customerId, role: 'customer' });
  await streamConversation({ user: { id: customerId, role: 'customer' }, params: { id: conversationId }, headers: { authorization: `Bearer ${token}` } }, own, (error) => { throw error; });
  notifySupportChange(conversationId);
  assert.ok(own.writes.some((value) => value.includes('event: change')));
  const count = own.writes.length;
  own.emit('close');
  notifySupportChange(conversationId);
  assert.equal(own.writes.length, count);
});

test('live streams cap connections per user and release slots on disconnect', () => {
  const user = { id: id(), role: 'admin' };
  const token = generateAccessToken({ userId: user.id, role: user.role });
  const req = { user, headers: { authorization: `Bearer ${token}` } };
  const responses = [];
  const makeResponse = () => {
    const res = new EventEmitter();
    res.locals = {};
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; return res; };
    res.set = () => res;
    res.flushHeaders = () => {};
    res.write = () => true;
    res.destroy = () => res.emit('close');
    responses.push(res);
    return res;
  };
  try {
    for (let i = 0; i < 5; i++) streamInbox(req, makeResponse());
    const rejected = makeResponse();
    streamInbox(req, rejected);
    assert.equal(rejected.statusCode, 429);
    assert.equal(rejected.locals.rateLimitScope, 'support-stream');
    responses[0].emit('close');
    const replacement = makeResponse();
    streamInbox(req, replacement);
    assert.equal(replacement.statusCode, undefined);
  } finally {
    for (const res of responses) res.emit('close');
  }
});

test('slow live readers are disconnected when writes apply backpressure', () => {
  const user = { id: id(), role: 'admin' };
  const token = generateAccessToken({ userId: user.id, role: user.role });
  const res = new EventEmitter();
  let destroyed = false;
  res.set = () => res;
  res.flushHeaders = () => {};
  res.write = (event) => !event.includes('event: change');
  res.destroy = () => { destroyed = true; res.emit('close'); };
  try {
    streamInbox({ user, headers: { authorization: `Bearer ${token}` } }, res);
    notifySupportChange(id());
    assert.equal(destroyed, true);
  } finally {
    res.emit('close');
  }
});
