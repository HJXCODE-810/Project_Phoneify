#!/bin/bash

# iPhone Images Download Script
# This script helps you download iPhone images from free sources

echo "📱 iPhone Images Setup Script"
echo "=============================="
echo ""

# Create images directory
mkdir -p frontend/public/iphones

echo "✅ Created directory: frontend/public/iphones"
echo ""

echo "📥 Option 1: Download from Unsplash (Free, High Quality)"
echo "   Visit: https://unsplash.com/s/photos/iphone"
echo "   Search for specific models: 'iPhone 15 Pro', 'iPhone 14', etc."
echo ""

echo "📥 Option 2: Download from Pexels (Free, No Attribution)"
echo "   Visit: https://www.pexels.com/search/iphone/"
echo ""

echo "📥 Option 3: Use Cloudinary (Recommended for Production)"
echo "   1. Sign up: https://cloudinary.com"
echo "   2. Get 25GB free storage + bandwidth"
echo "   3. Upload images via dashboard"
echo "   4. Copy image URLs to database coverImage field"
echo ""

echo "🎨 Option 4: Create Custom Images"
echo "   - Use Canva: https://www.canva.com/ (free)"
echo "   - Use Figma: https://www.figma.com/ (free)"
echo "   - Apple Mockups: https://www.apple.com/newsroom/"
echo ""

echo "📋 Image Naming Convention:"
echo "   iphone-15-pro-max.png"
echo "   iphone-15-pro.png"
echo "   iphone-15.png"
echo "   iphone-14-pro.png"
echo "   iphone-14.png"
echo "   iphone-13-pro.png"
echo "   iphone-13.png"
echo "   (and so on...)"
echo ""

echo "🔧 Image Optimization Tools:"
echo "   - TinyPNG: https://tinypng.com/ (compress PNG/JPG)"
echo "   - Squoosh: https://squoosh.app/ (convert to WebP)"
echo "   Target: < 200KB per image"
echo ""

echo "✨ Current Setup:"
echo "   - Images location: frontend/public/iphones/"
echo "   - Configuration: frontend/src/config/phoneImages.js"
echo "   - Fallback: Placeholder API (temporary)"
echo ""

echo "🚀 Next Steps:"
echo "   1. Download/create iPhone images"
echo "   2. Optimize images (< 200KB each)"
echo "   3. Place in frontend/public/iphones/ folder"
echo "   4. Name files correctly (see naming convention above)"
echo "   5. Test by running: npm run dev"
echo ""

echo "💡 Pro Tip: For quick testing, current setup uses placeholder API"
echo "   You can start using the app immediately and add real images later!"
echo ""

echo "✅ Setup complete! Check IPHONE_IMAGES_GUIDE.md for detailed instructions"
