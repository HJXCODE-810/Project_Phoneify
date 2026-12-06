const multer = require('multer');
const path = require('path');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Phone = require('../models/Phone');
const Order = require('../models/Order');
const { createRestockBatch } = require('../services/restockService');
const { normalizeStorageLabel } = require('../services/phoneStorage');
const { buildBuyCatalog } = require('../services/buyCatalogService');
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

async function deleteCloudinaryAssetIfUnused(publicId) {
  if (!publicId) return;
  const anotherPhoneUsesImage = await Phone.exists({ imagePublicId: publicId });
  if (!anotherPhoneUsesImage) await deleteCloudinaryImage(publicId);
}

async function listPhones(req, res, next) {
  try {
    const phones = await Phone.find({ inventoryRemoved: { $ne: true } })
      .select('model storage condition price images imagePublicId details isListed isAvailable createdAt updatedAt')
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

    return res.json({ phones, products: buildBuyCatalog(phones, { includeHidden: true }) });
  } catch (error) {
    return next(error);
  }
}

function normalizeDetails(value) {
  if (value === undefined) return { details: undefined };
  let entries = value;
  if (typeof entries === 'string') {
    try {
      entries = JSON.parse(entries);
    } catch {
      return { error: 'Phone details must be valid JSON data' };
    }
  }
  if (!Array.isArray(entries)) return { error: 'Phone details must be a list' };
  if (entries.length > 30) return { error: 'A phone can have at most 30 optional details' };

  const details = [];
  for (const entry of entries) {
    const label = String(entry?.label || '').trim();
    const detailValue = String(entry?.value || '').trim();
    if (!label && !detailValue) continue;
    if (!label || !detailValue) return { error: 'Each optional detail needs both a label and a value' };
    if (label.length > 60 || detailValue.length > 300) {
      return { error: 'Optional detail labels are limited to 60 characters and values to 300 characters' };
    }
    details.push({ label, value: detailValue });
  }
  return { details };
}

function addPhone(req, res, next) {
  return receiveImage(req, res, next, async () => {
    const model = String(req.body.model || '').trim();
    const storage = normalizeStorageLabel(req.body.storage);
    const condition = String(req.body.condition || '').trim();
    const price = Number(req.body.price);
    const quantity = Number(req.body.quantity ?? 1);
    if (!model || !storage || !condition || req.body.price === undefined || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ message: 'model, valid storage, condition, and a valid non-negative price are required' });
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 500) {
      return res.status(400).json({ message: 'quantity must be a whole number between 1 and 500' });
    }
    const normalizedDetails = normalizeDetails(req.body.details);
    if (normalizedDetails.error) return res.status(400).json({ message: normalizedDetails.error });
    const requestKey = req.body.requestKey;
    if (requestKey !== undefined && (typeof requestKey !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestKey))) {
      return res.status(400).json({ message: 'Invalid stock request key' });
    }

    let cloudinaryAsset;
    try {
      if (req.file) cloudinaryAsset = await uploadToCloudinary(req.file, 'phoneify/buy-catalog');
      const phoneRecords = Array.from({ length: quantity }, () => ({
        model,
        storage,
        condition,
        price,
        details: normalizedDetails.details || [],
        images: cloudinaryAsset ? [cloudinaryAsset.url] : [],
        imagePublicId: cloudinaryAsset?.publicId || '',
        isListed: true,
        isAvailable: true,
      }));
      const fingerprint = crypto.createHash('sha256').update(JSON.stringify({
        model, storage, condition, price, quantity, details: normalizedDetails.details || [],
        image: req.file ? crypto.createHash('sha256').update(req.file.buffer).digest('hex') : '',
      })).digest('hex');
      const phones = requestKey
        ? await createRestockBatch(Phone, { adminId: String(req.user.id), requestKey, records: phoneRecords, fingerprint })
        : await Phone.create(phoneRecords);
      if (cloudinaryAsset?.publicId) await deleteCloudinaryAssetIfUnused(cloudinaryAsset.publicId).catch(() => {});
      return res.status(201).json({ phone: phones[0], phones, addedCount: phones.length });
    } catch (error) {
      if (cloudinaryAsset?.publicId) await deleteCloudinaryAssetIfUnused(cloudinaryAsset.publicId).catch(() => {});
      if (error.statusCode === 409) return res.status(409).json({ message: error.message });
      throw error;
    }
  });
}

