const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const esbuild = require('../../frontend/node_modules/esbuild');
const React = require('../../frontend/node_modules/react');

const frontend = path.resolve(__dirname, '../../frontend');
function loadModule(relative, imports = {}) {
  const filename = path.join(frontend, relative);
  const source = fs.readFileSync(filename, 'utf8');
  if (filename.endsWith('.json')) return JSON.parse(source);
  const { code } = esbuild.transformSync(source, {
    loader: filename.endsWith('.jsx') ? 'jsx' : 'js', format: 'cjs', define: { 'import.meta.env': '{}' },
  });
  const module = { exports: {} };
  const context = {
    module, exports: module.exports, React,
    URL,
    console: { warn() {}, log() {}, error() {} },
    require(name) {
      if (name in imports) return imports[name];
      const base = path.resolve(path.dirname(filename), name);
      const resolved = path.extname(base)
        ? base
        : ['.js', '.jsx', '.json'].map((extension) => `${base}${extension}`).find((candidate) => fs.existsSync(candidate));
      return loadModule(path.relative(frontend, resolved || base), imports);
    },
  };
  vm.runInNewContext(code, context, { filename });
  return module.exports;
}

test('account navigation selects the dashboard for each role', () => {
  const { getAccountHome } = loadModule('src/utils/authNavigation.js');
  assert.equal(getAccountHome('customer'), '/dashboard');
  assert.equal(getAccountHome('admin'), '/admin');
  assert.equal(getAccountHome('executive'), '/executive/dashboard');
});

test('429 cooldown prevents additional API requests without replaying mutations or blocking ARIA voice quotas', () => {
  const { createRateLimitTracker, retryAfterMs, retryQuery } = loadModule('src/utils/apiRateLimit.js');
  const tracker = createRateLimitTracker();
  const now = 1_000_000;
  const config = { url: '/api/admin/orders', method: 'get' };
  const error = { config, response: { status: 429, headers: { 'retry-after': '60' }, data: 'Too many requests' } };
  tracker.record(error, now);
  assert.equal(error.rateLimitUntil, now + 60_000);
  assert.equal(retryQuery(0, error), false);
  assert.equal(retryQuery(0, { response: { status: 503 } }), true);
  assert.equal(retryQuery(1, { response: { status: 503 } }), false);
  assert.equal(tracker.blocked({ url: '/api/admin/settings', method: 'post' }, now + 1000).response.status, 429);
  assert.equal(tracker.blocked({ url: '/api/phones', method: 'get' }, now + 1000), null);
  assert.equal(tracker.blocked(config, now + 60_000), null);
  assert.equal(retryAfterMs({ headers: { 'retry-after': new Date(now + 90000).toUTCString() } }, now), 90000);
  const voice = { config: { url: '/api/aria/session', method: 'post' }, response: { status: 429, data: { message: 'Voice limit reached' } } };
  tracker.record(voice, now);
  assert.equal(voice.response.data.message, 'Voice limit reached');
  assert.equal(tracker.blocked({ url: '/api/aria/query', method: 'post' }, now), null);
  tracker.record({ config, response: { status: 429, headers: {}, data: { scope: 'ip', retryAfterSeconds: 45 } } }, now);
  assert.equal(tracker.blocked({ url: '/api/phones', method: 'get' }, now).response.status, 429);
  assert.equal(tracker.blocked({ url: '/api/aria/query', method: 'post' }, now), null);
});

test('hosted API config uses the configured Render origin, never the Vite local override', () => {
  const { resolveApiBase, isTrustedApiPath } = loadModule('src/utils/apiBase.js');
  const { requestScope } = loadModule('src/utils/apiRateLimit.js');
  const hosted = 'https://phoneify-api.example.test';
  const page = 'https://phoneify.example.test/admin';
  const local = 'http://localhost:4000';
  assert.equal(resolveApiBase({ DEV: false, VITE_API_BASE: hosted, VITE_API_LOCAL_URL: local }, page), hosted);
  assert.equal(resolveApiBase({ DEV: false, VITE_API_URL: hosted }, page), hosted);
  assert.equal(resolveApiBase({ DEV: false, VITE_API_LOCAL_URL: local }, page), null);
  assert.equal(resolveApiBase({ DEV: false, VITE_API_BASE: local }, page), null);
  assert.equal(resolveApiBase({ DEV: true, VITE_API_LOCAL_URL: local, VITE_API_BASE: hosted }, 'http://localhost:5173'), local);
  assert.equal(resolveApiBase({ DEV: true }), local);
  assert.equal(resolveApiBase({ DEV: false, VITE_API_BASE: 'https://user:password@example.test' }, page), null);
  assert.equal(isTrustedApiPath('/api/admin/orders?page=1', hosted), true);
  assert.equal(isTrustedApiPath('/health', hosted), true);
  for (const path of ['https://attacker.example/api/orders', '//attacker.example/api/orders', '/api/../../private', '/api/\\\\attacker.example']) {
    assert.equal(isTrustedApiPath(path, hosted), false);
  }
  for (const baseURL of [hosted, local]) {
    assert.equal(requestScope({ baseURL, url: '/api/admin/orders?page=1', method: 'get' }), 'admin');
    assert.equal(requestScope({ baseURL, url: '/api/sell/catalog', method: 'get' }), 'public');
  }
  assert.equal(requestScope({ url: hosted + '/api/aria/query', method: 'post' }), 'aria');
  assert.equal(requestScope({ baseURL: hosted, url: '/health' }), null);
});

