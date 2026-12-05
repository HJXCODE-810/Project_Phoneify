---
name: phoneify-maintainer
description: Use when reviewing or changing Phoneify project code, security, documentation, or deployment wiring across its frontend, backend, email service, and data storage.
---

# Phoneify maintainer

Use this skill for Phoneify-specific maintenance. First read the repository `AGENTS.md` files that apply to the affected paths, then consult the relevant project documentation and existing code before deciding what to change.

## Project-specific facts

- `frontend/` is a React/Vite client deployed separately on Vercel. Anything named `VITE_*` is public to browser users.
- `backend/` is the Express API and worker, deployed on Render with dependencies from the root package manifest.
- `email-service/` is a separate Vercel project for SMTP sending and the daily-summary cron trigger.
- MongoDB holds application data. Prisma/Postgres holds ID-document metadata; private files are in Supabase Storage.
- Admin sell-device uploads use Cloudinary through an authenticated backend route. Keep Cloudinary credentials server-side; checked-in `/iphones` images remain fallback assets.
- Customer, executive, and admin workflows must retain server-side authorization. Avoid logging OTPs, tokens, identity document details, SMTP credentials, or request secrets.

## Working approach

- Keep changes narrow and preserve existing application behavior unless the request calls for a workflow change.
- For deployment work, coordinate the API, worker, frontend, and email-service settings from their respective configs. Never infer or reveal populated environment values.
- The frontend build command is `npm run build` in `frontend/`. The current lint script is a placeholder and the project has no configured test suite; describe verification accurately.
- Do not deploy, edit hosted environment settings, remove files, rewrite Git history, or change ignore rules without an explicit request.
