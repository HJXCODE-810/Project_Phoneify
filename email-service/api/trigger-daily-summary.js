import crypto from 'node:crypto';

const MAX_FUNCTION_RUNTIME_MS = 58_000;
const FUNCTION_RESPONSE_RESERVE_MS = 1_000;
const DEFAULT_BACKEND_READY_TIMEOUT_MS = 40_000;
const MAX_BACKEND_READY_TIMEOUT_MS = 45_000;
const HEALTH_CHECK_ATTEMPT_TIMEOUT_MS = 8_000;
const HEALTH_CHECK_RETRY_DELAY_MS = 1_000;

async function waitForBackendReady(healthEndpoint, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let attempts = 0;
  let lastStatus = null;
  let lastErrorName = null;

  while (Date.now() < deadline) {
    attempts += 1;
    const remainingMs = deadline - Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Math.min(HEALTH_CHECK_ATTEMPT_TIMEOUT_MS, remainingMs),
    );

    try {
      const response = await fetch(healthEndpoint, {
        method: 'GET',
        signal: controller.signal,
      });
      if (response.ok) return { ready: true, attempts };
      lastStatus = response.status;
      lastErrorName = null;
    } catch (error) {
      lastErrorName = error?.name || 'Error';
    } finally {
      clearTimeout(timeout);
    }

    const retryDelayMs = Math.min(HEALTH_CHECK_RETRY_DELAY_MS, deadline - Date.now());
    if (retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }

  return { ready: false, attempts, lastStatus, lastErrorName };
}

// Vercel authenticates the daily GET, waits for Render to become ready, then triggers the summary.
export default async function handler(req, res) {
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return res.status(500).json({ error: 'Cron authentication is not configured' });
  if (req.headers.authorization !== `Bearer ${cronSecret}`) return res.status(401).json({ error: 'Unauthorized' });
  const backendSecret = process.env.BACKEND_CRON_SECRET;
  if (!backendSecret) return res.status(500).json({ error: 'Backend authentication is not configured' });
  let endpoint;
  try {
    const base = new URL(process.env.BACKEND_URL);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid backend URL');
    endpoint = new URL('/api/admin/trigger-daily-summary', base).toString();
  } catch {
    return res.status(500).json({ error: 'Backend URL must be HTTPS without credentials or query parameters' });
  }
  const incoming = new URL(req.url, 'https://cron.example.invalid');
  const force = ['1', 'true'].includes(incoming.searchParams.get('force')) || req.body?.force === true;
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const healthEndpoint = new URL('/health', process.env.BACKEND_URL).toString();
  const configuredReadyTimeout = Number(process.env.BACKEND_READY_TIMEOUT_MS);
  const readyTimeoutMs = Number.isFinite(configuredReadyTimeout) && configuredReadyTimeout > 0
    ? Math.min(configuredReadyTimeout, MAX_BACKEND_READY_TIMEOUT_MS)
    : DEFAULT_BACKEND_READY_TIMEOUT_MS;

  const shouldWarmBackend = Boolean(process.env.VERCEL);
  const readiness = shouldWarmBackend
    ? await waitForBackendReady(healthEndpoint, readyTimeoutMs)
    : { ready: true, attempts: 0 };
  if (!readiness.ready) {
    console.error('Daily summary backend did not become ready', {
      requestId,
      phase: 'backend-readiness',
      attempts: readiness.attempts,
      lastStatus: readiness.lastStatus,
      errorName: readiness.lastErrorName,
      elapsedMs: Date.now() - startedAt,
    });
    return res.status(504).json({ error: 'Backend did not become ready before daily summary trigger' });
  }

  if (shouldWarmBackend) {
    console.log('Daily summary backend is ready', {
      requestId,
      attempts: readiness.attempts,
      elapsedMs: Date.now() - startedAt,
    });
  }

  const configuredTimeout = Number(process.env.BACKEND_TRIGGER_TIMEOUT_MS);
  const configuredTriggerTimeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? Math.min(configuredTimeout, 55000) : 55000;
  const remainingFunctionTimeMs = MAX_FUNCTION_RUNTIME_MS - (Date.now() - startedAt) - FUNCTION_RESPONSE_RESERVE_MS;
  const timeoutMs = Math.min(configuredTriggerTimeoutMs, remainingFunctionTimeMs);
  if (timeoutMs <= 0) {
    console.error('Daily summary backend became ready too late to trigger', {
      requestId,
      phase: 'backend-readiness',
      elapsedMs: Date.now() - startedAt,
    });
    return res.status(504).json({ error: 'Backend became ready too late to trigger daily summary' });
  }

  let phase = 'backend-request';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Cron-Secret': backendSecret,
        'X-Summary-Request-Id': requestId,
      },
      body: JSON.stringify({ force }),
      signal: controller.signal,
    });
    if (!response.ok) {
      console.error('Daily summary backend call rejected', {
        status: response.status,
        requestId,
        elapsedMs: Date.now() - startedAt,
      });
      return res.status(502).json({ error: 'Backend rejected daily summary call', status: response.status });
    }
    phase = 'backend-response';
    const result = await response.json();
    if (result.success !== true || typeof result.jobId !== 'string') throw new Error('Invalid backend response');
    console.log('Daily summary backend response received', {
      requestId,
      jobId: result.jobId,
      status: result.status,
      delivery: result.delivery || null,
      elapsedMs: Date.now() - startedAt,
    });
    const responseStatus = result.status === 'completed' ? 200 : 202;
    return res.status(responseStatus).json(result);
  } catch (error) {
    console.error('Daily summary backend call unavailable', {
      requestId,
      phase,
      errorName: error?.name || 'Error',
      timedOut: error?.name === 'AbortError',
      elapsedMs: Date.now() - startedAt,
    });
    return res.status(502).json({ error: 'Daily summary backend call failed' });
  } finally {
    clearTimeout(timeout);
  }
}
