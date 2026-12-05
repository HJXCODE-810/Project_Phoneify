const Otp = require('../models/Otp');
const crypto = require('crypto');
const { sendEmail } = require('./emailService');
const { getOtpEmailHtml } = require('./emailTemplates');

const OTP_EXPIRY_MINUTES = 5;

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
  
  await Otp.create({ email, code, expiresAt });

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
  // Find OTP record by either phone or email
  const query = email ? { email, code } : { phoneNumber, code };
  const record = await Otp.findOne(query);
  
  if (!record) {
    return { valid: false, reason: 'Invalid OTP' };
  }

  if (record.expiresAt.getTime() < Date.now()) {
    if (email) {
      await Otp.deleteMany({ email });
    } else {
      await Otp.deleteMany({ phoneNumber });
    }
    return { valid: false, reason: 'OTP expired' };
  }

  // Delete OTP after successful verification
  if (email) {
    await Otp.deleteMany({ email });
  } else {
    await Otp.deleteMany({ phoneNumber });
  }
  
  return { valid: true };
}

module.exports = {
  createAndSendOtp,
  verifyOtp,
};
