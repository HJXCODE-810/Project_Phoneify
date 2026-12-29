#!/usr/bin/env node
/**
 * Simple job worker that polls the Job collection and processes jobs.
 * Run with: `node scripts/processJobs.js` or use a process manager (pm2/systemd)
 */
const fs = require('fs');
const path = require('path');
const rootEnvPath = path.resolve(__dirname, '../../.env');
const backendEnvPath = path.resolve(__dirname, '../.env');
require('dotenv').config({ path: fs.existsSync(rootEnvPath) ? rootEnvPath : backendEnvPath });
const { connectDB } = require('../src/config/db');
const Job = require('../src/models/Job');
const { sendDailySummariesToAllAdmins } = require('../src/services/dailySummaryCronService');
const { purgeExpiredSupportMessages } = require('../src/services/supportRetentionService');

// Worker configuration
const LOCK_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const POLL_DELAY_MS = 3000;
const MAX_ATTEMPTS = 3;
let startPromise = null;
let supportCleanupTimer = null;
let supportCleanupRunning = false;

async function runSupportCleanup() {
  if (supportCleanupRunning || global.__JOB_WORKER_SHOULD_STOP__) return;
  supportCleanupRunning = true;
  try {
    await purgeExpiredSupportMessages();
  } catch {
    // The next pass retries safely; never log transcript or customer details.
    console.error('Support message cleanup failed; will retry');
  } finally {
    supportCleanupRunning = false;
  }
}

async function processJob(job) {
  console.log(`Processing job ${job.jobId} type=${job.type}`);
  try {
    // At this point the job should already be atomically locked and attempts incremented
    if (job.type === 'daily-summary') {
      const jobId = job.jobId;

      // Basic idempotency: if a job with same jobId was already completed, skip sending
      const alreadyCompleted = await Job.findOne({ jobId: jobId, status: 'completed' }).exec();
      if (alreadyCompleted) {
        console.log(`Job ${jobId} already completed by another worker; skipping send.`);
        job.status = 'completed';
        job.result = job.result || { completedAt: new Date().toISOString(), note: 'skipped-duplicate' };
        await job.save();
        return;
      }

      // Delegate payload computation and sending to the service to avoid duplication
      const delivery = await sendDailySummariesToAllAdmins({ jobId, force: job.payload?.force === true });
      console.log('Daily summary delivery result', {
        jobId,
        eligible: delivery.eligible,
        sent: delivery.sent,
        skipped: delivery.skipped,
        failed: delivery.failed,
      });

      job.status = 'completed';
      job.result = { completedAt: new Date().toISOString(), delivery };
      job.error = null;
      job.retryAt = null;
      await job.save();
      console.log(`Job ${job.jobId} completed`);
    } else {
      throw new Error(`Unknown job type: ${job.type}`);
    }
  } catch (err) {
    console.error('Daily summary job attempt failed');
    job.status = 'failed';
    job.error = 'Daily summary processing failed';
    job.result = err.summary ? { delivery: err.summary } : null;
    job.retryAt = Number(job.attempts || 1) < MAX_ATTEMPTS
      ? new Date(Date.now() + 60000 * Math.max(Number(job.attempts || 1), 1)) : null;
    await job.save();
  }
}

async function claimNextJob() {
  await Job.updateMany({
    type: 'daily-summary', status: 'in-progress', attempts: { $gte: MAX_ATTEMPTS },
    lockedAt: { $lt: new Date(Date.now() - LOCK_TIMEOUT_MS) },
  }, { $set: { status: 'failed', retryAt: null, error: 'Summary retry limit reached after interrupted attempt' } });
  return Job.findOneAndUpdate({
    type: 'daily-summary',
    attempts: { $lt: MAX_ATTEMPTS },
    $or: [
      { status: 'pending' },
      { status: 'in-progress', lockedAt: { $lt: new Date(Date.now() - LOCK_TIMEOUT_MS) } },
      { status: 'failed', retryAt: { $ne: null, $lte: new Date() } },
    ],
  }, {
    $set: { status: 'in-progress', lockedAt: new Date() },
    $inc: { attempts: 1 },
  }, { sort: { createdAt: 1 }, returnDocument: 'after' }).exec();
}

async function pollLoop() {
  try {
    if (global.__JOB_WORKER_SHOULD_STOP__) return;
    // Atomically pick a pending job or reclaim a stuck in-progress job
    const job = await claimNextJob();

    if (job) {
      // Another safety check: ensure we don't re-run a job that was already completed
      const alreadyCompleted = await Job.findOne({ jobId: job.jobId, status: 'completed' }).exec();
      if (alreadyCompleted) {
        console.log(`Picked job ${job.jobId} but it was already completed; marking completed locally.`);
        job.status = 'completed';
        job.result = job.result || { completedAt: new Date().toISOString(), note: 'skipped-duplicate' };
        await job.save();
        setImmediate(pollLoop);
        return;
      }

      await processJob(job);
      // Immediately continue to next job without waiting
      setImmediate(pollLoop);
    } else {
      // No job found, poll again after delay
      setTimeout(pollLoop, POLL_DELAY_MS);
    }
  } catch (err) {
    console.error('Worker poll failed');
    setTimeout(pollLoop, 5000);
  }
}

async function main() {
  try {
    // Reset stop flag and start
    global.__JOB_WORKER_SHOULD_STOP__ = false;
    await connectDB();
    console.log('Job worker started, polling for jobs...');
    await runSupportCleanup();
    supportCleanupTimer = setInterval(runSupportCleanup, 60_000);
    pollLoop();
  } catch (err) {
    console.error('Failed to start job worker');
    throw err;
  }
}

async function start() {
  if (!startPromise) {
    startPromise = main().catch((error) => { startPromise = null; throw error; });
  }
  return startPromise;
}

async function stop() {
  console.log('Job worker stopping...');
  global.__JOB_WORKER_SHOULD_STOP__ = true;
  if (supportCleanupTimer) clearInterval(supportCleanupTimer);
  supportCleanupTimer = null;
}

module.exports = { start, stop, processJob, claimNextJob };

if (require.main === module) {
  // If run directly as a script, start immediately (backwards compatible)
  start().catch(() => { process.exitCode = 1; });
}
