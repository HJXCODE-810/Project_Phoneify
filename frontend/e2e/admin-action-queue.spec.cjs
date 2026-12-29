const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer, phone } = require('./demo-api.cjs');

const id = (number) => String(number).padStart(24, '0');
const trade = (number, status, details = {}) => ({
  _id: id(number), isTradeIn: true, status, customerId: customer,
  createdAt: '2026-12-12T08:00:00.000Z',
  tradeInDetails: { model: phone.model, storage: phone.storage, customerName: customer.name, calculatedPrice: 10000, ...details },
});
const counter = { negotiation: { isActive: true, history: [{ offeredBy: 'customer', response: 'pending', amount: 7700 }] } };
const agreed = { negotiation: { status: 'agreed', finalAgreedAmount: 7700 } };
const orders = [
  { _id: id(101), isTradeIn: false, status: 'pending', phoneId: phone, buyPriceAtOrder: 23456, deliverySchedule: { dueDateKey: '2026-12-19' }, customerId: customer, createdAt: '2026-12-12' },
  { ...trade(102, 'in-verification', { verification: { revisedPrice: 8000, verifiedAt: '2026-12-12' }, priceApproval: { approvalStatus: 'pending', beforeVisitPrice: 10000, afterVisitPrice: 8000 } }), valuation: { initial: 10000, inspected: 8000 } },
  trade(103, 'awaiting-customer-approval', counter),
  trade(104, 'awaiting-final-approval', agreed),
  trade(105, 'awaiting-customer-approval', { ...counter, cancellationRequest: { status: 'requested', reason: 'Synthetic request' } }),
  trade(106, 'completed', { ...agreed, cancellationRequest: { status: 'requested' } }),
  trade(107, 'awaiting-customer-approval', { negotiation: { isActive: true, history: [{ offeredBy: 'admin', response: 'pending', amount: 7800 }] } }),
];

test('admin queue filters exclusive actions and uses the existing review controls', async ({ context, page }, testInfo) => {
  await mockDemoApi(context);
  await page.addInitScript((user) => {
    localStorage.setItem('user', JSON.stringify({ ...user, role: 'admin' }));
    localStorage.setItem('token', 'synthetic');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, customer);
  await page.route('**/api/admin/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/orders')) return route.fulfill({ json: { orders } });
    return route.fulfill({ json: { orders: [], executives: [], devices: [] } });
  });
  await page.goto('/admin');
  const purchaseTab = page.getByRole('button', { name: /Buy \(Purchase\) \(1\)/ });
  const tradeInTab = page.getByRole('button', { name: /Sell \(Trade-in\) \(6\)/ });
  await expect(purchaseTab).toHaveAttribute('aria-pressed', 'true');
  const purchaseTable = page.getByRole('table', { name: 'Purchase orders' });
  await expect(purchaseTable.getByRole('columnheader', { name: 'Purchase price' })).toBeVisible();
  await expect(purchaseTable.getByRole('columnheader', { name: 'IMEI' })).toHaveCount(0);
  await expect(purchaseTable.getByText('₹23,456')).toBeVisible();
  await expect(purchaseTable.getByText('Due by 2026-12-19 (IST)')).toBeVisible();
  await page.getByPlaceholder('Search by Order ID...').fill('00000102');
  await expect(page.getByRole('heading', { name: 'No orders found' })).toBeVisible();
  await page.getByRole('button', { name: 'Action required (1)' }).click();
  const queue = page.getByRole('region', { name: 'Action required queue' });
  await expect(queue.getByRole('article')).toHaveCount(1);
  await expect(queue.getByRole('button', { name: /Inspection review/ })).toHaveCount(0);
  await queue.getByRole('button', { name: 'Assign executive' }).click();
  await expect(page.getByRole('heading', { name: 'Assign Executive', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await queue.getByRole('article', { name: 'Order 00000101' }).getByRole('button', { name: 'View full order' }).click();
  await expect(page.getByPlaceholder('Search by Order ID...')).toHaveValue('00000101');
  await expect(purchaseTable).toBeVisible();
  await tradeInTab.click();
  await expect(page.getByPlaceholder('Search by Order ID...')).toHaveValue('');
  const tradeInTable = page.getByRole('table', { name: 'Trade-in orders' });
  await expect(tradeInTable.getByRole('columnheader', { name: 'Inspection value' })).toBeVisible();
  await expect(tradeInTable.getByRole('columnheader', { name: 'Purchase price' })).toHaveCount(0);
  await expect(tradeInTable.getByRole('row')).toHaveCount(7);
  await page.getByRole('button', { name: 'Action required (4)' }).click();
  await expect(queue.getByRole('article')).toHaveCount(4);
  await expect(queue.getByRole('article', { name: 'Order 00000106' })).toHaveCount(0);
  await expect(queue.getByRole('article', { name: 'Order 00000107' })).toHaveCount(0);
  await expect(queue.getByRole('article', { name: 'Order 00000105' }).getByRole('button', { name: 'Review cancellation' })).toBeVisible();
  await expect(queue.getByRole('article', { name: 'Order 00000105' }).getByRole('button', { name: 'Review counteroffer' })).toHaveCount(0);
  for (const category of ['Cancellation review', 'Final approval', 'Counteroffer review', 'Inspection review']) {
    await queue.getByRole('button', { name: `${category} (1)` }).click();
    await expect(queue.getByRole('article')).toHaveCount(1);
  }
  await queue.getByRole('button', { name: 'Inspection review (1)' }).click();
  await queue.getByRole('button', { name: 'Review and send offer' }).click();
  await expect(page.getByRole('heading', { name: 'Review Trade-in Offer' })).toBeVisible();
  await page.getByRole('button', { name: 'Close offer review' }).click();
  await queue.getByRole('button', { name: 'Cancellation review (1)' }).click();
  await queue.getByRole('button', { name: 'Review cancellation' }).click();
  await expect(page.getByRole('heading', { name: 'Cancellation Request Review' })).toBeVisible();
  await page.getByRole('button', { name: 'Close cancellation review' }).click();
  await queue.getByRole('button', { name: 'Counteroffer review (1)' }).click();
  await queue.getByRole('button', { name: 'Review counteroffer' }).click();
  await expect(queue.getByRole('button', { name: 'Accept', exact: true })).toBeVisible();
  await queue.getByRole('button', { name: 'Final approval (1)' }).click();
  await queue.getByRole('button', { name: 'Review final approval' }).click();
  await expect(queue.getByRole('button', { name: 'Final approve & complete' })).toBeVisible();
  await queue.getByRole('button', { name: 'All actions (4)' }).click();
  expect(await queue.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await queue.screenshot({ path: testInfo.outputPath('action-queue.png') });
  await queue.getByRole('article', { name: 'Order 00000102' }).getByRole('button', { name: 'View full order' }).click();
  await expect(page.getByPlaceholder('Search by Order ID...')).toHaveValue('00000102');
  await expect(tradeInTable.getByRole('row')).toHaveCount(2);
});
