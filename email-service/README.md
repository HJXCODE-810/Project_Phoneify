# Phoneify Email Service

The email service runs as a separate Vercel project. It sends application emails through SMTP and triggers the backend daily-summary job through a protected cron endpoint.

## Configure Vercel Environment Variables

Add these values in the email-service Vercel project settings. Use separate, randomly generated secrets; do not put real values in this repository.

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-sending-account@example.com
SMTP_PASS=your-smtp-app-password
EMAIL_FROM=no-reply@example.com
EMAIL_SERVICE_SECRET=generate-a-long-random-secret
CRON_SECRET=generate-a-different-long-random-secret
BACKEND_URL=https://your-render-backend.example.com
BACKEND_CRON_SECRET=generate-a-secret-matching-the-render-setting
# Optional; defaults to 40000 and is capped at 45000
BACKEND_READY_TIMEOUT_MS=40000
# Optional; can lower the remaining Vercel function budget
# BACKEND_TRIGGER_TIMEOUT_MS=<milliseconds>
```

`EMAIL_SERVICE_SECRET` must match the Render backend setting. `BACKEND_CRON_SECRET` must match the Render web service setting. Set the same backend cron secret on the Render worker if it calls protected backend endpoints. Keep `CRON_SECRET` private to the Vercel cron project; it must be different from the backend secret.

Vercel Cron sends `Authorization: Bearer $CRON_SECRET` to the scheduled endpoint. The handler rejects requests without that exact authorization header.

## Deploy

Connect the Vercel project to the repository's `main` branch. `vercel.json` enables automatic Git deployments only for `main`, so pull-request branches do not start Vercel deployments. Its ignored build command remains as a fallback for non-`main` builds started through other paths. The Render backend and worker are configured to auto-deploy from `main` in `render.yaml`.

From this directory:

```bash
npm install
vercel --prod
```

The scheduled endpoint is `/api/trigger-daily-summary`. Its schedule is configured in `vercel.json` for **09:30 India Standard Time (04:00 UTC)**. Vercel Hobby cron timing is approximate within the scheduled hour; this is not a guarantee of delivery at exactly 09:30.

Before starting a daily summary, the cron handler polls the Render `/health` endpoint to wake a sleeping backend and wait until it is ready. It uses bounded health probes for up to `BACKEND_READY_TIMEOUT_MS` (40 seconds by default, capped at 45 seconds). If the backend does not become ready, Vercel returns `504` without calling the summary trigger.

The Vercel function has a 60-second limit. The handler caps its work at 58 seconds to leave time to return a response, then uses the remaining budget for the summary request. `BACKEND_TRIGGER_TIMEOUT_MS` can lower the request timeout; otherwise it is capped at 55 seconds. Once ready, the backend queries MongoDB, sends eligible summaries, records the result under one unique job ID per IST date, and returns delivery counts before the cron request completes. A repeated request for a completed date returns the saved result without sending again. A `202` means another request already owns that day's in-flight run. The Render worker remains available to retry failed or interrupted runs.

The backend and admin test action use the shared summary sender. The test action may send while scheduled summaries are disabled; scheduled delivery still requires each admin's opt-in. The backend records per-job delivery counts and updates the last-send date only after confirmed delivery. The worker retries failed jobs at most three times with a delay; successful recipients are skipped on subsequent attempts. The optional authenticated `?force=1` parameter bypasses the daily-send check while retaining per-recipient deduplication. Summary dates use Asia/Kolkata independently of the host timezone.

To diagnose a missed report, inspect Vercel cron handoff status first, then the backend `Job` status, `attempts`, `retryAt`, and `result.delivery` through the protected job-status endpoint or authorized service tooling. Do not paste job payloads, admin identities, email contents, or secrets into logs. After three failed attempts, the job remains failed for investigation; a new authorized forced invocation is required to try again.

## Send Email Endpoint

`POST /api/send-email` requires an `X-Api-Secret` header whose value is `EMAIL_SERVICE_SECRET`.

```bash
curl -X POST https://your-email-service.example.com/api/send-email \
  -H "Content-Type: application/json" \
  -H "X-Api-Secret: $EMAIL_SERVICE_SECRET" \
  -d '{"to":"user@example.com","subject":"Example","html":"<p>Example message</p>"}'
```

Never commit populated environment files, SMTP app passwords, API secrets, cron secrets, or customer information. If a real credential was ever committed, rotate it and remove it from the repository history before publishing.
