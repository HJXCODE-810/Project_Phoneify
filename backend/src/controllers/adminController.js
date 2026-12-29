const { presentOrder } = require('../services/orderPresentation');
const { orderDeviceName } = require('../utils/orderDeviceName');
const { getOpenSupportNotifications } = require('../services/supportNotifications');
const { matchesExpectedOffer } = require('../services/tradeInOfferPolicy');
const { getLegacySellModelNames } = require('../services/sellDeviceName');
const mongoose = require('mongoose');
const { isObjectId } = require('../utils/objectId');
const User = require('../models/User');
const Phone = require('../models/Phone');
const Order = require('../models/Order');
const Task = require('../models/Task');
const SellDevice = require('../models/SellDevice');
const { releasePurchaseReservation } = require('../services/inventoryService');
const { reconcileTasksForOrder } = require('../services/executiveTaskLifecycle');
const {
  getAdminManualTransitions,
  hasPendingCancellationRequest,
  isCancelledStatus,
  isTerminalOrderStatus,
  VALID_ORDER_STATUSES,
} = require('../services/orderStatusPolicy');
const { sendEmail } = require('../services/emailService');
const { assignOrder, releaseHeldReservation } = require('../services/pickupSchedulingService');
const delivery = require('../services/deliverySchedulingService');
const { dateKeyAt, isDateKey } = require('../utils/slotUtils');
const { getExecutiveAssignmentHtml, getExecutiveTaskHtml, getExecutiveOnboardingHtml, getFinalBillWithIdUploadHtml } = require('../services/emailTemplates');
const {
  sendDailySummaryEmail,
  getDailySummaryEmailPayloadsToSend,
  markDailySummarySent,
} = require('../services/dailySummaryService');
const {
  getDailySummaryDayKey,
  sendDailySummariesToAllAdmins: sendScheduledDailySummaries,
} = require('../services/dailySummaryCronService');

const DAILY_SUMMARY_MAX_ATTEMPTS = 3;
const DAILY_SUMMARY_LOCK_TIMEOUT_MS = 15 * 60 * 1000;

// Centralized guard to keep prices as whole rupees (prevents ₹1 loss reported in negotiation flow)
const sanitizeRupee = (value, min = 0) => {
  if (value === undefined || value === null || value === '') return null;
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return null;
  const rounded = Math.round(numericValue);
  return Math.max(rounded, min);
};

async function claimDailySummaryRun(Job, jobId, force) {
  const now = new Date();
  try {
    const job = await Job.create({
      jobId,
      type: 'daily-summary',
      payload: { force },
      status: 'in-progress',
      attempts: 1,
      lockedAt: now,
    });
    return { job, claimed: true };
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  let job = await Job.findOne({ jobId: { $eq: jobId } });
  if (!job || job.status === 'completed') return { job, claimed: false };

  const attempts = Number(job.attempts || 0);
  const staleBefore = new Date(now.getTime() - DAILY_SUMMARY_LOCK_TIMEOUT_MS);
  let claimFilter = null;
  if (job.status === 'pending') {
    claimFilter = { jobId: { $eq: jobId }, status: 'pending' };
  } else if (job.status === 'failed' && attempts < DAILY_SUMMARY_MAX_ATTEMPTS && (!job.retryAt || job.retryAt <= now)) {
    claimFilter = {
      jobId: { $eq: jobId },
      status: 'failed',
      attempts: { $lt: DAILY_SUMMARY_MAX_ATTEMPTS },
      $or: [{ retryAt: null }, { retryAt: { $lte: now } }],
    };
  } else if (job.status === 'in-progress' && attempts < DAILY_SUMMARY_MAX_ATTEMPTS && job.lockedAt && job.lockedAt < staleBefore) {
    claimFilter = {
      jobId: { $eq: jobId },
      status: 'in-progress',
      attempts: { $lt: DAILY_SUMMARY_MAX_ATTEMPTS },
      lockedAt: { $lt: staleBefore },
    };
  }
  if (!claimFilter) return { job, claimed: false };

  const claimedJob = await Job.findOneAndUpdate(claimFilter, {
    $set: { status: 'in-progress', payload: { force }, lockedAt: now, retryAt: null, error: null },
    $inc: { attempts: 1 },
  }, { returnDocument: 'after' });
  if (claimedJob) return { job: claimedJob, claimed: true };

  job = await Job.findOne({ jobId: { $eq: jobId } });
  return { job, claimed: false };
}

async function getAdminSettings(req, res, next) {
  try {
    const admin = await User.findById(req.user.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ message: 'Admin not found' });
    }

    return res.json({
      settings: {
        emailNotifications: {
          dailySummary: admin.emailNotifications?.dailySummary || false,
          lastSummaryDate: admin.emailNotifications?.lastSummaryDate || null
        }
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function toggleDailySummary(req, res, next) {
  try {
    const { enabled } = req.body;
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ message: 'enabled must be a boolean' });
    }

    const admin = await User.findById(req.user.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ message: 'Admin not found' });
    }

    if (!admin.email) {
      return res.status(400).json({ message: 'Email address is required to enable notifications' });
    }

    // Initialize emailNotifications if it doesn't exist
    if (!admin.emailNotifications) {
      admin.emailNotifications = {};
    }

    admin.emailNotifications.dailySummary = enabled;
    await admin.save();

    console.log(`Admin ${admin._id} ${enabled ? 'enabled' : 'disabled'} daily summary emails`);

    return res.json({
      message: `Daily summary emails ${enabled ? 'enabled' : 'disabled'} successfully`,
      settings: {
        emailNotifications: {
          dailySummary: admin.emailNotifications.dailySummary,
          lastSummaryDate: admin.emailNotifications.lastSummaryDate
        }
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function sendTestSummary(req, res, next) {
  try {
    const admin = await User.findById(req.user.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ message: 'Admin not found' });
    }

    if (!admin.email) {
      return res.status(400).json({ message: 'Email address is required' });
    }

    const result = await sendDailySummaryEmail(admin._id, { allowWhenDisabled: true });
    if (!result?.sent) {
      return res.status(502).json({ message: 'Test summary email was not sent' });
    }

    return res.json({ message: 'Test summary email sent successfully' });
  } catch (err) {
    console.error('Error sending test summary');
    return res.status(500).json({ message: 'Failed to send test summary email' });
  }
}

async function triggerDailySummaries(req, res, next) {
  let jobId = null;
  let claimedJob = null;
  try {
    // Accept multiple header formats for flexibility
    const backendCronSecret = req.headers['backend_cron_secret'] || 
                               req.headers['x-cron-secret'] ||
                               req.headers['x-cron-secret-header'];

    // IMPORTANT:
    // - BACKEND_CRON_SECRET is used to authenticate calls INTO the Render backend
    // - CRON_SECRET is used to authenticate calls INTO the Vercel cron endpoint
    // These two should be different. Do NOT accept CRON_SECRET here.
    const validBackendSecrets = [process.env.BACKEND_CRON_SECRET].filter(Boolean);

    if (!backendCronSecret || !validBackendSecrets.includes(backendCronSecret)) {
      console.warn('Unauthorized daily-summary trigger request');
      return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
    }

    const crypto = require('node:crypto');
    const Job = require('../models/Job');
    const force = req.query?.force === '1' || req.query?.force === 'true' || req.body?.force === true;
    const requestId = req.headers['x-summary-request-id'];
    if (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId))) {
      return res.status(400).json({ message: 'Invalid summary request ID' });
    }
    const dayKey = getDailySummaryDayKey();
    jobId = force ? `daily-summary-force:${requestId || crypto.randomUUID()}` : `daily-summary:${dayKey}`;
    const claim = await claimDailySummaryRun(Job, jobId, force);
    if (!claim.job) throw new Error('Daily summary run record is unavailable');
    if (!claim.claimed) {
      if (claim.job.status === 'completed') {
        return res.status(200).json({
          success: true,
          message: 'Daily summary already completed',
          jobId,
          status: 'completed',
          delivery: claim.job.result?.delivery || null,
        });
      }
      if (claim.job.status === 'in-progress' || claim.job.status === 'pending') {
        return res.status(202).json({ success: true, message: 'Daily summary is already in progress', jobId, status: claim.job.status });
      }
      return res.status(503).json({
        success: false,
        message: 'Daily summary is waiting for its scheduled retry',
        jobId,
        status: claim.job.status,
        retryAt: claim.job.retryAt || null,
      });
    }

    claimedJob = claim.job;
    try {
      const delivery = await sendScheduledDailySummaries({ jobId, force });
      const completedAt = new Date().toISOString();
      const saved = await Job.updateOne({
        jobId: { $eq: jobId },
        status: 'in-progress',
        lockedAt: claimedJob.lockedAt,
      }, { $set: {
        status: 'completed',
        result: { completedAt, delivery },
        error: null,
        retryAt: null,
        lockedAt: null,
      } });
      if (!saved.matchedCount) throw new Error('Daily summary completion was not saved');
      console.log('Daily summary delivered', { requestId: requestId || null, jobId, ...delivery });
      return res.status(200).json({
        success: true,
        message: 'Daily summary completed',
        jobId,
        status: 'completed',
        delivery,
      });
    } catch (error) {
      const attempts = Number(claimedJob.attempts || 1);
      const retryAt = attempts < DAILY_SUMMARY_MAX_ATTEMPTS
        ? new Date(Date.now() + 60000 * attempts)
        : null;
      try {
        await Job.updateOne({
          jobId: { $eq: jobId },
          status: 'in-progress',
          lockedAt: claimedJob.lockedAt,
        }, { $set: {
          status: 'failed',
          result: error.summary ? { delivery: error.summary } : null,
          error: 'Daily summary processing failed',
          retryAt,
          lockedAt: null,
        } });
      } catch {
        console.error('Daily summary failure state could not be saved');
      }
      console.error('Daily summary processing failed', { requestId: requestId || null, jobId });
      return res.status(502).json({
        success: false,
        message: 'Daily summary processing failed',
        jobId,
        status: 'failed',
        retryAt,
        delivery: error.summary || null,
      });
    }

  } catch (err) {
    console.error('Error triggering daily summaries', { jobId });
    return res.status(500).json({ success: false, message: 'Failed to trigger daily summaries', jobId });
  }
}

