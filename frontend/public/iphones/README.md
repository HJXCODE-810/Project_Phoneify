# iPhone Model Images

This folder contains iPhone model images for the sell flow.

## Image Sources (Free to use):

1. **Apple Official Images** (for reference only - requires proper licensing)
   - https://www.apple.com/iphone/

2. **Unsplash** (Free, commercial use):
   - https://unsplash.com/s/photos/iphone
   
3. **Pexels** (Free, commercial use):
   - https://www.pexels.com/search/iphone/

4. **Free PNG Sites**:
   - https://www.cleanpng.com/
   - https://www.pngwing.com/

## Image Naming Convention:
- iphone-13.png
- iphone-13-pro.png
- iphone-14.png
- iphone-14-pro.png
- iphone-15.png
- iphone-15-pro.png
- etc.

## Recommended Image Specs:
- Format: PNG or WebP
- Size: 400x400px to 800x800px
- Background: Transparent or white
- Optimization: Use TinyPNG or Squoosh.app before uploading

## Production image hosting

Cloudinary is not integrated into the application yet. The admin upload handler currently writes to the backend's local filesystem, which is not shared with the Vercel frontend. Use the checked-in images for the current catalog; add a Cloudinary integration before relying on admin uploads in production. Keep Cloudinary credentials in the backend hosting environment, never in source or frontend `VITE_` variables.
