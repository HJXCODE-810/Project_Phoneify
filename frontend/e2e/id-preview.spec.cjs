const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

for (const route of ['/dashboard', '/my-sell-orders']) {
  test(`customer previews and removes local ID files on ${route}`, async ({ page, context }) => {
    const calls = await mockDemoApi(context);
    await context.route('**/api/orders/my*', (request) => request.fulfill({ json: { orders: [{
      _id: '000000000000000000000032', isTradeIn: true, status: 'pending', createdAt: new Date().toISOString(),
      tradeInDetails: { model: 'iPhone 13', storage: '128 GB', workflow: 'sell-phone-v2', approxPrice: 15000, pickupSlot: {} },
    }] } }));
    await page.addInitScript((user) => {
      localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('token', 'synthetic-browser-demo-only');
      localStorage.setItem('tokenCreatedAt', String(Date.now()));
      localStorage.setItem('lastActivity', String(Date.now()));
      window.revokedPreviewUrls = [];
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url) => { window.revokedPreviewUrls.push(url); revoke(url); };
    }, customer);
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(route);
    await page.getByRole('button', { name: /Upload ID/ }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Upload ID Document' });
    const input = dialog.locator('input[type=file]');
    await input.setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: png });
    const image = dialog.getByRole('img', { name: 'Selected ID document preview' });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    const imageUrl = await image.getAttribute('src');
    expect(imageUrl).toMatch(/^blob:/);
    await dialog.getByRole('button', { name: 'Remove file', exact: true }).click();
    await expect(image).toHaveCount(0);
    await expect.poll(() => page.evaluate((url) => window.revokedPreviewUrls.includes(url), imageUrl)).toBe(true);
    await input.setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: png });
    await expect(image).toBeVisible();
    await input.setInputFiles({ name: 'sample.pdf', mimeType: 'application/pdf', buffer: samplePdf() });
    const pdf = dialog.getByTitle('Selected ID PDF preview');
    await expect(pdf).toHaveAttribute('src', /^blob:/);
    const pdfUrl = await pdf.getAttribute('src');
    await expect(dialog.getByRole('link', { name: 'Open PDF preview' })).toHaveAttribute('href', pdfUrl);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => page.evaluate((url) => window.revokedPreviewUrls.includes(url), pdfUrl)).toBe(true);
    expect(calls.unexpected).toEqual([]);
  });
}