// Vercel/cron: fetch daily summary payloads (Render computes, Vercel sends)
async function getDailySummaryPayloads(req, res) {
  const backendCronSecret =
    req.headers['backend_cron_secret'] ||
    req.headers['x-cron-secret'] ||
    req.headers['x-cron-secret-header'];

  const valid = [process.env.BACKEND_CRON_SECRET].filter(Boolean);
  if (!backendCronSecret || !valid.includes(backendCronSecret)) {
    return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
  }

  const force =
    req.query?.force === '1' ||
    req.query?.force === 'true' ||
    req.body?.force === true;

  const payloads = await getDailySummaryEmailPayloadsToSend({ force });
  return res.status(200).json({
    count: payloads.length,
    payloads,
    force,
  });
}

// Vercel/cron: mark summaries as sent (update lastSummaryDate after successful email send)
async function markDailySummaryPayloadsSent(req, res) {
  const backendCronSecret =
    req.headers['backend_cron_secret'] ||
    req.headers['x-cron-secret'] ||
    req.headers['x-cron-secret-header'];

  const valid = [process.env.BACKEND_CRON_SECRET].filter(Boolean);
  if (!backendCronSecret || !valid.includes(backendCronSecret)) {
    return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
  }

  const { adminIds } = req.body || {};
  const updated = await markDailySummarySent(adminIds);
  return res.status(200).json({ success: true, updated });
}

async function getAllOrders(req, res, next) {
  try {
    const orders = await Order.find()
      .populate('customerId', 'name email phoneNumber idVerification')
      .populate('executiveId', 'name email phoneNumber')
      .populate('phoneId')
      .populate({
        path: 'tradeInDetails.deviceId',
        select: 'brand model displayName slug coverImage haveImage variants isActive',
      })
      .sort({ createdAt: -1 });
    const notifications = await getOpenSupportNotifications(orders.map(order => order._id)).catch(() => {
      console.warn('Order support notifications unavailable');
      return new Map();
    });
    return res.json({ orders: orders.map(order => {
      const presented = presentOrder(order, { admin: true });
      return { ...(presented.toJSON ? presented.toJSON() : presented), supportChat: notifications.get(String(order._id)) || null };
    }) });
  } catch (err) {
    return next(err);
  }
}

async function getAllExecutives(req, res, next) {
  try {
    const executives = await User.find({ role: 'executive' });
    return res.json({ executives });
  } catch (err) {
    return next(err);
  }
}

// Only fetch task metadata when an admin opens an executive's order list.
async function getExecutiveOpenTasks(req, res, next) {
  try {
    const { executiveId } = req.params;
    if (!isObjectId(executiveId)) return res.status(400).json({ message: 'Valid executive ID required' });
    const tasks = await Task.find({
      executiveId: new mongoose.Types.ObjectId(executiveId),
      status: { $in: ['pending', 'in-progress'] },
    }).select('orderId taskType status serviceDateKey').sort({ serviceDateKey: 1, _id: 1 }).lean();
    res.set('Cache-Control', 'no-store');
    return res.json({ tasks });
  } catch (err) {
    return next(err);
  }
}

