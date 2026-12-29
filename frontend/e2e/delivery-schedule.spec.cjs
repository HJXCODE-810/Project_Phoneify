const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer, phone } = require('./demo-api.cjs');

test('executive sees one purchase card, schedules delivery, starts it and completes it', async ({ context, page }) => {
  await mockDemoApi(context);
  const executive = { ...customer, _id: '000000000000000000000501', role: 'executive' };
  await page.addInitScript(user => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, executive);
  await page.clock.setFixedTime(new Date('2026-12-29T04:00:00Z'));
  const order = {
    _id: '000000000000000000000502', isTradeIn: false, status: 'assigned',
    executiveId: executive._id, customerId: customer, phoneId: phone,
    deliveryAddress: 'Synthetic address', deliverySchedule: { dueDateKey: '2027-01-05' },
  };
  const task = { _id: '000000000000000000000503', orderId: order, taskType: 'delivery', executiveId: executive._id, status: 'pending', scheduleMode: 'delivery-window' };
  let tasks = [task, { ...task, _id: '000000000000000000000504' }];
  const calls = [];
  await page.route('**/api/executive/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/executive/tasks') return route.fulfill({ json: { tasks } });
    if (path.endsWith('/delivery-schedule')) {
      const body = request.postDataJSON();
      calls.push(body);
      Object.assign(order.deliverySchedule, body);
      task.serviceDateKey = body.dateKey;
      task.reservationState = 'held';
      tasks = [task];
      return route.fulfill({ json: { task, deliverySchedule: order.deliverySchedule, notified: true } });
    }
    if (path.endsWith('/update-task-status')) {
      const body = request.postDataJSON();
      calls.push(body.status);
      task.status = body.status;
      task.reservationState = 'consumed';
      order.deliverySchedule.startedAt = '2026-12-29T04:00:00Z';
      if (body.status === 'completed') order.status = 'delivered';
      return route.fulfill({ json: { task } });
    }
    return route.fulfill({ status: 404, json: { message: 'Unexpected synthetic API' } });
  });
  await page.goto('/executive/dashboard');
  const schedule = page.getByRole('button', { name: 'Schedule delivery', exact: true });
  await expect(schedule).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Start delivery' })).toHaveCount(0);
  await expect(page.getByText('Deliver by 2027-01-05 (IST)')).toBeVisible();
  await schedule.click();
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const label of ['Delivery day', 'Tentative time (IST)']) {
      const input = page.getByLabel(label);
      await expect(input).toHaveCSS('color', 'rgb(17, 24, 39)');
      await expect(input).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(input).toHaveCSS('color-scheme', 'light');
      await expect(input.locator('..')).toHaveCSS('color', 'rgb(31, 41, 55)');
    }
  }
  await page.getByLabel('Delivery day').fill('2026-12-29');
  await page.getByLabel('Tentative time (IST)').fill('11:00');
  await page.getByRole('button', { name: 'Save schedule' }).click();
  await expect(page.getByText('Tentative delivery: 2026-12-29 at 11:00 IST')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark delivered' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start delivery' }).click();
  await expect(page.getByText('Out for delivery')).toBeVisible();
  await page.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(page.getByRole('button', { name: 'Mark delivered' })).toHaveCount(0);
  await expect.poll(() => calls).toEqual([{ dateKey: '2026-12-29', tentativeTime: '11:00' }, 'in-progress', 'completed']);
});
