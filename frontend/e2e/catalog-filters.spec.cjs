const { test, expect } = require('@playwright/test');
const { mockDemoApi } = require('./demo-api.cjs');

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
  await page.getByLabel('Price range').selectOption('20to40');
  await expect(page.getByText('1 model found')).toBeVisible();
  await expect(page.getByText('₹35,000')).toBeVisible();
  await expect(page.getByText('₹15,000')).toHaveCount(0);
  await expect(page.getByText('iPhone 16 Pro')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('2 models found')).toBeVisible();
  await expect(page.getByText('₹15,000')).toBeVisible();
});
