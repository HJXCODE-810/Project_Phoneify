const { defineConfig, devices } = require('@playwright/test');
const path = require('node:path');

const artifacts = process.env.PHONEIFY_E2E_ARTIFACTS || path.join(__dirname, 'coverage', 'playwright');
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
    baseURL: 'http://127.0.0.1:4175',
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
    command: 'node node_modules/vite/bin/vite.js --config vite.e2e.config.mjs --mode e2e --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175',
    reuseExistingServer: false,
    timeout: 30000,
    env: { VITE_API_BASE: 'http://127.0.0.1:4175', VITE_API_URL: 'http://127.0.0.1:4175', VITE_API_LOCAL_URL: 'http://127.0.0.1:4175', VITE_SUPPORT_EMAIL: '', VITE_SUPPORT_PHONE: '' },
  },
});
