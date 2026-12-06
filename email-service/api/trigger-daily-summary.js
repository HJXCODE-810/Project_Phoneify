import crypto from 'node:crypto';

/**
 * Vercel Cron Job Handler for Daily Sales Summary
 *
 * External world (cron) will call THIS endpoint:
 *   POST https://gsdelhi-es.vercel.app/api/trigger-daily-summary
 *
/**
 * Vercel Cron Job Handler for Daily Sales Summary
 *
 * External world (cron) will call THIS endpoint:
 *   POST https://gsdelhi-es.vercel.app/api/trigger-daily-summary
 *
 * This function:
 *   1. Validates the Vercel cron secret
 *   2. Calls the backend Render service:
 *        https://g-s-delhi.onrender.com/api/admin/trigger-daily-summary
 *      with the configured backend cron secret
 *   3. The Render backend then:
 *        - Computes daily sales stats
 *        - Sends emails via the /api/send-email Vercel service
 */

export default async function handler(req, res) {
  // Allow GET (Vercel Cron default) and POST (manual/Postman)
  if (!['POST', 'GET'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Vercel Cron sends Authorization: Bearer <CRON_SECRET> when CRON_SECRET
  // is configured in the Vercel project. Require the same header for manual calls.
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    console.error('Missing CRON_SECRET in Vercel environment');
    return res.status(500).json({ error: 'Cron authentication is not configured' });
  }
  if (req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const backendCronSecret = process.env.BACKEND_CRON_SECRET;
  if (!backendCronSecret) {
    console.error('❌ Missing BACKEND_CRON_SECRET in Vercel environment');
    return res.status(500).json({ error: 'Missing BACKEND_CRON_SECRET' });
  }

  const backendUrl = process.env.BACKEND_URL;
  if (!backendUrl) {
    console.error('Missing BACKEND_URL in Vercel environment');
    return res.status(500).json({ error: 'Backend URL is not configured' });
  }

  try {
    let normalizedBackendUrl;
    try {
      const parsedBackendUrl = new URL(backendUrl);
      if (parsedBackendUrl.protocol !== 'https:' || parsedBackendUrl.username || parsedBackendUrl.password) {
        return res.status(500).json({ error: 'Backend URL must be an HTTPS URL without embedded credentials' });
      }
      normalizedBackendUrl = parsedBackendUrl.toString().replace(/\/$/, '');
    } catch {
      return res.status(500).json({ error: 'Backend URL is invalid' });
    }
    const urlObj = new URL(req.url, `https://${req.headers.host}`);
    const force = urlObj.searchParams.get('force') === '1' || urlObj.searchParams.get('force') === 'true';
    console.log('🕐 Vercel Cron triggered at:', new Date().toISOString());
    console.log('📡 Triggering configured backend daily-summary job');

    // Call Render backend trigger endpoint which will run the job in the background
    // (Render now starts the email job asynchronously and returns quickly).
    // Call backend trigger with a short timeout to avoid Vercel function nearing its maxDuration
    const controller = new AbortController();
    const timeoutMs = Number(process.env.BACKEND_TRIGGER_TIMEOUT_MS) || 7000; // default 7s
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let triggerResp;
    try {
      triggerResp = await fetch(`${normalizedBackendUrl}/api/admin/trigger-daily-summary`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          backend_cron_secret: backendCronSecret,
          'X-Cron-Secret': backendCronSecret,
        },
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timeoutId);
      console.error('❌ Backend trigger request error (timeout or network):', err && err.message ? err.message : err);
      return res.status(502).json({ error: 'Failed to contact backend trigger', details: err && err.message ? err.message : String(err) });
    }
    clearTimeout(timeoutId);

    if (!triggerResp.ok) {
      const body = await triggerResp.text().catch(() => '');
      console.error('❌ Backend trigger failed', triggerResp.status, body);
      return res.status(502).json({ error: 'Backend returned error', status: triggerResp.status, details: body });
    }

    const triggerJson = await triggerResp.json().catch(() => ({}));

    return res.status(200).json({
      success: true,
      message: 'Backend daily summary trigger accepted',
      backend: triggerJson,
    });
  } catch (error) {
    console.error('❌ Error in Vercel cron handler:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: error.message,
    });
  }
}

