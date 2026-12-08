const User = require('../models/User');
const { sendDailySummaryEmail } = require('./dailySummaryService');
const crypto = require('node:crypto');

function getIstDayStart(now = new Date()) {
  const offset = 330 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(midnight - offset);
}

function getDailySummaryDayKey(now = new Date()) {
  return new Date(getIstDayStart(now).getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

// Cron-only orchestration: recipient deduplication and retry bookkeeping live
// here, while email composition and delivery remain in the shared sender.
async function sendDailySummariesToAllAdmins({ force = false, jobId = null } = {}) {
  const today = getIstDayStart();
  const admins = await User.find({ role: 'admin', 'emailNotifications.dailySummary': true, email: { $exists: true, $ne: null } });
  const result = { eligible: admins.length, sent: 0, skipped: 0, failed: 0 };
  const configuredConcurrency = Number(process.env.DAILY_SUMMARY_CONCURRENCY);
  const concurrency = Number.isSafeInteger(configuredConcurrency) && configuredConcurrency > 0
    ? Math.min(configuredConcurrency, 10) : 3;

  for (let i = 0; i < admins.length; i += concurrency) {
    await Promise.all(admins.slice(i, i + concurrency).map(async (admin) => {
      if (jobId && admin.emailNotifications?.lastSummaryJobId === jobId) {
        result.skipped += 1;
        return;
      }
      if (!force && admin.emailNotifications?.lastSummaryDate >= today) {
        result.skipped += 1;
        return;
      }
      const token = crypto.randomUUID();
      try {
        const now = new Date();
        const claimed = await User.findOneAndUpdate({
          _id: admin._id,
          role: 'admin',
          'emailNotifications.dailySummary': true,
          $and: [
            ...(jobId ? [{ 'emailNotifications.lastSummaryJobId': { $ne: jobId } }] : []),
            { $or: [
              { 'emailNotifications.summaryLockedUntil': { $exists: false } },
              { 'emailNotifications.summaryLockedUntil': { $lte: now } },
            ] },
            ...(force ? [] : [{ $or: [
              { 'emailNotifications.lastSummaryDate': { $exists: false } },
              { 'emailNotifications.lastSummaryDate': null },
              { 'emailNotifications.lastSummaryDate': { $lt: today } },
            ] }]),
          ],
        }, { $set: {
          'emailNotifications.summaryLockToken': token,
          'emailNotifications.summaryLockedUntil': new Date(now.getTime() + 10 * 60 * 1000),
        } }, { returnDocument: 'after' });
        if (!claimed) {
          const current = await User.findById(admin._id);
          if ((jobId && current?.emailNotifications?.lastSummaryJobId === jobId) || (!force && current?.emailNotifications?.lastSummaryDate >= today)) result.skipped += 1;
          else if (!current?.emailNotifications?.dailySummary || !current?.email) result.skipped += 1;
          else result.failed += 1;
          return;
        }

        // Reuse the existing sender; this service only coordinates cron retries.
        const delivery = await sendDailySummaryEmail(admin._id);
        if (!delivery?.sent) {
          result.skipped += 1;
          return;
        }
        const acknowledged = await User.updateOne({ _id: admin._id, 'emailNotifications.summaryLockToken': token }, {
          $set: { 'emailNotifications.lastSummaryDate': new Date(), ...(jobId ? { 'emailNotifications.lastSummaryJobId': jobId } : {}) },
        });
        if (!acknowledged.matchedCount) throw new Error('Summary acknowledgement was not saved');
        result.sent += 1;
      } catch {
        result.failed += 1;
        console.error('Daily summary delivery failed; job will retry');
      } finally {
        await User.updateOne({ _id: admin._id, 'emailNotifications.summaryLockToken': token }, {
          $unset: { 'emailNotifications.summaryLockToken': '', 'emailNotifications.summaryLockedUntil': '' },
        });
      }
    }));
  }
  if (result.failed) {
    const error = new Error('Some daily summary deliveries failed');
    error.summary = result;
    throw error;
  }
  return result;
}

module.exports = { getDailySummaryDayKey, sendDailySummariesToAllAdmins };
