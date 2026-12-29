const SupportConversation = require('../models/SupportConversation');
const { verifyToken } = require('./tokenService');
const { isObjectId } = require('../utils/objectId');
const { isCurrentAccount } = require('../middlewares/authMiddleware');

const conversationListeners = new Map();
const inboxListeners = new Set();
const connectionsByUser = new Map();
const MAX_CONNECTIONS_PER_USER = 5;
const MAX_CONNECTIONS_PER_PROCESS = 1000;
let connectionCount = 0;

function addListener(collection, key, response) {
  if (collection instanceof Map) {
    const listeners = collection.get(key) || new Set();
    listeners.add(response);
    collection.set(key, listeners);
    return () => {
      listeners.delete(response);
      if (listeners.size === 0) collection.delete(key);
    };
  }
  collection.add(response);
  return () => collection.delete(response);
}

function writeEvent(res, event) {
  try {
    // Disconnect slow readers instead of buffering indefinitely. Clients reconnect
    // and fetch any missed messages through the authenticated REST endpoint.
    if (res.write(event) === false) res.destroy();
  } catch {
    res.destroy();
  }
}

function beginStream(req, res, collection, key) {
  const userKey = `${req.user.role}:${req.user.id}`;
  const userCount = connectionsByUser.get(userKey) || 0;
  if (userCount >= MAX_CONNECTIONS_PER_USER || connectionCount >= MAX_CONNECTIONS_PER_PROCESS) {
    res.locals.rateLimitScope = 'support-stream';
    res.set('Retry-After', '30');
    return res.status(429).json({ message: 'Too many live support connections. Please retry later.' });
  }
  const remove = addListener(collection, key, res);
  connectionsByUser.set(userKey, userCount + 1);
  connectionCount += 1;
  let cleaned = false;
  let heartbeat;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    remove();
    connectionCount -= 1;
    const remaining = (connectionsByUser.get(userKey) || 1) - 1;
    if (remaining) connectionsByUser.set(userKey, remaining);
    else connectionsByUser.delete(userKey);
  };
  res.on('close', cleanup);
  try {
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    writeEvent(res, 'event: ready\ndata: {}\n\n');
    const token = req.headers.authorization.slice(7);
    if (cleaned) return;
    let checking = false;
    heartbeat = setInterval(async () => {
      if (checking || cleaned) return;
      checking = true;
      try {
        verifyToken(token);
        if (!await isCurrentAccount(req.user.id, req.user.role)) {
          res.end();
          return;
        }
        if (!cleaned) writeEvent(res, ': keepalive\n\n');
      } catch {
        res.end();
      } finally {
        checking = false;
      }
    }, 20_000);
  } catch (error) {
    cleanup();
    throw error;
  }
}

async function streamConversation(req, res, next) {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid conversation ID' });
    const conversation = await SupportConversation.findById(req.params.id).select('customerId');
    if (!conversation || (req.user.role === 'customer' && String(conversation.customerId) !== req.user.id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    return beginStream(req, res, conversationListeners, String(conversation._id));
  } catch (error) { return next(error); }
}

function streamInbox(req, res) {
  return beginStream(req, res, inboxListeners, null);
}

function notifySupportChange(conversationId) {
  const event = `event: change\ndata: ${JSON.stringify({ conversationId })}\n\n`;
  const write = (response) => writeEvent(response, event);
  for (const response of conversationListeners.get(conversationId) || []) write(response);
  for (const response of inboxListeners) write(response);
}

module.exports = { streamConversation, streamInbox, notifySupportChange };
