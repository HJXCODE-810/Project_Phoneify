const { test, expect } = require('@playwright/test');
const { mockDemoApi, customer } = require('./demo-api.cjs');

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
      return reply({ conversations: conversation && (!status || status === conversation.status) ? [conversation] : [], nextBefore: null });
    }
    if (path.endsWith('/messages') && request.method() === 'POST') {
      const body = request.postDataJSON();
      attempts.push(body.clientMessageId);
      if (role === 'customer' && attempts.length === 1) return reply({ message: 'Try again' }, 503);
      const message = { id: '000000000000000000000051', conversationId, senderRole: role, text: body.text, createdAt: timestamp, clientMessageId: body.clientMessageId };
      messages.push(message);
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
  await page.getByRole('button', { name: 'Support Inbox' }).click();
  await page.getByRole('button', { name: /Order #00000032/ }).click();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill('We will confirm the day.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('We will confirm the day.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Resolution summary' }).fill('Pickup day confirmed.');
  await page.getByRole('button', { name: 'Close conversation' }).click();
  await expect(page.getByText('Pickup day confirmed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message' })).toHaveCount(0);
});
