const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

// Use an isolated Redis double; no network or database connections are made.
let client;
class FakeRedis extends EventEmitter {
  constructor() {
    super();
    client = this;
    this.status = 'ready';
    this.entries = new Map();
    this.now = 0;
  }
  async get(key) {
    const entry = this.entries.get(key);
    return entry && entry.expires > this.now ? entry.value : null;
  }
  async set(key, value, mode, ttl, condition) {
    if (condition === 'NX' && await this.get(key)) return null;
    this.entries.set(key, { value, expires: this.now + Number(ttl) * 1000 });
    return 'OK';
  }
  async del(...keys) { for (const key of keys) this.entries.delete(key); }
  async eval(script, count, key, token, value, ttl) {
    if (await this.get(key) === token) return this.set(key, value, 'EX', ttl);
    return null;
  }
}
const redisModule = require.resolve('ioredis');
require(redisModule);
require.cache[redisModule].exports = FakeRedis;
const previousUrl = process.env.REDIS_URL;
process.env.REDIS_URL = 'redis://localhost';
const { getOrSet, invalidate, CACHE_KEYS } = require('../src/services/cache');
if (previousUrl === undefined) delete process.env.REDIS_URL;
else process.env.REDIS_URL = previousUrl;

test('public cache hits, expires, invalidates and falls back safely', async () => {
  let loads = 0;
  const load = async () => ({ version: ++loads });
  const key = CACHE_KEYS.phones;
  assert.deepEqual(await getOrSet(key, 60, load), { version: 1 });
  assert.deepEqual(await getOrSet(key, 60, load), { version: 1 });
  client.now += 61000;
  assert.deepEqual(await getOrSet(key, 60, load), { version: 2 });
  await invalidate(key);
  assert.deepEqual(await getOrSet(key, 60, load), { version: 3 });
  client.status = 'reconnecting';
  assert.deepEqual(await getOrSet(key, 60, load), { version: 4 });
  client.status = 'ready';
  await invalidate(key);
  let release;
  const delayed = getOrSet(key, 60, () => new Promise(resolve => { release = resolve; }));
  while (!release) await new Promise(resolve => setImmediate(resolve));
  await invalidate(key);
  release({ version: 'old' });
  await delayed;
  assert.deepEqual(await getOrSet(key, 60, load), { version: 5 });
});
