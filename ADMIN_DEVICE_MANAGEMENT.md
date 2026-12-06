# Admin Device Management System

## Overview
Admin interface for managing iPhone models in the sell catalog. Device and variant changes are stored in MongoDB and reflected by the Sell page.

**Production image storage:** admin sell-device image uploads are sent from the authenticated backend route to Cloudinary. The backend stores Cloudinary's secure URL and public asset ID in MongoDB. Configure `CLOUDINARY_URL` in Render's backend environment; never set it as a `VITE_` variable. Existing `/iphones/...` assets remain supported as fallbacks.

## Buy Inventory Management

The Admin dashboard's **Buy Inventory Management** tab controls physical phone records and model listings shown on the customer `/buy` page. Admins can add a batch of identical refurbished units with a quantity; the backend still stores one independently reservable Phone record per physical unit. Enter storage as a number plus GB/TB, which is saved in a canonical label (for example, `512 GB` or `1 TB`). The customer Buy page groups matching model records into one product listing with storage variants and condition/price offers. Product images are uploaded by the authenticated backend to the `phoneify/buy-catalog` Cloudinary folder; the secure URL is saved in `Phone.images[0]`, which the public `/api/phones` endpoint returns to customers. The backend stores the Cloudinary public ID separately and only removes a shared batch image after no unit references it.

When an existing phone has no saved image, the admin inventory lookup checks Cloudinary image public IDs for an exact model slug match. For example, `iPhone 18 Pro Max` matches `iphone-18-pro-max.jpg` or `iphone-18-pro-max.avif`. Extensions are ignored; names are normalized from the model at runtime, with no per-model mapping or generated suffix. A match is saved to the phone record and then appears in both admin and customer inventory. Cloudinary credentials stay on the backend.

The Buy `Phone` record remains the source of truth for refurbished resale stock: each record represents one physical unit, and the customer Buy page reserves one available unit per purchase. The Buy page presents one model listing with storage variants while keeping condition, price, details, and availability accurate for each offer. The Sell Devices view reads matching Phone records by normalized model and storage, so available and total procurement counts update from Buy Inventory without a manual sync. Storage normalization treats equivalent labels such as `1024 GB` and `1 TB` as the same variant. Its table uses the matching Buy inventory image first, resolves the same exact Cloudinary model slug used by Buy Inventory when no image is saved, and falls back to the SellDevice cover image. Trade-in pricing and its order counts remain attached to the `SellDevice` catalog; admin, customer, and assigned executive order views resolve that same catalog record for its current model and cover image. Model matching ignores spaces, punctuation, and an optional Apple prefix.

In Buy Inventory Management, each storage variant has an **Add units** action that prefills the batch form for that model and variant. Adding quantity creates new, independently reservable physical-unit records; it does not change prior unavailable units. **Mark out of stock** only makes an available unit unavailable. Admins cannot switch an unavailable record back to available or edit its model, storage, condition, price, or buyer-visible details: replenish with newly procured units, while customer order cancellations continue to release their reserved unit through the order workflow. Editing an available unit's storage updates the storage variant for that physical record.

Inventory edits atomically require the unit to remain available, so a concurrent checkout prevents the edit. Units referenced by any order cannot be removed. Removing an available unit retains an internal record and hides it from inventory and customer listings; this prevents retries of an old stock request from recreating removed units. Shared images remain referenced by these retained records.

The admin stock form sends a request key scoped to the signed-in admin. Retrying the same batch reuses stable unit IDs and never makes existing unavailable units available. A reused key with changed details returns a conflict. Automatic HTTP retries apply only to read requests. The admin Sell inventory breakdown includes Buy-only storage variants without adding them to trade-in quote eligibility.

### Trade-in to resale lifecycle

1. Customers submit trade-in orders from the Sell flow; those orders stay in the order workflow for inspection, negotiation, and completion.
2. After the phone is refurbished and ready to sell, the admin adds one or more matching physical units in **Buy Inventory Management**, including storage, condition, resale price, and buyer-visible details.
3. **Sell Devices Management** reads matching Buy Inventory units and trade-in order counts live. It also lists Buy-only models so the directory stays visible across both tabs.
4. The Buy page shows each model once with its storage and condition/price offers, disables purchase for unavailable offers, and refreshes stock in the background. A successful purchase reserves one physical unit; a cancellation releases that same unit.