test('admin action queue derives exclusive, legal actions with cancellation precedence', () => {
  const { buildAdminActionQueue, getAdminOrderAction } = loadModule('src/utils/adminActionQueue.js');
  const purchase = { _id: 'purchase', status: 'pending', isTradeIn: false };
  const inspection = { _id: 'inspection', isTradeIn: true, status: 'in-verification', tradeInDetails: {
    verification: { revisedPrice: 8000 }, priceApproval: { approvalStatus: 'pending' },
  } };
  const counter = { _id: 'counter', isTradeIn: true, status: 'awaiting-customer-approval', tradeInDetails: {
    negotiation: { isActive: true, history: [{ offeredBy: 'customer', response: 'pending', amount: 7700 }] },
  } };
  const final = { _id: 'final', isTradeIn: true, status: 'awaiting-final-approval', tradeInDetails: {
    negotiation: { status: 'agreed', finalAgreedAmount: 7700 },
  } };
  const cancellation = { ...counter, _id: 'cancellation', tradeInDetails: { ...counter.tradeInDetails, cancellationRequest: { status: 'requested' } } };
  const orders = [purchase, inspection, counter, final, cancellation,
    { ...final, _id: 'closed', status: 'completed', tradeInDetails: cancellation.tradeInDetails },
    { ...purchase, _id: 'assigned', status: 'assigned', executiveId: 'executive' },
    { ...counter, _id: 'waiting-on-member', tradeInDetails: { negotiation: { isActive: true, history: [{ offeredBy: 'admin', response: 'pending' }] } } },
    { ...inspection, _id: 'missing-inspection', tradeInDetails: { priceApproval: { approvalStatus: 'pending' } } },
    { ...final, _id: 'mismatch', tradeInDetails: { ...final.tradeInDetails, verification: { imeiMatchesDeclared: false } } },
  ];
  const { queue, counts } = buildAdminActionQueue(orders);
  assert.deepEqual(JSON.parse(JSON.stringify(counts)), { cancellation: 1, final: 1, counter: 1, inspection: 1, assignment: 1 });
  assert.equal(queue.length, 5);
  assert.equal(queue[0].order._id, 'cancellation');
  assert.equal(new Set(queue.map(item => item.order._id)).size, 5);
  assert.equal(getAdminOrderAction({ ...inspection, tradeInDetails: { ...inspection.tradeInDetails, negotiation: { isActive: true } } }), null);
  assert.equal(getAdminOrderAction({ ...purchase, status: 'delivered' }), null);
});

test('loading and saving existing GB/TB unit drafts preserves storage', () => {
  const { createInventoryDraft } = loadModule('src/utils/inventoryDraft.js');
  const { formatStorageLabel } = loadModule('src/utils/phoneStorage.js');
  for (const [storage, expected] of [['128GB', '128 GB'], ['512 GB', '512 GB'], ['1TB', '1 TB']]) {
    const draft = createInventoryDraft({ storage });
    assert.equal(formatStorageLabel(draft.storageAmount, draft.storageUnit), expected);
  }
});

test('missing listing fields are explicit and restocking never copies checked evidence', () => {
  const { listingEvidenceRows, copyListingDetails } = loadModule('src/utils/listingEvidence.js');
  const details = [{ label: 'Age', value: '2 years', evidence: 'admin-checked', checkMethod: 'Receipt', checkedAt: '2026-12-12' }, { label: 'Color', value: 'Black' }];
  const rows = listingEvidenceRows(details);
  assert.equal(rows.filter((row) => row.missing).length, 3);
  assert.equal(rows.some((row) => row.missing && row.label === 'Device age'), false);
  assert.equal(listingEvidenceRows([]).filter((row) => row.missing).length, 4);
  const copy = copyListingDetails(details);
  assert.ok(copy.every((detail) => detail.evidence === 'admin-entered' && detail.checkMethod === '' && !detail.checkedAt));
});

test('buyer evidence renders checked claims only with provenance, missing values and escaped content', () => {
  const { renderToStaticMarkup } = require('../../frontend/node_modules/react-dom/server');
  const { default: ListingEvidence } = loadModule('src/components/ListingEvidence.jsx');
  const markup = renderToStaticMarkup(React.createElement(ListingEvidence, { details: [
    { label: 'Battery health', value: '86%', evidence: 'admin-checked', checkMethod: 'Read Settings', checkedAt: '2026-12-12T00:00:00Z' },
    { label: 'Color', value: '<script>bad()</script>' },
  ] }));
  assert.match(markup, /Checked by admin/);
  assert.match(markup, /How checked:.*Read Settings/);
  assert.match(markup, /Admin-entered/);
  assert.match(markup, /Not provided/);
  assert.doesNotMatch(markup, /Admin-entered details come from the listing|Checks apply only to the detail shown/);
  assert.equal(markup.includes('<script>'), false);
});

test('protected routes send each authenticated role to a permitted dashboard', () => {
  let role;
  const { default: guard } = loadModule('src/components/ProtectedRoute.jsx', {
    'react-router-dom': { Navigate: 'Navigate' }, '../api/client': { getUser: () => role ? { role } : null },
  });
  for (const [value, target] of [['executive', '/executive/dashboard'], ['admin', '/admin'], [null, '/login']]) {
    role = value;
    assert.equal(guard({ allowedRoles: ['customer'] }).props.to, target);
  }
});

test('API transport never automatically replays failed stock or order mutations', async () => {
  let rejectResponse;
  let retries = 0;
  const api = {
    interceptors: { request: { use() {} }, response: { use(_, rejection) { rejectResponse = rejection; } } },
    request() { retries += 1; return Promise.resolve({}); },
  };
  loadModule('src/api/client.js', { axios: { create: () => api } });
  for (const method of ['post', 'patch', 'delete']) {
    const error = { config: { method }, code: 'ECONNABORTED', message: 'timeout' };
    await assert.rejects(rejectResponse(error), (result) => result === error);
  }
  assert.equal(retries, 0);
  await rejectResponse({ config: { method: 'get' }, code: 'ECONNABORTED', message: 'timeout' });
  assert.equal(retries, 1);
});

test('navbar and footer internal links have registered pages and no placeholder anchors', () => {
  const app = fs.readFileSync(path.join(frontend, 'src/App.jsx'), 'utf8');
  const routes = new Set([...app.matchAll(/path\s*=\s*"([^"]+)"/g)].map((entry) => entry[1]));
  for (const file of ['Navbar.jsx', 'Footer.jsx']) {
    const source = fs.readFileSync(path.join(frontend, 'src/components', file), 'utf8');
    for (const match of source.matchAll(/to="(\/[^\"]*)"/g)) assert.ok(routes.has(match[1]), match[1]);
    assert.equal(source.includes('href="#"'), false);
  }
  assert.ok(routes.has('*'));
});

test('information pages render within the patched router', () => {
  const router = require('../../frontend/node_modules/react-router-dom');
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Page } = loadModule('src/pages/InformationPage.jsx', { 'react-router-dom': router });
  for (const page of ['about', 'privacy', 'terms', 'cookies']) {
    const html = renderToString(React.createElement(router.MemoryRouter, null, React.createElement(Page, { page })));
    assert.ok(html.includes('<h1'));
    assert.ok(html.includes('href="/buy"'));
  }
});

