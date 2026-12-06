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
```

`EMAIL_SERVICE_SECRET` must match the Render backend setting. `BACKEND_CRON_SECRET` must match the Render web service setting. Set the same backend cron secret on the Render worker if it calls protected backend endpoints. Keep `CRON_SECRET` private to the Vercel cron project; it must be different from the backend secret.

Vercel Cron sends `Authorization: Bearer $CRON_SECRET` to the scheduled endpoint. The handler rejects requests without that exact authorization header.

## Deploy

Connect the Vercel project to the repository's `main` branch. `vercel.json` skips builds for all other branches, including pull-request previews. The Render backend and worker are configured to auto-deploy from `main` in `render.yaml`.

From this directory:

```bash
npm install
vercel --prod
```

The scheduled endpoint is `/api/trigger-daily-summary`. Its schedule is configured in `vercel.json` for 09:00 India Standard Time (03:30 UTC).

## Send Email Endpoint

`POST /api/send-email` requires an `X-Api-Secret` header whose value is `EMAIL_SERVICE_SECRET`.

```bash
curl -X POST https://your-email-service.example.com/api/send-email \
  -H "Content-Type: application/json" \
  -H "X-Api-Secret: $EMAIL_SERVICE_SECRET" \
  -d '{"to":"user@example.com","subject":"Example","html":"<p>Example message</p>"}'
```

Never commit populated environment files, SMTP app passwords, API secrets, cron secrets, or customer information. If a real credential was ever committed, rotate it and remove it from the repository history before publishing.
