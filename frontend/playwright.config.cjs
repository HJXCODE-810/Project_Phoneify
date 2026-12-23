const { defineConfig, devices } = require('@playwright/test');
const path = require('node:path');

const artifacts = process.env.PHONEIFY_E2E_ARTIFACTS || path.join(__dirname, 'coverage', 'playwright');
const port = Number(process.env.PHONEIFY_E2E_PORT || 4175);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid E2E port');
const origin = `http://127.0.0.1:${port}`;
module.exports = defineConfig({
  testDir: './e2e',
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: path.join(artifacts, 'results'),
  reporter: [['list'], ['html', { outputFolder: path.join(artifacts, 'report'), open: 'never' }]],
  use: {
    baseURL: origin,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PHONEIFY_E2E_CHANNEL ? { channel: process.env.PHONEIFY_E2E_CHANNEL } : {},
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 5'] } },
  ],
  webServer: {
    command: `node node_modules/vite/bin/vite.js --config vite.e2e.config.mjs --mode e2e --host 127.0.0.1 --port ${port} --strictPort`,
    url: origin,
    reuseExistingServer: false,
    timeout: 30000,
    env: { VITE_API_BASE: origin, VITE_API_URL: origin, VITE_API_LOCAL_URL: origin, VITE_SUPPORT_EMAIL: '', VITE_SUPPORT_PHONE: '' },
  },
});