Buy Inventory owns resale-unit add/edit/delete. Edit/remove actions in Sell Devices Management apply only to the separate trade-in eligibility and quote catalog.

Buy inventory endpoints require an admin JWT:

```
GET    /api/admin/phones
POST   /api/admin/phones                         - Add one or more units; accepts quantity and optional multipart image
PATCH  /api/admin/phones/:phoneId                - Edit listing fields or availability
POST   /api/admin/phones/:phoneId/upload-image    - Replace listing image
DELETE /api/admin/phones/:phoneId                - Remove listing and its Cloudinary image
```

Images support JPEG, PNG, WebP, and AVIF up to 5 MB. Configure Cloudinary credentials only in the Render backend environment. Records without an exact matching Cloudinary model slug continue to show the image placeholder until a matching image is added or uploaded.

## Features Implemented

### 1. Admin Dashboard Tab
- New "Sell Devices Management" tab in AdminPage
- Displays all iPhone models in a table format
- Shows: Image thumbnail, Model name, Display name, Variant count, Sold count, Sort order

### 2. Add Device Functionality
- **Add Device** button opens a modal with form fields:
  - Model (required)
  - Display Name (required)
  - Slug (required)
  - Sort Order
  - Tagline
  - Image Upload (JPEG, PNG, WebP, AVIF - max 5MB)
  - Storage Variants (can add multiple)

- Image preview before upload
- Image uploads are stored in Cloudinary and the secure URL is saved as the device's cover image

### 3. Edit Device Functionality
- Click **Edit** button on any device
- Pre-fills all existing data
- Can update:
  - Model information
  - Display name and tagline
  - Replace image (optional)
  - Add/remove storage variants
- Changes save immediately to MongoDB

### 4. Delete Device Functionality
- Click **Delete** button on any device
- Confirmation prompt before deletion
- Removes device from MongoDB
- Changes reflect immediately in SellPage

### 5. Image Management
- Upload images through admin interface
- Existing checked-in images remain in `frontend/public/iphones/`; new admin uploads are stored in Cloudinary
- Cloudinary generates and returns a stable public asset ID
- File size limit: 5MB
- Supported formats: JPEG, PNG, WebP, AVIF
- Cloudinary asset IDs are stored for cleanup when an uploaded image is replaced or its device is deleted
- Customer Sell and Buy pages apply Cloudinary format, quality, and width delivery transformations to Cloudinary URLs

## Technical Details

### Backend APIs
All endpoints require admin authentication:

```
GET    /api/admin/sell/devices              - Get all devices
POST   /api/admin/sell/devices              - Add new device
PATCH  /api/admin/sell/devices/:deviceId    - Update device
DELETE /api/admin/sell/devices/:deviceId    - Delete device
POST   /api/admin/sell/devices/:deviceId/upload-image  - Upload image
```

### File Structure
```
backend/
  src/
    controllers/sellAdminController.js   - CRUD operations, multer config
    routes/adminRoutes.js                - Admin API routes
frontend/
  src/
    pages/AdminPage.jsx                  - Admin UI with device management
    api/sellAdmin.js                     - API client functions
  public/
    iphones/                             - Uploaded device images
```

### Data Model (SellDevice)
```javascript
{
  brand: String,                         // Apple or Android platform selection
  model: String (required),              // e.g., "iPhone 16 Pro Max"
  displayName: String,                   // Generated, e.g., "Apple iPhone 16 Pro Max"
  slug: String (unique, required),       // Generated from the model name
  coverImage: String,                    // Cloudinary secure URL or checked-in fallback path
  coverImagePublicId: String,             // Cloudinary asset ID for replacement/deletion cleanup
  soldCount: Number,                     // Display sold count badge
  tagline: String,                       // Short description
  sortOrder: Number,                     // Display order (lower = higher)
  variants: [{
    storageLabel: String (required),     // e.g., "128GB", "256GB"
    approxPrice: Number,                 // Price for this variant
    isActive: Boolean,                   // Show/hide variant
  }],
  isActive: Boolean,                     // Show/hide entire device
}
```

