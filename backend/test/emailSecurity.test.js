const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const nodemailer = require('nodemailer');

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
