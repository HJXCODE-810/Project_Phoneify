const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const { createLimiter } = require('../src/middlewares/rateLimits');
const { createRateLimitMonitor, requestGroup } = require('../src/middlewares/rateLimitMonitor');

test('IP and authenticated user budgets are independent; 429 returns a cooldown', async () => {
  const app = express();
  const events = [];
  const monitor = createRateLimitMonitor({ emit: event => events.push(event) });
  app.use(monitor.middleware);
  const publicLimit = createLimiter('public', 1);
  const memberLimit = createLimiter('customer', 2, { keyGenerator: req => req.user.id });
  const ipLimit = createLimiter('ip', 8);
  app.use('/api', ipLimit);
  app.get('/api/public', publicLimit, (_req, res) => res.json({ ok: true }));
  // Synthetic verified identities (no real token or DB required).
  app.get('/api/member', (req, res, next) => {
    const id = { 'Bearer test-a': 'a', 'Bearer test-b': 'b' }[req.get('Authorization')];
    if (!id) return res.sendStatus(401);
    req.user = { id };
    next();
  }, memberLimit, (_req, res) => res.json({ ok: true }));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, token, extra = {}) => {
    const response = await fetch(origin + path, { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra } });
    return { status: response.status, headers: response.headers, data: await response.text() };
  };
  try {
    assert.equal((await request('/api/public')).status, 200);
    const throttled = await request('/api/public', null, { 'X-Forwarded-For': '192.0.2.1' });
    assert.equal(throttled.status, 429);
    assert.equal(JSON.parse(throttled.data).scope, 'public');
    assert.ok(Number(throttled.headers.get('retry-after')) > 0);
    assert.equal(throttled.headers.get('cache-control'), 'no-store');
    assert.equal((await request('/api/member', 'test-a')).status, 200);
    assert.equal((await request('/api/member', 'test-a')).status, 200);
    assert.equal((await request('/api/member', 'test-a')).status, 429);
    assert.equal((await request('/api/member', 'test-b')).status, 200);
    assert.equal((await request('/api/member', 'invalid')).status, 401);
    assert.equal((await request('/api/member', 'test-b')).status, 200);
    const edge = await request('/api/member', 'test-b');
    assert.equal(edge.status, 429);
    assert.equal(JSON.parse(edge.data).scope, 'ip');
    monitor.flush();
    assert.equal(events.length, 1);
    assert.equal(events[0].requests, 9);
    assert.equal(events[0].rejected429, 3);
    assert.deepEqual(events[0].rejectedByPolicy, { public: 1, customer: 1, ip: 1 });
    assert.equal(JSON.stringify(events).includes('test-a'), false);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('rate-limit monitoring emits only bounded aggregate counters and resets after flushing', () => {
  const events = [];
  let time = 0;
  const monitor = createRateLimitMonitor({ now: () => time, emit: event => events.push(event) });
  assert.equal(requestGroup('/health', 'GET'), null);
  assert.equal(requestGroup('/api/orders/secret-id', 'OPTIONS'), null);
  assert.equal(requestGroup('/api/admin/job-status/secret-id', 'GET'), 'cron');
  assert.equal(requestGroup('/api/sell/catalog', 'GET'), 'public');
  assert.equal(requestGroup('/api/sell/submit', 'POST'), 'customer');
  assert.equal(requestGroup('/api/unknown/secret-id', 'POST'), 'other');
  assert.equal(requestGroup('/api/support/conversations/secret-id/events', 'GET'), 'support');
  monitor.record('admin', 200);
  monitor.record('admin', 429, 'ip');
  monitor.record('aria', 429);
  monitor.record('auth', 429);
  monitor.record('private-customer', 429, 'private-policy');
  time = 60_000;
  monitor.flush();
  monitor.flush();
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'rate_limit_summary');
  assert.equal(events[0].rejectionRatePercent, 75);
  assert.deepEqual(events[0].rejectedByPolicy, { ip: 1, 'aria-quota': 1, auth: 1 });
  assert.deepEqual(events[0].groups.admin, { requests: 2, rejected429: 1 });
  assert.equal(JSON.stringify(events).includes('private'), false);
  monitor.record('public', 200);
  time = 120_000;
  monitor.flush();
  assert.equal(events[1].requests, 1);
  assert.equal(events[1].rejected429, 0);
  assert.equal(events[1].level, 'info');
});

test('only the four existing secret-protected cron routes precede the admin role and write guards', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const routes = [];
  const write = () => {}, read = () => {}, authenticate = () => {}, authorize = () => {};
  const router = new Proxy({}, { get: (_, method) => (...args) => routes.push({ method, args }) });
  const controllers = new Proxy({}, { get: () => () => {} });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/routes/adminRoutes.js'), 'utf8'), {
    module: { exports: {} },
    require(name) {
      if (name === 'express') return { Router: () => router };
      if (name.endsWith('rateLimits')) return { readLimiter: read, writeLimiter: write };
      if (name.endsWith('authMiddleware')) return { authenticate, authorize: role => { assert.equal(role, 'admin'); return authorize; } };
      return controllers;
    },
  });
  const guard = routes.findIndex(route => route.method === 'use' && route.args[0] === authenticate);
  assert.equal(guard, 4);
  assert.deepEqual(routes.slice(0, guard).map(route => [route.method, route.args[0], route.args.length]), [
    ['post', '/trigger-daily-summary', 2], ['get', '/job-status/:jobId', 2],
    ['post', '/daily-summary-payloads', 2], ['post', '/daily-summary-mark-sent', 2],
  ]);
  assert.equal(routes[guard].args[1], authorize);
  assert.equal(routes[guard].args[2], read);
  assert.equal(routes[guard].args[3], write);
});

test('authenticated route groups apply the IP gate before authentication and account limits', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = name => fs.readFileSync(path.join(__dirname, `../src/routes/${name}Routes.js`), 'utf8');

  const executive = source('executive');
  assert.match(executive, /router\.use\(authenticatedIpLimiter, authenticate, authorize\('executive'\), readLimiter, writeLimiter\)/);

  const orders = source('order');
  assert.ok(orders.indexOf('router.use(authenticatedIpLimiter)') < orders.indexOf("router.post('/', authenticate"));

  const support = source('support');
  assert.ok(support.indexOf('router.use(authenticatedIpLimiter)') < support.indexOf('router.use(authenticate,'));

  const sell = source('sell');
  assert.ok(sell.indexOf("router.use('/quote', authenticatedIpLimiter)") < sell.indexOf("router.post('/quote', authenticate"));
  assert.ok(sell.indexOf("router.use('/submit', authenticatedIpLimiter)") < sell.indexOf("router.post('/submit', authenticate"));
});
