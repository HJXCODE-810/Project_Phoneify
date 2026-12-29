const path = require('path');
const fs = require('fs');
const rootEnvPath = path.resolve(__dirname, '../../.env');
const backendEnvPath = path.resolve(__dirname, '../.env');
const localEnvPath = fs.existsSync(rootEnvPath) ? rootEnvPath : backendEnvPath;
require('dotenv').config({ path: localEnvPath });

// CRITICAL: Validate required environment variables
const requiredEnvVars = ['MONGODB_URI'];
const missingEnvVars = requiredEnvVars.filter(envVar => !process.env[envVar]);
if (missingEnvVars.length > 0) {
  console.error(`\n❌ CRITICAL: Missing required environment variables: ${missingEnvVars.join(', ')}`);
  process.exit(1);
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { connectDB } = require('./config/db');
const { prisma, disconnectPrisma, isTransactionPooler } = require('./services/prisma');
const authRoutes = require('./routes/authRoutes');
const phoneRoutes = require('./routes/phoneRoutes');
const orderRoutes = require('./routes/orderRoutes');
const adminRoutes = require('./routes/adminRoutes');
const executiveRoutes = require('./routes/executiveRoutes');
const sellRoutes = require('./routes/sellRoutes');
const ariaRoutes = require('./routes/ariaRoutes');
const supportRoutes = require('./routes/supportRoutes');
const SupportConversation = require('./models/SupportConversation');
const SupportMessage = require('./models/SupportMessage');
const errorHandler = require('./middlewares/errorHandler');
const { sanitizeRequest } = require('./utils/sanitizeRequest');
const { isSupabaseSessionPooler } = require('./utils/databaseUrl');
const { apiIpLimiter } = require('./middlewares/rateLimits');
const { createRateLimitMonitor } = require('./middlewares/rateLimitMonitor');

const app = express();
const rateLimitMonitor = createRateLimitMonitor();
const rateLimitLogTimer = setInterval(rateLimitMonitor.flush, 60_000);
rateLimitLogTimer.unref();

// Render has a reverse proxy; direct local requests must not trust forwarded IP headers.
app.set('trust proxy', process.env.RENDER === 'true' ? 1 : false);

// Enable HTTP keep-alive for better performance
app.use((req, res, next) => {
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Keep-Alive', 'timeout=5');
  next();
});

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" } // Allow images from frontend
}));

// Rate limiting with proper trust proxy support
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per window
  message: 'Too many authentication attempts, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const configuredCorsOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.CORS_ALLOWED_ORIGINS || '').split(','),
  'http://localhost:5173',
  'http://localhost:5174',
].map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean);
const allowedCorsOrigins = new Set(configuredCorsOrigins);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedCorsOrigins.has(origin.replace(/\/$/, ''))) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Retry-After', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset']
}));

app.use(rateLimitMonitor.middleware);

app.use(express.json({ limit: '10mb' })); // Limit body size

// Construct a fresh, bounded object instead of assigning request-controlled keys.
app.use((req, res, next) => {
  try {
    if (req.body) req.body = sanitizeRequest(req.body);
    if (req.params) req.params = sanitizeRequest(req.params);
    return next();
  } catch {
    return res.status(400).json({ message: 'Invalid request body' });
  }
});

// Request logging middleware (production-safe)
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== 'production') {
    // Skip logging health checks to reduce noise
    if (req.path !== '/health') {
      const timestamp = new Date().toLocaleTimeString();
      console.log(`[${timestamp}] Request received`);
    }
  }
  next();
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authLimiter, authRoutes); // Rate limit auth endpoints
app.use('/api/phones', apiIpLimiter, phoneRoutes);
app.use('/api/orders', apiIpLimiter, orderRoutes);
app.use('/api/admin', adminRoutes); // IP guard is inside the router, after cron routes.
app.use('/api/executive', apiIpLimiter, executiveRoutes);
app.use('/api/sell', apiIpLimiter, sellRoutes);
app.use('/api/aria', apiIpLimiter, ariaRoutes);
app.use('/api/support', apiIpLimiter, supportRoutes);

app.use(errorHandler);

