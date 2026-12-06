const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../..');
const source = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const quiet = { log() {}, error() {}, warn() {} };
const instant = new Date('2026-12-06T04:00:00Z');
class TestDate extends Date {
  constructor(...args) { super(...(args.length ? args : [instant])); }
  static now() { return +instant; }
}
const get = (object, key) => key.split('.').reduce((value, part) => value?.[part], object);
function set(object, key, value) {
  const parts = key.split('.');
  const last = parts.pop();
  const parent = parts.reduce((value, part) => value[part] ||= {}, object);
  if (value === undefined) delete parent[last];
  else parent[last] = value;
}
function matches(object, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') return expected.some((entry) => matches(object, entry));
    if (key === '$and') return expected.every((entry) => matches(object, entry));
    const actual = get(object, key);
    if (!expected || typeof expected !== 'object') return expected === null ? actual == null : actual === expected;
    return Object.entries(expected).every(([op, value]) => {
      if (op === '$exists') return (actual !== undefined) === value;
      if (op === '$ne') return actual !== value;
      if (op === '$lt') return actual < value;
      if (op === '$lte') return actual <= value;
      return false;
    });
  });
}

function summaryHarness(count = 2) {
  const admins = Array.from({ length: count }, (_, i) => ({
    _id: `mock-${i}`, role: 'admin', name: 'Test admin', email: `admin-${i}@example.test`,
    emailNotifications: { dailySummary: true },
  }));
  const attempts = [];
  const failures = new Set();
  const queries = [];
  const User = {
    find: async () => admins,
    findById: async (id) => admins.find((admin) => admin._id === id),
    findOneAndUpdate: async (filter, update) => {
      const admin = admins.find((entry) => matches(entry, filter));
      if (!admin) return null;
      for (const [key, value] of Object.entries(update.$set)) set(admin, key, value);
      return admin;
    },
    updateOne: async (filter, update) => {
      const admin = admins.find((entry) => matches(entry, filter));
      if (!admin) return { matchedCount: 0 };
      for (const [key, value] of Object.entries(update.$set || {})) set(admin, key, value);
      for (const key of Object.keys(update.$unset || {})) set(admin, key, undefined);
      return { matchedCount: 1 };
    },
  };
  const Order = { find(filter) {
    queries.push(filter);
    const query = { populate() { return query; }, sort() { return query; }, limit() { return query; },
      then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); } };
    return query;
  } };
  const module = { exports: {} };
  vm.runInNewContext(source('backend/src/services/dailySummaryService.js'), {
    module, Date: TestDate, console: quiet, process: { env: {} },
    require(name) {
      if (name === 'node:crypto') return crypto;
      if (name.endsWith('/User')) return User;
      if (name.endsWith('/Order')) return Order;
      if (name === './emailTemplates') return { getDailySummaryHtml: () => '<p>Mock summary</p>' };
      if (name === './emailService') return { sendEmail: async (to) => {
        attempts.push(to);
        if (failures.has(to)) throw new Error('Mock delivery failure');
      } };
      throw new Error(`Unexpected import ${name}`);
    },
  });
  const cronModule = { exports: {} };
  vm.runInNewContext(source('backend/src/services/dailySummaryCronService.js'), {
    module: cronModule, Date: TestDate, console: quiet, process: { env: {} },
    require(name) {
      if (name === 'node:crypto') return crypto;
      if (name.endsWith('/User')) return User;
      if (name.endsWith('/dailySummaryService')) return { sendDailySummaryEmail: module.exports.sendDailySummaryEmail };
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return { service: module.exports, cronService: cronModule.exports, User, admins, attempts, failures, queries };
}

function workerHarness(service) {
  const captured = {};
  const Job = {
    findOne: () => ({ exec: async () => null }),
    updateMany: async () => {},
    findOneAndUpdate: (filter) => { captured.filter = filter; return { exec: async () => null }; },
  };
  const module = { exports: {} };
  vm.runInNewContext(source('backend/scripts/processJobs.js'), {
    module, global: {}, __dirname: path.join(root, 'backend/scripts'), Date: TestDate, console: quiet,
    process: { env: {} }, setTimeout() {}, setImmediate() {},
    require(name) {
      if (name === 'fs') return { existsSync: () => false };
      if (name === 'path') return path;
      if (name === 'dotenv') return { config() {} };
      if (name.endsWith('/db')) return { connectDB: async () => { captured.connections = (captured.connections || 0) + 1; } };
      if (name.endsWith('/Job')) return Job;
      if (name.endsWith('/dailySummaryCronService')) return service;
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return { worker: module.exports, captured };
}

function controllerHarness() {
  const jobs = new Map();
  let starts = 0;
  const module = { exports: {} };
  vm.runInNewContext(source('backend/src/controllers/adminController.js'), {
    module, console: quiet, process: { env: { BACKEND_CRON_SECRET: 'mock-backend-secret' } },
    require(name) {
      if (name === 'node:crypto') return crypto;
      if (name.endsWith('/dailySummaryService')) return {
        getDailySummaryEmailPayloadsToSend: () => assert.fail('Handoff must not compute email payloads'),
      };
      if (name.endsWith('/dailySummaryCronService')) return { getDailySummaryDayKey: () => '2026-12-06' };
      if (name.endsWith('/Job')) return {
        findOneAndUpdate: async (filter, update) => {
          const key = filter.jobId.$eq;
          if (!jobs.has(key)) jobs.set(key, { ...update.$setOnInsert });
          return jobs.get(key);
        },
      };
      if (name.endsWith('/processJobs')) return { start: async () => { starts += 1; } };
      return {};
    },
  });
  return { trigger: module.exports.triggerDailySummaries, jobs, starts: () => starts };
}
function response() {
  return { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}

test('scheduled summaries use IST boundaries, skip prior deliveries, and keep the manual sender working', async () => {
  const h = summaryHarness();
  assert.equal(h.cronService.getDailySummaryDayKey(new Date('2026-12-05T19:00:00Z')), '2026-12-06');
  await h.cronService.sendDailySummariesToAllAdmins({ jobId: 'daily-summary:2026-12-06' });
  await h.cronService.sendDailySummariesToAllAdmins({ jobId: 'daily-summary:2026-12-06' });
  assert.equal(h.attempts.length, 2);
  assert.ok(h.admins.every((admin) => admin.emailNotifications.lastSummaryDate));
  await h.service.sendDailySummaryEmail(h.admins[0]._id);
  assert.equal(h.attempts.length, 3);
});

test('partial failure is retried without resending successful recipients, including forced jobs', async () => {
  const h = summaryHarness();
  h.admins.forEach((admin) => { admin.emailNotifications.lastSummaryDate = new TestDate(); });
  h.failures.add(h.admins[1].email);
  const { worker } = workerHarness(h.cronService);
  const job = { jobId: 'mock-force-job', type: 'daily-summary', payload: { force: true }, attempts: 1, save: async () => {} };
  await worker.processJob(job);
  assert.equal(job.status, 'failed');
  assert.ok(job.retryAt > new TestDate());
  assert.equal(job.result.delivery.sent, 1);
  h.failures.clear();
  job.attempts += 1;
  await worker.processJob(job);
  assert.equal(job.status, 'completed');
  assert.equal(h.attempts.filter((to) => to === h.admins[0].email).length, 1);
  assert.equal(h.attempts.filter((to) => to === h.admins[1].email).length, 2);
  assert.equal(job.error, null);
});

test('job claims bound retries and failures stop after the third attempt', async () => {
  const h = summaryHarness(1);
  h.failures.add(h.admins[0].email);
  const { worker, captured } = workerHarness(h.cronService);
  await worker.claimNextJob();
  assert.equal(captured.filter.attempts.$lt, 3);
  assert.ok(captured.filter.$or.some((entry) => entry.status === 'failed' && entry.retryAt));
  const job = { jobId: 'mock-job', type: 'daily-summary', attempts: 3, save: async () => {} };
  await worker.processJob(job);
  assert.equal(job.status, 'failed');
  assert.equal(job.retryAt, null);
  await Promise.all([worker.start(), worker.start()]);
  assert.equal(captured.connections, 1);
});

test('concurrent summary jobs do not deliver twice to one admin', async () => {
  const h = summaryHarness(1);
  await Promise.allSettled([
    h.cronService.sendDailySummariesToAllAdmins({ jobId: 'job-a' }),
    h.cronService.sendDailySummariesToAllAdmins({ jobId: 'job-b' }),
  ]);
  assert.equal(h.attempts.length, 1);
});

test('backend handoff enqueues without computing payloads and deduplicates repeated cron requests', async () => {
  const h = controllerHarness();
  const req = { headers: { 'x-cron-secret': 'mock-backend-secret' }, body: {}, query: {} };
  for (let i = 0; i < 2; i += 1) {
    const res = response();
    await h.trigger(req, res);
    assert.equal(res.code, 202);
  }
  assert.equal(h.jobs.size, 1);
  assert.equal(h.starts(), 2);
  const unauth = response();
  await h.trigger({ ...req, headers: {} }, unauth);
  assert.equal(unauth.code, 401);
  assert.equal(h.jobs.size, 1);
});

test('Vercel retries a lost backend response with the same forced-job identity', async () => {
  const backend = controllerHarness();
  const box = { exports: {} };
  let calls = 0;
  const cron = source('email-service/api/trigger-daily-summary.js')
    .replace("import crypto from 'node:crypto';", '')
    .replace('export default async function handler', 'module.exports = async function handler');
  vm.runInNewContext(cron, {
    module: box, crypto, URL, AbortController, setTimeout, clearTimeout, console: quiet,
    process: { env: { CRON_SECRET: 'mock-cron-secret', BACKEND_CRON_SECRET: 'mock-backend-secret', BACKEND_URL: 'https://backend.example.test' } },
    fetch: async (url, options) => {
      calls += 1;
      assert.equal(url, 'https://backend.example.test/api/admin/trigger-daily-summary');
      const res = response();
      await backend.trigger({ headers: {
        'x-cron-secret': options.headers['X-Cron-Secret'],
        'x-summary-request-id': options.headers['X-Summary-Request-Id'],
      }, body: JSON.parse(options.body) }, res);
      if (calls === 1) throw new Error('Response lost after queue accepted');
      return { ok: true, json: async () => res.body };
    },
  });
  const res = response();
  await box.exports({ method: 'GET', url: '/api/trigger-daily-summary?force=1', headers: { authorization: 'Bearer mock-cron-secret' } }, res);
  assert.equal(res.code, 202);
  assert.equal(calls, 2);
  assert.equal(backend.jobs.size, 1);
  assert.equal([...backend.jobs.values()][0].payload.force, true);
  const blocked = response();
  await box.exports({ method: 'GET', url: '/', headers: {} }, blocked);
  assert.equal(blocked.code, 401);
  assert.equal(calls, 2);
  const config = JSON.parse(source('email-service/vercel.json'));
  assert.equal(config.crons[0].schedule, '0 4 * * *');
  assert.equal(config.functions['api/**/*.js'].maxDuration, 60);
});