async function updateOrderStatus(req, res, next) {
  try {
    const { orderId, status } = req.body;
    if (!isObjectId(orderId) || !status) {
      return res.status(400).json({ message: 'orderId and status are required' });
    }

    const order = await Order.findById(new mongoose.Types.ObjectId(orderId))
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Completed, delivered, and cancelled orders are locked' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Review the pending cancellation request before changing this order' });
    }
    if (!VALID_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Invalid order status' });
    }
    if (status === 'cancelled' && !order.isTradeIn && order.deliverySchedule?.startedAt) return res.status(409).json({ message: 'Delivery already started.' });
    if (!getAdminManualTransitions(order).includes(status)) {
      return res.status(409).json({ message: 'This status change must use its dedicated workflow action' });
    }

    if (status === 'cancelled' && !order.isTradeIn && order.deliverySchedule?.dueDateKey) {
      const cancelled = await delivery.cancelManagedPurchase({ orderId: order._id, customerId: order.customerId });
      void delivery.retryWaitingDeliveries().catch(() => {});
      return res.json({ order: cancelled });
    }
    order.status = status;
    await order.save();
    if (status === 'cancelled') await releaseHeldReservation(order._id);
    await reconcileTasksForOrder(order);
    if (status === 'cancelled') await releasePurchaseReservation(order);

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
}

async function addPhone(req, res, next) {
  try {
    const { model, storage, condition, price, images = [] } = req.body;
    if (!model || !storage || !condition || price === undefined) {
      return res.status(400).json({ message: 'model, storage, condition, price are required' });
    }

    const phone = await Phone.create({ model, storage, condition, price, images, isAvailable: true });
    return res.status(201).json({ phone });
  } catch (err) {
    return next(err);
  }
}

async function removePhone(req, res, next) {
  try {
    const { phoneId } = req.body;
    if (!isObjectId(phoneId)) {
      return res.status(400).json({ message: 'phoneId is required' });
    }

    const deleted = await Phone.findByIdAndDelete(new mongoose.Types.ObjectId(phoneId));
    if (!deleted) {
      return res.status(404).json({ message: 'Phone not found' });
    }
    return res.json({ message: 'Phone removed' });
  } catch (err) {
    return next(err);
  }
}

async function addExecutive(req, res, next) {
  try {
    const { phoneNumber, email, name } = req.body;
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (typeof phoneNumber !== 'string' || phoneNumber.length !== 10 ||
        Array.from(phoneNumber).some((digit) => digit < '0' || digit > '9')) {
      return res.status(400).json({ message: 'Enter a 10-digit phone number' });
    }
    if (!cleanEmail) {
      return res.status(400).json({ message: 'Email is required' });
    }

    let user = await User.findOne({ phoneNumber: { $eq: phoneNumber.trim() } });
    if (user && user.role !== 'executive') {
      return res.status(400).json({ message: 'User exists with different role' });
    }

    let isNewExecutive = false;
    let onboardingEmailSent = false;
    if (!user) {
      user = await User.create({ 
        phoneNumber, 
        email: cleanEmail,
        name: name?.trim() || undefined,
        role: 'executive',
        isActive: true
      });
      isNewExecutive = true;
      console.log('New executive created');
    } else {
      console.log('Executive already exists');
    }

    // Send onboarding email for new executives (email OTP is the configured login method).
    if (isNewExecutive) {
      try {
        const emailHtml = getExecutiveOnboardingHtml(user);
        const emailText = 
          `Welcome to Phoneify Team!\n\n` +
          `${name ? `Hi ${name},\n` : 'Hello,\n'}` +
          `You've been added as an Executive at Phoneify!\n\n` +
          `Your account has been successfully created by the admin. You can now sign in to start managing orders and tasks.\n\n` +
          `Login Credentials:\n` +
          `Email: ${cleanEmail}\n` +
          `Phone Number (contact): ${phoneNumber}\n` +
          `\n` +
          `Getting Started:\n` +
          `1. Visit the Phoneify website\n` +
          `2. Click on "Sign In" and enter your email address\n` +
          `3. You'll receive a sign-in code by email - enter it to log in\n` +
          `4. Start managing orders and tasks assigned to you!\n\n` +
          `Important: No separate signup needed! Your account is already created. Sign in using the email address above.\n\n` +
          `Welcome aboard!\n` +
          `- Team Phoneify`;

        await sendEmail(
          email,
          '🎉 Welcome to Phoneify Executive Team!',
          emailText,
          emailHtml
        );
        onboardingEmailSent = true;
        console.log('Executive onboarding email sent');
      } catch (emailError) {
        console.error('Failed to send onboarding email:', emailError);
        // Don't fail the request if email fails
      }
    }

    return res.status(201).json({ 
      executive: user,
      onboardingEmailSent,
      message: isNewExecutive 
        ? `Executive account created successfully${onboardingEmailSent ? ' and onboarding email sent' : '; onboarding email could not be sent'}`
        : 'Executive already exists'
    });
  } catch (err) {
    if (err.code === 11000) {
      const field = Object.hasOwn(err.keyPattern || {}, 'phoneNumber') ? 'phoneNumber'
        : Object.hasOwn(err.keyPattern || {}, 'email') ? 'email' : 'unknown';
      console.warn('Executive creation duplicate key', { field });
      const message = field === 'phoneNumber' ? 'This phone number is already registered'
        : field === 'email' ? 'This email is already registered'
          : 'A unique database field conflicts with an existing account';
      return res.status(409).json({ message });
    }
    return next(err);
  }
}

