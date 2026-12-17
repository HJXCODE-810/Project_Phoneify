const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

const minute = 60 * 1000;

async function seedSession(page) {
  await page.goto('/login');
  await page.evaluate((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic-session');
    localStorage.setItem('tokenCreatedAt', String(Date.now()));
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  await page.goto('/buy');
  await expect(page.getByRole('heading', { name: 'Shop Refurbished iPhones' })).toBeVisible();
}

test('OTP login starts a fresh idle period even with an old timestamp', async ({ context, page }) => {
  await mockDemoApi(context);
  const dialogs = [];
  page.on('dialog', async (dialog) => {
    const message = dialog.message();
    await dialog.accept();
    dialogs.push(message);
  });
  await page.route('**/api/auth/send-otp', (route) => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/auth/verify-otp', (route) => route.fulfill({ json: { token: 'synthetic-session', user: customer } }));
  await page.goto('/login');
  await page.evaluate((age) => localStorage.setItem('lastActivity', String(Date.now() - age)), 40 * minute);
  await page.getByPlaceholder('john@example.com').fill(customer.email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.getByPlaceholder('123456').fill('123456');
  await page.getByRole('button', { name: 'Verify OTP' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect.poll(() => page.evaluate(() => Date.now() - Number(localStorage.getItem('lastActivity')))).toBeLessThan(minute);
  await expect.poll(() => dialogs.some((message) => message.includes('Login Successful'))).toBe(true);
  expect(dialogs.some((message) => message.includes('inactivity'))).toBe(false);
});

test('cross-tab activity extends the deadline and true inactivity still logs out', async ({ context, page }) => {
  await mockDemoApi(context);
  const dialogs = [];
  page.on('dialog', async (dialog) => {
    const message = dialog.message();
    await dialog.accept();
    dialogs.push(message);
  });
  await page.clock.install();
  await seedSession(page);
  await page.clock.fastForward(27 * minute);

  const otherTab = await context.newPage();
  await otherTab.goto('/login');
  const activityTime = await page.evaluate(() => Date.now());
  await otherTab.evaluate((time) => localStorage.setItem('lastActivity', String(time)), activityTime);
  await page.clock.fastForward(3 * minute);
  await expect(page).toHaveURL(/\/buy$/);
  await expect(page.getByRole('button', { name: 'Stay signed in' })).toHaveCount(0);
  await otherTab.close();

  await page.clock.fastForward(25 * minute);
  await expect(page.getByRole('button', { name: 'Stay signed in' })).toBeVisible();
  await page.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(page.getByRole('button', { name: 'Stay signed in' })).toHaveCount(0);
  await page.clock.fastForward(30 * minute + 5000);
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => dialogs.some((message) => message.includes('30 minutes of inactivity'))).toBe(true);
});

test('a late 401 from an old session does not end a new login', async ({ context, page }) => {
  await mockDemoApi(context);
  page.on('dialog', (dialog) => dialog.accept());
  await seedSession(page);
  let startRequest;
  let releaseRequest;
  const started = new Promise((resolve) => { startRequest = resolve; });
  const release = new Promise((resolve) => { releaseRequest = resolve; });
  await page.route('**/api/session-test', async (route) => {
    startRequest();
    await release;
    await route.fulfill({ status: 401, json: { message: 'Invalid token' } });
  });
  await page.evaluate(() => {
    window.sessionTestRequest = import('/src/api/client.js')
      .then(({ default: api }) => api.get('/api/session-test')).catch(() => null);
  });
  await started;
  await page.evaluate(async () => {
    const { setToken } = await import('/src/api/client.js');
    setToken('synthetic-new-session');
  });
  releaseRequest();
  await page.evaluate(() => window.sessionTestRequest);
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBe('synthetic-new-session');
  await expect(page).toHaveURL(/\/buy$/);
});

test('the UI respects the expiry in the issued token', async ({ context, page }) => {
  await mockDemoApi(context);
  await page.goto('/login');
  const expired = await page.evaluate(async () => {
    const { setToken, isTokenExpired } = await import('/src/api/client.js');
    const token = (exp) => `header.${btoa(JSON.stringify({ exp }))}.signature`;
    setToken(token(Math.floor(Date.now() / 1000) + 60));
    const valid = isTokenExpired();
    setToken(token(Math.floor(Date.now() / 1000) - 1));
    return [valid, isTokenExpired()];
  });
  expect(expired).toEqual([false, true]);
});
