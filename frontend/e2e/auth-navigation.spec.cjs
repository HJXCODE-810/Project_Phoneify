const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

test('Back after sign-in preserves the session and Logout still ends it', async ({ page, context }) => {
  const calls = await mockDemoApi(context);
  await context.route('**/api/auth/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/send-otp') return route.fulfill({ json: { message: 'Code sent' } });
    if (path === '/api/auth/verify-otp') return route.fulfill({ json: { token: 'synthetic-browser-demo-only', user: customer } });
    return route.fulfill({ status: 404, json: { message: 'Unknown test route' } });
  });
  await page.goto('/buy');
  const menu = page.getByRole('button', { name: 'Toggle menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'Login', exact: true }).click();
  await page.getByPlaceholder('john@example.com').fill(customer.email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByPlaceholder('123456').fill('000000');
  await page.getByRole('button', { name: 'Verify OTP' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const loginNotice = page.getByRole('dialog');
  await expect(loginNotice).toContainText('Login Successful');
  await loginNotice.getByRole('button', { name: 'OK' }).click();

  await page.goBack();
  await expect(page).toHaveURL(/\/buy$/);
  await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem('token') && localStorage.getItem('user')))).toBe(true);
  await page.goForward();
  await expect(page).toHaveURL(/\/dashboard$/);

  // An older login entry or a direct visit should return signed-in members home.
  await page.goto('/login');
  await expect(page).toHaveURL(/\/dashboard$/);
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await page.getByRole('dialog', { name: 'Please confirm' }).getByRole('button', { name: 'Confirm' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/profile');
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem('token') || localStorage.getItem('user')))).toBe(false);
  expect(calls.unexpected).toEqual([]);
});
