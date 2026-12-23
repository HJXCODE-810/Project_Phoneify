const { test, expect } = require('@playwright/test');
const { mockDemoApi } = require('./demo-api.cjs');

async function selectFilter(page, label, option) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('model and price filters match offers across the catalog', async ({ context, page }) => {
  await mockDemoApi(context);
  const product = (model, prices) => ({
    key: model, model, availableUnits: prices.length, isAvailable: true,
    variants: [{ storageLabel: '128 GB', availableUnits: prices.length,
      offers: prices.map((price, index) => ({
        price, condition: 'Good', availableUnits: 1,
        samplePhone: { _id: model + index, model, price, isAvailable: true },
      })),
    }],
  });
  await page.route('**/api/phones', (route) => route.fulfill({ json: {
    products: [product('iPhone 11', [15000, 35000]), product('iPhone 16 Pro', [65000])],
  } }));
  await page.goto('/buy');
  await page.getByLabel('Model name').fill('iphone 11');
  await selectFilter(page, 'Price range', /20,000 to under .*40,000/);
  await expect(page.getByText('1 model found')).toBeVisible();
  await expect(page.getByText('₹35,000')).toBeVisible();
  await expect(page.getByText('₹15,000')).toHaveCount(0);
  await expect(page.getByText('iPhone 16 Pro')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('2 models found')).toBeVisible();
  await expect(page.getByText('₹15,000')).toBeVisible();
});

test('combined filters sort storage, retain selected offers and show honest image and stock states', async ({ context, page }, testInfo) => {
  await mockDemoApi(context);
  const offer = (model, storage, condition, price, availableUnits, id) => ({
    condition, price, availableUnits, totalUnits: availableUnits + 1,
    samplePhone: { _id: id, model, storage, condition, price, isAvailable: availableUnits > 0 },
  });
  const variant = (storageLabel, offers) => ({ storageLabel, offers, availableUnits: offers.reduce((sum, item) => sum + item.availableUnits, 0) });
  const model = 'iPhone 16 Plus';
  const product = { key: '16plus', model, image: '/iphones/default-iphone.svg', variants: [
    variant('1 TB', [offer(model, '1 TB', 'Good', 65000, 1, 'tb')]),
    variant('512 GB', [offer(model, '512 GB', 'Good', 45000, 2, '512')]),
    variant('128 GB', [offer(model, '128 GB', 'Good', 35000, 0, '128g'), offer(model, '128 GB', 'Excellent', 36000, 1, '128e')]),
    variant('64 GB', [offer(model, '64 GB', 'Good', 18000, 1, '64')]),
    variant('256 GB', [offer(model, '256 GB', 'Good', 40000, 2, '256')]),
  ] };
  const se = (name) => ({ key: name, model: name, variants: [variant('64 GB', [offer(name, '64 GB', 'Good', 12000, 1, name)])] });
  const exact = { key: '13', model: 'iPhone 13', variants: [variant('128 GB', [offer('iPhone 13', '128 GB', 'Good', 30000, 1, '13')])] };
  await page.route('**/api/phones', (route) => route.fulfill({ json: { products: [product, se('iPhone SE 2020'), se('iPhone SE 2022'), exact] } }));
  await page.goto('/buy');
  await expect(page.getByText('4 models found')).toBeVisible();
  const catalog = page.getByRole('region', { name: 'Available phones' });
  const card = catalog.locator('.buy-product-card').filter({ has: page.getByRole('heading', { name: model, exact: true }) });
  await expect(card.getByRole('heading', { level: 4 })).toHaveText(['64 GB', '128 GB', '256 GB', '512 GB', '1 TB']);
  await page.getByRole('combobox', { name: 'Storage' }).click();
  await expect(page.getByRole('listbox', { name: 'Storage' }).getByRole('option')).toHaveText(['All storage', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB']);
  await page.getByRole('combobox', { name: 'Storage' }).press('Escape');
  for (const name of [model, 'iPhone SE 2020', 'iPhone SE 2022']) {
    await expect(page.getByRole('img', { name: `${name} image unavailable` })).toBeVisible();
  }
  await expect(page.getByRole('img', { name: 'iPhone 13', exact: true })).toHaveAttribute('src', '/iphones/iphone-13.avif');
  await page.getByLabel('Model name').fill('16 plus');
  await selectFilter(page, 'Price range', /20,000 to under .*40,000/);
  await selectFilter(page, 'Storage', '128 GB');
  await selectFilter(page, 'Condition', 'Good');
  await expect(page.getByText('1 model found')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Out of stock', exact: true })).toBeDisabled();
  await expect(card.getByText('Out of stock', { exact: true })).toHaveCount(1);
  await expect(card.getByText('₹35,000')).toBeVisible();
  await expect(card.getByText('₹36,000')).toHaveCount(0);
  await selectFilter(page, 'Condition', 'Excellent');
  await expect(card.getByText('Only one left', { exact: true })).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'Buy Now' })).toBeEnabled();
  await card.getByRole('button', { name: 'View details' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('128 GB · Excellent')).toBeVisible();
  await expect(dialog.getByText('₹36,000')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close phone details' }).click();
  await selectFilter(page, 'Storage', '256 GB');
  await expect(page.getByText('0 models found')).toBeVisible();
  await expect(page.getByText('No phones match your filters')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('4 models found')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Storage' })).toHaveText('All storage');
  await expect(page.getByRole('combobox', { name: 'Condition' })).toHaveText('All conditions');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.getByRole('region', { name: 'Filter phones' }).screenshot({ path: testInfo.outputPath('catalog-filters.png') });
});

test('styled filter dropdowns support keyboard navigation, dismissal and selection', async ({ context, page }, testInfo) => {
  await mockDemoApi(context);
  await page.goto('/buy');
  const price = page.getByRole('combobox', { name: 'Price range' });
  await price.focus();
  await price.press('Enter');
  await expect(price).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('option', { name: 'All prices' })).toHaveAttribute('aria-selected', 'true');
  await price.press('ArrowDown');
  await expect(price).toHaveAttribute('aria-activedescendant', 'buy-price-option-1');
  await price.press('Escape');
  await expect(price).toHaveText('All prices');
  await expect(price).toBeFocused();
  await price.press('Space');
  await price.press('End');
  await price.press('Enter');
  await expect(price).toContainText('60,000 and above');
  await price.click();
  await expect(page.getByRole('option', { name: /60,000 and above/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('listbox', { name: 'Price range' }).screenshot({ path: testInfo.outputPath('styled-options.png') });
  await page.getByLabel('Model name').click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await price.click();
  await price.press('Home');
  await price.press('Enter');
  await expect(price).toHaveText('All prices');
  await price.press('Enter');
  await price.press('Tab');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Storage' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