test('trade-in history matches populated IDs and legacy model names without mixing purchases', () => {
  const { getModelTradeIns, getCompletedDealPrice } = loadModule('src/utils/tradeInInventory.js');
  const device = { _id: 'device-11', model: 'iPhone 11', displayName: 'Apple iPhone 11' };
  const orders = [
    { _id: 'a', isTradeIn: true, status: 'completed', tradeInDetails: { deviceId: { _id: 'device-11' }, priceApproval: { finalApprovedPrice: 12500 } } },
    { _id: 'b', isTradeIn: true, status: 'cancelled', tradeInDetails: { model: 'Apple iPhone 11' } },
    { _id: 'c', isTradeIn: false, tradeInDetails: { model: 'iPhone 11' } },
    { _id: 'd', isTradeIn: true, tradeInDetails: { deviceId: 'other', model: 'iPhone 11' } },
    { _id: 'e', isTradeIn: true, tradeInDetails: { model: 'iPhone 11 Pro' } },
  ];
  assert.equal(getModelTradeIns(device, orders).map((order) => order._id).join(','), 'a,b');
  assert.equal(getCompletedDealPrice(orders[0]), 12500);
  assert.equal(getCompletedDealPrice({ ...orders[0], status: 'awaiting-final-approval' }), null);
  assert.equal(getCompletedDealPrice({ status: 'completed', tradeInDetails: { calculatedPrice: 9000 } }), null);
  assert.equal(getCompletedDealPrice({ status: 'completed', tradeInDetails: { priceApproval: { finalApprovedPrice: 0 } } }), 0);
});

test('trade-in workspace renders received counts and excludes buy-only catalog models', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Workspace } = loadModule('src/components/TradeInManagement.jsx', {
    react: React, '../pages/SellPricingPage': { default: () => null },
  });
  const html = renderToString(React.createElement(Workspace, {
    devices: [{ _id: '11', model: 'iPhone 11', variants: [], hasSellCatalogEntry: true }, { _id: '13', model: 'BUY ONLY MODEL', hasSellCatalogEntry: false }],
    orders: [{ isTradeIn: true, status: 'completed', tradeInDetails: { deviceId: '11', priceApproval: { finalApprovedPrice: 15000 } } }],
  }));
  assert.ok(html.includes('Phones acquired'));
  assert.ok(html.includes('15,000'));
  assert.ok(html.includes('View orders &amp; deals'));
  assert.equal(html.includes('BUY ONLY MODEL'), false);
  assert.equal(html.includes('Buy Page Stock'), false);
});

test('customer and executive answer controls share validation and remove contradictory selections', () => {
  const frontendRules = loadModule('src/utils/sellPricing.js');
  const backendRules = require('../src/services/sellPricingService');
  const questions = [
    { key: 'screen-condition', multiSelect: true, options: [{ key: 'mint-screen' }, { key: 'touch-issues' }] },
    { key: 'accessories', multiSelect: true, options: [{ key: 'has-box' }, { key: 'missing-box' }, { key: 'has-charger' }, { key: 'missing-charger' }] },
  ];
  for (const answers of [{}, { 'screen-condition': ['mint-screen'], accessories: ['has-box'] }, { 'screen-condition': ['mint-screen', 'touch-issues'], accessories: ['has-box', 'has-charger'] }, { 'screen-condition': ['touch-issues'], accessories: ['missing-box', 'has-charger'] }]) {
    assert.equal(JSON.stringify(frontendRules.validateSellAnswers(answers, questions)), JSON.stringify(backendRules.validateSellAnswers(answers, questions)));
  }
  assert.equal(frontendRules.toggleSellAnswer(questions[0], ['mint-screen'], 'touch-issues').join(','), 'touch-issues');
  assert.equal(frontendRules.toggleSellAnswer(questions[0], ['touch-issues'], 'mint-screen').join(','), 'mint-screen');
  assert.equal(frontendRules.toggleSellAnswer(questions[1], ['has-box', 'has-charger'], 'missing-box').join(','), 'has-charger,missing-box');
});

test('price stages preserve zero values and never present estimates as approved prices', () => {
  const { getTradeInPrices, formatTradeInMoney, getIdVerificationLabel } = loadModule('src/utils/tradeInPresentation.js');
  const order = { status: 'pending', tradeInDetails: { basePrice: 60000, calculatedPrice: 55776, priceApproval: { finalApprovedPrice: 49000 } } };
  assert.equal(getTradeInPrices(order).amount, 55776);
  assert.equal(getTradeInPrices(order).approved, undefined);
  assert.equal(getTradeInPrices({ ...order, status: 'completed' }).amount, 49000);
  assert.equal(getTradeInPrices({ status: 'completed', tradeInDetails: { calculatedPrice: 50000 } }).amount, undefined);
  assert.equal(formatTradeInMoney(0), '₹0');
  assert.equal(formatTradeInMoney(undefined), 'Not recorded');
  assert.match(getIdVerificationLabel({ isUploaded: true, verifiedByAdmin: false }), /awaiting verification/);
  assert.equal(getIdVerificationLabel({ isUploaded: true, verifiedByAdmin: true }), 'ID verified');
});

test('trade-in price summaries show the final amount consistently in compact and detailed views', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Summary } = loadModule('src/components/TradeInPriceSummary.jsx');
  const order = { status: 'completed', tradeInDetails: { calculatedPrice: 55776, priceApproval: { finalApprovedPrice: 49000 } } };
  for (const compact of [true, false]) {
    const html = renderToString(React.createElement(Summary, { order, compact }));
    assert.ok(html.includes('Final approved amount'));
    assert.ok(html.includes('49,000'));
  }
});

test('completed trade-in price history keeps the first admin offer and shows all three settled amounts', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { getTradeInPrices } = loadModule('src/utils/tradeInPresentation.js');
  const { default: Summary } = loadModule('src/components/TradeInPriceSummary.jsx');
  const order = {
    status: 'completed',
    tradeInDetails: {
      calculatedPrice: 124600,
      priceApproval: { beforeVisitPrice: 124600, afterVisitPrice: 95100, finalApprovedPrice: 95475, approvalStatus: 'approved' },
      negotiation: {
        finalAgreedAmount: 95475,
        history: [
          { offeredBy: 'admin', amount: 96000, response: 'countered' },
          { offeredBy: 'customer', amount: 95475, response: 'countered' },
          { offeredBy: 'admin', amount: 95100, response: 'countered' },
          { offeredBy: 'customer', amount: 95475, response: 'accepted' },
        ],
      },
    },
  };

  assert.equal(getTradeInPrices(order).initialAdminOffer, 96000);
  for (const compact of [false, true]) {
    const html = renderToString(React.createElement(Summary, { order, compact }));
    assert.ok(html.includes('Original admin offer'));
    assert.ok(html.includes('96,000'));
    assert.ok(html.includes('Member-agreed amount'));
    assert.ok(html.includes('95,475'));
    assert.ok(html.includes('Final approved amount'));
    assert.equal(html.includes('Inspection value'), false);
  }

  const awaitingApprovalHtml = renderToString(React.createElement(Summary, {
    order: { ...order, status: 'awaiting-final-approval' }, compact: true,
  }));
  assert.ok(awaitingApprovalHtml.includes('Original admin offer'));
  assert.ok(awaitingApprovalHtml.includes('Member-agreed amount'));
  assert.equal(awaitingApprovalHtml.includes('Final approved amount'), false);
});

