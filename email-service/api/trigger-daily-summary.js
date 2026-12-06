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
    ? Math.min(configuredTimeout, 25000) : 20000;
  // Two bounded attempts fit within maxDuration=60, including a cold start.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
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
        console.error('Daily summary handoff rejected', { status: response.status, attempt });
        if (response.status < 500) return res.status(502).json({ error: 'Backend rejected daily summary handoff', status: response.status });
        continue;
      }
      const accepted = await response.json();
      if (accepted.success !== true || typeof accepted.jobId !== 'string') throw new Error('Invalid acknowledgement');
      console.log('Daily summary handoff accepted');
      return res.status(202).json({ success: true, message: 'Daily summary queued for delivery', jobId: accepted.jobId, status: accepted.status });
    } catch {
      console.error('Daily summary handoff unavailable', { attempt });
    } finally {
      clearTimeout(timeout);
    }
  }
  return res.status(502).json({ error: 'Backend daily summary handoff failed after two attempts' });
}