async function assignTask(req, res, next) {
  try {
    const { orderId, executiveId, taskType, serviceDate, reason } = req.body;
    if (!isObjectId(orderId) || !isObjectId(executiveId) || !taskType) {
      return res.status(400).json({ message: 'orderId, executiveId, taskType are required' });
    }

    if (!['pickup', 'delivery'].includes(taskType)) {
      return res.status(400).json({ message: 'Invalid taskType' });
    }

    const order = await Order.findById(new mongoose.Types.ObjectId(orderId))
      .populate('customerId', 'name email phoneNumber address')
      .populate('phoneId', 'model storage price');
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (taskType !== (order.isTradeIn ? 'pickup' : 'delivery')) {
      return res.status(400).json({ message: 'Trade-ins require pickup tasks; purchases require delivery tasks' });
    }
    if (!['pending', 'assigned'].includes(order.status)) {
      return res.status(409).json({ message: 'Executives can only be assigned or changed before pickup or delivery' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Cannot assign an executive to a completed, delivered, or cancelled order' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Review the pending cancellation request before assigning an executive' });
    }

    const exec = await User.findById(new mongoose.Types.ObjectId(executiveId));
    if (!exec || exec.role !== 'executive' || exec.isActive === false) {
      return res.status(404).json({ message: 'Executive not found' });
    }

    if (reason !== undefined && (typeof reason !== 'string' || reason.length > 300)) return res.status(400).json({ message: 'Reason must be 300 characters or fewer.' });
    if (taskType === 'delivery') {
      const assignment = await delivery.assignDeliveryOrder({ order, executiveId: exec._id });
      if (!assignment) return res.status(409).json({ message: 'No remaining delivery capacity within the order deadline.' });
      if (assignment.unchanged) return res.json({ task: assignment.task, unchanged: true });
      void delivery.notifyDeliveryAssignment(assignment).catch(() => {});
      return res.status(201).json({ task: assignment.task });
    }
    const requestedDate = order.tradeInDetails?.schedule?.dateKey || (order.tradeInDetails?.pickupSlot?.date && dateKeyAt(new Date(order.tradeInDetails.pickupSlot.date)));
    const dateKey = serviceDate || requestedDate;
    if (!isDateKey(dateKey)) return res.status(400).json({ message: 'Choose a service day before assigning.' });
    if (requestedDate && requestedDate !== dateKey && !reason?.trim()) return res.status(400).json({ message: 'Record the reason agreed with the customer before changing the pickup day.' });
    const assignment = await assignOrder({ orderId: order._id, dateKey, executiveId: exec._id, taskType, actor: 'admin', reason: reason?.trim() || '' });
    if (!assignment) return res.status(409).json({ message: 'Executive is off duty, has untracked legacy tasks, or has reached the daily limit. Check the schedule board.' });
    const { task } = assignment;
    if (assignment.unchanged) return res.json({ task, unchanged: true });
    order.executiveId = exec._id;
    order.status = 'assigned';
    if (order.isTradeIn) order.tradeInDetails.pickupSlot = assignment.order.tradeInDetails.pickupSlot;

    // Send email to executive with customer details
    if (exec.email) {
      const customerName = order.customerId?.name || 'Customer';
      const customerPhone = order.customerId?.phoneNumber || 'Not provided';
      const customerEmail = order.customerId?.email || 'Not provided';
      // For trade-in (sell) tasks, use ONLY the pickup address provided in the selling flow.
      // Do not fall back to the user's signup address.
      const customerAddress = order.isTradeIn
        ? (order.tradeInDetails?.pickupAddress || 'Not provided')
        : (order.deliveryAddress || order.customerId?.address || 'Not provided');
      const phoneDetails = order.phoneId 
        ? `${order.phoneId.model} (${order.phoneId.storage}) - ₹${order.buyPriceAtOrder ?? order.phoneId.price}`
        : order.tradeInDetails?.model || 'Details not available';
      
      const execEmailText = 
        `Hi ${exec.name || 'Executive'},\n\n` +
        `You have been assigned a new ${taskType} task.\n\n` +
        `Order ID: ${order._id}\n` +
        `Task Type: ${taskType.toUpperCase()}\n\n` +
        `CUSTOMER DETAILS:\n` +
        `Name: ${customerName}\n` +
        `Phone: ${customerPhone}\n` +
        `Email: ${customerEmail}\n` +
        `Address: ${customerAddress}\n\n` +
        `ORDER DETAILS:\n` +
        `Type: ${order.isTradeIn ? 'Trade-in' : 'Purchase'}\n` +
        `Phone: ${phoneDetails}\n\n` +
        `Please contact the customer to schedule the ${taskType}.\n\n` +
        `- Team Phoneify`;

      const execHtmlContent = getExecutiveTaskHtml(
        order,
        taskType,
        customerName,
        customerPhone,
        customerEmail,
        customerAddress,
        phoneDetails
      );

      sendEmail(
        exec.email,
        `New ${taskType} task assigned - Order ${order._id.toString().slice(-8)}`,
        execEmailText,
        execHtmlContent
      ).catch(() => console.error('Failed to send email to executive'));
    }

    // Send email to customer with executive details
    const customerEmail = order.customerId?.email;
    if (customerEmail) {
      const customerName = order.customerId?.name || 'Customer';
      const execName = exec.name || 'Executive';
      const tradeInDetails = order.tradeInDetails || {};
      const pickupSlot = tradeInDetails.pickupSlot;
      const slotDate = pickupSlot?.date ? new Date(pickupSlot.date) : null;
      const slotDateLabel = slotDate
        ? slotDate.toLocaleDateString('en-IN', { weekday: 'long', month: 'short', day: 'numeric' })
        : null;
      const scheduleDateText = slotDateLabel || dateKey;
      const scheduleLine = `Your device inspection is scheduled on: ${scheduleDateText}.`;
      
      const htmlContent = getExecutiveAssignmentHtml(order, execName);
      const customerEmailText = 
        `Hi ${customerName},\n\n` +
        `Great news! We have assigned an executive for your order.\n\n` +
        `ORDER DETAILS:\n` +
        `Type: ${order.isTradeIn ? 'Trade-in' : 'Purchase'}\n` +
        `Task: ${taskType === 'pickup' ? 'Pickup from your address' : 'Delivery to your address'}\n\n` +
        `ASSIGNED EXECUTIVE:\n` +
        `Name: ${execName}\n` +
        `\n` +
        `${scheduleLine}\n\n` +
        `Our executive will reach your address soon and contact you to schedule the ${taskType}.\n` +
        `Please keep your phone handy.\n\n` +
        `If you have any questions, contact Phoneify support from your order.\n\n` +
        `Thank you for choosing Phoneify!\n\n` +
        `- Team Phoneify`;

      sendEmail(
        customerEmail,
        `Executive assigned - ${orderDeviceName(order)}`,
        customerEmailText,
        htmlContent
      ).catch(() => console.error('Failed to send email to customer'));
    }

    return res.status(201).json({ task });
  } catch (err) {
    if (err.name === 'VersionError' || err.code === 112 || err.hasErrorLabel?.('TransientTransactionError')) {
      return res.status(409).json({ message: 'The assignment changed. Refresh the order and try again.' });
    }
    return next(err);
  }
}

async function updateExecutive(req, res, next) {
  try {
    const { executiveId, name, phoneNumber, email } = req.body;
    if (!isObjectId(executiveId)) {
      return res.status(400).json({ message: 'executiveId is required' });
    }

    const executive = await User.findById(new mongoose.Types.ObjectId(executiveId));
    if (!executive || executive.role !== 'executive') {
      return res.status(404).json({ message: 'Executive not found' });
    }

    if (name) executive.name = name;
    if (phoneNumber) executive.phoneNumber = phoneNumber;
    if (email) executive.email = email;

    await executive.save();
    return res.json({ executive });
  } catch (err) {
    return next(err);
  }
}

