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
    console: { warn() {}, log() {}, error() {} },
    require(name) {
      if (name in imports) return imports[name];
      return loadModule(path.relative(frontend, path.resolve(path.dirname(filename), (name.endsWith('.js') || name.endsWith('.json')) ? name : `${name}.js`)), imports);
    },
  };
  vm.runInNewContext(code, context, { filename });
  return module.exports;
}

test('loading and saving existing GB/TB unit drafts preserves storage', () => {
  const { createInventoryDraft } = loadModule('src/utils/inventoryDraft.js');
  const { formatStorageLabel } = loadModule('src/utils/phoneStorage.js');
  for (const [storage, expected] of [['128GB', '128 GB'], ['512 GB', '512 GB'], ['1TB', '1 TB']]) {
    const draft = createInventoryDraft({ storage });
    assert.equal(formatStorageLabel(draft.storageAmount, draft.storageUnit), expected);
  }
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
