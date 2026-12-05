# Phoneify coding instructions

Read the applicable `AGENTS.md` before changing code. Preserve the customer, executive, and admin workflows and keep changes scoped to the requested area.

- Never commit or expose populated environment files or secrets. Treat all `VITE_*` variables as public.
- Enforce authorization in backend routes; frontend visibility is not access control.
- ID-document files are private Supabase Storage objects; Prisma/Postgres stores metadata.
- Cloudinary is not integrated. Admin image uploads currently use backend local disk and are not durable/shared in production.
- Avoid logging OTPs, tokens, identity details, SMTP credentials, or authorization headers.
- The frontend build runs with `npm run build` in `frontend/`. The current `lint` command is a placeholder; no test suite is configured.
- Do not change deployment settings, secrets, ignore rules, or Git history unless explicitly requested.
