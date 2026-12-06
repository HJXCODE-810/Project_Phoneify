const SellDevice = require('../models/SellDevice');
const SellQuestion = require('../models/SellQuestion');
const Phone = require('../models/Phone');
const Order = require('../models/Order');
const { ensureSellSeedData } = require('../services/sellSeedService');
const { getSellCatalogSnapshot } = require('../services/sellCatalogSnapshot');
const {
  uploadImage: uploadToCloudinary,
  deleteImage: deleteCloudinaryImage,
  findImageForModel,
} = require('../services/cloudinaryService');
const multer = require('multer');
const path = require('path');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: function (req, file, cb) {
    const allowedTypes = new Map([
      ['.jpg', 'image/jpeg'],
      ['.jpeg', 'image/jpeg'],
      ['.png', 'image/png'],
      ['.webp', 'image/webp'],
      ['.avif', 'image/avif'],
    ]);
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.get(ext) === file.mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('Only image files (JPEG, PNG, WebP, AVIF) are allowed'));
    }
  }
}).single('image');

function hasExpectedImageSignature(file) {
  const { buffer, mimetype } = file;
  if (mimetype === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimetype === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimetype === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mimetype === 'image/avif') return buffer.length >= 16 && buffer.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(buffer.toString('ascii', 8, Math.min(buffer.length, 64)));
  return false;
}