async function deleteExecutive(req, res, next) {
  try {
    const { executiveId } = req.body;
    if (!isObjectId(executiveId)) {
      return res.status(400).json({ message: 'executiveId is required' });
    }

    const executive = await User.findById(new mongoose.Types.ObjectId(executiveId));
    if (!executive || executive.role !== 'executive') {
      return res.status(404).json({ message: 'Executive not found' });
    }

    // Check if executive has any active orders
    const activeOrders = await Order.find({
      executiveId: executive._id,
      status: { $nin: ['delivered', 'cancelled'] }
    });

    if (activeOrders.length > 0) {
      return res.status(400).json({ 
        message: `Cannot delete executive with ${activeOrders.length} active order(s). Please reassign or complete them first.` 
      });
    }

    await User.findByIdAndDelete(new mongoose.Types.ObjectId(executiveId));
    return res.json({ message: 'Executive deleted successfully' });
  } catch (err) {
    return next(err);
  }
}

async function syncSellDeviceSoldCounts(req, res, next) {
  try {
    console.log('🔄 Syncing sold counts from orders to sell devices...');

    // Get all sell devices
    const devices = await SellDevice.find();
    const updatePromises = [];

    for (const device of devices) {
      // Count completed orders for this device (where isTradeIn=true and workflow=sell-phone-v2)
      const soldCount = await Order.countDocuments({
        'tradeInDetails.deviceId': device._id,
        'tradeInDetails.workflow': 'sell-phone-v2',
        status: 'completed',
      });

      // Match literal model names, ignoring case. Substring matching can count
      // another model and constructing a regex from names is unsafe.
      const legacyNames = getLegacySellModelNames(device);
      const legacyCount = legacyNames.length ? await Order.countDocuments({
        'tradeInDetails.model': { $in: legacyNames },
        'tradeInDetails.workflow': 'sell-phone-v2',
        status: 'completed',
        'tradeInDetails.deviceId': { $exists: false },
      }).collation({ locale: 'en', strength: 2 }) : 0;

      const totalCount = soldCount + legacyCount;

      if (device.soldCount !== totalCount) {
        updatePromises.push(
          SellDevice.updateOne(
            { _id: device._id },
            { $set: { soldCount: totalCount } }
          )
        );
      }
    }

    await Promise.all(updatePromises);

    console.log(`✅ Updated sold counts for ${updatePromises.length} devices`);

    return res.json({
      message: 'Sold counts synced successfully',
      updatedCount: updatePromises.length,
    });
  } catch (err) {
    console.error('Error syncing sold counts');
    return next(err);
  }
}

