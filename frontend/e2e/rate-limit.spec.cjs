const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

test('admin retains loaded data, honors Retry-After and recovers automatically', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.addInitScript(user => {
    localStorage.setItem('user', JSON.stringify({ ...user, role: 'admin' }));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  let orderRequests = 0;
  await page.route('**/api/admin/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/orders')) {
      orderRequests++;
      if (orderRequests === 2) return route.fulfill({ status: 429, headers: { 'Retry-After': '5' }, json: { code: 'API_RATE_LIMIT', scope: 'admin', retryAfterSeconds: 5 } });
    }
    return route.fulfill({ json: { orders: [], executives: [], devices: [], settings: { emailNotifications: { dailySummary: true } } } });
  });
  await page.goto('/admin');
  await expect(page.getByText('No purchase orders yet')).toBeVisible();
  await expect(page.getByText('ENABLED', { exact: true })).toBeVisible();
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await refresh.click();
  await expect(page.getByRole('alert')).toContainText('Request limit reached');
  await expect(page.getByText('No purchase orders yet')).toBeVisible();
  await expect(page.getByText('ENABLED', { exact: true })).toBeVisible();
  await refresh.click();
  expect(orderRequests).toBe(2);
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 12000 });
  expect(orderRequests).toBe(3);
});
