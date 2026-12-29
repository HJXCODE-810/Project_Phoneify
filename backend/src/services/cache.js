const Redis = require('ioredis');
const { randomUUID } = require('node:crypto');

const CACHE_KEYS = Object.freeze({
  phones: 'phoneify:public:phones',
  sellCatalog: 'phoneify:public:sell:catalog',
  sellQuestions: 'phoneify:public:sell:questions',
});

let redis = null;
let flushing = null;
const pendingInvalidations = new Set();

// A miss reserves the key before loading. A write deletes that reservation,
// so a load that started before the write cannot restore an outdated value.
const publishIfCurrent = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  end
  return nil
`;

if (process.env.REDIS_URL) {
  try {
    redis = new Redis(process.env.REDIS_URL, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      commandTimeout: 200,
      connectTimeout: 2000,
    });
    // Connection errors may contain connection details. Keep them out of logs.
    redis.on('error', () => {});
    redis.on('ready', () => { void flushPending(); });
  } catch {
    console.warn('Redis cache configuration is invalid; caching is disabled');
  }
}

async function flushPending() {
  if (flushing) return flushing;
  if (redis?.status !== 'ready' || !pendingInvalidations.size) return;
  flushing = (async () => {
    while (pendingInvalidations.size && redis.status === 'ready') {
      const keys = [...pendingInvalidations];
      for (const key of keys) pendingInvalidations.delete(key);
      try {
        await redis.del(...keys);
      } catch {
        for (const key of keys) pendingInvalidations.add(key);
        break; // Retry on the next cache access or reconnect.
      }
    }
  })();
  try { await flushing; } finally { flushing = null; }
}

async function getOrSet(key, ttl, load) {
  if (redis?.status !== 'ready') return load();
  let reservation;
  try {
    if (pendingInvalidations.size) await flushPending();
    if (pendingInvalidations.size || flushing) return load();
    const hit = await redis.get(key);
    if (hit?.startsWith('v:')) return JSON.parse(hit.slice(2));
    if (!hit) {
      const token = `m:${randomUUID()}`;
      if (await redis.set(key, token, 'EX', 10, 'NX')) reservation = token;
    }
  } catch { return load(); }

  const value = await load();
  if (reservation) {
    try {
      await redis.eval(publishIfCurrent, 1, key, reservation, `v:${JSON.stringify(value)}`, String(ttl));
    } catch { /* Cache writes are optional. */ }
  }
  return value;
}

async function invalidate(...keys) {
  if (!redis || !keys.length) return;
  for (const key of keys) pendingInvalidations.add(key);
  await flushPending();
}

module.exports = { CACHE_KEYS, getOrSet, invalidate };