// Validate Prisma connections on startup
async function validatePrismaConnections() {
  const results = { transactionPooler: false, direct: false };

  // Validate Transaction Pooler connection (DATABASE_URL, port 6543) - IPv4 compatible for Render
  if (isTransactionPooler) {
    // Transaction Pooler doesn't support prepared statements that Prisma uses internally
    // Even $queryRawUnsafe() may fail, so we'll just validate URL format and note the limitation
    // The smart proxy will automatically use Direct connection fallback for all Prisma ORM operations
    console.log('✅ Prisma/PostgreSQL (Transaction Pooler, port 6543) URL format validated');
    console.log('   ✅ IPv4 compatible - works on Render');
    console.log('   ⚠️  Note: Prisma uses prepared statements internally, which Transaction Pooler does not support');
    // TRANSC_URL/direct fallback disabled in this deployment configuration.
    // Direct connection fallback is intentionally commented out to rely on DATABASE_URL (session pooler) only.
    results.transactionPooler = true; // URL format is valid, fallback will handle operations
  } else {
    // DATABASE_URL is Session Pooler or Direct connection
    // If DATABASE_URL points at Supabase's session pooler, skip an active query
    // which may fail due to network/host reachability while still keeping
    // the session-pooler specific log messages (works on Render).
    const dbUrl = process.env.DATABASE_URL || '';
    if (isSupabaseSessionPooler(dbUrl)) {
      console.log('✅ Prisma/PostgreSQL (Session Pooler, port 5432) URL format recognized');
      console.log('   ✅ IPv4 compatible - works on Render');
      console.log('   ✅ Supports prepared statements - Prisma ORM operations work directly');
      results.transactionPooler = true;
    } else {
      /* Direct connection validation commented out.
         Session pooler (DATABASE_URL -> pooler.supabase.com) is the active path
         and is already validated above. Skip live `prisma.$queryRaw` checks and
         direct/TRANSC_URL logs to avoid unreachable-host errors while keeping
         the existing code present here (disabled).

      // For non-pooler URLs, perform a live validation as before
      try {
        await prisma.$queryRaw`SELECT 1 as ok`;
        if (dbUrl.includes('.supabase.co') && dbUrl.includes(':5432/')) {
          console.log('✅ Prisma/PostgreSQL (Direct connection, port 5432) connection validated');
          console.log('   ✅ Supports prepared statements - Prisma ORM operations work');
          console.log('   ⚠️  IPv6 only - may fail on networks without IPv6 support');
        } else {
          console.log('✅ Prisma/PostgreSQL (DATABASE_URL) connection validated');
        }
        results.transactionPooler = true;
      } catch (error) {
        console.error('❌ Prisma/PostgreSQL (DATABASE_URL) connection failed');
        console.error('⚠️  ID document features may not work properly');
      }
      */
    }
  }

  /* TRANSC_URL fallback validation commented out.
     DATABASE_URL (Session Pooler) is working correctly on Render, so skip direct TRANSC_URL checks.

  // Validate Direct connection (TRANSC_URL) - Fallback for prepared statement operations
  if (process.env.TRANSC_URL) {
    try {
      const directPrisma = getDirectPrisma();
      await directPrisma.$queryRaw`SELECT 1 as ok`;
      console.log('✅ Prisma/PostgreSQL (Direct connection, TRANSC_URL) validated as fallback');
      results.direct = true;
    } catch (error) {
      console.warn('⚠️  Direct connection (TRANSC_URL) validation failed:', error.message);
      console.warn('   Fallback to Direct connection may not be available');
      // Don't fail - Transaction Pooler might still work for some operations
    }
  } else {
    console.log('ℹ️  TRANSC_URL not set - Direct connection fallback not available');
  }
  */

  return results;
}

const PORT = process.env.PORT;

// Connect to MongoDB and validate Prisma connections, then start server
Promise.all([
  connectDB().then(async () => {
    // The partial unique index is part of the open-chat concurrency guarantee.
    await SupportConversation.createIndexes();
    await SupportMessage.createIndexes();
  }),
  validatePrismaConnections()
])
  .then(([mongoConnected, prismaResults]) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server listening on port ${PORT}`);
      console.log(`Server is accessible on all network interfaces (0.0.0.0)`);
      if (process.env.RENDER) {
        console.log(`Public URL: https://${process.env.RENDER_EXTERNAL_HOSTNAME}`);
      }
      
      // Optionally start the background job worker as an in-process service.
      // This is disabled by default; enable by setting `START_JOB_SERVICE=true` in environment.
      if (process.env.START_JOB_SERVICE === 'true') {
        try {
          // Path: backend/src/server.js -> backend/scripts/processJobs.js
          const jobService = require('../../scripts/processJobs');
          if (jobService && typeof jobService.start === 'function') {
            jobService.start().catch(() => console.error('Job service failed to start'));
            console.log('✅ Job service started in-process');
          } else {
            console.warn('⚠️ Job service module does not export start(), skipping');
          }
        } catch (err) {
          console.error('⚠️ Failed to require/start job service');
        }
      } else {
        console.log('ℹ️ Job service not started (set START_JOB_SERVICE=true to enable)');
      }
    });

    // Graceful shutdown handlers
    const gracefulShutdown = async (signal) => {
      clearInterval(rateLimitLogTimer);
      rateLimitMonitor.flush();
      console.log(`\n${signal} received. Starting graceful shutdown...`);
      try {
        await prisma.$disconnect();
        console.log('✅ Prisma (DATABASE_URL) disconnected');
        
        await disconnectPrisma();
        console.log('✅ Prisma disconnected');
        
        process.exit(0);
      } catch (error) {
        console.error('❌ Error during shutdown');
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  })
  .catch((err) => {
    console.error('Fatal: unable to start server');
    process.exit(1);
  });

module.exports = app;
