const { createAndSendOtp, verifyOtp } = require('../services/otpService');
const { generateAccessToken } = require('../services/tokenService');
const User = require('../models/User');
const { isEmail } = require('validator');

const ALLOWED_ROLES = ['customer', 'admin', 'executive'];

function loginEmail(value) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const email = value.trim().toLowerCase();
  return isEmail(email) ? email : null;
}

async function signup(req, res) {
  try {
    const { name, phoneNumber, email } = req.body;
    // Note: signup `address` is intentionally ignored and not saved.
    if (!name || !phoneNumber || !email) {
      return res.status(400).json({ message: 'name, phoneNumber, email are required' });
    }

    const cleanPhone = phoneNumber.trim();
    const cleanEmail = email.trim().toLowerCase();

    // Check if user already exists by phone or email
    const existingPhone = await User.findOne({ phoneNumber: cleanPhone });
    if (existingPhone) {
      return res.status(409).json({ message: 'User with this phone number already exists' });
    }

    const existingEmail = await User.findOne({ email: cleanEmail });
    if (existingEmail) {
      return res.status(409).json({ message: 'User with this email already exists' });
    }

    const user = await User.create({
      name: name.trim(),
      phoneNumber: cleanPhone,
      email: cleanEmail,
      // address intentionally not saved per requirement
      role: 'customer',
    });

    console.log('User created successfully:', user._id);

    return res.status(201).json({
      message: 'Signup successful',
      user: {
        id: user._id,
        name: user.name,
        phoneNumber: user.phoneNumber,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Signup failed');
    if (err.code === 11000) {
      return res.status(409).json({ message: 'User with this phone number or email already exists' });
    }
    return res.status(500).json({ message: 'Failed to signup' });
  }
}

async function sendOtp(req, res) {
  try {
    const { phoneNumber, email } = req.body;
    
    if (!phoneNumber && !email) {
      return res.status(400).json({ message: 'phoneNumber or email is required' });
    }

    const cleanEmail = loginEmail(email);
    
    if (!cleanEmail) {
      return email ? res.status(400).json({ message: 'A valid email is required' })
        : res.status(501).json({ message: 'Phone OTP delivery is not configured. Please sign in with email.' });
    }
    
    // Check if user exists
    const user = await User.findOne({ email: cleanEmail });

    if (!user) {
      return res.status(404).json({ 
        message: 'User not found. Please sign up first.',
        requireSignup: true 
      });
    }

    await createAndSendOtp(null, cleanEmail);
    return res.json({ message: 'OTP sent successfully' });
  } catch (err) {
    console.error('Failed to send login OTP.');
    return res.status(500).json({ message: 'Failed to send OTP' });
  }
}

function validateLoginInput(req, res, next) {
  const { email, otp, role } = req.body || {};
  const cleanEmail = loginEmail(email);
  const cleanCode = typeof otp === 'string' && otp.length <= 12 ? otp.trim() : '';
  if (!cleanEmail || cleanCode.length !== 6
    || !Array.from(cleanCode).every((char) => char >= '0' && char <= '9')
    || (role !== undefined && !ALLOWED_ROLES.includes(role))) {
    return res.status(400).json({ message: 'Invalid login request' });
  }
  req.loginInput = { email: cleanEmail, code: cleanCode, role };
  return next();
}

async function verifyOtpAndLogin(req, res) {
  try {
    const { email: cleanEmail, code: cleanCode, role } = req.loginInput;

    const validation = await verifyOtp(
      null,
      cleanEmail,
      cleanCode
    );
    
    if (!validation.valid) {
      return res.status(400).json({ message: validation.reason });
    }

    // Login only the account associated with the verified email.
    const user = await User.findOne({ email: cleanEmail });
    if (!user) return res.status(404).json({ message: 'Account not found' });
    if (user.isActive === false) return res.status(403).json({ message: 'Account is inactive' });

    if (role !== undefined && role !== user.role) {
      return res.status(403).json({ message: 'Role mismatch for this user' });
    }

    const token = generateAccessToken({
      userId: user._id,
      role: user.role,
      phoneNumber: user.phoneNumber,
      email: user.email,
    });

    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        phoneNumber: user.phoneNumber,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Failed to verify login OTP.');
    return res.status(500).json({ message: 'Failed to verify OTP' });
  }
}

module.exports = {
  signup,
  sendOtp,
  validateLoginInput,
  verifyOtp: verifyOtpAndLogin,
};
