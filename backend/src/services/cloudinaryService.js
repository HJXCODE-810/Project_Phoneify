const crypto = require('crypto');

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

function signParams(params, apiSecret) {
  const canonicalParams = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${canonicalParams}${apiSecret}`).digest('hex');
}

async function cloudinaryRequest(action, params, file) {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const signedParams = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const formData = new FormData();

  for (const [key, value] of Object.entries(signedParams)) formData.set(key, String(value));
  formData.set('api_key', apiKey);
  formData.set('signature', signParams(signedParams, apiSecret));
  if (file) {
    formData.set('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname);
  }

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/${action}`, {
    method: 'POST',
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
  return { url: result.secure_url, publicId: result.public_id };
}

async function deleteImage(publicId) {
  if (!publicId) return;
  const result = await cloudinaryRequest('destroy', { public_id: publicId, invalidate: true });
  if (result.result !== 'ok' && result.result !== 'not found') {
    throw new Error('Cloudinary did not confirm image deletion');
  }
}

module.exports = { uploadImage, deleteImage };
