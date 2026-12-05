# Backend guidance

- The Express API and worker use CommonJS JavaScript and resolve runtime dependencies from the repository root.
- MongoDB is the application store. Prisma/Postgres stores ID-document metadata, while private document files are stored in Supabase Storage.
- Treat authentication and role authorization as server-side requirements for every protected route. Validate IDs, file metadata, request bodies, and external service responses at the boundary.
- Do not expose identity documents or sensitive customer fields in logs or general API responses. Never log OTPs, JWTs, secrets, or authorization headers.
- Admin image uploads currently write to local filesystem storage, which is not durable on Render and is not shared with Vercel. Do not describe Cloudinary as integrated until implementation exists.
- Keep new credentials in Render settings; do not add populated `.env` files or expose privileged values through frontend-facing responses.
- Preserve backend and worker environment variable names used by `render.yaml` and the email-service docs unless a coordinated migration is requested.
