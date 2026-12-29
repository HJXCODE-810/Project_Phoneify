const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { readLimiter, writeLimiter } = require('../middlewares/rateLimits');
const { serveIdDocument, markIdDocumentVerified } = require('../controllers/orderController');
const { 
  getAllOrders,
  getAllExecutives,
  getExecutiveOpenTasks,
  getIdVerifications,
  getIdDocumentByUserId,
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
} = require('../controllers/adminController');
const {
  getSellPricingSnapshot,
  updateSellVariant,
  updateSellQuestionOption,
  getAllSellDevices,
  addSellDevice,
  updateSellDevice,
  deleteSellDevice,
  addSellVariant,
  deleteSellVariant,
  uploadDeviceImage,
} = require('../controllers/sellAdminController');
const {
  listPhones,
  addPhone: addBuyPhone,
  setVariantPrice,
  setVariantListing,
  updatePhone,
  uploadPhoneImage,
  deletePhone,
} = require('../controllers/phoneAdminController');

// Public endpoint for external cron services (uses BACKEND_CRON_SECRET, no auth middleware)
// This endpoint is rate-limit exempt and does NOT require authentication
router.post('/trigger-daily-summary', triggerDailySummaries);

// Job status lookup (public to cron callers with BACKEND_CRON_SECRET)
router.get('/job-status/:jobId', async (req, res) => {
  try {
    const backendCronSecret = req.headers['backend_cron_secret'] || req.headers['x-cron-secret'] || req.headers['x-cron-secret-header'];
    const valid = [process.env.BACKEND_CRON_SECRET].filter(Boolean);
    if (!backendCronSecret || !valid.includes(backendCronSecret)) {
      return res.status(401).json({ message: 'Unauthorized - Invalid BACKEND_CRON_SECRET' });
    }
    const Job = require('../models/Job');
    const job = await Job.findOne({ jobId: req.params.jobId }).lean();
    if (!job) return res.status(404).json({ message: 'Job not found' });
    return res.status(200).json({ success: true, job });
  } catch (err) {
    console.error('Error fetching job status');
    return res.status(500).json({ success: false, message: 'Failed to fetch job status' });
  }
});

// Public endpoints used by Vercel cron flow (Render computes payloads; Vercel sends emails)
router.post('/daily-summary-payloads', getDailySummaryPayloads);
router.post('/daily-summary-mark-sent', markDailySummaryPayloadsSent);

// Cron handlers above verify BACKEND_CRON_SECRET. Normal admin routes require an admin session.
router.use(authenticate, authorize('admin'), readLimiter, writeLimiter);

router.post('/aria-evaluation', async (req, res) => {
  const { evaluateAria } = require('../services/ariaEvaluationService');
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json(await evaluateAria());
  } catch {
    return res.status(503).json({ message: 'Evaluation could not complete' });
  }
});

const { listPhoneLifecycles, recordPhoneLifecycle } = require('../controllers/phoneLifecycleController');
router.get('/phone-lifecycles', listPhoneLifecycles);
router.post('/phone-lifecycles/:orderId/events', recordPhoneLifecycle);

router.get('/orders', getAllOrders);
router.get('/executives', getAllExecutives);
router.get('/executives/:executiveId/open-tasks', getExecutiveOpenTasks);
router.get('/debug/id-verifications', getIdVerifications);
router.patch('/orders/status', updateOrderStatus);
router.post('/add-phone', addPhone);
router.delete('/remove-phone', removePhone);
router.get('/phones', listPhones);
router.post('/phones', addBuyPhone);
router.patch('/phones/variant-price', setVariantPrice);
router.patch('/phones/variant-listing', setVariantListing);
router.patch('/phones/:phoneId', updatePhone);
router.post('/phones/:phoneId/upload-image', uploadPhoneImage);
router.delete('/phones/:phoneId', deletePhone);
router.post('/add-executive', addExecutive);
router.patch('/update-executive', updateExecutive);
router.delete('/delete-executive', deleteExecutive);
router.post('/assign-task', assignTask);
const scheduleAdmin = require('../controllers/pickupScheduleAdminController');
router.get('/pickup-schedule', scheduleAdmin.getScheduleBoard);
router.get('/pickup-schedule/assignment-dates', scheduleAdmin.getAssignmentDates);
router.patch('/pickup-schedule/settings', scheduleAdmin.updateScheduleSettings);
router.post('/pickup-schedule/duty', scheduleAdmin.setExecutiveDuty);
router.post('/pickup-schedule/priority', scheduleAdmin.updateOrderPriority);
router.post('/pickup-schedule/retry', scheduleAdmin.retryWaitingOrders);
router.post('/pickup-schedule/move-waiting', scheduleAdmin.moveWaitingOrder);

// Sell phone pricing management
router.get('/sell/pricing', getSellPricingSnapshot);
router.patch('/sell/devices/:deviceId/variants/:variantId', updateSellVariant);
router.patch('/sell/questions/:questionId/options/:optionKey', updateSellQuestionOption);

// Sell device CRUD management
router.get('/sell/devices', getAllSellDevices);
router.post('/sell/devices', addSellDevice);
router.patch('/sell/devices/:deviceId', updateSellDevice);
router.delete('/sell/devices/:deviceId', deleteSellDevice);
router.post('/sell/devices/:deviceId/variants', addSellVariant);
router.delete('/sell/devices/:deviceId/variants/:variantId', deleteSellVariant);
router.post('/sell/devices/:deviceId/upload-image', uploadDeviceImage);
router.post('/sell/devices/upload-image', uploadDeviceImage); // For new devices without ID yet
router.post('/sell/sync-sold-counts', syncSellDeviceSoldCounts);

// Email notification settings
router.get('/settings', getAdminSettings);
router.post('/email-notifications/toggle', toggleDailySummary);
router.post('/email-notifications/test', sendTestSummary);
router.post('/email-notifications/daily-sales-summary', sendDailySalesSummary);

// Negotiation management
router.get('/negotiations/pending', getPendingNegotiations);
router.post('/negotiations/respond', respondToNegotiation);

// Inspection offer and final trade-in approval
router.post('/approve-final-price', approveFinalPrice);
router.post('/finalize-trade-in', finalizeTradeInDeal);

// Cancellation request management
router.post('/cancellation/:orderId/approve', approveCancellationRequest);
router.post('/cancellation/:orderId/reject', rejectCancellationRequest);

// ID document management (admin only)
router.get('/id-documents', getIdVerifications); // List all ID documents
router.get('/id-documents/user/:userId', getIdDocumentByUserId); // Get signed download URL by userId
router.get('/id-documents/:documentId', serveIdDocument); // Get signed download URL for specific document
router.patch('/id-documents/:documentId/verify', markIdDocumentVerified);

module.exports = router;