function slugifySellModel(model) {
  return String(model || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildSellDisplayName(brand, model) {
  const cleanModel = String(model || '').trim().replace(/\s+/g, ' ');
  if (!cleanModel || brand === 'Android') return cleanModel;

  const withoutApplePrefix = cleanModel.replace(/^apple\s+/i, '');
  const formattedModel = withoutApplePrefix.replace(/^iphone\b/i, 'iPhone');
  return `Apple ${formattedModel}`;
}

async function getSellPricingSnapshot(req, res, next) {
  try {
    await ensureSellSeedData();
    const [devices, questions] = await Promise.all([
      getSellCatalogSnapshot({ SellDevice, Phone, Order, includeInventory: false }),
      SellQuestion.find().sort({ sortOrder: 1, createdAt: 1 }),
    ]);

    return res.json({ devices, questions });
  } catch (error) {
    return next(error);
  }
}

async function updateSellVariant(req, res, next) {
  try {
    const { deviceId, variantId } = req.params;
    const { approxPrice, badge, isActive, storageLabel } = req.body;

    const device = await SellDevice.findById(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
    }

    const variant = device.variants.id(variantId);
    if (!variant) {
      return res.status(404).json({ message: 'Variant not found' });
    }

    if (approxPrice !== undefined) {
      if (Number(approxPrice) < 0) {
        return res.status(400).json({ message: 'approxPrice must be positive' });
      }
      variant.approxPrice = Math.round(Number(approxPrice));
    }

    if (badge !== undefined) {
      variant.badge = badge ? badge.toString().trim() : undefined;
    }

    if (typeof isActive === 'boolean') {
      variant.isActive = isActive;
    }

    if (storageLabel) {
      variant.storageLabel = storageLabel.toString().trim();
    }

    // Mark the variants array as modified to ensure Mongoose saves the changes
    device.markModified('variants');
    await device.save();
    
    return res.json({ device });
  } catch (error) {
    return next(error);
  }
}

async function updateSellQuestionOption(req, res, next) {
  try {
    const { questionId, optionKey } = req.params;
    const { penaltyType, penaltyValue, label, description, badge } = req.body;

    const question = await SellQuestion.findById(questionId);
    if (!question) {
      return res.status(404).json({ message: 'Question not found' });
    }

    const option = question.options.find((opt) => opt.key === optionKey);
    if (!option) {
      return res.status(404).json({ message: 'Option not found' });
    }

    if (label) {
      option.label = label.toString().trim();
    }

    if (description !== undefined) {
      option.description = description ? description.toString().trim() : undefined;
    }

    if (badge !== undefined) {
      option.badge = badge ? badge.toString().trim() : undefined;
    }

    if (penaltyType) {
      if (!['flat', 'percent'].includes(penaltyType)) {
        return res.status(400).json({ message: 'penaltyType must be flat or percent' });
      }
      option.penaltyType = penaltyType;
    }

    if (penaltyValue !== undefined) {
      if (Number(penaltyValue) < 0) {
        return res.status(400).json({ message: 'penaltyValue must be positive' });
      }
      option.penaltyValue = Number(penaltyValue);
    }

    await question.save();
    return res.json({ question });
  } catch (error) {
    return next(error);
  }
}

// Get all sell devices (for admin management)
async function getAllSellDevices(req, res, next) {
  try {
    await ensureSellSeedData();
    const devices = await getSellCatalogSnapshot({ SellDevice, Phone, Order, includeBuyOnlyModels: true });
    await Promise.all(devices.map(async (device) => {
      if (!device.inventory?.procuredUnits || device.inventory.image) return;
      try {
        const image = await findImageForModel(device.model);
        if (image?.secure_url) device.inventory.image = image.secure_url;
      } catch {
        // Sell inventory and order counts remain available if Cloudinary lookup fails.
      }
    }));
    return res.json({ devices });
  } catch (error) {
    return next(error);
  }
}

// Add new sell device
async function addSellDevice(req, res, next) {
  try {
    const { brand, model, tagline, highlightStats, variants, sortOrder, coverImage } = req.body;
    if (typeof model !== 'string' || !model.trim()) {
      return res.status(400).json({ message: 'model must be a non-empty string' });
    }
    const normalizedBrand = brand === undefined ? 'Apple' : brand;
    if (!['Apple', 'Android'].includes(normalizedBrand)) {
      return res.status(400).json({ message: 'brand must be Apple or Android' });
    }
    const normalizedModel = model.trim().replace(/\s+/g, ' ');
    const slug = slugifySellModel(normalizedModel);
    if (!slug) return res.status(400).json({ message: 'model must contain letters or numbers' });

    // Check if device with this model already exists
    const existingDevice = await SellDevice.findOne({ model: { $eq: normalizedModel } });
    if (existingDevice) {
      return res.status(400).json({ message: 'Device with this model already exists' });
    }

    // Create new device
    const device = new SellDevice({
      brand: normalizedBrand,
      model: normalizedModel,
      displayName: buildSellDisplayName(normalizedBrand, normalizedModel),
      slug,
      tagline: tagline?.trim(),
      highlightStats: highlightStats || [],
      variants: variants || [],
      sortOrder: sortOrder || 0,
      coverImage: coverImage?.trim(),
      haveImage: coverImage ? true : false,
      isActive: true,
    });

    await device.save();
    return res.json({ device, message: 'Device added successfully' });
  } catch (error) {
    return next(error);
  }
}

// Update sell device
async function updateSellDevice(req, res, next) {
  try {
    const { deviceId } = req.params;
    const { brand, model, tagline, highlightStats, sortOrder, isActive, coverImage, variants } = req.body;

    const device = await SellDevice.findById(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
    }

    // Keep the display name and slug derived from the selected platform and model.
    if (brand !== undefined && !['Apple', 'Android'].includes(brand)) {
      return res.status(400).json({ message: 'brand must be Apple or Android' });
    }
    if (model !== undefined && (typeof model !== 'string' || !model.trim())) {
      return res.status(400).json({ message: 'model must be a non-empty string' });
    }
    if (brand !== undefined || model !== undefined) {
      const nextBrand = brand ?? device.brand ?? 'Apple';
      const nextModel = model === undefined ? device.model : model.trim().replace(/\s+/g, ' ');
      const nextSlug = slugifySellModel(nextModel);
      if (!nextSlug) return res.status(400).json({ message: 'model must contain letters or numbers' });

      device.brand = nextBrand;
      device.model = nextModel;
      device.displayName = buildSellDisplayName(nextBrand, nextModel);
      device.slug = nextSlug;
    }
    if (tagline !== undefined) device.tagline = tagline?.trim();
    if (highlightStats !== undefined) device.highlightStats = highlightStats;
    if (sortOrder !== undefined) device.sortOrder = Number(sortOrder);
    if (typeof isActive === 'boolean') device.isActive = isActive;
    let replacedPublicId;
    if (coverImage !== undefined) {
      const nextCoverImage = coverImage?.trim();
      if (nextCoverImage !== device.coverImage) {
        replacedPublicId = device.coverImagePublicId;
        device.coverImagePublicId = undefined;
      }
      device.coverImage = nextCoverImage;
      device.haveImage = Boolean(nextCoverImage);
    }
    
    // Update variants if provided
    if (variants !== undefined) {
      device.variants = variants;
      device.markModified('variants');
    }

    await device.save();
    if (replacedPublicId) {
      await deleteCloudinaryImage(replacedPublicId).catch((error) => {
        console.error('Failed to remove replaced sell-device image from Cloudinary:', error.message);
      });
    }
    return res.json({ device, message: 'Device updated successfully' });
  } catch (error) {
    return next(error);
  }
}

// Delete sell device
async function deleteSellDevice(req, res, next) {
  try {
    const { deviceId } = req.params;

    const device = await SellDevice.findById(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
    }

    await SellDevice.findByIdAndDelete(deviceId);
    if (device.coverImagePublicId) {
      await deleteCloudinaryImage(device.coverImagePublicId).catch((error) => {
        console.error('Failed to remove deleted sell-device image from Cloudinary:', error.message);
      });
    }

    return res.json({ message: 'Device deleted successfully', device });
  } catch (error) {
    return next(error);
  }
}

// Add variant to device
async function addSellVariant(req, res, next) {
  try {
    const { deviceId } = req.params;
    const { storageLabel, approxPrice, badge, highlight } = req.body;

    const device = await SellDevice.findById(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
    }

    // Check if variant with this storage already exists
    const existingVariant = device.variants.find(v => v.storageLabel === storageLabel);
    if (existingVariant) {
      return res.status(400).json({ message: 'Variant with this storage already exists' });
    }

    device.variants.push({
      storageLabel: storageLabel.trim(),
      approxPrice: Number(approxPrice),
      badge: badge?.trim(),
      highlight: highlight?.trim(),
      isActive: true,
    });

    await device.save();
    return res.json({ device, message: 'Variant added successfully' });
  } catch (error) {
    return next(error);
  }
}

// Delete variant from device
async function deleteSellVariant(req, res, next) {
  try {
    const { deviceId, variantId } = req.params;

    const device = await SellDevice.findById(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
    }

    const variantIndex = device.variants.findIndex(v => v._id.toString() === variantId);
    if (variantIndex === -1) {
      return res.status(404).json({ message: 'Variant not found' });
    }

    // Remove variant using splice
    device.variants.splice(variantIndex, 1);
    
    // Mark the variants array as modified to ensure Mongoose saves the changes
    device.markModified('variants');
    await device.save();

    return res.json({ device, message: 'Variant deleted successfully' });
  } catch (error) {
    return next(error);
  }
}

// Upload device image
async function uploadDeviceImage(req, res, next) {
  upload(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: 'File upload error: ' + err.message });
    } else if (err) {
      return res.status(400).json({ message: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    if (!hasExpectedImageSignature(req.file)) {
      return res.status(400).json({ message: 'The uploaded file content does not match a supported image type' });
    }

    let uploadedPublicId;
    try {
      const { deviceId } = req.params;
      const { url: imageUrl, publicId } = await uploadToCloudinary(req.file, 'phoneify/sell-catalog');
      uploadedPublicId = publicId;

      // Update device coverImage if deviceId provided
      if (deviceId) {
        const device = await SellDevice.findById(deviceId);
        if (!device) {
          await deleteCloudinaryImage(publicId).catch(() => {});
          return res.status(404).json({ message: 'Device not found' });
        }

        const previousPublicId = device.coverImagePublicId;
        device.coverImage = imageUrl;
        device.coverImagePublicId = publicId;
        device.haveImage = true;
        await device.save();
        if (previousPublicId && previousPublicId !== publicId) {
          await deleteCloudinaryImage(previousPublicId).catch((error) => {
            console.error('Failed to remove replaced sell-device image from Cloudinary:', error.message);
          });
        }
        return res.json({
          message: 'Image uploaded and device updated successfully',
          imageUrl,
          device,
        });
      }

      return res.json({ 
        message: 'Image uploaded successfully', 
        imageUrl,
        publicId,
      });
    } catch (error) {
      if (uploadedPublicId) await deleteCloudinaryImage(uploadedPublicId).catch(() => {});
      return next(error);
    }
  });
}

module.exports = {
  getSellPricingSnapshot,
  updateSellVariant,
  updateSellQuestionOption,
  getAllSellDevices,
  addSellDevice,
  updateSellDevice,
  deleteSellDevice,
  addSellVariant,
  deleteSellVariant,
  uploadDeviceImage,
  upload, // Export for use in routes
};
