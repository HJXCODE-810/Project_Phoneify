# Email service guidance

- This directory is a separate Vercel project. Its API functions use SMTP and its cron function calls the Render backend's protected daily-summary endpoint.
- `POST /api/send-email` is guarded by `EMAIL_SERVICE_SECRET`; the scheduled cron endpoint is guarded by `CRON_SECRET`. The backend request uses `BACKEND_CRON_SECRET`. Preserve these separate trust boundaries.
- The daily-summary schedule is configured in `vercel.json` as `0 4 * * *` UTC (09:30 India Standard Time). Coordinate schedule changes with the backend's job behavior and deployment documentation. Hobby cron timing is approximate.
- Never return or log SMTP credentials, request authorization values, email contents, OTPs, or customer identifiers. Do not accept caller-supplied SMTP configuration or allow arbitrary email relay behavior.
- Store real values only in the email-service Vercel project settings. Keep the matching backend secrets in Render settings.
