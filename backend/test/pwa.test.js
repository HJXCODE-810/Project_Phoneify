const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('../../frontend/node_modules/esbuild');
const frontend = path.resolve(__dirname, '../../frontend');
const read = (file) => fs.readFileSync(path.join(frontend, file), 'utf8');

function workerHarness(fetchImpl = async () => new Response('live')) {
  const handlers = {};
  const removed = [];
  const stored = [];
  const cache = { addAll: async (urls) => stored.push(...urls), match: async () => new Response('offline fallback') };
  vm.runInNewContext(read('public/sw.js'), {
    self: { location: { origin: 'https://phoneify.example' }, addEventListener: (name, fn) => { handlers[name] = fn; } },
    caches: { open: async () => cache, keys: async () => ['phoneify-offline-v0', 'phoneify-offline-v1', 'another-app-cache'], delete: async (key) => removed.push(key) },
    fetch: fetchImpl, URL, Response,
  });
  return { handlers, removed, stored };
}
const request = (overrides = {}) => ({ method: 'GET', url: 'https://phoneify.example/buy', mode: 'navigate', headers: new Headers(), ...overrides });

test('PWA caches only public fallback files and cleans only obsolete Phoneify caches', async () => {
  const { handlers, stored, removed } = workerHarness();
  let install;
  handlers.install({ waitUntil: (promise) => { install = promise; } });
  await install;
  assert.ok(stored.includes('/offline.html'));
  assert.ok(stored.every((url) => url === '/offline.html' || url.startsWith('/pwa/')));
  let activate;
  handlers.activate({ waitUntil: (promise) => { activate = promise; } });
  await activate;
  assert.deepEqual(removed, ['phoneify-offline-v0']);
});

test('worker leaves API, auth, cross-origin, mutations, assets and version checks on normal network paths', () => {
  const { handlers } = workerHarness(() => { throw new Error('must not intercept'); });
  const requests = [
    request({ method: 'POST' }), request({ method: 'PATCH' }),
    request({ url: 'https://phoneify.example/api/orders' }), request({ url: 'https://phoneify.example/api' }),
    request({ url: 'https://api.example/orders' }), request({ headers: new Headers({ authorization: 'Bearer demo-only' }) }),
    request({ mode: 'cors', url: 'https://phoneify.example/version.json' }),
    request({ mode: 'cors', url: 'https://phoneify.example/assets/app.js' }),
  ];
  for (const item of requests) handlers.fetch({ request: item, respondWith: () => assert.fail('Unexpected worker interception') });
});

test('live navigation is returned unchanged and offline navigation gets a generic fallback, never cached order HTML', async () => {
  for (const offline of [false, true]) {
    const { handlers } = workerHarness(async () => { if (offline) throw new Error('disconnected'); return new Response('live page'); });
    let response;
    handlers.fetch({ request: request({ url: 'https://phoneify.example/admin' }), respondWith: (promise) => { response = promise; } });
    assert.equal(await (await response).text(), offline ? 'offline fallback' : 'live page');
  }
});

function installHarness({ production = true, secure = true, standalone = false } = {}) {
  const handlers = {};
  const registrations = [];
  const module = { exports: {} };
  const { code } = esbuild.transformSync(read('src/pwa.js'), { format: 'cjs', define: { 'import.meta.env.PROD': String(production) } });
  vm.runInNewContext(code, {
    module, exports: module.exports,
    window: { isSecureContext: secure, matchMedia: () => ({ matches: standalone, addEventListener() {} }), addEventListener: (name, fn) => { handlers[name] = fn; } },
    document: { readyState: 'complete' },
    navigator: { serviceWorker: { register: async (...args) => { registrations.push(args); } } },
  });
  module.exports.initializePwa();
  return { api: module.exports, handlers, registrations };
}

test('worker registration is production/secure-context only, idempotent, and requests fresh worker checks', () => {
  for (const [production, secure, expected] of [[false, true, 0], [true, false, 0], [true, true, 1]]) {
    const { api, registrations } = installHarness({ production, secure });
    api.initializePwa();
    assert.equal(registrations.length, expected);
    if (expected) { assert.equal(registrations[0][0], '/sw.js'); assert.equal(registrations[0][1].updateViaCache, 'none'); }
  }
});

test('install prompt is triggered only on request, consumed once and appinstalled clears the install control', async () => {
  const { api, handlers } = installHarness();
  let prompts = 0;
  let prevented = false;
  handlers.beforeinstallprompt({ preventDefault: () => { prevented = true; }, prompt: async () => { prompts += 1; }, userChoice: Promise.resolve({ outcome: 'dismissed' }) });
  assert.equal(prevented, true);
  assert.equal(prompts, 0);
  assert.equal(api.getInstallState(), 'available');
  assert.equal(await api.promptInstall(), 'dismissed');
  assert.equal(await api.promptInstall(), 'unavailable');
  assert.equal(prompts, 1);
  handlers.appinstalled();
  assert.equal(api.getInstallState(), 'installed');
  assert.equal(installHarness({ standalone: true }).api.getInstallState(), 'installed');
});

test('manifest icons exist at declared PNG dimensions; PWA resources bypass the Vercel SPA rewrite', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  for (const icon of [...manifest.icons, { src: '/pwa/apple-touch-icon.png', sizes: '180x180' }]) {
    const png = fs.readFileSync(path.join(frontend, 'public', icon.src));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
  }
  const config = JSON.parse(read('vercel.json'));
  const rewrite = new RegExp(`^${config.rewrites[0].source}$`);
  for (const url of ['/sw.js', '/manifest.webmanifest', '/offline.html', '/version.json', ...manifest.icons.map((icon) => icon.src)]) assert.equal(rewrite.test(url), false, url);
  for (const url of ['/', '/buy', '/install', '/admin', '/my-sell-orders']) assert.equal(rewrite.test(url), true, url);
  assert.match(config.headers.find((entry) => entry.source === '/sw.js').headers.find((entry) => entry.key === 'Cache-Control').value, /no-cache/);
});
