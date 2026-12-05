const multer = require('multer');
const path = require('path');
const Phone = require('../models/Phone');
const {
  uploadImage: uploadToCloudinary,
  deleteImage: deleteCloudinaryImage,
  findImageForModel,
} = require('../services/cloudinaryService');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const allowedTypes = new Map([
      ['.jpg', 'image/jpeg'],
      ['.jpeg', 'image/jpeg'],
      ['.png', 'image/png'],
      ['.webp', 'image/webp'],
      ['.avif', 'image/avif'],
    ]);
    const extension = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.get(extension) === file.mimetype) return callback(null, true);
    return callback(new Error('Only image files (JPEG, PNG, WebP, AVIF) are allowed'));
  },
}).single('image');

function hasExpectedImageSignature(file) {
  const { buffer, mimetype } = file;
  if (mimetype === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimetype === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mimetype === 'image/avif') return buffer.length >= 16 && buffer.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(buffer.toString('ascii', 8, Math.min(buffer.length, 64)));
  return false;
}

function receiveImage(req, res, next, callback) {
  upload(req, res, (error) => {
    if (error instanceof multer.MulterError) return res.status(400).json({ message: `File upload error: ${error.message}` });
    if (error) return res.status(400).json({ message: error.message });
    if (req.file && !hasExpectedImageSignature(req.file)) {
      return res.status(400).json({ message: 'The uploaded file content does not match a supported image type' });
    }
    return callback().catch(next);
  });
}

async function listPhones(req, res, next) {
  try {
    const phones = await Phone.find()
      .select('model storage condition price images imagePublicId isAvailable createdAt updatedAt')
      .sort({ createdAt: -1 });

    const phonesMissingImages = phones.filter((phone) => !phone.images?.some(Boolean));
    if (phonesMissingImages.length) {
      await Promise.all(phonesMissingImages.map(async (phone) => {
        try {
          const image = await findImageForModel(phone.model);
          if (!image) return;

          phone.images = [image.secure_url];
          phone.imagePublicId = image.public_id;
          await phone.save();
        } catch {
          // Keep inventory available if Cloudinary lookup is temporarily unavailable.
        }
      }));
    }

    return res.json({ phones });
  } catch (error) {
    return next(error);
  }
}

function addPhone(req, res, next) {
  return receiveImage(req, res, next, async () => {
    const model = String(req.body.model || '').trim();
    const storage = String(req.body.storage || '').trim();
    const condition = String(req.body.condition || '').trim();
    const price = Number(req.body.price);
    if (!model || !storage || !condition || req.body.price === undefined || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ message: 'model, storage, condition, and a valid non-negative price are required' });
    }

    let cloudinaryAsset;
    try {
      if (req.file) cloudinaryAsset = await uploadToCloudinary(req.file, 'phoneify/buy-catalog');
      const phone = await Phone.create({
        model,
        storage,
        condition,
        price,
        images: cloudinaryAsset ? [cloudinaryAsset.url] : [],
        imagePublicId: cloudinaryAsset?.publicId || '',
        isAvailable: true,
      });
      return res.status(201).json({ phone });
    } catch (error) {
      if (cloudinaryAsset?.publicId) await deleteCloudinaryImage(cloudinaryAsset.publicId).catch(() => {});
      throw error;
    }
  });
}

async function updatePhone(req, res, next) {
  try {
    const { phoneId } = req.params;
    const phone = await Phone.findById(phoneId);
    if (!phone) return res.status(404).json({ message: 'Phone not found' });

    for (const field of ['model', 'storage', 'condition']) {
      if (req.body[field] !== undefined) {
        const value = String(req.body[field]).trim();
        if (!value) return res.status(400).json({ message: `${field} cannot be empty` });
        phone[field] = value;
      }
    }
    if (req.body.price !== undefined) {
      const price = Number(req.body.price);
      if (!Number.isFinite(price) || price < 0) return res.status(400).json({ message: 'price must be a valid non-negative number' });
      phone.price = price;
    }
    if (req.body.isAvailable !== undefined) {
      if (typeof req.body.isAvailable !== 'boolean') return res.status(400).json({ message: 'isAvailable must be a boolean' });
      phone.isAvailable = req.body.isAvailable;
    }

    await phone.save();
    return res.json({ phone });
  } catch (error) {
    return next(error);
  }
}

function uploadPhoneImage(req, res, next) {
  return receiveImage(req, res, next, async () => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const phone = await Phone.findById(req.params.phoneId);
    if (!phone) return res.status(404).json({ message: 'Phone not found' });

    const previousPublicId = phone.imagePublicId;
    const cloudinaryAsset = await uploadToCloudinary(req.file, 'phoneify/buy-catalog');
    try {
      phone.images = [cloudinaryAsset.url];
      phone.imagePublicId = cloudinaryAsset.publicId;
      await phone.save();
    } catch (error) {
      await deleteCloudinaryImage(cloudinaryAsset.publicId).catch(() => {});
      throw error;
    }

    if (previousPublicId && previousPublicId !== cloudinaryAsset.publicId) {
      await deleteCloudinaryImage(previousPublicId).catch((error) => {
        console.error('Failed to clean up replaced buy-catalog image:', error.message);
      });
    }
    return res.json({ phone });
  });
}

async function deletePhone(req, res, next) {
  try {
    const phone = await Phone.findByIdAndDelete(req.params.phoneId);
    if (!phone) return res.status(404).json({ message: 'Phone not found' });
    if (phone.imagePublicId) {
      await deleteCloudinaryImage(phone.imagePublicId).catch((error) => {
        console.error('Failed to clean up deleted buy-catalog image:', error.message);
      });
    }
    return res.json({ message: 'Phone removed' });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listPhones, addPhone, updatePhone, uploadPhoneImage, deletePhone };
