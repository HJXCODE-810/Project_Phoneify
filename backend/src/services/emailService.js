const nodemailer = require('nodemailer');
const { setTimeout: wait } = require('timers/promises');

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    console.warn('⚠️  SMTP configuration missing');
    return null;
  }

  console.log('📧 Initializing SMTP transporter');
  
  cachedTransporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    requireTLS: Number(SMTP_PORT) !== 465,
    disableFileAccess: true,
    disableUrlAccess: true,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS.trim(),
    },
    tls: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true
    }
  });

  return cachedTransporter;
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 5000, attempts = 2) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...opts, signal: controller.signal });
      clearTimeout(id);
      return response;
    } catch (err) {
      clearTimeout(id);
      if (attempt < attempts) {
        const backoff = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
        await wait(backoff);
        continue;
      }
      throw err;
    }
  }
}

function plainTextHtml(text) {
  let escaped = '';
  for (const char of text) {
    if (char === '&') escaped += '&amp;';
    else if (char === '<') escaped += '&lt;';
    else if (char === '>') escaped += '&gt;';
    else if (char === '"') escaped += '&quot;';
    else if (char === "'") escaped += '&#39;';
    else escaped += char;
  }
  return `<pre style="font:inherit;white-space:pre-wrap">${escaped}</pre>`;
}

async function sendEmail(to, subject, text, html) {
  if (!to || !subject) throw new Error('Email recipient and subject are required');
  if (!html && typeof text === 'string' && text.trim()) html = plainTextHtml(text);
  if (!html) throw new Error('Email HTML or text content is required');

  const emailServiceUrl = process.env.EMAIL_SERVICE_URL;
  const emailServiceSecret = process.env.EMAIL_SERVICE_SECRET;
  const serviceTimeout = Number(process.env.EMAIL_SERVICE_TIMEOUT_MS) || 5000;
  const serviceAttempts = Number(process.env.EMAIL_SERVICE_RETRIES) || 2;

  // PRIMARY: Try Vercel Email Service (with timeout and retries)
  if (emailServiceUrl) {
    try {
      console.log('📧 [PRIMARY] Sending via Vercel email service');
      const response = await fetchWithTimeout(emailServiceUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Secret': emailServiceSecret
        },
        body: JSON.stringify({ to, subject, text: text || subject, html })
      }, serviceTimeout, serviceAttempts);

      const result = await response.json().catch(() => ({ raw: 'invalid-json' }));

      if (response.ok && result.success) {
        console.log(`✅ Email sent successfully via Vercel: ${result.messageId}`);
        return result;
      } else {
        console.error('❌ Vercel email service failed:', response.status);
      }
    } catch (error) {
      console.error('❌ Vercel email service request failed');
    }
  }

  // FALLBACK: Try SMTP (verify transporter then send)
  const transporter = getTransporter();
  if (transporter) {
    try {
      // Verify transporter connectivity quickly (with retry guard)
      try {
        await transporter.verify();
      } catch (vErr) {
        console.warn('⚠️  SMTP transporter verification failed');
      }

      console.log('📧 [FALLBACK] Sending via SMTP');
      const from = process.env.EMAIL_FROM;
      const info = await transporter.sendMail({ from, to, subject, text, html });
      console.log(`✅ Email sent successfully via SMTP: ${info.messageId}`);
      return { messageId: info.messageId, service: 'smtp' };
    } catch (error) {
      console.error('❌ SMTP email delivery failed');
    }
  }

  console.error('❌ All email services failed. Email not sent.');
  throw new Error('Failed to send email - all services unavailable');
}

module.exports = { sendEmail };
