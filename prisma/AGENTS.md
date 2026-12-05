# Prisma guidance

- Prisma uses `DATABASE_URL` for the PostgreSQL metadata store. Do not copy a populated connection string into source, docs, logs, or generated examples.
- The current schema stores ID-document metadata and a storage path; document bytes belong in private Supabase Storage. Keep storage paths non-public and avoid adding identity details to logs.
- Schema changes can affect deployed Render services. Keep migrations explicit and coordinated with deployment; do not run destructive production migrations without a user request.
