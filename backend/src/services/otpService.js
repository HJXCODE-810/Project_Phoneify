const Otp = require('../models/Otp');
const crypto = require('crypto');
const { sendEmail } = require('./emailService');
const { getOtpEmailHtml } = require('./emailTemplates');

const OTP_EXPIRY_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;

function hashOtp(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

async function createAndSendOtp(phoneNumber, email = null) {
  if (!email) {
    throw new Error('Phone OTP delivery is not configured. Please sign in with email.');
  }

  const code = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  // Delete existing OTPs for this identifier
  await Otp.deleteMany({ email });
  
  await Otp.create({ email, code: hashOtp(code), expiresAt });

  try {
    const htmlContent = getOtpEmailHtml(code, OTP_EXPIRY_MINUTES);
    await sendEmail(
      email,
      'Your Phoneify Login Code',
      `Your OTP code is: ${code}\n\nThis code will expire in ${OTP_EXPIRY_MINUTES} minutes.`,
      htmlContent
    );
  } catch (error) {
    await Otp.deleteMany({ email });
    console.error('Failed to send login OTP email.');
    throw error;
  }
  
  return { code, expiresAt };
}

async function verifyOtp(phoneNumber, email, code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return { valid: false, reason: 'Invalid OTP' };
  }

  const query = email ? { email } : { phoneNumber };
  const record = await Otp.findOne(query).sort({ createdAt: -1 });
  
  if (!record) {
    return { valid: false, reason: 'Invalid OTP' };
  }

  if (record.expiresAt.getTime() < Date.now()) {
    await Otp.deleteOne({ _id: record._id });
    return { valid: false, reason: 'OTP expired' };
  }

  const suppliedHash = Buffer.from(hashOtp(code), 'hex');
  const storedHash = Buffer.from(record.code, 'hex');
  const matches = storedHash.length === suppliedHash.length && crypto.timingSafeEqual(storedHash, suppliedHash);
  if (matches) {
    // Consume the exact record atomically so concurrent requests cannot reuse it.
    const consumed = await Otp.findOneAndDelete({
      _id: record._id, code: record.code,
      attempts: { $lt: OTP_MAX_ATTEMPTS }, expiresAt: { $gt: new Date() },
    });
    return consumed ? { valid: true } : { valid: false, reason: 'Invalid or expired OTP' };
  }
  const attemptRecord = await Otp.findOneAndUpdate(
    { _id: record._id, attempts: { $lt: OTP_MAX_ATTEMPTS }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!attemptRecord) {
    return { valid: false, reason: 'Too many invalid attempts. Request a new OTP.' };
  }

  if (attemptRecord.attempts >= OTP_MAX_ATTEMPTS) {
    await Otp.deleteOne({ _id: record._id, attempts: { $gte: OTP_MAX_ATTEMPTS } });
    return { valid: false, reason: 'Too many invalid attempts. Request a new OTP.' };
  }
  return { valid: false, reason: 'Invalid OTP' };
}

module.exports = {
  createAndSendOtp,
  verifyOtp,
};
