# Phoneify repository guidance

## Project shape

- The repository contains a Vite/React frontend (`frontend/`), an Express API and worker (`backend/`), a Vercel email/cron service (`email-service/`), and a Prisma schema (`prisma/`).
- The API and worker run from the repository root and use the root `package.json` and lockfile. The frontend and email service deploy as separate Vercel projects; the API and worker are described in `render.yaml`.
- Read the relevant deployment and feature docs before changing a workflow: `README.md`, `VERCEL_DEPLOYMENT.md`, `ADMIN_DEVICE_MANAGEMENT.md`, `backend/EMAIL_SETUP.md`, and `email-service/README.md`.
- Sell-device admin image uploads use Cloudinary from the backend; keep Cloudinary credentials server-side. Existing checked-in `/iphones` assets remain valid fallbacks.

## Change boundaries

- Preserve the existing customer, executive, and admin workflows unless the request specifically changes them.
- Prefer small, scoped changes. Do not delete files, alter ignore rules, rewrite history, or make broad formatting changes without an explicit request.
- Do not add secrets, customer data, production URLs containing credentials, or populated environment files. Treat every `VITE_` variable as public browser data; privileged keys belong only in hosting environment settings.
- Never print or copy values from `.env` files. Do not log OTPs, JWTs, identity document numbers, SMTP credentials, or authorization headers.
- Keep ID document files private in Supabase Storage and preserve the separation between file storage and Prisma/Postgres metadata.
- Keep the email service and backend secrets distinct and verify their intended matching relationships in the deployment docs before changing auth headers or cron wiring.
- Treat regular expressions applied to request-controlled or otherwise untrusted strings as security-sensitive. Avoid ambiguous repeated alternatives or nested quantifiers; cap input lengths and prefer deterministic character-by-character parsers. Add regression cases for long adversarial strings and review regex-related CodeQL alerts before pushing.
- Preserve inventory request-key deduplication and retained removal records. Inventory edits/removal must atomically check availability, and order-linked units must not be removed. Run dependency advisory checks alongside the CodeQL workflow when reviewing security changes; never describe pending hosted scans as passed.

## Verification

- The frontend build is `npm run build` from `frontend/`.
- Run the Node built-in backend workflow suite with `npm test` from the repository root. It uses mocked persistence and must not connect to production services.
- The frontend `lint` script is only a placeholder; do not report it as lint coverage.
- For changes to JavaScript, use syntax checks and the narrowest relevant manual checks. For changes to deployment wiring, verify the corresponding Render/Vercel configuration and environment variable names without accessing hosted secrets.
- Do not deploy or change hosted environment settings unless explicitly requested.
