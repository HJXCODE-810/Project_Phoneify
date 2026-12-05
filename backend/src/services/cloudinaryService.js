function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (cloudName && apiKey && apiSecret) return { cloudName, apiKey, apiSecret };

  const cloudinaryUrl = process.env.CLOUDINARY_URL;
  if (cloudinaryUrl) {
    let parsed;
    try {
      parsed = new URL(cloudinaryUrl);
    } catch {
      throw new Error('CLOUDINARY_URL is not a valid Cloudinary URL');
    }

    if (parsed.protocol === 'cloudinary:' && parsed.hostname && parsed.username && parsed.password) {
      return {
        cloudName: parsed.hostname,
        apiKey: decodeURIComponent(parsed.username),
        apiSecret: decodeURIComponent(parsed.password),
      };
    }
  }

  throw new Error('Cloudinary server credentials are not configured');
}

let imageResourcesCache = { expiresAt: 0, resources: [] };
let imageResourcesRequest;

async function listImageResources() {
  if (imageResourcesCache.expiresAt > Date.now()) return imageResourcesCache.resources;
  if (imageResourcesRequest) return imageResourcesRequest;

  imageResourcesRequest = (async () => {
    const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
    const resources = [];
    let nextCursor;
    let pageCount = 0;

    do {
      const query = new URLSearchParams({ max_results: '500' });
      if (nextCursor) query.set('next_cursor', nextCursor);
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/resources/image/upload?${query}`,
        {
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`,
          },
        }
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error('Cloudinary image lookup failed');

      resources.push(...(Array.isArray(result.resources) ? result.resources : []));
      nextCursor = result.next_cursor;
      pageCount += 1;
    } while (nextCursor && pageCount < 20);

    imageResourcesCache = { expiresAt: Date.now() + 60 * 1000, resources };
    return resources;
  })();

  try {
    return await imageResourcesRequest;
  } finally {
    imageResourcesRequest = null;
  }
}

function normalizeImageName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.(?:jpe?g|png|webp|avif)$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function findImageForModel(model) {
  const modelSlug = normalizeImageName(model);
  if (!modelSlug) return null;

  const resources = await listImageResources();
  const matches = resources.filter((resource) => {
    if (!resource.secure_url || !resource.public_id) return false;
    const fileName = resource.public_id.split('/').pop();
    return normalizeImageName(fileName) === modelSlug;
  });

  matches.sort((a, b) => {
    const aBuyCatalog = a.public_id.startsWith('phoneify/buy-catalog/') ? 1 : 0;
    const bBuyCatalog = b.public_id.startsWith('phoneify/buy-catalog/') ? 1 : 0;
    if (aBuyCatalog !== bBuyCatalog) return bBuyCatalog - aBuyCatalog;
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

  return matches[0] || null;
}

function clearImageResourcesCache() {
  imageResourcesCache = { expiresAt: 0, resources: [] };
}

async function cloudinaryRequest(action, params, file) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const formData = new FormData();

  for (const [key, value] of Object.entries(params)) formData.set(key, String(value));
  if (file) {
    formData.set('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname);
  }

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/${action}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`,
    },
    body: formData,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof result.error?.message === 'string' ? result.error.message : 'Cloudinary request failed');
  }
  return result;
}

async function uploadImage(file, folder) {
  const result = await cloudinaryRequest('upload', { folder }, file);
  if (!result.secure_url || !result.public_id) {
    throw new Error('Cloudinary response did not include the uploaded image details');
  }
  clearImageResourcesCache();
  return { url: result.secure_url, publicId: result.public_id };
}

async function deleteImage(publicId) {
  if (!publicId) return;
  const result = await cloudinaryRequest('destroy', { public_id: publicId, invalidate: true });
  if (result.result !== 'ok' && result.result !== 'not found') {
    throw new Error('Cloudinary did not confirm image deletion');
  }
  clearImageResourcesCache();
}

module.exports = { uploadImage, deleteImage, findImageForModel };