async function updatePhone(req, res, next) {
  try {
    const { phoneId } = req.params;
    if (typeof phoneId !== 'string' || !/^[a-f0-9]{24}$/i.test(phoneId)) return res.status(400).json({ message: 'Invalid phone ID' });
    const phone = await Phone.findById(phoneId);
    if (!phone) return res.status(404).json({ message: 'Phone not found' });
    if (phone.inventoryRemoved) return res.status(404).json({ message: 'Phone removed from inventory' });

    const editableUnitFields = ['model', 'storage', 'condition', 'price', 'details'];
    if (phone.isAvailable === false && editableUnitFields.some((field) => req.body[field] !== undefined)) {
      return res.status(409).json({ message: 'Unavailable units are locked. Add newly procured units to restock this variant.' });
    }

    for (const field of ['model', 'storage', 'condition']) {
      if (req.body[field] !== undefined) {
        const value = String(req.body[field]).trim();
        if (!value) return res.status(400).json({ message: `${field} cannot be empty` });
        if (field === 'storage') {
          const normalizedStorage = normalizeStorageLabel(value);
          if (!normalizedStorage) return res.status(400).json({ message: 'storage must be a positive whole number followed by GB or TB' });
          phone.storage = normalizedStorage;
        } else {
          phone[field] = value;
        }
      }
    }
    if (req.body.price !== undefined) {
      const price = Number(req.body.price);
      if (!Number.isFinite(price) || price < 0) return res.status(400).json({ message: 'price must be a valid non-negative number' });
      phone.price = price;
    }
    if (req.body.isAvailable !== undefined) {
      if (typeof req.body.isAvailable !== 'boolean') return res.status(400).json({ message: 'isAvailable must be a boolean' });
      if (req.body.isAvailable && phone.isAvailable === false) {
        return res.status(400).json({ message: 'Unavailable units cannot be restocked. Add new units to replenish this variant.' });
      }
      phone.isAvailable = req.body.isAvailable;
    }
    if (req.body.isListed !== undefined) {
      if (typeof req.body.isListed !== 'boolean') return res.status(400).json({ message: 'isListed must be a boolean' });
      phone.isListed = req.body.isListed;
    }
    if (req.body.details !== undefined) {
      const normalizedDetails = normalizeDetails(req.body.details);
      if (normalizedDetails.error) return res.status(400).json({ message: normalizedDetails.error });
      phone.details = normalizedDetails.details;
    }

    const changes = {};
    for (const field of ['model', 'storage', 'condition', 'price', 'details', 'isListed', 'isAvailable']) {
      if (req.body[field] !== undefined) changes[field] = phone[field];
    }
    const requiresAvailable = editableUnitFields.some((field) => req.body[field] !== undefined) || req.body.isAvailable !== undefined;
    const updated = await Phone.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(phoneId), inventoryRemoved: { $ne: true }, ...(requiresAvailable ? { isAvailable: true } : {}) },
      { $set: changes }, { new: true, runValidators: true }
    );
    if (!updated) return res.status(409).json({ message: 'This unit changed or was reserved. Refresh inventory before editing.' });
    return res.json({ phone: updated });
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
      await deleteCloudinaryAssetIfUnused(previousPublicId).catch((error) => {
        console.error('Failed to clean up replaced buy-catalog image:', error.message);
      });
    }
    return res.json({ phone });
  });
}

async function deletePhone(req, res, next) {
  try {
    const { phoneId } = req.params;
    if (typeof phoneId !== 'string' || !/^[a-f0-9]{24}$/i.test(phoneId)) return res.status(400).json({ message: 'Invalid phone ID' });
    const id = new mongoose.Types.ObjectId(phoneId);
    if (await Order.exists({ phoneId: id })) return res.status(409).json({ message: 'This unit belongs to an order and cannot be deleted. Hide its listing instead.' });
    // Retain a tombstone so replaying an old restock request cannot recreate
    // a removed unit. This shares the atomic availability gate with checkout.
    const phone = await Phone.findOneAndUpdate(
      { _id: id, isAvailable: true, inventoryRemoved: { $ne: true } },
      { $set: { inventoryRemoved: true, isAvailable: false, isListed: false } },
      { new: true }
    );
    if (!phone) return res.status(409).json({ message: 'Only available units without orders can be deleted. Hide the listing instead.' });
    if (phone.imagePublicId) {
      await deleteCloudinaryAssetIfUnused(phone.imagePublicId).catch((error) => {
        console.error('Failed to clean up deleted buy-catalog image:', error.message);
      });
    }
    return res.json({ message: 'Phone removed' });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listPhones, addPhone, updatePhone, uploadPhoneImage, deletePhone };
