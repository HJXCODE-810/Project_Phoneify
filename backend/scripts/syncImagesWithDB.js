/**
 * Script to sync existing iPhone images with MongoDB database
 * - Maps image files to corresponding devices in database
 * - Sets coverImage path and haveImage flag
 * - Runs as a one-time migration
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const SellDevice = require('../src/models/SellDevice');
const fs = require('fs');

// Image directory path
const IMAGES_DIR = path.join(__dirname, '../../frontend/public/iphones');

// Connect to MongoDB
async function connectDB() {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      throw new Error('MongoDB URI not found in environment variables. Please set MONGODB_URI in environment');
    }
    await mongoose.connect(mongoUri);
    console.log('✅ MongoDB connected');
  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
    process.exit(1);
  }
}

// Get list of available image files
function getAvailableImages() {
  if (!fs.existsSync(IMAGES_DIR)) {
    console.log('⚠️  Images directory not found:', IMAGES_DIR);
    return [];
  }

  const files = fs.readdirSync(IMAGES_DIR);
  const imageFiles = files.filter(file => 
    /\.(jpg|jpeg|png|webp|avif)$/i.test(file)
  );

  console.log(`\n📁 Found ${imageFiles.length} images in directory:`);
  imageFiles.forEach(file => console.log(`   - ${file}`));

  return imageFiles;
}

// Match device slug with image filename
function findMatchingImage(deviceSlug, availableImages) {
  // Direct match
  const directMatch = availableImages.find(img => {
    const imgName = path.parse(img).name;
    return imgName === deviceSlug;
  });

  if (directMatch) {
    return directMatch;
  }

  // Try variations (handle spaces, dashes, etc.)
  const normalizedSlug = deviceSlug.toLowerCase().replace(/[^a-z0-9]/g, '');
  const partialMatch = availableImages.find(img => {
    const imgName = path.parse(img).name.toLowerCase().replace(/[^a-z0-9]/g, '');
    return imgName === normalizedSlug;
  });

  return partialMatch;
}

// Main sync function
async function syncImages() {
  console.log('\n🔄 Starting image sync...\n');

  // Get all available images
  const availableImages = getAvailableImages();

  if (availableImages.length === 0) {
    console.log('⚠️  No images found to sync');
    return;
  }

  // Get all devices from database
  const devices = await SellDevice.find();
  console.log(`\n📱 Found ${devices.length} devices in database\n`);

  let updatedCount = 0;
  let skippedCount = 0;
  let notFoundCount = 0;

  // Process each device
  for (const device of devices) {
    const matchingImage = findMatchingImage(device.slug, availableImages);

    if (matchingImage) {
      const imagePath = `/iphones/${matchingImage}`;
      
      if (device.coverImage === imagePath && device.haveImage === true) {
        console.log(`⏭️  Skipped: ${device.displayName || device.model} (already synced)`);
        skippedCount++;
      } else {
        device.coverImage = imagePath;
        device.haveImage = true;
        await device.save();
        console.log(`✅ Updated: ${device.displayName || device.model} → ${matchingImage}`);
        updatedCount++;
      }
    } else {
      // No image found, set haveImage to false
      if (device.haveImage !== false) {
        device.haveImage = false;
        device.coverImage = null;
        await device.save();
        console.log(`⚠️  No image: ${device.displayName || device.model} (marked as haveImage: false)`);
        notFoundCount++;
      } else {
        console.log(`⏭️  Skipped: ${device.displayName || device.model} (already marked as no image)`);
        skippedCount++;
      }
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('📊 Sync Summary:');
  console.log('='.repeat(60));
  console.log(`✅ Updated devices:         ${updatedCount}`);
  console.log(`⏭️  Skipped (no changes):    ${skippedCount}`);
  console.log(`⚠️  No image found:          ${notFoundCount}`);
  console.log(`📱 Total devices processed: ${devices.length}`);
  console.log('='.repeat(60) + '\n');
}

// Run the script
async function main() {
  try {
    await connectDB();
    await syncImages();
    console.log('✅ Image sync completed successfully!\n');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error during sync:', error);
    process.exit(1);
  }
}

main();
