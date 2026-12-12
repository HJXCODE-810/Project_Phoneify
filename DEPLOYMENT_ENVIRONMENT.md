# Deployment Environment Map

Set real values in the named hosting service settings. Keep populated environment files and secret values out of Git.

## Render: backend web service

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB application data; required to start the API. |
| `JWT_SECRET` | Signs login tokens; required in production. |
| `JWT_EXPIRES_IN` | Token lifetime. |
| `PORT` | HTTP listener port, supplied by Render. |
| `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` | Allowed browser origins and links in email. |
| `EMAIL_SERVICE_URL`, `EMAIL_SERVICE_SECRET` | Authenticated requests to the Vercel email service. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Backend SMTP fallback. |
| `BACKEND_CRON_SECRET` | Authenticates Vercel's request to the backend daily-summary trigger. |
| `ADMIN_NOTIFICATION_EMAIL` | Recipient for operational notifications. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Private ID document storage. |
| `DATABASE_URL` | Prisma/Postgres ID document metadata. |
| `CLOUDINARY_URL` | Backend-only catalog image upload and cleanup. |
| `SUPPORT_EMAIL`, `SUPPORT_PHONE` | Optional public contact details used in customer messages. |

## Render: worker

The worker uses `MONGODB_URI` to recover failed or interrupted summary runs and the email-service/SMTP settings to send them. It does not schedule the daily summary; Vercel calls the backend once per day, and the backend normally sends and returns the delivery result during that request.

## Vercel: frontend

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE` | Public API base URL compiled into the browser bundle. |
| `VITE_SUPPORT_EMAIL`, `VITE_SUPPORT_PHONE` | Optional public contact details. |

Never put service credentials or other private keys in a `VITE_` variable.

## Vercel: email service and daily scheduler

| Variable | Purpose |
| --- | --- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Email transport credentials and sender. |
| `EMAIL_SERVICE_SECRET` | Must match the Render backend setting for sending email requests. |
| `CRON_SECRET` | Authenticates Vercel Cron requests to this service. |
| `BACKEND_URL` | Render API base URL called by the scheduler. |
| `BACKEND_CRON_SECRET` | Must match the Render backend setting. |
| `BACKEND_READY_TIMEOUT_MS` | Optional maximum wait for Render `/health` before starting the summary trigger (defaults to 40 seconds; capped at 45 seconds). |
| `BACKEND_TRIGGER_TIMEOUT_MS` | Optional timeout for the backend trigger request. |

Vercel Cron is the daily-summary scheduler. The backend trigger normally processes the summary during the request; the Render worker retries failed or interrupted jobs. Keep `CRON_SECRET`, `BACKEND_CRON_SECRET`, and `EMAIL_SERVICE_SECRET` distinct except for the documented matching pairs above.

## Deployment branch policy

The Render web service and worker auto-deploy from `main`. Both Vercel projects skip Git builds for branches other than `main`; set `main` as each project's Production Branch in Vercel settings as well. Manual deploys remain available in the hosting dashboards.