test('legacy completed trade-ins omit an unrecorded admin offer instead of reconstructing one', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Summary } = loadModule('src/components/TradeInPriceSummary.jsx');
  const order = {
    status: 'completed',
    tradeInDetails: { priceApproval: { afterVisitPrice: 95475, finalApprovedPrice: 95475, approvalStatus: 'approved' }, negotiation: { finalAgreedAmount: 95475, history: [] } },
  };
  const html = renderToString(React.createElement(Summary, { order }));
  assert.equal(html.includes('Original admin offer'), false);
  assert.ok(html.includes('Member-agreed amount'));
  assert.ok(html.includes('Final approved amount'));
});

test('completed trade-in bill contains the saved price story, escapes member text, and opens print-to-PDF', () => {
  const { buildTradeInBillHtml, canGenerateTradeInBill, openTradeInBill } = loadModule('src/utils/tradeInBill.js');
  const order = {
    _id: 'order-1234abcd',
    status: 'completed',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    customerId: { name: '<script>alert("x")</script>' },
    tradeInDetails: {
      model: 'Apple iPhone 17 Pro', storage: '512 GB', calculatedPrice: 124600,
      priceApproval: { beforeVisitPrice: 124600, finalApprovedPrice: 95475, approvalStatus: 'approved' },
      negotiation: {
        finalAgreedAmount: 95475,
        history: [{ offeredBy: 'admin', amount: 96000 }, { offeredBy: 'customer', amount: 95475, response: 'accepted' }],
      },
    },
  };
  const html = buildTradeInBillHtml(order);
  assert.equal(canGenerateTradeInBill(order), true);
  assert.match(html, /Trade-in Final Bill/);
  assert.match(html, /Original admin offer<\/th><td>₹96,000/);
  assert.match(html, /Member-agreed amount<\/th><td>₹95,475/);
  assert.match(html, /Final approved amount<\/th><td>₹95,475/);
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.equal(html.includes('<script>alert("x")</script>'), false);
  assert.match(html, /@media print/);
  assert.match(html, /Print \/ Save as PDF/);
  assert.equal(canGenerateTradeInBill({ ...order, status: 'awaiting-final-approval' }), false);
  assert.equal(canGenerateTradeInBill({ ...order, tradeInDetails: { ...order.tradeInDetails, priceApproval: {} } }), false);

  let loadHandler;
  let printed = false;
  const printWindow = {
    document: { open() {}, write(content) { this.content = content; }, close() {}, getElementById() { return { addEventListener() {} }; } },
    addEventListener(event, handler) { if (event === 'load') loadHandler = handler; },
    focus() {},
    print() { printed = true; },
  };
  assert.equal(openTradeInBill(order, { open: () => printWindow }), true);
  assert.ok(printWindow.document.content.includes('Phoneify Trade-in Bill'));
  loadHandler();
  assert.equal(printed, true);
  assert.equal(openTradeInBill(order, { open: () => null }), false);
});

test('executive phone images try Cloudinary first, then the matching local image, then an inline placeholder', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: PhoneCatalogImage, getPhoneImageCandidates, getNextPhoneImageSource } = loadModule(
    'src/components/PhoneCatalogImage.jsx',
    { react: React }
  );
  const cloudinaryUrl = 'https://res.cloudinary.com/phoneify/image/upload/iphone-17-pro-max.jpg';
  const candidates = getPhoneImageCandidates({ model: 'Apple iPhone 17 Pro Max', coverImage: cloudinaryUrl }, 240);
  const optimizedCloudinaryUrl = 'https://res.cloudinary.com/phoneify/image/upload/f_auto,q_auto,c_limit,w_240/iphone-17-pro-max.jpg';
  const localFallback = '/iphones/iphone-17-pro-max.avif';

  assert.equal(candidates.join('|'), `${optimizedCloudinaryUrl}|${localFallback}`);
  assert.equal(getNextPhoneImageSource(candidates, []), optimizedCloudinaryUrl);
  assert.equal(getNextPhoneImageSource(candidates, [optimizedCloudinaryUrl]), localFallback);
  assert.equal(getNextPhoneImageSource(candidates, [optimizedCloudinaryUrl, localFallback]), null);

  const cloudinaryHtml = renderToString(React.createElement(PhoneCatalogImage, {
    model: 'Apple iPhone 17 Pro Max',
    coverImage: cloudinaryUrl,
    label: 'Apple iPhone 17 Pro Max',
    width: 240,
  }));
  assert.ok(cloudinaryHtml.includes(optimizedCloudinaryUrl));

  const fallbackHtml = renderToString(React.createElement(PhoneCatalogImage, { model: 'Unmapped model', label: 'Unmapped phone' }));
  assert.match(fallbackHtml, /^<svg\b/);
  assert.match(fallbackHtml, /aria-label="Unmapped phone image unavailable"/);
  assert.doesNotMatch(fallbackHtml, /<img(?:\s|>)/);
});

test('catalog combines storage, condition, model and price without changing selected units or stock totals', () => {
  const { filterCatalog, getCatalogFilterOptions } = loadModule('src/utils/filterCatalog.js');
  const offer = (condition, price, availableUnits, id) => ({ condition, price, availableUnits, totalUnits: availableUnits + 1, samplePhone: { _id: id } });
  const variant = (storageLabel, offers) => ({ storageLabel, offers });
  const products = [{ model: 'iPhone 16 Plus', variants: [
    variant('1 TB', [offer('Good', 65000, 0, 'tb')]),
    variant('512 GB', [offer('Good', 45000, 2, '512')]),
    variant('Unknown storage', [offer('Good', 10000, 1, 'unknown')]),
    variant('128 GB', [offer('Good', 35000, 0, '128g'), offer('Excellent', 36000, 1, '128e')]),
    variant('64 GB', [offer('Good', 18000, 1, '64')]),
    variant('256 GB', [offer('Good', 40000, 2, '256')]),
  ] }];
  const original = JSON.stringify(products);
  const sorted = filterCatalog(products, '', 'all');
  assert.equal(sorted[0].variants.map(v => v.storageLabel).join(','), '64 GB,128 GB,256 GB,512 GB,1 TB,Unknown storage');
  const options = getCatalogFilterOptions(products);
  assert.equal(options.storage.join(','), '64 GB,128 GB,256 GB,512 GB,1 TB');
  assert.equal(options.conditions.map(c => c.value).join(','), 'excellent,good');
  const filtered = filterCatalog(products, '16 plus', '20to40', { storage: '128GB', condition: 'good' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].availableUnits, 0);
  assert.equal(filtered[0].totalUnits, 1);
  assert.equal(filtered[0].isAvailable, false);
  assert.equal(filtered[0].variants[0].offers[0].samplePhone._id, '128g');
  assert.equal(filterCatalog(products, '16 plus', '20to40', { storage: '128 GB', condition: 'excellent' })[0].variants[0].offers[0].samplePhone._id, '128e');
  assert.equal(filterCatalog(products, '16 plus', '20to40', { storage: '256 GB', condition: 'good' }).length, 0);
  assert.equal(filterCatalog(products, '', 'all', { storage: '1024 GB' })[0].variants[0].storageLabel, '1 TB');
  assert.equal(JSON.stringify(products), original);
});

