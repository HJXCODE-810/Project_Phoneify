const Order = require('../models/Order');
const { orderDeviceName } = require('../utils/orderDeviceName');
const User = require('../models/User');
const SellDevice = require('../models/SellDevice');
const { calculateSellQuote, fetchQuestions } = require('../services/sellPricingService');
const { ensureSellSeedData } = require('../services/sellSeedService');
const { buildCustomerSellCatalog } = require('../services/customerSellCatalog');
const { sendEmail } = require('../services/emailService');
const { getTradeInCustomerConfirmationHtml, getTradeInInvoiceHtml, getIdUploadReminderHtml } = require('../services/emailTemplates');
const { getAvailablePickupDates, formatDateInfo, validateDateSelection } = require('../utils/slotUtils');
const { getSettings, getAvailableDays, assignWaitingOrders } = require('../services/pickupSchedulingService');
const { isObjectId } = require('../utils/objectId');
const { CACHE_KEYS, getOrSet } = require('../services/cache');

function validSubmissionKey(value) {
  if (typeof value !== 'string' || value.length < 16 || value.length > 80) return false;
  for (const char of value) {
    if (!((char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') ||
      (char >= '0' && char <= '9') || char === '-')) return false;
  }
  return true;
}

async function getSellCatalog(req, res, next) {
  try {
    const result = await getOrSet(CACHE_KEYS.sellCatalog, 600, async () => {
      await ensureSellSeedData();
      const devices = await SellDevice.find({ isActive: true })
        .sort({ sortOrder: 1, model: 1 })
        .lean();
      return { devices: buildCustomerSellCatalog(devices) };
    });
    return res.json(result);
  } catch (error) {
    return next(error);
  }
}

async function getSellQuestions(req, res, next) {
  try {
    const result = await getOrSet(CACHE_KEYS.sellQuestions, 600, async () => ({ questions: await fetchQuestions() }));
    return res.json(result);
  } catch (error) {
    return next(error);
  }
}

async function getAvailableSlots(req, res, next) {
  try {
    const dates = await getAvailableDays();
    return res.json({ dates });
  } catch (error) {
    return next(error);
  }
}

async function getSellQuote(req, res, next) {
  try {
    const { deviceId, variantId, answers = {} } = req.body;
    if (!deviceId || !variantId) {
      return res.status(400).json({ message: 'deviceId and variantId are required' });
    }

    const quote = await calculateSellQuote({ deviceId, variantId, answers });
    return res.json({
      quote: {
        deviceId,
        variantId,
        model: quote.device.displayName || quote.device.model,
        storage: quote.variant.storageLabel,
        basePrice: quote.basePrice,
        calculatedPrice: quote.finalPrice,
        breakdown: quote.breakdown,
      },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message, issues: error.issues });
    }
    return next(error);
  }
}

