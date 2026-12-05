const { afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { uploadImage, deleteImage } = require('../src/services/cloudinaryService');

const configKeys = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'CLOUDINARY_URL',
];
const originalEnv = Object.fromEntries(configKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;

afterEach(() => {
  for (const key of configKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  global.fetch = originalFetch;
});

function setCredentials({ cloudName = 'test-cloud', apiKey = 'test-key', apiSecret = 'test-secret' } = {}) {
  delete process.env.CLOUDINARY_URL;
  process.env.CLOUDINARY_CLOUD_NAME = cloudName;
  process.env.CLOUDINARY_API_KEY = apiKey;
  process.env.CLOUDINARY_API_SECRET = apiSecret;
}

function mockFetch(response, inspectRequest) {
  global.fetch = async (url, options) => {
    await inspectRequest(url, options);
    return response;
  };
}

function jsonResponse(payload, ok = true) {
  return {
    ok,
    async json() { return payload; },
  };
}

test('uploads use HTTPS Basic Auth and include only upload fields in multipart data', async () => {
  setCredentials();
  const expectedAuth = `Basic ${Buffer.from('test-key:test-secret').toString('base64')}`;
  mockFetch(jsonResponse({ secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg', public_id: 'test/public-id' }), async (url, options) => {
    assert.equal(url, 'https://api.cloudinary.com/v1_1/test-cloud/image/upload');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, expectedAuth);
    assert.equal(options.body.get('folder'), 'phoneify/test');
    assert.equal(options.body.get('api_key'), null);
    assert.equal(options.body.get('signature'), null);
    assert.equal(options.body.get('timestamp'), null);
    assert.equal(options.body.get('file').name, 'phone.png');
  });

  const result = await uploadImage({
    buffer: Buffer.from('image bytes'),
    mimetype: 'image/png',
    originalname: 'phone.png',
  }, 'phoneify/test');
  assert.deepEqual(result, {
    url: 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg',
    publicId: 'test/public-id',
  });
});

test('CLOUDINARY_URL credentials are decoded and used for Basic Auth', async () => {
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
  process.env.CLOUDINARY_URL = 'cloudinary://key%2Fpart:secret%2Bpart@test-cloud';
  mockFetch(jsonResponse({ result: 'ok' }), async (url, options) => {
    assert.equal(url, 'https://api.cloudinary.com/v1_1/test-cloud/image/destroy');
    assert.equal(options.headers.Authorization, `Basic ${Buffer.from('key/part:secret+part').toString('base64')}`);
    assert.equal(options.body.get('public_id'), 'test/public-id');
    assert.equal(options.body.get('invalidate'), 'true');
  });

  await deleteImage('test/public-id');
});

test('missing Cloudinary credentials reject before making a request', async () => {
  for (const key of configKeys) delete process.env[key];
  global.fetch = async () => assert.fail('fetch should not be called');
  await assert.rejects(uploadImage({ buffer: Buffer.from('x'), mimetype: 'image/png', originalname: 'x.png' }, 'folder'), {
    message: 'Cloudinary server credentials are not configured',
  });
});

test('malformed Cloudinary URLs produce a safe configuration error', async () => {
  for (const key of configKeys) delete process.env[key];
  process.env.CLOUDINARY_URL = 'not a valid URL';
  global.fetch = async () => assert.fail('fetch should not be called');
  await assert.rejects(deleteImage('test/public-id'), {
    message: 'CLOUDINARY_URL is not a valid Cloudinary URL',
  });
});

test('upload rejects incomplete Cloudinary success responses', async () => {
  setCredentials();
  mockFetch(jsonResponse({ secure_url: 'https://res.cloudinary.com/test-cloud/missing-id.jpg' }), async () => {});
  await assert.rejects(uploadImage({ buffer: Buffer.from('x'), mimetype: 'image/png', originalname: 'x.png' }, 'folder'), {
    message: 'Cloudinary response did not include the uploaded image details',
  });
});

test('Cloudinary errors are propagated without hiding the service response message', async () => {
  setCredentials();
  mockFetch(jsonResponse({ error: { message: 'Upload rejected' } }, false), async () => {});
  await assert.rejects(uploadImage({ buffer: Buffer.from('x'), mimetype: 'image/png', originalname: 'x.png' }, 'folder'), {
    message: 'Upload rejected',
  });
});

test('non-JSON Cloudinary errors use a generic message without exposing request details', async () => {
  setCredentials();
  mockFetch({ ok: false, async json() { throw new Error('invalid JSON'); } }, async () => {});
  await assert.rejects(deleteImage('test/public-id'), {
    message: 'Cloudinary request failed',
  });
});

test('delete accepts missing IDs without a request and accepts Cloudinary not-found responses', async () => {
  setCredentials();
  global.fetch = async () => assert.fail('fetch should not be called for a missing public ID');
  await deleteImage('');

  mockFetch(jsonResponse({ result: 'not found' }), async () => {});
  await deleteImage('test/missing');
});

test('delete rejects unexpected Cloudinary results', async () => {
  setCredentials();
  mockFetch(jsonResponse({ result: 'error' }), async () => {});
  await assert.rejects(deleteImage('test/public-id'), {
    message: 'Cloudinary did not confirm image deletion',
  });
});
