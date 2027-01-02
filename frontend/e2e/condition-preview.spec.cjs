const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

async function openPreview(page, context) {
  const calls = await mockDemoApi(context);
  await page.addInitScript(user => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  await page.route('**/api/sell/questions', route => route.fulfill({ json: { questions: [
    { key: 'screen-condition', title: 'Screen', multiSelect: true, options: [
      { key: 'touch-issues', label: 'Touch not working properly' },
      { key: 'glass-broken', label: 'Broken glass' }, { key: 'scratches', label: 'Surface wear' }] },
    { key: 'body-condition', title: 'Frame', multiSelect: true, options: [
      { key: 'major-dents', label: 'Bent edge' }, { key: 'back-cracked', label: 'Broken rear' }] },
    { key: 'functional-issues', title: 'Battery', options: [{ key: 'battery-low', label: 'Low capacity' }] },
    { key: 'accessories', title: 'Accessories', multiSelect: true, options: [
      { key: 'has-box', label: 'Original box present' }, { key: 'missing-box', label: 'Missing box' },
      { key: 'has-charger', label: 'Original charger present' }, { key: 'missing-charger', label: 'Missing charger' }] },
  ] } }));
  await page.goto('/sell');
  const click = name => page.getByRole('button', { name }).click();
  await click(/Apple iPhone Get instant quote/);
  await click(/Apple iPhone 13/);
  await click(/^128 GB$/);
  await click(/Describe condition/);
  const preview = page.getByRole('complementary', { name: 'Illustrative condition preview' });
  return { calls, click, preview };
}

test('accessory signs follow independent answers and reset', async ({ page, context }) => {
  const model = page.waitForResponse(response => response.url().endsWith('/preview.glb'));
  const { click, preview } = await openPreview(page, context);
  const signs = preview.getByRole('status', { name: 'Accessories' });
  await expect(signs.locator('svg')).toHaveCount(0);
  await click('Original box present');
  await expect(signs.locator('svg')).toHaveCount(1);
  await click('Missing charger');
  await expect(signs).toContainText('Box present');
  await expect(signs).toContainText('Charger missing');
  await expect(signs.locator('circle')).toHaveCount(1);
  await (await model).finished();
  const [card, icons] = await preview.evaluate(node => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    return [node, node.querySelector('.condition-accessories')].map(el => el.getBoundingClientRect().toJSON());
  });
  expect(icons.width).toBeLessThan(48);
  expect(card.x + card.width - icons.x - icons.width).toBeCloseTo(14, 0);
  expect(card.y + card.height - icons.y - icons.height).toBeCloseTo(10, 0);
  await preview.screenshot({ path: test.info().outputPath('accessories.png'), scale: 'css' });
  await click('Missing box');
  await expect(signs.locator('circle')).toHaveCount(2);
  await click('Original charger present');
  await expect(signs).toContainText('Charger present');
  await click(/Reset All Answers/);
  await expect(signs.locator('svg')).toHaveCount(0);
});

test('condition preview combines and clears damage without requesting a quote', async ({ page, context }) => {
  const { calls, click, preview } = await openPreview(page, context);
  for (const name of ['Broken glass', 'Surface wear', 'Bent edge', 'Broken rear', 'Low capacity']) await click(name);
  await expect(preview).toContainText('Cracked screen · Scratches · Cracked back · Heavy dents · Battery health below 80%');
  await expect(preview.locator('canvas[data-engine]')).toBeVisible({ timeout: 20000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await preview.evaluate(node => node.scrollIntoView({ block: 'center' }));
  await preview.screenshot({ path: test.info().outputPath('front.png') });
  await preview.getByRole('button', { name: 'Side' }).click();
  await expect(preview.getByRole('button', { name: 'Side' })).toHaveAttribute('aria-pressed', 'true');
  await preview.screenshot({ path: test.info().outputPath('side.png') });
  await preview.getByRole('button', { name: 'Back' }).click();
  await preview.screenshot({ path: test.info().outputPath('back.png') });
  await click('Touch not working properly');
  await expect(preview).toContainText('Touch not responding');
  await expect(preview.getByRole('button', { name: 'Front' })).toHaveAttribute('aria-pressed', 'true');
  await expect(preview.locator('.condition-touch')).toBeVisible();
  await preview.screenshot({ path: test.info().outputPath('touch.png') });
  await preview.getByRole('button', { name: 'Back' }).click();
  await expect(preview.locator('.condition-touch')).toBeHidden();
  await preview.getByRole('button', { name: 'Front' }).click();
  await click(/Reset All Answers/);
  await expect(preview.locator('.condition-touch')).toBeHidden();
  await expect(preview).toContainText('Select damage to see it here');
  expect(calls.quotes).toEqual([]);
});

test('unavailable 3D asset leaves the illustrated preview and form usable', async ({ page, context }) => {
  await page.route('**/preview.glb', route => route.abort());
  const { preview, click } = await openPreview(page, context);
  await click('Bent edge');
  await expect(preview.locator('canvas[width="512"]')).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Side' })).toHaveAttribute('aria-pressed', 'true');
  await click(/Reset All Answers/);
  await expect(preview).toContainText('Select damage to see it here');
});
