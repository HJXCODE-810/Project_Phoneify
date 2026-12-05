const { PrismaClient } = require('@prisma/client');

// Reuse Prisma client in dev (hot reload / tests)
const globalForPrisma = global;

// Check if DATABASE_URL is Transaction Pooler (port 6543)
const isTransactionPooler = process.env.DATABASE_URL && process.env.DATABASE_URL.includes(':6543/');

// Prisma client (DATABASE_URL) - configured for Transaction Pooler compatibility
// Note: Transaction Pooler (port 6543) has limitations with prepared statements
// Prisma will attempt to work around these limitations
// Configure Prisma logging - suppress errors for Transaction Pooler since fallback handles them
const prismaLogLevel = isTransactionPooler 
  ? (process.env.NODE_ENV === 'production' ? [] : ['warn']) // Suppress errors for Transaction Pooler
  : (process.env.NODE_ENV === 'production' ? ['error'] : ['error', 'warn']);

const prisma =
  globalForPrisma.__prisma ||
  new PrismaClient({
    log: prismaLogLevel,
    datasources: {
      db: {
        url: process.env.DATABASE_URL,
      },
    },
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__prisma = prisma;
}

/*
  TRANSC_URL / direct-connection fallback code removed/commented.
  This deployment uses DATABASE_URL (session pooler) on Render. If you
  need the direct fallback for local testing, keep TRANSC_URL in your
  local .env but production will rely on DATABASE_URL only.
*/

// Simple helper: execute queries with the primary Prisma client (DATABASE_URL)
async function executeWithFallback(queryFn) {
  return await queryFn(prisma);
}

async function disconnectPrisma() {
  try { await prisma.$disconnect(); } catch (e) {}
  if (globalForPrisma.__prisma) {
    try { await globalForPrisma.__prisma.$disconnect(); } catch (e) {}
    globalForPrisma.__prisma = null;
  }
}

module.exports = {
  prisma, // Prisma client configured with DATABASE_URL
  executeWithFallback,
  disconnectPrisma,
  isTransactionPooler,
};

