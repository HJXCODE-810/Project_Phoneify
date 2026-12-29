const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer, phone } = require('./demo-api.cjs');

const orderId = '000000000000000000000081';
const purchaseId = '000000000000000000000082';
const base = {
  _id: orderId, isTradeIn: true, status: 'in-verification',
  customerId: customer, createdAt: '2026-12-12T08:00:00.000Z',
  tradeInDetails: { model: phone.model, storage: phone.storage, calculatedPrice: 10000, basePrice: 10000,
    pickupAddress: 'Synthetic address', priceApproval: { beforeVisitPrice: 10000, approvalStatus: 'pending' } },
  valuation: { initial: 10000, inspected: null, changes: [] },
};
const active = { ...base, status: 'awaiting-customer-approval',
  tradeInDetails: { ...base.tradeInDetails,
    priceApproval: { beforeVisitPrice: 10000, afterVisitPrice: 7800, approvalStatus: 'offer-sent' },
    negotiation: { isActive: true, status: 'admin-countered', history: [{ offeredBy: 'admin', amount: 7800, response: 'pending' }] } },
  valuation: { initial: 10000, inspected: 8000, initialAdminOffer: 7800, currentOffer: 7800, currentOfferedBy: 'admin',
    changes: [{ question: 'Screen condition', before: ['Good'], after: ['Cracked'], deductionChange: 2000 }] },
};
const completed = { ...active, status: 'completed',
  tradeInDetails: { ...active.tradeInDetails,
    priceApproval: { ...active.tradeInDetails.priceApproval, approvalStatus: 'approved', finalApprovedPrice: 7700 },
    negotiation: { isActive: false, finalAgreedAmount: 7700, history: [
      { offeredBy: 'admin', amount: 7800, response: 'countered' },
      { offeredBy: 'customer', amount: 7700, response: 'accepted' },
    ] } },
  valuation: { ...active.valuation, currentOffer: null, currentOfferedBy: null, agreed: 7700, approved: 7700 },
};
async function session(page, role) {
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, { ...customer, role });
}

test('admin status editor offers only legal manual transitions', async ({ context, page }) => {
  await mockDemoApi(context);
  await session(page, 'admin');
  await page.route('**/api/admin/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/orders')) return route.fulfill({ json: { orders: [
      active, { _id: purchaseId, isTradeIn: false, status: 'assigned', createdAt: base.createdAt, phoneId: phone, customerId: customer },
    ] } });
    return route.fulfill({ json: { orders: [], executives: [], devices: [] } });
  });
  await page.goto('/admin');
  await page.getByRole('button', { name: /Sell \(Trade-in\)/ }).click();
  const trade = page.getByLabel('Update trade-in order status');
  await expect(trade).toBeDisabled();
  await expect(trade).toHaveValue('awaiting-customer-approval');
  await expect(trade.locator('option')).toHaveCount(1);
  await expect(page.getByText('Use the dedicated workflow actions to advance this order')).toBeVisible();
  await page.getByRole('button', { name: /Buy \(Purchase\)/ }).click();
  const purchase = page.getByLabel('Update purchase order status');
  await expect(purchase).toBeEnabled();
  await expect(purchase.locator('option')).toHaveText(['Assigned', 'Cancelled']);
});

test('member timeline keeps inspection value and hides offer controls once completed', async ({ context, page }, testInfo) => {
  await mockDemoApi(context);
  await session(page, 'customer');
  let order = base;
  await page.route('**/api/orders/my*', (route) => route.fulfill({ json: { orders: [order] } }));
  await page.goto('/my-sell-orders');
  const timeline = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Trade-in value and progress' }) });
  await expect(timeline.getByText('Inspection value', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Accept Phoneify offer' })).toHaveCount(0);
  order = { ...active, tradeInDetails: { ...active.tradeInDetails,
    priceApproval: { ...active.tradeInDetails.priceApproval, approvalStatus: 'pending' } } };
  await page.reload();
  await expect(timeline.getByText('Inspection value', { exact: true })).toHaveCount(0);
  await expect(timeline.getByText('Cracked', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Accept Phoneify offer' })).toHaveCount(0);
  await expect(page.getByText('Phoneify offer:', { exact: false })).toHaveCount(0);
  order = active;
  await page.reload();
  await expect(timeline.getByText('Inspection value', { exact: true })).toBeVisible();
  await expect(timeline.getByText('8,000', { exact: false })).toBeVisible();
  await expect(timeline.getByText('Cracked', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept Phoneify offer' })).toBeVisible();
  order = completed;
  await page.reload();
  await expect(timeline.getByText('Inspection value', { exact: true })).toBeVisible();
  await expect(timeline.getByText('8,000', { exact: false })).toBeVisible();
  await expect(timeline.getByText('Final approved amount', { exact: true })).toHaveCount(2);
  await expect(timeline.getByText('payment is not verified here', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept Phoneify offer' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  const screenshot = testInfo.outputPath('completed-price-timeline.png');
  await timeline.screenshot({ path: screenshot });
  await testInfo.attach('completed-price-timeline', { path: screenshot, contentType: 'image/png' });
});
