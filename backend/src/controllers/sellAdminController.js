const SellDevice = require('../models/SellDevice');
const SellQuestion = require('../models/SellQuestion');
const { ensureSellSeedData } = require('../services/sellSeedService');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure multer for image uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../../../frontend/public/iphones');
    // Create directory if it doesn't exist
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // Generate unique filename with timestamp
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    const basename = path.basename(file.originalname, ext)
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
    cb(null, `${basename}-${timestamp}${ext}`);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: function (req, file, cb) {
    const allowedTypes = /jpeg|jpg|png|webp|avif/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Only image files (JPEG, PNG, WebP, AVIF) are allowed'));
    }
  }
}).single('image');

async function getSellPricingSnapshot(req, res, next) {
  try {
    await ensureSellSeedData();
    const [devices, questions] = await Promise.all([
      SellDevice.find().sort({ sortOrder: 1, model: 1 }),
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
    const devices = await SellDevice.find().sort({ sortOrder: 1, model: 1 });
    return res.json({ devices });
  } catch (error) {
    return next(error);
  }
}

// Add new sell device
async function addSellDevice(req, res, next) {
  try {
    const { model, displayName, slug, soldCount, tagline, highlightStats, variants, sortOrder, coverImage } = req.body;

    // Check if device with this model already exists
    const existingDevice = await SellDevice.findOne({ model });
    if (existingDevice) {
      return res.status(400).json({ message: 'Device with this model already exists' });
    }

    // Create new device
    const device = new SellDevice({
      model: model.trim(),
      displayName: displayName?.trim() || model.trim(),
      slug: slug?.trim() || model.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
      soldCount: soldCount || 0,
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
    const { model, displayName, slug, soldCount, tagline, highlightStats, sortOrder, isActive, coverImage, variants } = req.body;

    const device = await SellDevice.findById(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
    }

    // Update fields
    if (model) device.model = model.trim();
    if (displayName !== undefined) device.displayName = displayName.trim();
    if (slug) device.slug = slug.trim();
    if (soldCount !== undefined) device.soldCount = Number(soldCount);
    if (tagline !== undefined) device.tagline = tagline?.trim();
    if (highlightStats !== undefined) device.highlightStats = highlightStats;
    if (sortOrder !== undefined) device.sortOrder = Number(sortOrder);
    if (typeof isActive === 'boolean') device.isActive = isActive;
    if (coverImage !== undefined) {
      device.coverImage = coverImage?.trim();
      device.haveImage = coverImage ? true : false;
    }
    
    // Update variants if provided
    if (variants !== undefined) {
      device.variants = variants;
      device.markModified('variants');
    }

    await device.save();
    return res.json({ device, message: 'Device updated successfully' });
  } catch (error) {
    return next(error);
  }
}

// Delete sell device
async function deleteSellDevice(req, res, next) {
  try {
    const { deviceId } = req.params;

    const device = await SellDevice.findByIdAndDelete(deviceId);
    if (!device) {
      return res.status(404).json({ message: 'Device not found' });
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

    try {
      const { deviceId } = req.params;
      const imageUrl = `/iphones/${req.file.filename}`;

      // Update device coverImage if deviceId provided
      if (deviceId) {
        const device = await SellDevice.findById(deviceId);
        if (device) {
          device.coverImage = imageUrl;
          device.haveImage = true;
          await device.save();
          return res.json({ 
            message: 'Image uploaded and device updated successfully', 
            imageUrl,
            device 
          });
        }
      }

      return res.json({ 
        message: 'Image uploaded successfully', 
        imageUrl 
      });
    } catch (error) {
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
