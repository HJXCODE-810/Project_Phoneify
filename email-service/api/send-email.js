const nodemailer = require('nodemailer');

// Verify the shared service secret configured in Vercel and the backend.
function verifyRequest(req) {
  const emailServiceSecret = process.env.EMAIL_SERVICE_SECRET;
  const providedSecret = req.headers['x-api-secret'];

  if (!providedSecret || !emailServiceSecret) return false;
  if (providedSecret === emailServiceSecret) return true;

  console.warn('⚠️ Invalid email service secret provided');
  return false;
}

// Create transporter
function createTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  
  return nodemailer.createTransport({
    host: SMTP_HOST || 'smtp.gmail.com',
    port: Number(SMTP_PORT) || 587,
    secure: Number(SMTP_PORT) === 465,
    requireTLS: Number(SMTP_PORT) !== 465,
    disableFileAccess: true,
    disableUrlAccess: true,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
    tls: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true
    }
  });
}

module.exports = async (req, res) => {
  // Set CORS headers
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, X-Api-Secret'
  );

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Verify API secret
  if (!verifyRequest(req)) {
    return res.status(401).json({ error: 'Unauthorized - Invalid API secret' });
  }

  try {
    const { to, subject, text, html } = req.body;

    // Validate input
    if (!to || !subject || !html) {
      return res.status(400).json({ 
        error: 'Missing required fields: to, subject, html' 
      });
    }

    const from = process.env.EMAIL_FROM;

    console.log('📧 Sending email');

    // Create transporter and send
    const transporter = createTransporter();
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html
    });

    console.log(`✅ Email sent successfully: ${info.messageId}`);

    return res.status(200).json({
      success: true,
      messageId: info.messageId,
      service: 'nodemailer-vercel'
    });

  } catch (error) {
    console.error('❌ Email send failed');
    return res.status(500).json({
      success: false,
      error: 'Email delivery failed'
    });
  }
};
