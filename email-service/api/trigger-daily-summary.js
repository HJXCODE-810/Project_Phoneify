import crypto from 'node:crypto';

// Vercel authenticates the daily GET; the backend durably queues delivery.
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
  const configuredTimeout = Number(process.env.BACKEND_TRIGGER_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
    ? Math.min(configuredTimeout, 55000) : 55000;
  const startedAt = Date.now();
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