test('missing exact catalog images use labeled neutral placeholder rather than another model', () => {
  const { default: PhoneCatalogImage, getPhoneImageCandidates } = loadModule('src/components/PhoneCatalogImage.jsx', { react: React });
  const { iphoneImages } = loadModule('src/config/phoneImages.js');
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  for (const image of Object.values(iphoneImages)) assert.ok(fs.existsSync(path.join(frontend, 'public', image)));
  for (const model of ['iPhone 16 Plus', 'iPhone SE 2020', 'iPhone SE 2022']) {
    assert.equal(getPhoneImageCandidates({ model, coverImage: '/iphones/default-iphone.svg' }).length, 0);
    const html = renderToString(React.createElement(PhoneCatalogImage, { model, showUnavailableLabel: true }));
    assert.match(html, /Image unavailable/);
    assert.doesNotMatch(html, /<img(?:\s|>)/);
  }
  assert.equal(getPhoneImageCandidates({ model: 'Apple iPhone 13', coverImage: '/iphones/default-iphone.svg' })[0], '/iphones/iphone-13.avif');
});

test('executive member answers render with dark text on white cards', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: DeclaredAnswers } = loadModule('src/components/ExecutiveDeclaredAnswers.jsx');
  const html = renderToString(React.createElement(DeclaredAnswers, {
    questions: [{ key: 'screen', title: 'Screen condition', options: [{ key: 'original', label: 'Original screen, no issues' }] }],
    answers: { screen: 'original' },
  }));

  assert.match(html, /bg-white p-3 text-sm text-gray-900/);
  assert.match(html, /font-semibold text-gray-900/);
  assert.match(html, /text-gray-800/);
  assert.match(html, /Original screen, no issues/);
});

test('executive Kanban columns use order status and hide task actions after pickup or closure', () => {
  const { groupExecutiveOrdersByStatus, getExecutiveTaskDisplayStatus } = loadModule('src/utils/executiveOrderBoard.js');
  const orders = [
    { _id: 'a', status: 'assigned', taskStatus: 'completed' },
    { _id: 'b', status: 'awaiting-final-approval' },
    { _id: 'c', status: 'completed' },
    { _id: 'd', status: 'cancelled-by-customer' },
  ];
  const columns = groupExecutiveOrdersByStatus(orders);
  assert.deepEqual(columns.find((column) => column.key === 'assigned').orders.map((order) => order._id), ['a']);
  assert.deepEqual(columns.find((column) => column.key === 'awaiting-final-approval').orders.map((order) => order._id), ['b']);
  assert.deepEqual(columns.find((column) => column.key === 'completed').orders.map((order) => order._id), ['c']);
  assert.deepEqual(columns.find((column) => column.key === 'cancelled').orders.map((order) => order._id), ['d']);

  assert.equal(getExecutiveTaskDisplayStatus({ status: 'in-progress', taskType: 'pickup' }, { isTradeIn: true, status: 'in-verification' }), 'completed');
  assert.equal(getExecutiveTaskDisplayStatus({ status: 'in-progress', taskType: 'pickup' }, { isTradeIn: true, status: 'completed' }), 'completed');
  assert.equal(getExecutiveTaskDisplayStatus({ status: 'in-progress', taskType: 'pickup' }, { isTradeIn: true, status: 'cancelled-by-customer' }), 'cancelled');
  assert.equal(getExecutiveTaskDisplayStatus({ status: 'in-progress', taskType: 'pickup' }, { isTradeIn: true, status: 'assigned' }), 'in-progress');
});

test('status editor exposes only dedicated purchase cancellation and preserves locked trade-in state', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Status, getOrderStatusLockReason } = loadModule('src/components/OrderStatusAction.jsx', { react: React });
  const html = (order) => renderToString(React.createElement(Status, { order, onChange() {} }));
  const purchase = html({ isTradeIn: false, status: 'assigned' });
  assert.match(purchase, /value="assigned" selected/);
  assert.match(purchase, /value="cancelled"/);
  assert.doesNotMatch(purchase, /value="delivered"|value="in-verification"|disabled=""/);
  const tradeIn = html({ isTradeIn: true, status: 'awaiting-customer-approval' });
  assert.match(tradeIn, /disabled=""/);
  assert.match(tradeIn, /value="awaiting-customer-approval" selected/);
  assert.doesNotMatch(tradeIn, /value="pending"|value="completed"/);
  assert.match(getOrderStatusLockReason({ isTradeIn: true, status: 'awaiting-final-approval',
    tradeInDetails: { cancellationRequest: { status: 'requested' } } }), /cancellation/);
});

