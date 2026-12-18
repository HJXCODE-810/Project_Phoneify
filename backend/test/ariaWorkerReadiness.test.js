const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createWorkerReadiness } = require('../src/services/ariaWorkerReadiness');

const url = 'https://phoneify-aria.onrender.com/';

test('readiness is optional and rejects unsafe or invalid URLs without fetching', async () => {
  const fetchHealth = () => { throw new Error('Unexpected network request'); };
  assert.equal(await createWorkerReadiness(undefined, { fetchHealth })(), true);
  for (const value of ['http://phoneify-aria.onrender.com/', 'https://onrender.com.evil.test/',
    'https://user@phoneify-aria.onrender.com/', `${url}worker`, `${url}?token=x`, 'invalid']) {
    assert.equal(await createWorkerReadiness(value, { fetchHealth })(), false, value);
  }
});

test('concurrent calls share a wake-up probe and require the LiveKit health response', async () => {
  let calls = 0;
  let elapsed = 0;
  const wait = createWorkerReadiness(url, {
    now: () => elapsed,
    delay: async (ms) => { elapsed += ms; },
    fetchHealth: async (target, options) => {
      assert.equal(target, url);
      assert.equal(options.redirect, 'error');
      calls += 1;
      if (calls === 1) return new Response('Starting', { status: 503 });
      if (calls === 2) return new Response('<html>Loading</html>');
      return new Response('OK');
    },
  });
  const first = wait();
  const second = wait();
  assert.equal(first, second);
  assert.equal(await first, true);
  assert.equal(calls, 3);
  assert.equal(await wait(), true);
  assert.equal(calls, 4);
});

test('failed probes stop at the deadline and later calls can retry', async () => {
  let elapsed = 0;
  let calls = 0;
  const wait = createWorkerReadiness(url, {
    timeout: 3000,
    now: () => elapsed,
    delay: async (ms) => { elapsed += ms; },
    fetchHealth: async () => { calls += 1; throw new Error('Offline'); },
  });
  assert.equal(await wait(), false);
  assert.equal(elapsed, 3000);
  assert.equal(calls, 2);
  assert.equal(await wait(), false);
  assert.equal(calls, 4);
});