// Get all orders with pending negotiations
async function getPendingNegotiations(req, res, next) {
  try {
    const orders = await Order.find({
      isTradeIn: true,
      'tradeInDetails.negotiation.isActive': true,
      'tradeInDetails.negotiation.status': { $in: ['customer-proposed', 'admin-reviewing'] },
    })
      .populate('customerId', 'name email phoneNumber')
      .populate('executiveId', 'name email phoneNumber')
      .sort({ 'tradeInDetails.negotiation.history.offeredAt': -1 });

    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
}

// Admin responds to customer negotiation
async function respondToNegotiation(req, res, next) {
  try {
    const { orderId, action, counterAmount, notes } = req.body;

    if (!isObjectId(orderId) || !action) {
      return res.status(400).json({ message: 'orderId and action are required' });
    }

    if (!['accept', 'counter', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Invalid action. Must be: accept, counter, or reject' });
    }

    const normalizedCounter = action === 'counter' ? sanitizeRupee(counterAmount, 500) : null;
    if (action === 'counter' && normalizedCounter === null) {
      return res.status(400).json({ message: 'counterAmount must be at least ₹500' });
    }
    if (typeof notes !== 'undefined' && (typeof notes !== 'string' || notes.length > 1000)) {
      return res.status(400).json({ message: 'notes must be 1000 characters or fewer' });
    }

    const order = await Order.findById(new mongoose.Types.ObjectId(orderId))
      .populate('customerId', 'name email phoneNumber');

    if (!order || !order.isTradeIn) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before updating the negotiation' });
    }

    if (order.status !== 'awaiting-customer-approval') {
      return res.status(409).json({ message: 'This order is not awaiting an offer response' });
    }
    if (!order.tradeInDetails.negotiation || !order.tradeInDetails.negotiation.isActive) {
      return res.status(400).json({ message: 'No active negotiation for this order' });
    }
    order.tradeInDetails.priceApproval = order.tradeInDetails.priceApproval || {};

    const negotiation = order.tradeInDetails.negotiation;
    const latestOffer = negotiation.history[negotiation.history.length - 1];
    if (!matchesExpectedOffer(negotiation, req.body.expectedOffer)) {
      return res.status(409).json({ message: 'The offer changed. Refresh and review the latest amount before responding.' });
    }

    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    const customerName = order.tradeInDetails.customerName || order.customerId?.name;

    if (!latestOffer || latestOffer.offeredBy !== 'customer') {
      return res.status(400).json({ message: 'No customer offer to respond to' });
    }

    latestOffer.response = action === 'accept' ? 'accepted' : action === 'counter' ? 'countered' : 'rejected';
    latestOffer.respondedAt = new Date();

    if (action === 'accept') {
      if (isCancelledStatus(order.status)) {
        return res.status(400).json({ message: 'Cannot accept negotiation: order is cancelled' });
      }
      negotiation.status = 'agreed';
      negotiation.finalAgreedAmount = latestOffer.amount;
      negotiation.agreedAt = new Date();
      negotiation.isActive = false;
      order.tradeInDetails.verification.customerResponse = 'accepted';
      order.tradeInDetails.priceApproval.approvalStatus = 'customer-agreed';
      order.status = 'awaiting-final-approval';

    } else if (action === 'counter') {
      negotiation.history.push({
        offeredBy: 'admin',
        amount: normalizedCounter,
        notes: notes?.trim() || '',
        offeredAt: new Date(),
        response: 'pending',
      });
      negotiation.status = 'admin-countered';
      negotiation.isActive = true;
      order.tradeInDetails.priceApproval.afterVisitPrice = normalizedCounter;
      order.tradeInDetails.priceApproval.approvalStatus = 'offer-sent';
      order.status = 'awaiting-customer-approval';

    } else if (action === 'reject') {
      negotiation.status = 'rejected';
      negotiation.isActive = false;
      order.tradeInDetails.verification.customerResponse = 'rejected';
      order.status = 'cancelled';
    }

    await order.save();
    if (action === 'reject') await reconcileTasksForOrder(order);

    // Send email notification to customer
    if (customerEmail) {
      let emailSubject, emailText;

      if (action === 'accept') {
        emailSubject = '✅ Negotiation Accepted - Phoneify';
        emailText = 
          `Hi ${customerName},\n\n` +
          `Your proposed amount is agreed at ₹${latestOffer.amount.toLocaleString()}.\n\n` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
          `An admin will complete the final approval before this trade-in is confirmed.\n\n` +
          `- Team Phoneify`;

      } else if (action === 'counter') {
        emailSubject = '💰 Counter Offer - Phoneify';
        emailText = 
          `Hi ${customerName},\n\n` +
          `We've reviewed your negotiation request.\n\n` +
          `Your Proposed Price: ₹${latestOffer.amount.toLocaleString()}\n` +
          `Our Counter Offer: ₹${normalizedCounter.toLocaleString()}\n\n` +
          `${notes ? `Admin Notes: ${notes}\n\n` : ''}` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
          `You can accept our counter offer or propose another amount.\n\n` +
          `- Team Phoneify`;

      } else {
        emailSubject = '❌ Negotiation Declined - Phoneify';
        emailText = 
          `Hi ${customerName},\n\n` +
          `We're unable to accept your proposed price for this device.\n\n` +
          `Your Proposed Price: ₹${latestOffer.amount.toLocaleString()}\n` +
          `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n\n` +
          `${notes ? `Reason: ${notes}\n\n` : ''}` +
          `This trade-in request has been closed. You may submit a new request in the future.\n\n` +
          `Thank you for your understanding.\n` +
          `- Team Phoneify`;
      }

      await sendEmail(customerEmail, `${emailSubject.replace(' - Phoneify', '')} - ${orderDeviceName(order)}`, emailText)
        .catch(() => console.error('Failed to send notification email'));
    }

    return res.json({
      message: `Negotiation ${action}ed successfully`,
      order,
      negotiationStatus: negotiation.status,
      orderStatus: order.status,
    });
  } catch (err) {
    return next(err);
  }
}

function hasValidInspectedImei(details) {
  const imei = details?.verification?.imeiNumber;
  return typeof imei === 'string' && /^[0-9]{15}$/.test(imei);
}
function needsImeiMismatchReview(details) {
  return details?.verification?.imeiMatchesDeclared === false || Boolean(details?.declaredImeiNumber && details.verification?.imeiNumber && details.declaredImeiNumber !== details.verification.imeiNumber);
}
function needsImeiSkipReview(details) {
  return details?.declaredImeiSkipped === true || !details?.declaredImeiNumber;
}

// Admin reviews the inspected quote and sends the first binding offer to the customer.
async function approveFinalPrice(req, res, next) {
  try {
    const { orderId, approved, finalApprovedPrice, rejectionNotes } = req.body;

    if (!isObjectId(orderId) || typeof approved !== 'boolean') {
      return res.status(400).json({ message: 'orderId and approved are required' });
    }

    // If approving, finalApprovedPrice must be provided
    if (approved && !finalApprovedPrice) {
      return res.status(400).json({ message: 'finalApprovedPrice required when approving' });
    }

    const order = await Order.findById(new mongoose.Types.ObjectId(orderId)).populate('customerId', 'name email phoneNumber');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (!order.isTradeIn || !order.tradeInDetails?.verification) {
      return res.status(400).json({ message: 'Order does not have price approval pending' });
    }
    order.tradeInDetails.priceApproval = order.tradeInDetails.priceApproval || {};

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'Cannot change price approval on a closed order' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before approving the final price' });
    }

    if (order.status !== 'in-verification' || !Number.isFinite(order.tradeInDetails.verification.revisedPrice)
      || order.tradeInDetails.negotiation?.isActive) {
      return res.status(409).json({ message: 'Review a submitted inspection before sending or declining an initial offer' });
    }
    if (approved) {
      const normalizedFinalPrice = sanitizeRupee(finalApprovedPrice, 500);
      if (normalizedFinalPrice === null) {
        return res.status(400).json({ message: 'Invalid finalApprovedPrice' });
      }
      if (!hasValidInspectedImei(order.tradeInDetails)) return res.status(409).json({ message: 'Executive must verify the physical 15-digit IMEI before sending an offer.' });
      if (needsImeiSkipReview(order.tradeInDetails)) {
        if (req.body.confirmImeiSkip !== true) return res.status(409).json({ message: 'Review executive-only IMEI verification before sending an offer.' });
        order.tradeInDetails.verification.imeiSkipReviewedBy = req.user.id;
        order.tradeInDetails.verification.imeiSkipReviewedAt = new Date();
      }
      if (needsImeiMismatchReview(order.tradeInDetails)) {
        if (req.body.confirmImeiMismatch !== true) {
          return res.status(409).json({ message: 'The inspected IMEI differs from the member declaration. Admin confirmation is required to continue.' });
        }
        order.tradeInDetails.verification.imeiMismatchReviewedBy = req.user.id;
        order.tradeInDetails.verification.imeiMismatchReviewedAt = new Date();
      }

      const negotiation = order.tradeInDetails.negotiation || { history: [] };
      negotiation.history = negotiation.history || [];
      negotiation.history.push({
        offeredBy: 'admin',
        amount: normalizedFinalPrice,
        notes: 'Initial offer after executive inspection',
        offeredAt: new Date(),
        response: 'pending',
      });
      negotiation.isActive = true;
      negotiation.status = 'admin-countered';
      order.tradeInDetails.negotiation = negotiation;
      order.tradeInDetails.verification.customerResponse = 'pending';
      order.tradeInDetails.priceApproval.afterVisitPrice = normalizedFinalPrice;
      order.tradeInDetails.priceApproval.approvalStatus = 'offer-sent';
      order.tradeInDetails.priceApproval.offerSentBy = req.user.id;
      order.tradeInDetails.priceApproval.offerSentAt = new Date();
      order.tradeInDetails.priceApproval.reviewedBy = req.user.id;
      order.tradeInDetails.priceApproval.reviewedAt = new Date();
      order.status = 'awaiting-customer-approval';

      if (order.tradeInDetails.contactEmail || order.customerId?.email) {
        const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
        const customerName = order.tradeInDetails.customerName || order.customerId.name;

        const emailText =
          `Hi ${customerName},\n\n` +
          `We inspected your device and reviewed the condition you provided. Phoneify's offer is ₹${normalizedFinalPrice.toLocaleString()}.\n\n` +
          `Device: ${order.tradeInDetails.model} ${order.tradeInDetails.storage || ''}\n` +
          `Open your trade-in orders to accept this offer or propose a different amount. The deal is confirmed only after you and Phoneify agree and an admin gives final approval.\n\n` +
          `- Team Phoneify`;

        await sendEmail(
          customerEmail,
          `Trade-in offer ready - ${orderDeviceName(order)}`,
          emailText
        ).catch(() => console.error('Customer email failed'));
      }
    } else {
      order.tradeInDetails.priceApproval.approvalStatus = 'declined';
      order.tradeInDetails.priceApproval.reviewedBy = req.user.id;
      order.tradeInDetails.priceApproval.reviewedAt = new Date();
      order.tradeInDetails.priceApproval.rejectionNotes = String(rejectionNotes || 'Declined by admin').slice(0, 1000);
      order.status = 'in-verification';

      if (order.tradeInDetails.contactEmail || order.customerId?.email) {
        const customerEmail = order.tradeInDetails.contactEmail || order.customerId.email;
        const customerName = order.tradeInDetails.customerName || order.customerId.name;

        const emailText =
          `Hi ${customerName},\n\n` +
          `We could not send an offer for your trade-in yet. The request remains in review.\n` +
          `${rejectionNotes ? `Notes: ${rejectionNotes}\n` : ''}` +
          `\nThank you for choosing Phoneify.\n\n` +
          `- Team Phoneify`;
        await sendEmail(
          customerEmail,
          `Trade-in request update - ${orderDeviceName(order)}`,
          emailText
        ).catch(() => console.error('Customer email failed'));
      }
    }

    await order.save();

    return res.json({ 
      order,
      message: approved
        ? 'Offer sent to the member. Final admin approval is still required after both sides agree.'
        : 'Offer declined. The request remains in verification for review.'
    });
  } catch (err) {
    return next(err);
  }
}

