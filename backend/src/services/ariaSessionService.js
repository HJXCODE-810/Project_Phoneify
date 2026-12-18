const { randomUUID } = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { AccessToken, AgentDispatchClient, RoomServiceClient, TrackSource } = require('livekit-server-sdk');
const { isObjectId } = require('../utils/objectId');

const LIMITS = Object.freeze({ seconds: 120, daily: 10 });
const PENDING_MILLISECONDS = 80000;
const ISSUER = 'phoneify-aria';
const AUDIENCE = 'phoneify-aria-tools';

function getConfig(env = process.env) {
  const secret = env.ARIA_TOOL_TOKEN_SECRET || '';
  if (env.ARIA_ENABLED !== 'true' || env.ARIA_FREE_TIER_CONFIRMED !== 'true'
    || !env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET || !env.GROQ_API_KEY
    || secret.length < 32 || secret === env.JWT_SECRET || secret === env.LIVEKIT_API_SECRET) return null;
  try {
    const url = new URL(env.LIVEKIT_URL);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'wss:' && !(local && url.protocol === 'ws:'))
      || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    const http = new URL(url.href);
    http.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    return { url: url.origin, httpUrl: http.origin, key: env.LIVEKIT_API_KEY, secret: env.LIVEKIT_API_SECRET, toolSecret: secret };
  } catch {
    return null;
  }
}

const usage = () => mongoose.connection.collection('ariausage');

function isAriaRoom(value) {
  if (typeof value !== 'string' || value.length !== 41 || !value.startsWith('aria-')) return false;
  const id = value.slice(5);
  return Array.from(id).every((char, index) =>
    [8, 13, 18, 23].includes(index) ? char === '-' : '0123456789abcdef'.includes(char));
}

async function reserveUsage(customerId, now = new Date()) {
  if (!isObjectId(customerId)) return null;
  const day = now.toISOString().slice(0, 10);
  const sessionId = randomUUID();
  const deadline = now.getTime() + LIMITS.seconds * 1000;
  // A unique singleton prevents racing starts. A pending call uses no daily credit.
  const filter = {
    _id: 'global', activeUntil: { $lte: now },
    $or: [{ day: { $ne: day } }, { count: { $lt: LIMITS.daily } }],
  };
  try {
    await usage().updateOne(filter, [{ $set: {
      sessionId, customerId: customerId.toLowerCase(), day, activeUntil: new Date(now.getTime() + PENDING_MILLISECONDS), deadline: new Date(deadline), started: false,
      count: { $cond: [{ $eq: ['$day', day] }, '$count', 0] },
    } }], { upsert: true });
    return { sessionId, deadline };
  } catch (error) {
    if (error.code === 11000) return null;
    throw error;
  }
}

async function release(sessionId, pendingOnly = false) {
  const filter = { _id: 'global', sessionId };
  if (pendingOnly) filter.started = false;
  await usage().updateOne(filter, { $set: { activeUntil: new Date(0) }, $unset: { sessionId: '', customerId: '' } });
}

async function hasActiveToolSession(claims) {
  if (!isAriaRoom(claims.room) || !isObjectId(claims.sub)) return false;
  const session = await usage().findOne({
    _id: 'global', sessionId: claims.room.slice(5), customerId: claims.sub.toLowerCase(),
    started: true, activeUntil: { $gt: new Date() },
  }, { projection: { _id: 1 } });
  return Boolean(session);
}

async function activate(sessionId) {
  const result = await usage().updateOne(
    { _id: 'global', sessionId, started: false, activeUntil: { $gt: new Date() } },
    [{ $set: {
      started: true, activeUntil: '$deadline', count: { $add: ['$count', 1] },
    } }],
  );
  return result.modifiedCount === 1;
}

// Keep the last minute across calls, including calls that ended early.
async function charge(sessionId, kind, units) {
  if (typeof kind !== 'string') return false;
  const limit = { stt: 10, llm: 7600, tts: 1100 }[kind];
  if (!Number.isInteger(limit) || !Number.isSafeInteger(units) || units <= 0) return false;
  const now = new Date();
  const recent = { $filter: {
    input: { $ifNull: [`$${kind}`, []] }, as: 'r',
    cond: { $gt: ['$$r.at', new Date(now - 60000)] },
  } };
  const filter = {
    _id: 'global', sessionId, started: true, activeUntil: { $gt: now },
    $expr: { $let: { vars: { recent }, in: { $and: [
      { $lt: [{ $size: '$$recent' }, 10] },
      { $lte: [{ $sum: '$$recent.units' }, limit - units] },
    ] } } },
  };
  const value = { $concatArrays: [recent, [{ at: now, units }]] };
  const update = kind === 'stt' ? [{ $set: { stt: value } }]
    : kind === 'llm' ? [{ $set: { llm: value } }]
      : [{ $set: { tts: value } }];
  const result = await usage().updateOne(filter, update);
  return result.matchedCount === 1;
}

function signToolToken(customerId, room, deadline, secret) {
  return jwt.sign({ room, scope: 'aria:read', exp: Math.floor(deadline / 1000) }, secret, {
    algorithm: 'HS256', issuer: ISSUER, audience: AUDIENCE, subject: customerId,
  });
}

function verifyToolToken(token, secret) {
  if (typeof token !== 'string' || token.length > 2048) throw new Error('Invalid token');
  const claims = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
  if (claims.scope !== 'aria:read' || !isObjectId(claims.sub) || !isAriaRoom(claims.room)
    || !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp)
    || claims.exp <= claims.iat || claims.exp - claims.iat > LIMITS.seconds) throw new Error('Invalid token');
  return claims;
}

async function createVoiceSession(customerId, config) {
  const reservation = await reserveUsage(customerId);
  if (!reservation) return null;
  try {
    return await dispatchRoom(reservation, customerId, config);
  } catch (error) {
    await release(reservation.sessionId, true);
    throw error;
  }
}

async function dispatchRoom(reservation, customerId, config) {
  const room = `aria-${reservation.sessionId}`;
  const token = new AccessToken(config.key, config.secret, { identity: `customer-${reservation.sessionId}`, ttl: LIMITS.seconds });
  token.addGrant({ roomJoin: true, room, canSubscribe: true, canPublish: true,
    canPublishData: false, canPublishSources: [TrackSource.MICROPHONE] });
  const participantToken = await token.toJwt();
  const toolToken = signToolToken(customerId, room, reservation.deadline, config.toolSecret);
  const rooms = new RoomServiceClient(config.httpUrl, config.key, config.secret);
  // The worker also deletes the room on shutdown. This timer covers a missing worker.
  const cleanup = setTimeout(() => { rooms.deleteRoom(room).catch(() => {}); }, Math.max(0, reservation.deadline - Date.now()));
  cleanup.unref();
  const dispatch = new AgentDispatchClient(config.httpUrl, config.key, config.secret);
  await dispatch.createDispatch(room, 'phoneify-aria', { metadata: JSON.stringify({ room, toolToken, deadline: reservation.deadline }) });
  return { url: config.url, token: participantToken, seconds: Math.max(0, (reservation.deadline - Date.now()) / 1000) };
}

module.exports = { LIMITS, getConfig, reserveUsage, activate, release, charge, signToolToken, verifyToolToken, hasActiveToolSession, createVoiceSession };
