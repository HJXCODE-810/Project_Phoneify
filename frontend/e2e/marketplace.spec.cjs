const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer, phone, deviceId, variantId, pickupDate, pickupAddress, deliveryAddress, imei } = require('./demo-api.cjs');

async function checkLayout(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}
async function capture(page, testInfo, name) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}

test('buyer and seller walkthrough with synthetic data', async ({ page, context }, testInfo) => {
  const calls = await mockDemoApi(context);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());

  await test.step('Guest browses listing evidence; purchasing requires login', async () => {
    await page.goto('/buy');
    await expect(page.getByRole('heading', { name: 'Shop Refurbished iPhones' })).toBeVisible();
    await page.getByRole('button', { name: 'View details', exact: true }).click();
    const details = page.getByRole('dialog', { name: 'iPhone 13' });
    await expect(details.getByText('86%', { exact: true })).toBeVisible();
    await expect(details.getByText('Checked by admin', { exact: true })).toBeVisible();
    await expect(details.getByText('Admin-entered', { exact: true })).toBeVisible();
    await expect(details.getByText('Not provided', { exact: true })).toHaveCount(3);
    await expect(details.locator('.buy-phone-image')).toHaveCSS('object-fit', 'contain');
    await checkLayout(page);
    await capture(page, testInfo, 'buyer-listing-evidence');
    await details.getByRole('button', { name: 'Buy this phone' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(calls.purchases).toHaveLength(0);
  });

  await test.step('Demo customer places one purchase and sees it on the dashboard', async () => {
    // Seed a synthetic UI session. OTP/token validation remains covered outside this mocked browser test.
    await page.evaluate((user) => {
      localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('token', 'synthetic-browser-demo-only');
      localStorage.setItem('tokenCreatedAt', String(Date.now()));
      localStorage.setItem('lastActivity', String(Date.now()));
    }, customer);
    await page.goto('/buy');
    await page.getByRole('button', { name: 'Buy Now', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Confirm Purchase' })).toBeVisible();
    await page.getByPlaceholder('Enter your complete delivery address').fill(deliveryAddress);
    await page.getByRole('button', { name: 'Confirm Order', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'iPhone 13 - 128 GB' })).toBeVisible();
    expect(calls.purchases).toEqual([{ phoneId: phone._id, deliveryAddress }]);
    await checkLayout(page);
    await page.goto('/buy');
    await expect(page.getByRole('button', { name: 'Out of stock', exact: true })).toBeDisabled();
  });

  await test.step('Seller completes explicit condition answers and reviews the estimate', async () => {
    await page.goto('/sell');
    await page.getByRole('button', { name: /Apple iPhone Get instant quote/ }).click();
    await page.getByRole('button', { name: /Apple iPhone 13/ }).click();
    await page.getByRole('button', { name: '128 GB', exact: true }).click();
    await page.getByRole('button', { name: /Describe condition/ }).click();
    await page.getByRole('button', { name: /Get estimated offer/ }).click();
    await expect(page.getByText('Please complete the highlighted condition sections.')).toBeVisible();
    expect(calls.quotes).toHaveLength(0);
    for (const answer of ['No screen issues', 'No body issues', 'Box present', 'Charger present']) await page.getByRole('button', { name: answer, exact: true }).click();
    await page.getByRole('button', { name: /Get estimated offer/ }).click();
    await expect(page.getByRole('button', { name: 'Continue to pickup details' })).toBeVisible();
    expect(calls.quotes).toEqual([{ deviceId, variantId, answers: { 'screen-condition': ['mint-screen'], 'body-condition': ['body-pristine'], accessories: ['has-box', 'has-charger'] } }]);
    await page.getByRole('button', { name: 'Continue to pickup details' }).click();
    await page.getByRole('button', { name: /Demo pickup day/ }).click();
    await page.getByLabel('Device IMEI number').fill(imei);
    await page.getByPlaceholder('Enter your complete pickup address').fill(pickupAddress);
    await page.getByRole('button', { name: /Review trade-in request/ }).click();
    await expect(page.getByRole('heading', { name: 'Review your trade-in request' })).toBeVisible();
    expect(calls.sells).toHaveLength(0);
    await expect(page.getByText(pickupAddress, { exact: true })).toBeVisible();
    await checkLayout(page);
    await capture(page, testInfo, 'seller-review');
  });

  await test.step('Seller submits once and sees pending acquisition, not final approval', async () => {
    await page.getByRole('button', { name: 'Submit trade-in request', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Order placed', exact: true })).toBeVisible();
    expect(calls.sells).toHaveLength(1);
    expect(calls.sells[0]).toMatchObject({ deviceId, variantId, pickupAddress, declaredImeiNumber: imei, pickupDate, contactEmail: customer.email, payoutMethod: 'UPI (manual payout)', expectedEstimate: { basePrice: 15000, calculatedPrice: 15000 }, answers: calls.quotes[0].answers });
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Your Orders' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'iPhone 13 - 128 GB' })).toHaveCount(2);
    await expect(page.getByRole('heading', { name: 'Purchase Orders', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sell Phone Orders', exact: true })).toBeVisible();
    await expect(page.getByText('Pending', { exact: true })).toHaveCount(2);
    await checkLayout(page);
    await capture(page, testInfo, 'buyer-and-seller-dashboard');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.getByRole('link', { name: 'View trade-in details and offers' }).click();
    await expect(page).toHaveURL(/\/my-sell-orders\?orderId=000000000000000000000032$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('heading', { name: 'Trade-in Order Details', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'iPhone 13 (128 GB)', exact: true })).toHaveCount(1);
    await expect(page.getByRole('heading', { name: 'iPhone 12 (64 GB)', exact: true })).toHaveCount(0);
    expect(calls.myOrderIds).toContain('000000000000000000000032');
    await checkLayout(page);
    await page.getByRole('button', { name: '← Back' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Your Orders', exact: true })).toBeVisible();
  });
  expect(calls.unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test('seller can explicitly skip IMEI after reading guidance, without submitting a fabricated value', async ({ page, context }) => {
  const calls = await mockDemoApi(context);
  await page.addInitScript(user => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  await page.goto('/sell');
  await page.getByRole('button', { name: /Apple iPhone Get instant quote/ }).click();
  await page.getByRole('button', { name: /Apple iPhone 13/ }).click();
  await page.getByRole('button', { name: '128 GB', exact: true }).click();
  await page.getByRole('button', { name: /Describe condition/ }).click();
  for (const answer of ['No screen issues', 'No body issues', 'Box present', 'Charger present']) await page.getByRole('button', { name: answer, exact: true }).click();
  await page.getByRole('button', { name: /Get estimated offer/ }).click();
  await page.getByRole('button', { name: 'Continue to pickup details' }).click();
  await page.getByRole('button', { name: /Demo pickup day/ }).click();
  await page.getByText('How to find your IMEI', { exact: true }).click();
  const imeiInput = page.getByLabel('Device IMEI number');
  await imeiInput.fill(imei);
  await page.getByRole('checkbox', { name: /I cannot find my IMEI/ }).check();
  await expect(imeiInput).toBeDisabled();
  await expect(imeiInput).toHaveValue('');
  await page.getByPlaceholder('Enter your complete pickup address').fill(pickupAddress);
  await page.getByRole('button', { name: /Review trade-in request/ }).click();
  await expect(page.getByText('Executive will verify at pickup', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Submit trade-in request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Order placed', exact: true })).toBeVisible();
  expect(calls.sells).toHaveLength(1);
  expect(calls.sells[0]).toMatchObject({ declaredImeiSkipped: true, declaredImeiNumber: '' });
});
