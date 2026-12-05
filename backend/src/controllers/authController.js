const { createAndSendOtp, verifyOtp } = require('../services/otpService');
const { generateAccessToken } = require('../services/tokenService');
const User = require('../models/User');

const ALLOWED_ROLES = ['customer', 'admin', 'executive'];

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
    console.error('signup error', err);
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

    const cleanPhoneNumber = phoneNumber && typeof phoneNumber === 'string' ? phoneNumber.trim() : null;
    const cleanEmail = email && typeof email === 'string' ? email.trim().toLowerCase() : null;
    
    if (!cleanEmail) {
      return res.status(501).json({ message: 'Phone OTP delivery is not configured. Please sign in with email.' });
    }
    
    // Check if user exists
    let user;
    if (cleanEmail) {
      user = await User.findOne({ email: cleanEmail });
    }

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

async function verifyOtpAndLogin(req, res) {
  try {
    const { phoneNumber, email, otp, role } = req.body;
    const code = otp;
    
    if ((!phoneNumber && !email) || !code) {
      return res.status(400).json({ message: 'phoneNumber/email and otp are required' });
    }

    const cleanPhoneNumber = phoneNumber && typeof phoneNumber === 'string' ? phoneNumber.trim() : null;
    const cleanEmail = email && typeof email === 'string' ? email.trim().toLowerCase() : null;
    const cleanCode = typeof code === 'string' ? code.trim() : String(code).trim();
    
    if (!cleanEmail) {
      return res.status(501).json({ message: 'Phone OTP delivery is not configured. Please sign in with email.' });
    }

    const validation = await verifyOtp(
      cleanPhoneNumber,
      cleanEmail,
      cleanCode
    );
    
    if (!validation.valid) {
      return res.status(400).json({ message: validation.reason });
    }

    // Find user by phone or email
    let user;
    if (cleanEmail) {
      user = await User.findOne({ email: cleanEmail });
    }

    if (!user) {
      const resolvedRole = role === 'customer' ? 'customer' : 'customer';
      const userData = cleanPhoneNumber 
        ? { phoneNumber: cleanPhoneNumber, role: resolvedRole }
        : { email: cleanEmail, role: resolvedRole };
      user = await User.create(userData);
    }

    if (role && ALLOWED_ROLES.includes(role) && role !== user.role) {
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
  verifyOtp: verifyOtpAndLogin,
};
