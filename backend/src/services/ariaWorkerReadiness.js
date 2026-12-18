const { setTimeout: sleep } = require('node:timers/promises');

function healthUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.onrender.com') || url.port
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.href;
  } catch {
    return null;
  }
}

async function isReady(response) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel();
    return false;
  }
  const reader = response.body.getReader();
  const bytes = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return bytes.length === 2 && bytes[0] === 79 && bytes[1] === 75;
      if (bytes.length + value.length > 2) return false;
      bytes.push(...value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function createWorkerReadiness(value, { fetchHealth = fetch, now = Date.now, delay = sleep, timeout = 80000 } = {}) {
  const url = value && healthUrl(value);
  let pending;

  async function probe() {
    const deadline = now() + timeout;
    while (now() < deadline) {
      try {
        const remaining = deadline - now();
        if (remaining <= 0) break;
        const response = await fetchHealth(url, {
          redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(Math.min(15000, remaining)),
        });
        if (await isReady(response)) return true;
      } catch {
        // A sleeping or restarting service can fail its first probes.
      }
      const remaining = deadline - now();
      if (remaining > 0) await delay(Math.min(2000, remaining));
    }
    return false;
  }

  return function waitForWorker() {
    if (!value) return Promise.resolve(true);
    if (!url) return Promise.resolve(false);
    if (!pending) pending = probe().finally(() => { pending = undefined; });
    return pending;
  };
}

const waitForAriaWorker = createWorkerReadiness(process.env.ARIA_WORKER_HEALTH_URL);

module.exports = { createWorkerReadiness, waitForAriaWorker };
