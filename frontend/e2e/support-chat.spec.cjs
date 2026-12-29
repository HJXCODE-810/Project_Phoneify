const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer, phone } = require('./demo-api.cjs');

const orderId = '000000000000000000000032';
const conversationId = '000000000000000000000041';
const timestamp = '2026-12-28T08:00:00.000Z';

async function setupSupport({ context, page }, role) {
  await mockDemoApi(context);
  await page.addInitScript(({ user, role }) => {
    localStorage.setItem('user', JSON.stringify({ ...user, role }));
    localStorage.setItem('token', 'synthetic-support-test');
    localStorage.setItem('lastActivity', String(Date.now()));
  }, { user: customer, role });
  let conversation = role === 'admin' ? {
    id: conversationId, orderId, category: 'order-status', status: 'open',
    customer: { name: 'Demo Customer' }, order: { device: 'iPhone 13' },
    createdAt: timestamp, lastActivityAt: timestamp,
  } : null;
  const messages = [];
  const attempts = [];
  let pendingMessages = 2;
  if (role === 'admin') await page.route('**/api/admin/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/orders')) return route.fulfill({ json: { orders: [{
      _id: orderId, status: 'assigned', isTradeIn: false, customerId: customer, phoneId: phone, createdAt: timestamp,
      supportChat: conversation?.status === 'open' ? { conversationId, pendingMessages } : null,
    }] } });
    return route.fulfill({ json: { executives: [], devices: [], settings: {} } });
  });
  await page.route('**/api/support/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (path.endsWith('/events') || path.endsWith('/events/inbox')) {
      return route.fulfill({ contentType: 'text/event-stream', body: 'event: ready\ndata: {}\n\n' });
    }
    if (path === '/api/support/conversations' && request.method() === 'POST') {
      const body = request.postDataJSON();
      conversation ||= {
        id: conversationId, orderId: body.orderId, category: body.category,
        status: 'open', createdAt: timestamp, lastActivityAt: timestamp,
      };
      return reply({ conversation }, 201);
    }
    if (path === '/api/support/conversations') {
      const status = new URL(request.url()).searchParams.get('status');
      const focusedOrderId = new URL(request.url()).searchParams.get('orderId');
      return reply({ conversations: conversation && (!status || status === conversation.status) && (!focusedOrderId || focusedOrderId === conversation.orderId) ? [conversation] : [], nextBefore: null });
    }
    if (path.endsWith('/messages') && request.method() === 'POST') {
      const body = request.postDataJSON();
      attempts.push(body.clientMessageId);
      if (role === 'customer' && attempts.length === 1) return reply({ message: 'Try again' }, 503);
      const message = { id: '000000000000000000000051', conversationId, senderRole: role, text: body.text, createdAt: timestamp, clientMessageId: body.clientMessageId };
      messages.push(message);
      if (role === 'admin') pendingMessages = 0;
      return reply({ message }, 201);
    }
    if (path.endsWith('/messages')) return reply({ messages, nextBefore: null, nextAfter: null, expired: false });
    if (path.endsWith('/close')) {
      conversation = { ...conversation, status: 'closed', resolutionSummary: request.postDataJSON().resolutionSummary };
      return reply({ conversation });
    }
    if (path === `/api/support/conversations/${conversationId}`) return reply({ conversation });
    return reply({ message: 'Unexpected support route' }, 501);
  });
  return { attempts };
}

test('customer starts order chat and retries a failed send with the same ID', async ({ context, page }) => {
  const { attempts } = await setupSupport({ context, page }, 'customer');
  await page.goto(`/support/order/${orderId}`);
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const element of [page.getByRole('heading', { name: 'Contact Support' }), page.getByText('Your order', { exact: true }), page.getByRole('link', { name: /Back to orders/ })]) {
      await expect(element).toBeVisible();
      const contrast = await element.evaluate(node => {
        const luminance = color => {
          const [r, g, b] = color.match(/[\d.]+/g).map(Number).slice(0, 3).map(value => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const foreground = luminance(getComputedStyle(node).color);
        let surface = node;
        while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement;
        const background = luminance(surface ? getComputedStyle(surface).backgroundColor : 'rgb(255, 255, 255)');
        return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.getByRole('button', { name: 'Start chat' }).click();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Where is my pickup?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('alert')).toContainText('Try again');
  const retryResponse = page.waitForResponse((response) =>
    response.url().endsWith(`/api/support/conversations/${conversationId}/messages`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Send message' }).click();
  expect((await retryResponse).status()).toBe(201);
  await expect(page.getByText('Where is my pickup?')).toBeVisible();
  await expect.poll(() => attempts.length).toBe(2);
  expect(attempts[0]).toBe(attempts[1]);
});

test('admin replies and closes a support conversation with a summary', async ({ context, page }) => {
  await setupSupport({ context, page }, 'admin');
  await page.goto('/admin');
  const chatBadge = page.getByRole('button', { name: /Open support chat for order 00000032/ });
  await expect(chatBadge).toHaveText('+2', { timeout: 30000 });
  await chatBadge.click();
  await expect(page.getByRole('button', { name: 'All conversations' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Demo Customer.*Order #00000032/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Demo Customer', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('We will confirm the day.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('We will confirm the day.')).toBeVisible();
  await page.getByRole('button', { name: 'Orders Management' }).click();
  await expect(chatBadge).toHaveText('Chat');
  await chatBadge.click();
  await page.getByRole('textbox', { name: 'Resolution summary' }).fill('Pickup day confirmed.');
  await page.getByRole('button', { name: 'Close conversation' }).click();
  await expect(page.getByText('Pickup day confirmed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Orders Management' }).click();
  await expect(chatBadge).toHaveCount(0);
});