## Usage Instructions

### Adding a New Trade-in Model

1. **Login as Admin**
   - Navigate to Admin Dashboard
   - Click on "Sell Devices Management" tab

2. **Click "Add Device"**
   - Choose **Apple (iOS)** or **Android**.
   - Enter the model name once, such as `iPhone 17 Pro` or `Samsung Galaxy S25`.
   - Display name and URL slug are generated automatically. Apple models receive the `Apple` prefix; Android model names stay as entered.
   
3. **Optional Fields:**
   - Tagline: "Latest flagship"
   - Sort Order: Lower number = appears first (0 = top)

4. **Upload Image:**
   - Click "Choose File"
   - Select image (under 5MB)
   - Preview will appear
   - Image auto-uploads on save

5. **Add Storage Variants:**
   - Click "+ Add Variant"
   - Enter storage size: "128GB", "256GB", etc.
   - Repeat for all variants

6. **Save:**
   - Click "Add Device"
   - Device appears in list immediately
   - Visible on SellPage.jsx instantly

### Editing an Existing Model

1. Find the device in the table
2. Click **Edit** button
3. Modify any fields needed
4. Optionally upload new image to replace current
5. Add/remove variants as needed
6. Click **Update Device**
7. Changes reflect immediately

### Deleting a Model

1. Find the device in the table
2. Click **Delete** button
3. Confirm deletion in popup
4. Device removed from database
5. No longer appears on SellPage

### Managing Variants

- Each device can have multiple storage options
- Variants shown as "X options" in table
- Click Edit to see/modify variants
- Add: Click "+ Add Variant", enter storage size
- Remove: Click "Remove" next to variant
- Variants automatically saved with device

## Image Best Practices

1. **File Size**: Keep under 200KB for fast loading
2. **Dimensions**: Recommended 400x500px (portrait)
3. **Format**: WebP or AVIF preferred (smaller size)
4. **Background**: Transparent or white
5. **Naming**: Use descriptive names (auto-formatted on upload)

## Integration with SellPage

The sell page automatically:
- Fetches devices from API on load
- Shows all active devices
- Displays uploaded images
- Lists all active variants
- Falls back to placeholder if image missing

**No code changes needed** - SellPage.jsx already configured to dynamically load all devices!

## Troubleshooting

### Image Not Showing
- Check file size < 5MB
- Verify format: JPEG, PNG, WebP, or AVIF
- Ensure image uploaded successfully (check response)
- Clear browser cache

### Variants Not Saving
- Ensure storageLabel is not empty
- Each variant must have unique storage size
- At least one variant recommended per device

### Device Not Appearing on SellPage
- Check `isActive` is true
- Verify device has at least one active variant
- Refresh SellPage to fetch latest data

### Upload Fails
- Check backend server is running
- Verify `frontend/public/iphones/` directory exists
- Check file permissions on server
- Review backend logs for errors

## Security

- All endpoints protected by admin authentication
- JWT token required in request headers
- Role-based authorization (admin only)
- File type validation on upload
- File size limits enforced
- Directory traversal protection

## Future Enhancements

Potential additions:
- Bulk import from CSV/JSON
- Image compression on upload
- Multiple images per device (gallery)
- Drag-and-drop image upload
- Variant pricing management
- Stock/inventory tracking
- Analytics dashboard

## Support

For issues or questions:
1. Check backend logs: `backend/` terminal
2. Check frontend console: Browser DevTools
3. Review error messages in modals
4. Verify MongoDB connection
5. Check authentication token validity

---

**Status**: Catalog CRUD and persistent Cloudinary image uploads are implemented. Configure Cloudinary credentials in Render before using admin image uploads.
**Last Updated**: 2024
**Tested**: Local Development Environment