async function finalizeTradeInDeal(req, res, next) {
  try {
    const { orderId } = req.body;
    if (typeof orderId !== 'string' || orderId.length !== 24 || !/^[a-fA-F0-9]{24}$/.test(orderId)) {
      return res.status(400).json({ message: 'orderId must be a valid ID' });
    }

    const order = await Order.findById(new mongoose.Types.ObjectId(orderId))
      .populate('customerId', 'name email idVerification')
      .populate('executiveId', 'name email');
    if (!order || !order.isTradeIn) {
      return res.status(404).json({ message: 'Trade-in order not found' });
    }
    if (order.status !== 'awaiting-final-approval'
      || order.tradeInDetails?.negotiation?.status !== 'agreed'
      || !Number.isFinite(Number(order.tradeInDetails?.negotiation?.finalAgreedAmount))) {
      return res.status(409).json({ message: 'The member and Phoneify must agree on an offer before final approval' });
    }
    if (needsImeiMismatchReview(order.tradeInDetails)
      && !order.tradeInDetails?.verification?.imeiMismatchReviewedBy) {
      return res.status(409).json({ message: 'Resolve the IMEI mismatch before completing this trade-in' });
    }
    if (hasPendingCancellationRequest(order)) {
      return res.status(409).json({ message: 'Resolve the pending cancellation request before final approval' });
    }
    if (!hasValidInspectedImei(order.tradeInDetails)) return res.status(409).json({ message: 'Executive must verify the physical IMEI before final approval.' });
    if (needsImeiSkipReview(order.tradeInDetails) && !order.tradeInDetails.verification.imeiSkipReviewedBy) {
      if (req.body.confirmImeiSkip !== true) return res.status(409).json({ message: 'Review executive-only IMEI verification before final approval.' });
      order.tradeInDetails.verification.imeiSkipReviewedBy = req.user.id;
      order.tradeInDetails.verification.imeiSkipReviewedAt = new Date();
    }

    const agreedAmount = sanitizeRupee(order.tradeInDetails.negotiation.finalAgreedAmount, 500);
    if (agreedAmount === null) {
      return res.status(400).json({ message: 'The agreed amount is invalid' });
    }

    order.tradeInDetails.priceApproval = order.tradeInDetails.priceApproval || {};
    order.tradeInDetails.priceApproval.finalApprovedPrice = agreedAmount;
    order.tradeInDetails.priceApproval.approvalStatus = 'approved';
    order.tradeInDetails.priceApproval.approvedBy = req.user.id;
    order.tradeInDetails.priceApproval.approvedAt = new Date();
    order.status = 'completed';
    await order.save();
    await reconcileTasksForOrder(order);

    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    if (customerEmail) {
      const customerName = order.tradeInDetails.customerName || order.customerId?.name || 'Customer';
      const needsIdUpload = !order.customerId?.idVerification?.isUploaded;
      const html = getFinalBillWithIdUploadHtml(order, agreedAmount, needsIdUpload);
      const emailText =
        `Hi ${customerName},\n\n` +
        `Your trade-in is complete. Phoneify's final approved payout is ₹${agreedAmount.toLocaleString()}.\n\n` +
        `Device: ${order.tradeInDetails.model} ${order.tradeInDetails.storage || ''}\n` +
        (needsIdUpload
          ? `Please upload your identity document in your account before payout processing.\n\n`
          : `Payout processing will follow the usual verification process.\n\n`) +
        `Thank you for choosing Phoneify.\n- Team Phoneify`;
      await sendEmail(customerEmail, `Trade-in complete - ${orderDeviceName(order)}`, emailText, html)
        .catch(() => console.error('Customer final trade-in email failed'));
    }

    if (order.executiveId?.email) {
      const execText =
        `Trade-in deal completed\n\n` +
        `Order: #${order._id.toString().slice(-8).toUpperCase()}\n` +
        `Device: ${order.tradeInDetails.model} ${order.tradeInDetails.storage || ''}\n` +
        `Final approved amount: ₹${agreedAmount.toLocaleString()}\n`;
      await sendEmail(order.executiveId.email, 'Trade-in completed - Phoneify', execText)
        .catch(() => console.error('Executive final trade-in email failed'));
    }

    return res.json({ order, message: 'Trade-in deal completed after final admin approval' });
  } catch (err) {
    return next(err);
  }
}

// CANCELLATION REQUEST MANAGEMENT