test('role-aware price summaries show the saved inspection and never show a completed or cancelled active offer', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Summary } = loadModule('src/components/TradeInPriceSummary.jsx');
  const { getTradeInPrices } = loadModule('src/utils/tradeInPresentation.js');
  const { presentOrder } = require('../src/services/orderPresentation');
  const order = { isTradeIn: true, status: 'in-verification', tradeInDetails: {
    basePrice: 10000, calculatedPrice: 10000, rawAnswers: { screen: 'good' },
    conditionRuleSnapshot: [{ key: 'screen', title: 'Screen', options: [
      { key: 'good', label: 'Good', penaltyType: 'flat', penaltyValue: 0 },
      { key: 'cracked', label: 'Cracked', penaltyType: 'flat', penaltyValue: 2000 },
    ] }],
    verification: { verifiedAt: new Date(), revisedPrice: 8000, actualAnswers: { screen: 'cracked' } },
    priceApproval: { beforeVisitPrice: 10000, afterVisitPrice: 8000, approvalStatus: 'pending' },
  } };
  const render = (o) => renderToString(React.createElement(Summary, { order: o }));
  assert.doesNotMatch(render(presentOrder(order)), /8,000|Cracked/);
  assert.match(renderToString(React.createElement(Summary, { order: presentOrder(order, { admin: true }), admin: true })), /8,000/);
  order.status = 'awaiting-customer-approval';
  order.tradeInDetails.priceApproval = { ...order.tradeInDetails.priceApproval, approvalStatus: 'offer-sent', afterVisitPrice: 7800 };
  order.tradeInDetails.negotiation = { isActive: true, status: 'admin-countered', history: [{ offeredBy: 'admin', amount: 7800, response: 'pending' }] };
  const released = presentOrder(order);
  const visible = render(released);
  for (const expected of ['10,000', '8,000', '7,800', 'Cracked', '2,000']) assert.ok(visible.includes(expected));
  assert.equal(getTradeInPrices({ ...released, status: 'cancelled' }).proposed, undefined);
  order.status = 'completed';
  order.tradeInDetails.negotiation.finalAgreedAmount = 7700;
  order.tradeInDetails.negotiation.isActive = false;
  order.tradeInDetails.priceApproval.approvalStatus = 'approved';
  order.tradeInDetails.priceApproval.finalApprovedPrice = 7700;
  const completed = presentOrder(order);
  assert.equal(getTradeInPrices(completed).inspection, 8000);
  assert.equal(getTradeInPrices(completed).approved, 7700);
  assert.match(render(completed), /payment is not verified here/);
  assert.doesNotMatch(render(completed), /Current admin offer/);
});

test('an unreleased legacy offer cannot appear as a current or agreed amount', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: Summary } = loadModule('src/components/TradeInPriceSummary.jsx');
  const { getTradeInPrices, canRespondToTradeInOffer } = loadModule('src/utils/tradeInPresentation.js');
  const order = {
    status: 'awaiting-customer-approval',
    tradeInDetails: { calculatedPrice: 10000,
      priceApproval: { beforeVisitPrice: 10000, afterVisitPrice: 7800, approvalStatus: 'pending' },
      negotiation: { isActive: true, status: 'admin-countered', finalAgreedAmount: 7700,
        history: [{ offeredBy: 'admin', amount: 7800, response: 'pending' }] } },
    valuation: { inspected: 8000, initialAdminOffer: 7800, agreed: 7700,
      changes: [{ question: 'Screen', before: ['Good'], after: ['Cracked'], deductionChange: 2000 }] },
  };
  assert.equal(canRespondToTradeInOffer(order), false);
  assert.equal(getTradeInPrices(order).amount, 10000);
  for (const key of ['inspection', 'initialAdminOffer', 'proposed', 'agreed']) {
    assert.equal(getTradeInPrices(order)[key], undefined);
  }
  const html = renderToString(React.createElement(Summary, { order }));
  assert.doesNotMatch(html, /7,800|7,700|8,000|Cracked/);
  order.tradeInDetails.priceApproval.approvalStatus = 'offer-sent';
  order.valuation.currentOffer = 7800;
  order.valuation.currentOfferedBy = 'admin';
  assert.equal(canRespondToTradeInOffer(order), true);
  assert.equal(getTradeInPrices(order).amount, 7800);
});

test('write cooldown is shared across writes only, with independent OTP budgets and session reset', () => {
  const { createRateLimitTracker } = loadModule('src/utils/apiRateLimit.js');
  const tracker = createRateLimitTracker();
  const now = 1000;
  const config = { url: '/api/orders', method: 'post' };
  tracker.record({ config, response: { status: 429, data: { code: 'API_RATE_LIMIT', scope: 'write', retryAfterSeconds: 60 } } }, now);
  for (const url of ['/api/admin/orders/status', '/api/sell/submit', '/api/support/conversations/a/messages', '/api/aria/session']) {
    assert.equal(tracker.blocked({ url, method: 'post' }, now).response.status, 429);
  }
  for (const url of ['/api/orders/my', '/api/admin/orders', '/api/support/conversations']) {
    assert.equal(tracker.blocked({ url, method: 'get' }, now), null);
  }
  for (const url of ['/api/sell/quote', '/api/aria/query', '/api/auth/verify-otp']) {
    assert.equal(tracker.blocked({ url, method: 'post' }, now), null);
  }
  tracker.record({ config: { url: '/api/auth/send-otp', method: 'post' }, response: { status: 429, data: { scope: 'auth-send', retryAfterSeconds: 60 } } }, now);
  assert.equal(tracker.blocked({ url: '/api/auth/verify-otp', method: 'post' }, now), null);
  tracker.clearSession();
  assert.equal(tracker.blocked(config, now), null);
  assert.equal(tracker.blocked({ url: '/api/auth/send-otp', method: 'post' }, now).response.status, 429);
  tracker.record({ config, response: { status: 429, data: { scope: 'auth-fail' } } }, now);
  assert.equal(tracker.blocked(config, now), null);
});


test('failed Cloudinary URLs use the matching local fallback across remounts and can recover after cooldown', () => {
  const { getPhoneImageCandidates, getNextPhoneImageSource, rememberPhoneImageFailure } = loadModule('src/components/PhoneCatalogImage.jsx', { react: React });
  const candidates = getPhoneImageCandidates({ model: 'Apple iPhone 13', coverImage: 'https://res.cloudinary.com/phoneify/image/upload/old-iphone13.avif' }, 160);
  const [remote, local] = candidates;
  const now = 1000;
  rememberPhoneImageFailure(remote, now);
  assert.equal(getNextPhoneImageSource(candidates, [], now + 1000), local);
  // A different upload must still be used immediately.
  const updated = getPhoneImageCandidates({ model: 'iPhone 13', coverImage: 'https://res.cloudinary.com/phoneify/image/upload/new-iphone13.avif' }, 160);
  assert.equal(getNextPhoneImageSource(updated, [], now + 1000), updated[0]);
  assert.equal(getNextPhoneImageSource(candidates, [], now + 5 * 60 * 1000), remote);
  rememberPhoneImageFailure(local, now);
  assert.equal(getNextPhoneImageSource([local], [], now + 1000), local);
});


