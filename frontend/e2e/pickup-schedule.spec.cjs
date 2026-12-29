const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

test('admin sets one daily limit, rosters executives, and marks a waiting pickup urgent', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify({ ...user, role: 'admin' }));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);

  const executiveId = '000000000000000000000501';
  const orderId = '000000000000000000000502';
  let onDuty = false;
  let dailyLimit = 3;
  let priority = false;
  await page.route('**/api/admin/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const body = request.postDataJSON?.() || {};
    const reply = (json) => route.fulfill({ json });
    if (path === '/api/admin/orders') return reply({ orders: [] });
    if (path === '/api/admin/executives') return reply({ executives: [{ _id: executiveId, name: 'Synthetic Executive', email: 'executive@example.test', isActive: true }] });
    if (path === '/api/admin/sell/devices') return reply({ devices: [] });
    if (path === '/api/admin/settings') return reply({ settings: { emailNotifications: { dailySummary: false } } });
    if (path === '/api/admin/pickup-schedule' && request.method() === 'GET') {
      const dateKey = url.searchParams.get('date');
      return reply({ dateKey, settings: { dailyLimit }, executives: [{ _id: executiveId, name: 'Synthetic Executive', email: 'executive@example.test', isActive: true, onDuty, booked: 0, hasLegacyTasks: false }], waiting: [{ _id: orderId, createdAt: '2026-12-28T08:00:00.000Z', tradeInDetails: { customerName: 'Synthetic Seller', schedule: { dateKey, priority } } }], overdue: [] });
    }
    if (path === '/api/admin/pickup-schedule/settings') { dailyLimit = body.dailyLimit; return reply({ settings: { dailyLimit } }); }
    if (path === '/api/admin/pickup-schedule/duty') { onDuty = body.onDuty; return reply({ assigned: 0 }); }
    if (path === '/api/admin/pickup-schedule/priority') { priority = body.priority; return reply({ priority }); }
    if (path === '/api/admin/pickup-schedule/retry') return reply({ assigned: 0 });
    return reply({});
  });

  await page.goto('/admin');
  await page.getByRole('button', { name: 'Pickup Schedule' }).click();
  await expect(page.getByRole('heading', { name: 'Pickup schedule' })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Tasks per executive per day' }).fill('2');
  await page.getByRole('button', { name: 'Save limit' }).click();
  await expect(page.getByText('0/2 tasks')).toBeVisible();
  await page.getByRole('checkbox', { name: 'On duty' }).check();
  await expect(page.getByRole('checkbox', { name: 'On duty' })).toBeChecked();
  await page.getByRole('button', { name: 'Mark urgent' }).click();
  const prompt = page.getByRole('dialog', { name: 'Enter details' });
  await prompt.getByRole('textbox', { name: 'Your response' }).fill('Customer needs urgent pickup');
  await prompt.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('button', { name: 'Remove urgent' })).toBeVisible();
  await page.getByRole('button', { name: 'Assign waiting' }).click();
  await expect(page.getByText('Schedule saved.')).toBeVisible();
});
