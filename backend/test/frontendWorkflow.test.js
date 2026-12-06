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
  const { code } = esbuild.transformSync(source, {
    loader: filename.endsWith('.jsx') ? 'jsx' : 'js', format: 'cjs', define: { 'import.meta.env': '{}' },
  });
  const module = { exports: {} };
  const context = {
    module, exports: module.exports, React,
    console: { warn() {}, log() {}, error() {} },
    require(name) {
      if (name in imports) return imports[name];
      return loadModule(path.relative(frontend, path.resolve(path.dirname(filename), name.endsWith('.js') ? name : `${name}.js`)), imports);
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
