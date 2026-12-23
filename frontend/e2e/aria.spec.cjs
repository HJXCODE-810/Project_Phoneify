const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer, phone } = require('./demo-api.cjs');

test('ending a connecting call cancels the pending wake-up request', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  }, customer);
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/aria/session', async (route) => {
    await pending;
    await route.fulfill({ status: 503, json: { message: 'Voice unavailable' } }).catch(() => {});
  });
  await page.goto('/aria');
  const request = page.waitForRequest('**/api/aria/session');
  await page.getByLabel('Extension').fill('1800');
  await page.getByRole('button', { name: 'Call 1800' }).click();
  await request;
  await expect(page.getByText('Connecting to ARIA.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'End call' }).click();
  release();
  await expect(page.getByRole('button', { name: 'Call 1800' })).toBeEnabled();
  await expect(page.getByText('Voice unavailable')).toHaveCount(0);
});

test('ARIA keeps order lookup available when voice is limited', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  }, customer);
  await page.route('**/api/aria/session', (route) =>
    route.fulfill({ status: 429, json: { message: 'Voice limit reached' } }));
  await page.route('**/api/aria/query', (route) => {
    const order = { orderId: 'a'.repeat(24), type: 'trade-in', status: 'completed' };
    const { action } = route.request().postDataJSON();
    const valuation = { initial: 10000, inspected: 8000, changes: [], explanation: 'Saved rules' };
    return route.fulfill({ json: action === 'list_orders' ? { orders: [order] } : { order, valuation } });
  });
  await page.goto('/aria');
  const call = page.getByRole('button', { name: 'Call 1800' });
  await page.getByLabel('Extension').fill('1801');
  await expect(call).toBeDisabled();
  await page.getByLabel('Extension').fill('1800');
  await call.click();
  await expect(page.getByText('Voice limit reached')).toBeVisible();
  await expect(call).toBeEnabled();
  await page.getByText('List recent orders').click();
  await page.getByRole('button', { name: 'Valuation' }).click();
  await expect(page.getByText('Inspection value ₹8,000')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('ordinary restock clears a selected trade-in', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, { ...customer, role: 'admin' });
  const lifecycle = {
    id: 'a'.repeat(24), model: phone.model, storage: phone.storage, status: 'completed',
    timeline: [], operations: [{ stage: 'qc-passed', label: 'QC passed' }],
  };
  const product = { key: 'demo', model: phone.model, units: [phone], variants: [{ storageLabel: phone.storage }] };
  await page.route('**/api/admin/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/phone-lifecycles')) return route.fulfill({ json: { lifecycles: [lifecycle] } });
    if (path.endsWith('/phones')) return route.fulfill({ json: { products: [product] } });
    return route.fulfill({ json: { orders: [], executives: [], devices: [] } });
  });
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Phone Lifecycle' }).click();
  await page.getByRole('button', { name: 'Add linked resale unit' }).click();
  await expect(page.getByText('Remove link')).toBeVisible();
  await page.getByRole('button', { name: 'Add units', exact: true }).click();
  await expect(page.getByText('Remove link')).toHaveCount(0);
  await expect(page.getByLabel('Units to add')).toBeEnabled();
});
