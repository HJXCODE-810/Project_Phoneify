const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const nodemailer = require('nodemailer');
const { sendEmail } = require('../src/services/emailService');

test('text-only notifications send escaped HTML and invalid messages reject', async () => {
  const previousUrl = process.env.EMAIL_SERVICE_URL;
  const previousSecret = process.env.EMAIL_SERVICE_SECRET;
  const previousFetch = global.fetch;
  const previousLog = console.log;
  const requests = [];
  process.env.EMAIL_SERVICE_URL = 'https://synthetic.example.test/api/send-email';
  process.env.EMAIL_SERVICE_SECRET = 'synthetic-test-secret';
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ success: true, messageId: 'synthetic' }) };
  };
  console.log = () => {};
  try {
    const result = await sendEmail('recipient@example.test', 'Update', 'Hello <script> & "friend"\nNext');
    assert.deepEqual(result, { success: true, messageId: 'synthetic' });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].text, 'Hello <script> & "friend"\nNext');
    assert.match(requests[0].html, /Hello &lt;script&gt; &amp; &quot;friend&quot;\nNext/);
    assert.equal(requests[0].html.includes('<script>'), false);

    await sendEmail('recipient@example.test', 'Rich update', 'Plain version', '<p>Existing template</p>');
    assert.equal(requests[1].html, '<p>Existing template</p>');
    await assert.rejects(sendEmail('', 'Update', 'Body'), /recipient and subject/);
    await assert.rejects(sendEmail('recipient@example.test', 'Update', ''), /HTML or text/);
    assert.equal(requests.length, 2);
  } finally {
    global.fetch = previousFetch;
    console.log = previousLog;
    if (previousUrl === undefined) delete process.env.EMAIL_SERVICE_URL;
    else process.env.EMAIL_SERVICE_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.EMAIL_SERVICE_SECRET;
    else process.env.EMAIL_SERVICE_SECRET = previousSecret;
  }
});

test('both mail transports enforce TLS and send through the patched mail API', async () => {
  for (const [file, factory] of [
    ['../src/services/emailService.js', 'getTransporter'],
    ['../../email-service/api/send-email.js', 'createTransporter'],
  ]) {
    for (const port of [587, 465]) {
      let options;
      const module = { exports: {} };
      vm.runInNewContext(`${fs.readFileSync(path.resolve(__dirname, file), 'utf8')}\nmodule.exports.factory = ${factory};`, {
        module,
        process: { env: { SMTP_HOST: 'smtp.example.test', SMTP_PORT: String(port), SMTP_USER: 'test', SMTP_PASS: 'test' } },
        console: { log() {}, warn() {}, error() {} },
        require(name) {
          if (name === 'nodemailer') return { createTransport(config) {
            options = config;
            return nodemailer.createTransport({ streamTransport: true, buffer: true });
          } };
          return require(name);
        },
      });
      const transport = module.exports.factory();
      assert.equal(options.secure, port === 465);
      assert.equal(options.requireTLS, port !== 465);
      assert.equal(options.tls.rejectUnauthorized, true);
      assert.equal(options.tls.minVersion, 'TLSv1.2');
      assert.equal(options.disableFileAccess, true);
      assert.equal(options.disableUrlAccess, true);
      const result = await transport.sendMail({ from: 'sender@example.test', to: 'receiver@example.test', subject: 'Smoke check', text: 'Test message' });
      assert.ok(result.message.includes(Buffer.from('Test message')));
    }
  }
});