async function submitSellRequest(req, res, next) {
  try {
    const {
      deviceId,
      variantId,
      answers = {},
      customerName,
      pickupAddress,
      contactEmail,
      payoutMethod,
      preferredSlot,
      pickupDate,
      accessories = [],
      notes,
      declaredImeiNumber,
      declaredImeiSkipped,
      expectedEstimate,
      submissionKey,
    } = req.body;

    if (!deviceId || !variantId) {
      return res.status(400).json({ message: 'deviceId and variantId are required' });
    }
    if (!customerName || !pickupAddress) {
      return res.status(400).json({ message: 'customerName and pickupAddress are required' });
    }
    const skipped = declaredImeiSkipped === true;
    const normalizedDeclaredImei = typeof declaredImeiNumber === 'string' && declaredImeiNumber.length <= 30 ? declaredImeiNumber.trim() : '';
    if ((declaredImeiSkipped !== undefined && typeof declaredImeiSkipped !== 'boolean')
      || (skipped && declaredImeiNumber !== undefined && declaredImeiNumber !== '')
      || (!skipped && !/^[0-9]{15}$/.test(normalizedDeclaredImei))) {
      return res.status(400).json({ message: 'Enter a valid 15-digit IMEI or explicitly choose executive verification.' });
    }
    
    if (!pickupDate || typeof pickupAddress !== 'string' || !pickupAddress.trim()) {
      return res.status(400).json({ message: 'A pickup date and address are required' });
    }
    // Validate pickup date
    if (pickupDate) {
      const validation = validateDateSelection(pickupDate, { leadHours: 0 });
      if (!validation.valid) {
        return res.status(400).json({ message: validation.error });
      }
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (submissionKey !== undefined && !validSubmissionKey(submissionKey)) {
      return res.status(400).json({ message: 'Invalid submission key.' });
    }
    if (submissionKey) {
      const existing = await Order.findOne({ customerId: user._id, 'tradeInDetails.submissionKey': { $eq: submissionKey } });
      if (existing) return res.status(200).json({ order: existing, quote: { basePrice: existing.tradeInDetails?.basePrice, calculatedPrice: existing.tradeInDetails?.calculatedPrice, breakdown: existing.tradeInDetails?.questionAnswers || [] } });
    }
    const quote = await calculateSellQuote({ deviceId, variantId, answers });
    if (!expectedEstimate || expectedEstimate.basePrice !== quote.basePrice || expectedEstimate.calculatedPrice !== quote.finalPrice) {
      return res.status(409).json({ message: 'Pricing changed while you were reviewing this request. Recalculate and review the estimate before submitting.' });
    }
    const settings = await getSettings();
    const currentDateValidation = validateDateSelection(pickupDate, { leadHours: settings.leadHours });
    if (!currentDateValidation.valid) return res.status(409).json({ message: currentDateValidation.error });
    const sanitizedEmail = (contactEmail || user.email || '').trim().toLowerCase() || undefined;
    const slotInfo = pickupDate ? formatDateInfo(pickupDate) : null;

    // Build pickup slot object if provided
    const pickupSlotObj = pickupDate 
      ? {
          date: new Date(`${pickupDate}T02:30:00.000Z`),
          selectedAt: new Date(),
        }
      : undefined;

    const order = await Order.create({
      customerId: user._id,
      isTradeIn: true,
      tradeInDetails: {
        workflow: 'sell-phone-v2',
        model: quote.device.displayName || quote.device.model,
        storage: quote.variant.storageLabel,
        deviceId,
        variantId,
        declaredImeiNumber: skipped ? undefined : normalizedDeclaredImei,
        declaredImeiSkipped: skipped,
        approxPrice: quote.basePrice,
        basePrice: quote.basePrice,
        calculatedPrice: quote.finalPrice,
        priceApproval: { beforeVisitPrice: quote.finalPrice, approvalStatus: 'pending' },
        customerName: customerName.trim(),
        pickupAddress: pickupAddress.trim(),
        contactEmail: sanitizedEmail,
        questionAnswers: quote.breakdown,
        conditionRuleSnapshot: quote.ruleSnapshot,
        accessories: Array.isArray(accessories)
          ? accessories.filter(Boolean).map((item) => item.toString().trim())
          : [],
        payoutMethod: payoutMethod?.trim(),
        preferredSlot: preferredSlot?.trim() || slotInfo?.dayName,
        notes: notes?.trim(),
        rawAnswers: quote.answers,
        pickupSlot: pickupSlotObj,
        submissionKey,
        schedule: { state: 'needs-admin-review', dateKey: pickupDate, exceptionReason: 'No on-duty executive with free capacity yet' },
      },
      status: 'pending',
      quoteStatus: 'accepted',
    });

    await assignWaitingOrders(pickupDate).catch(() => {});
    const scheduledOrder = await Order.findById(order._id);
    const assignment = scheduledOrder?.status === 'assigned' ? scheduledOrder : null;
    if (assignment) {
      order.executiveId = assignment.executiveId;
      order.status = 'assigned';
      order.tradeInDetails.schedule.state = 'assigned';
    }

    const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
    const adminHtmlContent = getTradeInInvoiceHtml(order); // Full details for admin
    const customerHtmlContent = getTradeInCustomerConfirmationHtml(order); // Simple for customer
    
    const lines = [
      `Customer: ${customerName}`,
      `Phone: ${quote.device.displayName || quote.device.model} (${quote.variant.storageLabel})`,
      `Approx price: ₹${quote.basePrice}`,
      `Estimated trade-in offer: ₹${quote.finalPrice}`,
      `Pickup: ${pickupAddress}`,
      `Payout: ${payoutMethod || 'Not specified'}`,
    ];

    // Add slot information to notification
    if (pickupSlotObj) {
      const dateInfo = slotInfo || formatDateInfo(pickupDate);
      lines.push(`\nRequested pickup day: ${dateInfo.dayName}`);
      lines.push(assignment ? 'Executive automatically assigned; arrival time to be confirmed.' : 'Awaiting admin scheduling review.');
    }

    if (quote.breakdown.length) {
      lines.push('\nDeductions:');
      quote.breakdown.forEach((item) => {
        lines.push(`- ${item.questionTitle}: ${item.label} (-₹${item.deduction})`);
      });
    }

    const notificationPromises = [];
    if (sanitizedEmail) {
      const dateMessage = pickupSlotObj 
        ? `\nPickup day: ${slotInfo?.dayName || pickupDate}. ${assignment ? 'An executive is assigned; arrival time will be confirmed.' : 'Our team will confirm availability.'}\n`
        : `\nNo pickup date selected yet. You can update the date from your dashboard.\n`;

      const emailText =
        `Hi ${customerName},\n\n` +
        `Thanks for trusting Phoneify!\n` +
        `We have received your sell request for ${quote.device.displayName || quote.device.model} (${quote.variant.storageLabel}).\n` +
        `Quoted price: ₹${quote.finalPrice}\n` +
        dateMessage +
        `Our executive will reach out shortly to confirm the pickup.\n` +
        `The final price will be confirmed after physical verification.\n\n` +
        `- Team Phoneify`;
      notificationPromises.push(
        sendEmail(sanitizedEmail, `Sell request received - ${orderDeviceName(order)}`, emailText, customerHtmlContent)
      );

      // Send ID upload reminder email
      const deviceName = orderDeviceName(order);
      const idReminderHtml = getIdUploadReminderHtml(customerName, deviceName);
      const supportContact = [process.env.SUPPORT_EMAIL, process.env.SUPPORT_PHONE].filter(Boolean).join(' or ');
      const idReminderText = 
        `Hi ${customerName},\n\n` +
        `Thank you for choosing Phoneify!\n\n` +
        `To process your sell order for ${deviceName}, please upload your Aadhar Card (or any government-issued ID) for verification.\n\n` +
        `Upload here: https://g-s-delhi.vercel.app/dashboard\n\n` +
        `This is a one-time verification for security purposes.\n\n` +
        `Need help? Contact ${supportContact || 'Phoneify support'}\n\n` +
        `- Team Phoneify`;
      
      notificationPromises.push(
        sendEmail(sanitizedEmail, `ID verification required - ${deviceName}`, idReminderText, idReminderHtml)
      );
    }

    if (adminEmail) {
      notificationPromises.push(
        sendEmail(
          adminEmail,
          `New sell request #${order._id.toString().slice(-8).toUpperCase()}`,
          lines.join('\n'),
          adminHtmlContent
        )
      );
    }


    await Promise.allSettled(notificationPromises);

    return res.status(201).json({
      order,
      quote: {
        basePrice: quote.basePrice,
        calculatedPrice: quote.finalPrice,
        breakdown: quote.breakdown,
      },
    });
  } catch (error) {
    const submissionKey = req.body?.submissionKey;
    const customerId = req.user?.id;
    if (error.code === 11000 && typeof customerId === 'string' && isObjectId(customerId) && typeof submissionKey === 'string' && validSubmissionKey(submissionKey)) {
      const existing = await Order.findOne({ customerId: { $eq: customerId }, 'tradeInDetails.submissionKey': { $eq: submissionKey } });
      if (existing) return res.status(200).json({ order: existing, quote: { basePrice: existing.tradeInDetails?.basePrice, calculatedPrice: existing.tradeInDetails?.calculatedPrice, breakdown: existing.tradeInDetails?.questionAnswers || [] } });
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message, issues: error.issues });
    }
    return next(error);
  }
}

module.exports = {
  getSellCatalog,
  getSellQuestions,
  getAvailableSlots,
  getSellQuote,
  submitSellRequest,
};