test('known iPhone models use only their canonical local image instead of stale randomly suffixed root Cloudinary copies', () => {
  const { renderToString } = require('../../frontend/node_modules/react-dom/server');
  const { default: PhoneCatalogImage, getPhoneImageCandidates } = loadModule('src/components/PhoneCatalogImage.jsx', { react: React });
  for (const [model, slug] of [
    ['iPhone 11', 'iphone-11'], ['iPhone 11 Pro Max', 'iphone-11-pro-max'],
    ['iPhone 12 Pro', 'iphone-12-pro'], ['Apple iPhone 13', 'iphone-13'],
    ['iPhone 14 Pro', 'iphone-14-pro'], ['iPhone 15 Plus', 'iphone-15-plus'],
    ['iPhone 17 Pro Max', 'iphone-17-pro-max'],
  ]) {
    const coverImage = `https://res.cloudinary.com/phoneify/image/upload/v1769327945/${slug}_abc123.avif`;
    const candidates = getPhoneImageCandidates({ model, coverImage }, 160);
    assert.equal(candidates.join('|'), `/iphones/${slug}.avif`);
    assert.ok(fs.existsSync(path.join(frontend, 'public', candidates[0])));
    const html = renderToString(React.createElement(PhoneCatalogImage, { model, coverImage, width: 160 }));
    assert.ok(html.includes(`src="/iphones/${slug}.avif"`));
    const srcStart = html.indexOf('src="');
    assert.ok(srcStart >= 0);
    const srcEnd = html.indexOf('"', srcStart + 5);
    assert.ok(srcEnd > srcStart);
    const imageUrl = new URL(html.slice(srcStart + 5, srcEnd), 'https://phoneify.test');
    assert.equal(imageUrl.origin, 'https://phoneify.test');
  }
  const custom = 'https://res.cloudinary.com/phoneify/image/upload/v1769327945/phoneify/sell-catalog/iphone-11_abc123.avif';
  const customCandidates = getPhoneImageCandidates({ model: 'iPhone 11', coverImage: custom }, 160);
  assert.ok(customCandidates[0].includes('/phoneify/sell-catalog/iphone-11_abc123.avif'));
  assert.equal(customCandidates[1], '/iphones/iphone-11.avif');
  const unmapped = 'https://res.cloudinary.com/phoneify/image/upload/v1769327945/android_abc123.avif';
  assert.ok(getPhoneImageCandidates({ model: 'Android Example', coverImage: unmapped }, 160)[0].includes('android_abc123.avif'));
});


test('executive active order list matches only assigned non-terminal orders', () => {
  const { getExecutiveActiveOrders } = loadModule('src/utils/executiveOrders.js');
  const id = 'exec-one';
  const orders = [
    { _id: 'pending', executiveId: id, status: 'pending' },
    { _id: 'assigned', executiveId: { _id: id }, status: 'assigned' },
    { _id: 'inspection', executiveId: { _id: id }, status: 'in-verification' },
    { _id: 'approval', executiveId: id, status: 'awaiting-final-approval' },
    ...['completed', 'delivered', 'cancelled', 'cancelled-by-customer'].map(status => ({ _id: status, executiveId: id, status })),
    { _id: 'other', executiveId: 'exec-two', status: 'assigned' },
    { _id: 'unassigned', executiveId: null, status: 'pending' },
  ];
  assert.deepEqual(Array.from(getExecutiveActiveOrders(orders, id), order => order._id), ['pending', 'assigned', 'inspection', 'approval']);
  assert.equal(getExecutiveActiveOrders(orders, undefined).length, 0);
  assert.equal(getExecutiveActiveOrders(orders, 'exec-three').length, 0);
});

test('executive order dialog renders real task status, service day, empty state and order navigation', () => {
  const { renderToStaticMarkup } = require('../../frontend/node_modules/react-dom/server');
  const orderId = '000000000000000000000321';
  let queryOptions;
  const { default: Dialog } = loadModule('src/components/ExecutiveOrdersDialog.jsx', {
    react: React,
    '@tanstack/react-query': { useQuery(options) { queryOptions = options; return { data: { tasks: [{ _id: 'task', orderId, taskType: 'delivery', status: 'in-progress', serviceDateKey: '2026-12-30' }] } }; } },
    '../api/admin': { getExecutiveOpenTasks() {} },
  });
  const props = { executive: { _id: 'exec-one', name: 'Test Executive' }, userId: 'admin', onClose() {}, onViewOrder() {} };
  const markup = renderToStaticMarkup(React.createElement(Dialog, { ...props, orders: [{ _id: orderId, status: 'assigned', phoneId: { model: 'iPhone 14' }, customerId: { name: 'Test Customer' } }] }));
  assert.match(markup, /Test Executive: Active orders/);
  assert.match(markup, /iPhone 14/);
  assert.match(markup, /In progress/);
  assert.match(markup, /2026-12-30/);
  assert.match(markup, /View order/);
  assert.equal(queryOptions.refetchInterval, false);
  assert.equal(queryOptions.enabled, true);
  const empty = renderToStaticMarkup(React.createElement(Dialog, { ...props, orders: [] }));
  assert.match(empty, /No active orders/);
  assert.equal(queryOptions.enabled, false);
});


test('executive order popup groups duplicate task messages without hiding conflicting task details', () => {
  const { groupExecutiveTaskDetails } = loadModule('src/utils/executiveOrders.js');
  const task = { orderId: '000000000000000000000325', taskType: 'delivery', status: 'pending' };
  const tasks = [{ ...task, _id: 'one' }, { ...task, _id: 'two' }];
  const groups = groupExecutiveTaskDetails(tasks);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
  assert.equal(groupExecutiveTaskDetails([...tasks, { ...task, _id: 'three', serviceDateKey: '2026-12-30' }, { ...task, _id: 'four', status: 'in-progress' }]).length, 3);
  const { renderToStaticMarkup } = require('../../frontend/node_modules/react-dom/server');
  const { default: Dialog } = loadModule('src/components/ExecutiveOrdersDialog.jsx', {
    react: React,
    '@tanstack/react-query': { useQuery: () => ({ data: { tasks } }) },
    '../api/admin': { getExecutiveOpenTasks() {} },
  });
  const markup = renderToStaticMarkup(React.createElement(Dialog, {
    executive: { _id: 'exec-one', name: 'Test Executive' }, userId: 'admin',
    orders: [{ _id: task.orderId, status: 'assigned', phoneId: { model: 'iPhone 13 Pro' } }], onClose() {}, onViewOrder() {},
  }));
  assert.equal(markup.split('Delivery task:').length - 1, 1);
  assert.match(markup, /2 open task entries for this order/);
});


