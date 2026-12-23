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

test('ARIA identifies different purchases and binds results to the selected order', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  const orders = [
    { orderId: 'a'.repeat(24), type: 'purchase', model: 'iPhone 13', storage: '128 GB', status: 'pending', createdAt: '2026-12-21T12:00:00Z' },
    { orderId: 'b'.repeat(24), type: 'purchase', model: 'iPhone 15', storage: '256 GB', status: 'delivered', createdAt: '2026-12-20T12:00:00Z' },
    { orderId: 'c'.repeat(24), type: 'trade-in', model: 'iPhone 11', storage: '64 GB', status: 'completed', createdAt: '2026-12-19T12:00:00Z' },
    { orderId: 'd'.repeat(24), type: 'purchase', status: 'cancelled', model: null, storage: null },
  ];
  let wrongOrder = false;
  await page.route('**/api/aria/query', route => {
    const { action, orderId } = route.request().postDataJSON();
    if (action === 'list_orders') return route.fulfill({ json: { orders } });
    const order = wrongOrder ? orders[0] : orders.find(o => o.orderId === orderId);
    const valuation = { initial: 10000, inspected: 8000, changes: [], explanation: 'Saved rules' };
    return route.fulfill({ json: action === 'explain_valuation' ? { order, valuation } : { order } });
  });
  await page.goto('/aria');
  await page.getByRole('button', { name: 'List recent orders' }).click();
  const first = page.getByRole('article', { name: 'Order 1' });
  const second = page.getByRole('article', { name: 'Order 2' });
  const trade = page.getByRole('article', { name: 'Order 3' });
  const legacy = page.getByRole('article', { name: 'Order 4' });
  await expect(first).toContainText('iPhone 13');
  await expect(first).toContainText('128 GB');
  await expect(first).toContainText('21 Dec 2026');
  await expect(second).toContainText('iPhone 15');
  await expect(second).toContainText('256 GB');
  await expect(legacy).toContainText('Model not recorded');
  await expect(legacy).toContainText('Storage not recorded');
  await expect(first.getByRole('button', { name: 'Valuation' })).toHaveCount(0);
  await first.getByRole('button', { name: 'Status' }).click();
  await expect(first.getByText('Current status · Order 1')).toBeVisible();
  await trade.getByRole('button', { name: 'Valuation' }).click();
  await expect(trade.getByText('Valuation · Order 3')).toBeVisible();
  await expect(trade.getByText('Saved rules')).toBeVisible();
  await expect(first.getByText('Current status · Order 1')).toHaveCount(0);
  await second.getByRole('button', { name: 'Status' }).click();
  await expect(second.getByText('Current status · Order 2')).toBeVisible();
  await expect(trade.getByText('Saved rules')).toHaveCount(0);
  wrongOrder = true;
  await second.getByRole('button', { name: 'Status' }).click();
  await expect(page.getByRole('alert')).toContainText('could not be matched');
  await expect(second.getByText('Current status · Order 2')).toHaveCount(0);
  await expect(page.getByText(orders[0].orderId)).toHaveCount(0);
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

test('admin ARIA evaluation shows readable success and failure results', async ({ context, page }, testInfo) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify({ ...user, role: 'admin' }));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  let passed = true;
  await page.route('**/api/admin/**', (route) => {
    if (new URL(route.request().url()).pathname.endsWith('/aria-evaluation')) {
      return route.fulfill({ json: {
        passed: passed ? 2 : 1, total: 2,
        results: [{ name: 'Empty order list', passed: true }, { name: 'Own orders only', passed }],
      } });
    }
    return route.fulfill({ json: { orders: [], executives: [], devices: [] } });
  });
  await page.goto('/admin');
  await page.getByRole('button', { name: 'ARIA Evaluation' }).click();
  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'ARIA tool evaluation' }) });
  await panel.getByRole('button', { name: 'Run evaluation' }).click();
  const status = panel.getByRole('status');
  await expect(status).toHaveText('2 of 2 checks passed.');
  await expect(status).toHaveCSS('color', 'rgb(6, 78, 59)');
  await panel.getByText('Scenario results', { exact: true }).click();
  await expect(panel.getByRole('columnheader', { name: 'Scenario' })).toHaveCSS('color', 'rgb(55, 65, 81)');
  await expect(panel.getByRole('cell', { name: 'Empty order list' })).toHaveCSS('color', 'rgb(31, 41, 55)');
  await expect(panel.getByText('Pass', { exact: true }).first()).toHaveCSS('color', 'rgb(6, 78, 59)');
  passed = false;
  await panel.getByRole('button', { name: 'Run evaluation' }).click();
  await expect(status).toContainText('1 failed.');
  await expect(status).toHaveCSS('color', 'rgb(120, 53, 15)');
  await expect(panel.getByText('Fail', { exact: true })).toHaveCSS('color', 'rgb(127, 29, 29)');
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.screenshot({ path: testInfo.outputPath('aria-evaluation.png') });
});
