const Order = require('../models/Order');
const User = require('../models/User');
const { sendEmail } = require('./emailService');
const { getDailySummaryHtml } = require('./emailTemplates');

function getTodayRange() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return { today, tomorrow };
}

async function buildDailySummaryEmailPayload(admin, { allowWhenDisabled = false } = {}) {
  if (!admin || admin.role !== 'admin') return null;
  if (!allowWhenDisabled && !admin.emailNotifications?.dailySummary) return null;
  if (!admin.email) return null;

  const { today, tomorrow } = getTodayRange();

  // Fetch all orders (for overall stats), today's orders, and latest 5 orders (overall)
  const [allOrders, todaysOrders, latestOrders] = await Promise.all([
    Order.find()
      .populate('customerId', 'name email phoneNumber')
      .populate('executiveId', 'name phoneNumber'),
    Order.find({
      createdAt: { $gte: today, $lt: tomorrow },
    })
      .populate('customerId', 'name email phoneNumber')
      .sort({ createdAt: -1 })
      .limit(10),
    Order.find()
      .populate('customerId', 'name email phoneNumber')
      .populate('executiveId', 'name phoneNumber')
      .sort({ createdAt: -1 })
      .limit(5),
  ]);

  const stats = {
    totalOrders: allOrders.length,
    pendingOrders: allOrders.filter((o) => o.status === 'pending').length,
    assignedOrders: allOrders.filter((o) => o.status === 'assigned').length,
    pickedUpOrders: allOrders.filter((o) => o.status === 'picked-up').length,
    deliveredOrders: allOrders.filter((o) => o.status === 'delivered').length,
    cancelledOrders: allOrders.filter((o) => o.status === 'cancelled').length,
    tradeInOrders: allOrders.filter((o) => o.isTradeIn).length,
    purchaseOrders: allOrders.filter((o) => !o.isTradeIn).length,
  };

  const recentOrders = todaysOrders.map((order) => ({
    id: order._id.toString(),
    customer:
      order.customerId?.name || order.customerId?.phoneNumber || 'Unknown',
    type: order.isTradeIn ? 'Trade-in' : 'Purchase',
    status: order.status,
    pickupSlotDate: order.tradeInDetails?.pickupSlot?.date || null,
    executiveName: order.executiveId?.name || null,
  }));

  const last5Orders = latestOrders.map((order) => ({
    id: order._id.toString(),
    customer:
      order.customerId?.name || order.customerId?.phoneNumber || 'Unknown',
    type: order.isTradeIn ? 'Trade-in' : 'Purchase',
    status: order.status,
    pickupSlotDate: order.tradeInDetails?.pickupSlot?.date || null,
    executiveName: order.executiveId?.name || null,
  }));

  const dateStr = today.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const emailHtml = getDailySummaryHtml({
    adminName: admin.name || 'Admin',
    date: dateStr,
    ...stats,
    recentOrders,
    last5Orders,
  });

  const subject = `📊 Daily Sales Summary - ${today.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;

  const text =
    'Daily Sales Summary - Please view this email in an HTML-compatible email client.';

  return {
    adminId: admin._id.toString(),
    to: admin.email,
    subject,
    text,
    html: emailHtml,
  };
}

/**
 * Generate and send daily summary email to admin
 * @param {string} adminId - The admin user ID
 * @param {{allowWhenDisabled?: boolean}} options - Only an explicit admin test send may bypass the scheduled opt-in.
 * @returns {Promise<{sent: boolean, reason?: string, delivery?: unknown}>}
 */
async function sendDailySummaryEmail(adminId, { allowWhenDisabled = false } = {}) {
  try {
    console.log(`Generating daily summary for admin: ${adminId}`);
    
    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'admin') {
      console.log('User not found or not an admin');
      return { sent: false, reason: 'admin-not-found' };
    }

    if (!allowWhenDisabled && !admin.emailNotifications?.dailySummary) {
      console.log('Daily summary emails are disabled for this admin');
      return { sent: false, reason: 'disabled' };
    }

    if (!admin.email) {
      console.log('Admin does not have an email address');
      return { sent: false, reason: 'missing-email' };
    }

    const payload = await buildDailySummaryEmailPayload(admin, { allowWhenDisabled });
    if (!payload) return { sent: false, reason: 'payload-unavailable' };

    const delivery = await sendEmail(payload.to, payload.subject, payload.text, payload.html);
    if (!delivery) return { sent: false, reason: 'delivery-unconfirmed' };

    console.log('Daily summary email sent successfully');
    return { sent: true, delivery };
  } catch (error) {
    console.error('Error sending daily summary email');
    throw error;
  }
}

async function getDailySummaryEmailPayloadsToSend({ force = false } = {}) {
  const { today } = getTodayRange();

  const admins = await User.find({
    role: 'admin',
    'emailNotifications.dailySummary': true,
    email: { $exists: true, $ne: null },
  });

  const payloads = [];
  for (const admin of admins) {
    const lastSummaryDate = admin.emailNotifications?.lastSummaryDate;
    if (!force && lastSummaryDate && lastSummaryDate >= today) continue;
    const payload = await buildDailySummaryEmailPayload(admin);
    if (payload) payloads.push(payload);
  }

  return payloads;
}

async function markDailySummarySent(adminIds) {
  if (!Array.isArray(adminIds) || adminIds.length === 0) return 0;
  const now = new Date();
  const result = await User.updateMany(
    { _id: { $in: adminIds } },
    { $set: { 'emailNotifications.lastSummaryDate': now } }
  );
  return result.modifiedCount || 0;
}

/**
 * Send daily summaries to all admins who have it enabled
 * This should be called by a cron job or scheduler
 */
async function sendDailySummariesToAllAdmins({ jobId = null } = {}) {
  try {
    console.log('Starting daily summary email job...', jobId ? `jobId=${jobId}` : '');

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const admins = await User.find({
      role: 'admin',
      'emailNotifications.dailySummary': true,
      email: { $exists: true, $ne: null }
    });

    console.log(`Found ${admins.length} admins with daily summary enabled`);

    const concurrency = Number(process.env.DAILY_SUMMARY_CONCURRENCY) || 3;

    for (let i = 0; i < admins.length; i += concurrency) {
      const batch = admins.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (admin) => {
          try {
            const lastSummaryDate = admin.emailNotifications.lastSummaryDate;
            if (lastSummaryDate && lastSummaryDate >= today) {
              console.log(`Skipping admin ${admin._id}: summary already sent today`);
              return;
            }

            await sendDailySummaryEmail(admin._id);

            // Update last summary date
            admin.emailNotifications.lastSummaryDate = new Date();
            await admin.save();
            console.log(`Sent daily summary to admin ${admin._id}`, jobId ? `jobId=${jobId}` : '');
          } catch (error) {
            console.error('Failed to send a daily summary email');
          }
        })
      );
    }

    console.log('Daily summary email job completed', jobId ? `jobId=${jobId}` : '');
  } catch (error) {
    console.error('Error in daily summary job');
  }
}

module.exports = {
  sendDailySummaryEmail,
  sendDailySummariesToAllAdmins,
  getDailySummaryEmailPayloadsToSend,
  markDailySummarySent,
};
