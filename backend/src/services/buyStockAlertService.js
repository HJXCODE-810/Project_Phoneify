const crypto = require('node:crypto');
const Phone = require('../models/Phone');
const User = require('../models/User');
const BuyStockAlert = require('../models/BuyStockAlert');
const { getStorageKey } = require('./phoneStorage');
const { sendEmail } = require('./emailService');

function normalizeModel(value) {
  const input = String(value || '').slice(0, 200).toLowerCase();
  let normalized = '';
  let word = '';
  const appendWord = () => {
    if (word && word !== 'apple') normalized += word;
    word = '';
  };
  for (const character of input) {
    if ((character >= 'a' && character <= 'z') || (character >= '0' && character <= '9')) {
      word += character;
    } else {
      appendWord();
    }
  }
  appendWord();
  return normalized;
}

function cleanLabel(value, limit) {
  let label = '';
  for (const character of String(value || '').slice(0, limit)) {
    const code = character.charCodeAt(0);
    label += code < 32 || code === 127 ? ' ' : character;
  }
  return label.trim();
}

function escapeHtml(value) {
  const escaped = [];
  const replacements = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  };
  for (const character of String(value)) escaped.push(replacements[character] || character);
  return escaped.join('');
}

function variantKeyFor(model, storage) {
  const modelKey = normalizeModel(model);
  const storageKey = getStorageKey(storage);
  if (!modelKey || !storageKey) return null;
  return crypto.createHash('sha256').update(`${modelKey}\0${storageKey}`).digest('hex');
}

function isListed(phone) {
  return phone.isListed === true || (phone.isListed === undefined && phone.isAvailable === true);
}

async function getAdminEmails(UserModel) {
  const admins = await UserModel.find({ role: 'admin' });
  const emails = admins.map((admin) => admin.email).filter((email) => typeof email === 'string' && email.trim());
  if (process.env.ADMIN_NOTIFICATION_EMAIL) emails.push(process.env.ADMIN_NOTIFICATION_EMAIL);
  return [...new Set(emails.map((email) => email.trim().toLowerCase()))];
}

async function claimOutOfStockAlert(AlertModel, data) {
  const existing = await AlertModel.findOne({ variantKey: data.variantKey });
  if (!existing) {
    try {
      await AlertModel.create({ ...data, isActive: true, lastNotifiedAt: new Date() });
      return true;
    } catch (error) {
      if (error?.code !== 11000) throw error;
      const claimed = await AlertModel.findOneAndUpdate(
        { variantKey: data.variantKey, isActive: false },
        { $set: { ...data, isActive: true, lastNotifiedAt: new Date(), resolvedAt: undefined, notificationError: '' } },
        { returnDocument: 'after' }
      );
      return Boolean(claimed);
    }
  }
  if (existing.isActive) {
    if (!existing.notificationError) return false;
    const retry = await AlertModel.findOneAndUpdate(
      { variantKey: data.variantKey, isActive: true, notificationError: { $ne: '' } },
      { $set: { ...data, lastNotifiedAt: new Date(), notificationError: '' } },
      { returnDocument: 'after' }
    );
    return Boolean(retry);
  }
  const claimed = await AlertModel.findOneAndUpdate(
    { variantKey: data.variantKey, isActive: false },
    { $set: { ...data, isActive: true, lastNotifiedAt: new Date(), resolvedAt: undefined, notificationError: '' } },
    { returnDocument: 'after' }
  );
  return Boolean(claimed);
}

async function refreshBuyStockAlert({
  model,
  storage,
  PhoneModel = Phone,
  AlertModel = BuyStockAlert,
  UserModel = User,
  sendEmailFn = sendEmail,
}) {
  const variantKey = variantKeyFor(model, storage);
  if (!variantKey) return { alerted: false, reason: 'invalid-variant' };

  try {
    const phones = await PhoneModel.find({ inventoryRemoved: { $ne: true } })
      .select('model storage isListed isAvailable')
      .lean();
    const targetModel = normalizeModel(model);
    const targetStorage = getStorageKey(storage);
    const matchingPhones = phones.filter((phone) => (
      normalizeModel(phone.model) === targetModel && getStorageKey(phone.storage) === targetStorage
    ));
    const listedPhones = matchingPhones.filter(isListed);
    const availableUnits = listedPhones.filter((phone) => phone.isAvailable === true).length;
    const alertData = { variantKey, model: cleanLabel(model, 200), storage: cleanLabel(storage, 32), availableUnits };

    if (availableUnits > 0 || listedPhones.length === 0) {
      await AlertModel.updateOne(
        { variantKey, isActive: true },
        { $set: { isActive: false, availableUnits, resolvedAt: new Date(), notificationError: '' } }
      );
      return { alerted: false, availableUnits };
    }

    const recipients = await getAdminEmails(UserModel);
    if (!recipients.length) {
      await AlertModel.updateOne(
        { variantKey },
        { $set: { ...alertData, isActive: true, notificationError: 'No admin email recipient is configured' }, $setOnInsert: { lastNotifiedAt: new Date() } },
        { upsert: true }
      );
      return { alerted: false, availableUnits, reason: 'no-admin-email' };
    }

    const shouldNotify = await claimOutOfStockAlert(AlertModel, alertData);
    if (!shouldNotify) return { alerted: false, availableUnits };

    const subject = `Buy inventory sold out: ${alertData.model} ${alertData.storage}`;
    const message =
      `The Buy listing for ${alertData.model} (${alertData.storage}) has no available units.\n\n` +
      `Open Admin → Buy Inventory Management to add new units or hide the listing if it will not be restocked.\n\n` +
      `This alert will be sent again if the variant is restocked and later sells out.`;
    const html = `<p>The Buy listing for <strong>${escapeHtml(alertData.model)} (${escapeHtml(alertData.storage)})</strong> has no available units.</p>` +
      '<p>Open Admin &rarr; Buy Inventory Management to add new units or hide the listing if it will not be restocked.</p>' +
      '<p>This alert will be sent again if the variant is restocked and later sells out.</p>';
    const results = await Promise.allSettled(recipients.map((email) => sendEmailFn(email, subject, message, html)));
    const failed = results.some((result) => result.status === 'rejected');
    if (failed) {
      await AlertModel.updateOne(
        { variantKey },
        { $set: { notificationError: 'One or more admin notifications could not be sent' } }
      );
    }
    return { alerted: true, availableUnits, failed };
  } catch (error) {
    console.error('Failed to refresh Buy inventory stock alert');
    return { alerted: false, reason: 'refresh-failed' };
  }
}

module.exports = { refreshBuyStockAlert, variantKeyFor };
