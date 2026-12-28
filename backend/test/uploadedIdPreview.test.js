const assert = require('node:assert/strict');
const { after, afterEach, test } = require('node:test');

const User = require('../src/models/User');
const { prisma } = require('../src/services/prisma');
const storage = require('../src/services/supabaseService');
const originalStorage = storage.getSupabaseAdmin;
let signResult;
let signed;
storage.getSupabaseAdmin = () => ({ storage: { from: (bucket) => ({
  createSignedUrl: async (path, seconds) => {
    signed = { bucket, path, seconds };
    return signResult;
  },
}) } });
const { previewMyIdDocument } = require('../src/controllers/orderController');
const originalFindUser = User.findById;
const originalFindDocument = prisma.idDocument.findFirst;

after(() => { storage.getSupabaseAdmin = originalStorage; });

afterEach(() => {
  User.findById = originalFindUser;
  prisma.idDocument.findFirst = originalFindDocument;
  signed = undefined;
  signResult = undefined;
});

function mockUser(verification) {
  User.findById = (id) => {
    assert.equal(id, 'customer-1');
    return { select: () => ({ lean: async () => verification ? { idVerification: verification } : null }) };
  };
}

async function invoke() {
  const result = { status: 200, headers: {} };
  const response = {
    setHeader(name, value) { result.headers[name] = value; },
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; },
  };
  await previewMyIdDocument({ user: { id: 'customer-1' } }, response, (error) => { throw error; });
  return result;
}

test('preview signs only the current document owned by the customer', async () => {
  mockUser({ isUploaded: true, documentUrl: 'users/customer-1/current.png', idNumber: 'synthetic' });
  prisma.idDocument.findFirst = async (query) => {
    assert.deepEqual(query.where, { userId: 'customer-1', storagePath: 'users/customer-1/current.png' });
    return { storagePath: query.where.storagePath, storageBucket: 'private', mimeType: 'image/png' };
  };
  signResult = { data: { signedUrl: 'https://example.test/temporary' } };
  const result = await invoke();
  assert.deepEqual(signed, { bucket: 'private', path: 'users/customer-1/current.png', seconds: 60 });
  assert.deepEqual(result.body, { previewUrl: 'https://example.test/temporary', mimeType: 'image/png', expiresIn: 60 });
  assert.equal(result.headers['Cache-Control'], 'no-store');
});

test('missing, unowned or unsupported documents cannot be signed', async () => {
  mockUser(null);
  assert.equal((await invoke()).status, 404);
  mockUser({ isUploaded: true, documentUrl: 'current' });
  prisma.idDocument.findFirst = async () => null;
  assert.equal((await invoke()).status, 404);
  prisma.idDocument.findFirst = async () => ({ storagePath: 'current', mimeType: 'text/html' });
  assert.equal((await invoke()).status, 404);
  assert.equal(signed, undefined);
});

test('storage failures return an unavailable response', async () => {
  mockUser({ isUploaded: true, documentUrl: 'current' });
  prisma.idDocument.findFirst = async () => ({ storagePath: 'current', storageBucket: 'private', mimeType: 'application/pdf' });
  signResult = { error: new Error('storage unavailable') };
  assert.equal((await invoke()).status, 503);
});