test('unified executive worklist displays one order and selects its actionable task over duplicates and history', () => {
  const { buildExecutiveWorklist } = loadModule('src/utils/executiveOrderBoard.js');
  const executive = 'exec-one';
  const delivery = { _id: 'delivery-order', executiveId: executive, status: 'assigned', isTradeIn: false };
  const pickup = { _id: 'pickup-order', executiveId: { _id: executive }, status: 'assigned', isTradeIn: true };
  const closed = { _id: 'completed-order', executiveId: executive, status: 'delivered', isTradeIn: false };
  const reassigned = { _id: 'reassigned-order', executiveId: 'exec-other', status: 'assigned', isTradeIn: true };
  const approval = { _id: 'review-order', executiveId: executive, status: 'awaiting-final-approval', isTradeIn: true };
  const tasks = [
    { _id: 'old', orderId: delivery, taskType: 'delivery', status: 'cancelled' },
    { _id: 'pending', orderId: delivery, taskType: 'delivery', status: 'pending' },
    { _id: 'started', orderId: delivery, taskType: 'delivery', status: 'in-progress' },
    { _id: 'pickup', orderId: pickup, taskType: 'pickup', status: 'pending', reservationState: 'held', serviceDateKey: '2026-12-30' },
    { _id: 'done', orderId: closed, taskType: 'delivery', status: 'pending' },
    { _id: 'reassigned', orderId: reassigned, taskType: 'pickup', status: 'pending' },
    { _id: 'approval', orderId: approval, taskType: 'pickup', status: 'completed' },
  ];
  const items = buildExecutiveWorklist(tasks, executive);
  assert.equal(items.length, 5);
  const find = key => items.find(item => item.key === key);
  assert.equal(find('delivery-order').task._id, 'started');
  assert.equal(find('delivery-order').canAct, true);
  assert.equal(find('pickup-order').canInspect, true);
  assert.equal(find('pickup-order').canAct, true);
  assert.equal(find('completed-order').history, true);
  assert.equal(find('completed-order').canAct, false);
  assert.equal(find('reassigned-order').history, true);
  assert.equal(find('reassigned-order').canInspect, false);
  assert.equal(find('review-order').history, false);
  assert.equal(find('review-order').canInspect, false);
  // Multiple actual reservations or inconsistent task kinds are not silently chosen.
  const conflicting = buildExecutiveWorklist([...tasks, { _id: 'other-pickup', orderId: pickup, taskType: 'pickup', status: 'pending', reservationState: 'held', serviceDateKey: '2026-12-31' }], executive).find(item => item.key === pickup._id);
  assert.equal(conflicting.needsReview, true);
  assert.equal(conflicting.canAct, false);
  assert.equal(conflicting.canInspect, false);
  const wrongType = buildExecutiveWorklist([{ _id: 'wrong', orderId: delivery, taskType: 'pickup', status: 'pending' }], executive)[0];
  assert.equal(wrongType.canAct, false);
  assert.equal(wrongType.needsReview, true);
});

test('simplified worklist card shows one status and primary action, preserves inspection and completion shortcuts', () => {
  const { renderToStaticMarkup } = require('../../frontend/node_modules/react-dom/server');
  const { buildExecutiveWorklist } = loadModule('src/utils/executiveOrderBoard.js');
  const { default: Card } = loadModule('src/components/ExecutiveWorklistCard.jsx', { react: React });
  const order = { _id: '00000000000005536c54', executiveId: 'exec', isTradeIn: false, status: 'assigned', phoneId: { model: 'iPhone 13 Pro' }, customerId: { name: 'Test Customer' }, deliveryAddress: 'Test address' };
  const base = { orderId: order, taskType: 'delivery', status: 'pending' };
  const items = buildExecutiveWorklist([{ ...base, _id: 'one' }, { ...base, _id: 'two' }], 'exec');
  const render = item => renderToStaticMarkup(React.createElement(Card, { item, onTaskStatus() {}, onUnavailable() {}, onInspect() {} }));
  assert.equal(items.length, 1);
  const markup = items.map(render).join('');
  assert.equal(markup.split('Start delivery').length - 1, 1);
  assert.match(markup, /Mark delivered/);
  assert.match(markup, /Details &amp; actions/);
  assert.doesNotMatch(markup, /Task ·|Order ·/);
  const started = buildExecutiveWorklist([{ ...base, _id: 'one', status: 'in-progress' }], 'exec')[0];
  assert.match(render(started), /Mark delivered/);
  assert.doesNotMatch(render(started), /Start delivery/);
  const tradeIn = { ...order, isTradeIn: true, tradeInDetails: { model: 'iPhone 13', pickupAddress: 'Test address' } };
  const pickup = buildExecutiveWorklist([{ _id: 'pickup', orderId: tradeIn, taskType: 'pickup', status: 'pending', reservationState: 'held' }], 'exec')[0];
  assert.match(render(pickup), /Inspect device/);
  assert.match(render(pickup), /Report unavailable/);
});

test('unscheduled purchase card displays one scheduling action and hides dispatch and completion', () => {
  const { renderToStaticMarkup } = require('../../frontend/node_modules/react-dom/server');
  const { buildExecutiveWorklist } = loadModule('src/utils/executiveOrderBoard.js');
  const { default: Card } = loadModule('src/components/ExecutiveWorklistCard.jsx', { react: React });
  const order = { _id: '00000000000005536c54', executiveId: 'exec', isTradeIn: false, status: 'assigned', phoneId: { model: 'iPhone 13 Pro' }, deliverySchedule: { dueDateKey: '2099-01-01' } };
  const task = { orderId: order, taskType: 'delivery', status: 'pending', scheduleMode: 'delivery-window' };
  const items = buildExecutiveWorklist([{ ...task, _id: 'one' }, { ...task, _id: 'two' }], 'exec');
  assert.equal(items.length, 1);
  const markup = renderToStaticMarkup(React.createElement(Card, { item: items[0], onSchedule() {} }));
  assert.match(markup, /Deliver by 2099-01-01/);
  assert.equal(markup.split('Schedule delivery').length - 1, 1);
  assert.doesNotMatch(markup, /Start delivery|Mark delivered|Service day not recorded/);
});

test('customer dashboard and trade-in details retain phone names without rendering shortened order IDs', () => {
  for (const component of ['DashboardPage.jsx', 'MySellOrdersPage.jsx', 'SupportPage.jsx']) {
    const source = fs.readFileSync(path.join(frontend, 'src/pages', component), 'utf8');
    assert.doesNotMatch(source, /\{(?:order\._id(?:\.toString\(\))?|orderId\??)\.slice\(-8\)/);
    assert.match(source, /deviceName|\.model/);
  }
});