async function approveCancellationRequest(req, res, next) {
  try {
    const { orderId } = req.params;
    const order = await Order.findById(orderId).populate('customerId');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed. Refresh the order list before reviewing its cancellation request.' });
    }

    if (order.tradeInDetails.cancellationRequest?.status !== 'requested') {
      return res.status(400).json({ message: 'No pending cancellation request for this order' });
    }

    // Approve cancellation
    const wasCancelled = isCancelledStatus(order.status);
    order.tradeInDetails.cancellationRequest.status = 'approved';
    order.tradeInDetails.cancellationRequest.approvedBy = req.user.id;
    order.tradeInDetails.cancellationRequest.approvedAt = new Date();
    order.status = 'cancelled';

    await order.save();
    await releaseHeldReservation(order._id);
    await reconcileTasksForOrder(order);
    if (!wasCancelled) await releasePurchaseReservation(order);

    // Send confirmation email to customer
    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    if (customerEmail) {
      const emailText =
        `Hi ${order.tradeInDetails.customerName},\n\n` +
        `Your cancellation request for ${orderDeviceName(order)} has been approved.\n\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `Quoted Price: ₹${order.tradeInDetails.calculatedPrice}\n` +
        `Reason: ${order.tradeInDetails.cancellationRequest.reason}\n\n` +
        `The order has been cancelled. No further action is needed.\n` +
        `If you change your mind, you can always submit a new sell request.\n\n` +
        `- Team Phoneify`;

      await sendEmail(
        customerEmail,
        `Cancellation approved - ${orderDeviceName(order)}`,
        emailText
      );
    }

    return res.json({
      message: 'Cancellation request approved',
      order: {
        _id: order._id,
        status: order.status,
        cancellationRequest: order.tradeInDetails.cancellationRequest
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function rejectCancellationRequest(req, res, next) {
  try {
    const { orderId } = req.params;
    const { rejectionNotes } = req.body;

    const order = await Order.findById(orderId).populate('customerId');

    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    if (isTerminalOrderStatus(order)) {
      return res.status(409).json({ message: 'This order is already closed. Refresh the order list before reviewing its cancellation request.' });
    }

    if (order.tradeInDetails.cancellationRequest?.status !== 'requested') {
      return res.status(400).json({ message: 'No pending cancellation request for this order' });
    }

    // Reject cancellation
    order.tradeInDetails.cancellationRequest.status = 'rejected';
    order.tradeInDetails.cancellationRequest.approvedBy = req.user.id;
    order.tradeInDetails.cancellationRequest.approvedAt = new Date();
    order.tradeInDetails.cancellationRequest.rejectionNotes = rejectionNotes?.trim() || 'Request denied by admin';

    await order.save();

    // Send rejection email to customer
    const customerEmail = order.tradeInDetails.contactEmail || order.customerId?.email;
    if (customerEmail) {
      const emailText =
        `Hi ${order.tradeInDetails.customerName},\n\n` +
        `Your cancellation request for ${orderDeviceName(order)} has been reviewed.\n\n` +
        `Device: ${order.tradeInDetails.model} (${order.tradeInDetails.storage})\n` +
        `Quoted Price: ₹${order.tradeInDetails.calculatedPrice}\n\n` +
        `Status: Request Rejected\n` +
        `Reason: ${rejectionNotes || 'No reason provided'}\n\n` +
        `Your order remains active. You can still update your pickup slot or contact support if you have concerns.\n\n` +
        `- Team Phoneify`;

      await sendEmail(
        customerEmail,
        `Cancellation request rejected - ${orderDeviceName(order)}`,
        emailText
      );
    }

    return res.json({
      message: 'Cancellation request rejected',
      order: {
        _id: order._id,
        status: order.status,
        cancellationRequest: order.tradeInDetails.cancellationRequest
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function sendDailySalesSummary(req, res, next) {
  try {
    const admins = await User.find({ role: 'admin', email: { $exists: true, $ne: null } });

    if (!admins.length) {
      return res.status(404).json({ message: 'No admins found with valid email addresses' });
    }

    for (const admin of admins) {
      await sendDailySummaryEmail(admin._id);
    }

    return res.json({ message: 'Daily sales summary emails sent successfully' });
  } catch (err) {
    console.error('Error sending daily sales summary');
    return res.status(500).json({ message: 'Failed to send daily sales summary emails' });
  }
}

// Get all ID documents (admin only) with signed download URLs
async function getIdVerifications(req, res, next) {
  try {
    const { prisma } = require('../services/prisma');
    const { getSupabaseAdmin, getBucketName } = require('../services/supabaseService');
    
    // Get all ID documents from Prisma
    const idDocuments = await prisma.idDocument.findMany({
      orderBy: { uploadedAt: 'desc' },
    });

    const supabase = getSupabaseAdmin();
    const bucketName = getBucketName();

    // Populate user info from MongoDB and generate signed URLs
    const documentsWithUsers = await Promise.all(
      idDocuments.map(async (doc) => {
        const user = await User.findById(doc.userId).select('name email phoneNumber').lean();
        
        // Generate signed download URL
        const { data: urlData } = await supabase.storage
          .from(bucketName)
          .createSignedUrl(doc.storagePath, 3600); // 1 hour expiry

        return {
          ...doc,
          user: user || null,
          downloadUrl: urlData?.signedUrl || null,
        };
      })
    );

    return res.json({ 
      documents: documentsWithUsers,
      count: documentsWithUsers.length 
    });
  } catch (err) {
    console.error('Get ID verifications error');
    return next(err);
  }
}

// Get signed download URL for a user's ID document (by userId)
async function getIdDocumentByUserId(req, res, next) {
  try {
    const { userId } = req.params;
    const { prisma } = require('../services/prisma');
    const { getSupabaseAdmin, getBucketName } = require('../services/supabaseService');
    
    // Find latest document for this user
    const idDocument = await prisma.idDocument.findFirst({
      where: { userId },
      orderBy: { uploadedAt: 'desc' },
    });

    if (!idDocument) {
      return res.status(404).json({ message: 'ID document not found for this user' });
    }

    const supabase = getSupabaseAdmin();
    const bucketName = getBucketName();

    // Generate signed download URL
    const { data, error } = await supabase.storage
      .from(bucketName)
      .createSignedUrl(idDocument.storagePath, 3600);

    if (error) {
      return res.status(500).json({ message: 'Failed to generate download URL', error: error.message });
    }

    return res.json({
      downloadUrl: data.signedUrl,
      expiresIn: 3600,
      document: {
        id: idDocument.id,
        idType: idDocument.idType,
        idNumber: idDocument.idNumber,
        originalName: idDocument.originalName,
        uploadedAt: idDocument.uploadedAt,
        verifiedByAdmin: idDocument.verifiedByAdmin,
      }
    });
  } catch (err) {
    console.error('Get ID document error');
    return next(err);
  }
}

module.exports = {
  getAllOrders,
  getAllExecutives,
  getExecutiveOpenTasks,
  updateOrderStatus,
  addPhone,
  removePhone,
  addExecutive,
  updateExecutive,
  deleteExecutive,
  assignTask,
  getAdminSettings,
  toggleDailySummary,
  sendTestSummary,
  triggerDailySummaries,
  getDailySummaryPayloads,
  markDailySummaryPayloadsSent,
  syncSellDeviceSoldCounts,
  getPendingNegotiations,
  respondToNegotiation,
  approveFinalPrice,
  finalizeTradeInDeal,
  approveCancellationRequest,
  rejectCancellationRequest,
  sendDailySalesSummary,
  getIdVerifications,
  getIdDocumentByUserId,
};
