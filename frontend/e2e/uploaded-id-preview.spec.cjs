const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const orders = ['32', '33'].map((suffix) => ({
  _id: `0000000000000000000000${suffix}`,
  isTradeIn: true,
  status: 'pending',
  createdAt: new Date().toISOString(),
  tradeInDetails: { model: 'iPhone 13', storage: '128 GB', workflow: 'sell-phone-v2', approxPrice: 15000, pickupSlot: {} },
}));

for (const path of ['/dashboard', '/my-sell-orders']) {
  test(`uploaded document can be viewed and retried on ${path}`, async ({ page, context }) => {
    const calls = await mockDemoApi(context);
    let uploaded = false;
    let previews = 0;
    await page.addInitScript((user) => {
      localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('token', 'synthetic-browser-demo-only');
      localStorage.setItem('tokenCreatedAt', String(Date.now()));
      localStorage.setItem('lastActivity', String(Date.now()));
    }, customer);
    await page.route('**/api/orders/my*', (route) => route.fulfill({ json: { orders } }));
    await page.route('**/api/orders/id-verification/status', (route) => route.fulfill({ json: { idVerification: { isUploaded: uploaded, verifiedByAdmin: false } } }));
    await page.route('**/api/orders/id-verification/upload', (route) => {
      uploaded = true;
      return route.fulfill({ json: { message: 'Uploaded' } });
    });
    await page.route('**/api/orders/id-verification/preview', (route) => {
      previews += 1;
      if (previews === 1) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      return route.fulfill({ json: { previewUrl: `data:image/png;base64,${png.toString('base64')}`, mimeType: 'image/png' } });
    });
    await page.goto(path);
    await page.getByRole('button', { name: /Upload ID/ }).first().click();
    const upload = page.getByRole('dialog', { name: 'Upload ID Document' });
    await upload.getByPlaceholder('Enter 12-digit Aadhar number').fill('000000000000');
    await upload.locator('input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: png });
    await upload.getByRole('button', { name: /Upload ID/ }).click();
    const notice = page.getByRole('dialog', { name: 'Success' });
    await expect(notice).toContainText('ID uploaded successfully');
    await notice.getByRole('button', { name: 'OK' }).click();
    const view = page.getByRole('button', { name: 'View uploaded document' });
    await expect(view).toBeVisible();
    await view.click();
    const dialog = page.getByRole('dialog', { name: 'Uploaded ID document' });
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button', { name: 'Try again' }).click();
    const image = dialog.getByRole('img', { name: 'Uploaded ID document' });
    await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toHaveCount(0);
    await view.click();
    await expect(image).toBeVisible();
    expect(previews).toBe(3);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(calls.unexpected).toEqual([]);
  });
}

test('dashboard opens the complete sell order list', async ({ page, context }) => {
  await mockDemoApi(context);
  const requested = [];
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic-browser-demo-only');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  await page.route('**/api/orders/my*', (route) => {
    requested.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { orders } });
  });
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'View all sell orders' }).click();
  await expect(page).toHaveURL(/\/my-sell-orders$/);
  await expect.poll(() => requested.length).toBeGreaterThan(1);
  expect(requested.every((search) => search === '')).toBe(true);
});

test('uploaded PDFs offer an embedded preview and a separate viewer', async ({ page, context }) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic-browser-demo-only');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  await page.route('**/api/orders/my*', (route) => route.fulfill({ json: { orders } }));
  await page.route('**/api/orders/id-verification/status', (route) => route.fulfill({ json: { idVerification: { isUploaded: true } } }));
  await page.route('**/api/orders/id-verification/preview', (route) => route.fulfill({ json: { previewUrl: '/synthetic-id.pdf', mimeType: 'application/pdf' } }));
  await page.route('**/synthetic-id.pdf', (route) => route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' }));
  await page.goto('/my-sell-orders');
  await page.getByRole('button', { name: 'View uploaded document' }).click();
  const dialog = page.getByRole('dialog', { name: 'Uploaded ID document' });
  await expect(dialog.getByTitle('Uploaded ID PDF preview')).toHaveAttribute('src', '/synthetic-id.pdf');
  await expect(dialog.getByRole('link', { name: 'Open PDF preview' })).toHaveAttribute('rel', 'noopener noreferrer');
  await dialog.getByRole('button', { name: 'Close' }).click();
});
