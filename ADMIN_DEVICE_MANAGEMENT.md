# Admin Device Management System

## Overview
Admin interface for managing iPhone models in the sell catalog. Device and variant changes are stored in MongoDB and reflected by the Sell page.

**Production image storage:** admin sell-device image uploads are sent from the authenticated backend route to Cloudinary. The backend stores Cloudinary's secure URL and public asset ID in MongoDB. Configure `CLOUDINARY_URL` in Render's backend environment; never set it as a `VITE_` variable. Existing `/iphones/...` assets remain supported as fallbacks. For a known iPhone model, a legacy root-level Cloudinary URL with the same model name and a generated suffix (such as `iphone-11_abc123.avif`) is skipped in favor of the canonical bundled model image. Admin uploads in `phoneify/buy-catalog` and `phoneify/sell-catalog` continue to take priority.

## Buy Inventory Management

The Admin dashboard's **Buy Inventory Management** tab is the procurement screen for refurbished phones shown on the customer `/buy` page. Each model contains a row per storage variant with one shared customer sell price, available/total stock counts, **Add units**, and **Hide/Show variant** controls. Adding a batch still creates one independently reservable Phone record per physical unit, but the admin does not have to edit those units one by one. New variants get their starting sell price in the add form; restocks inherit the saved variant price. Changing a price updates every unit in that model/storage variant, and new orders keep the price accepted at checkout. Enter storage as a number plus GB/TB, which is saved in a canonical label (for example, `512 GB` or `1 TB`). Product images are uploaded by the authenticated backend to the `phoneify/buy-catalog` Cloudinary folder; the secure URL is saved in `Phone.images[0]`, which the public `/api/phones` endpoint returns to customers. The backend stores the Cloudinary public ID separately and only removes a shared batch image after no unit references it.

When an existing phone has no saved image, the admin inventory lookup checks Cloudinary image public IDs for an exact model slug match. For example, `iPhone 18 Pro Max` matches `iphone-18-pro-max.jpg` or `iphone-18-pro-max.avif`. Extensions are ignored; names are normalized from the model at runtime, with no per-model mapping or generated suffix. A match is saved to the phone record and then appears in both admin and customer inventory. Cloudinary credentials stay on the backend.

The Buy `Phone` record remains the source of truth for refurbished resale stock: each record represents one physical unit, and the customer Buy page reserves one available unit per purchase. The Buy page presents one model listing with storage variants while keeping condition, price, details, and availability accurate for each offer. The admin API retains matching Buy inventory metadata for compatibility; the Trade-in Management screen shows only trade-in catalog models and customer trade-in orders. Storage normalization treats equivalent labels such as `1024 GB` and `1 TB` as the same variant. Its table uses the matching Buy inventory image first, resolves the same exact Cloudinary model slug used by Buy Inventory when no image is saved, and falls back to the SellDevice cover image. Trade-in pricing and its order counts remain attached to the `SellDevice` catalog; admin, customer, and assigned executive order views resolve that same catalog record for its current model and cover image. Model matching ignores spaces, punctuation, and an optional Apple prefix.

**Add units** prefills the selected model and storage variant. Restocking creates new independently reservable records without making unavailable records available again. Admins can change the shared variant price from the variant row and hide or show all listings for that variant together. Customer order cancellations release the originally reserved physical unit through the order workflow. When the last listed unit for a model/storage variant becomes unavailable, the backend sends one stockout email to admin users and `ADMIN_NOTIFICATION_EMAIL`. Restocking or hiding the variant resolves that alert; a later sellout can notify again. Failed sends are retried on a later stock or order change that refreshes the variant.

Inventory edits atomically require the unit to remain available, so a concurrent checkout prevents the edit. Units referenced by any order cannot be removed. Removing an available unit retains an internal record and hides it from inventory and customer listings; this prevents retries of an old stock request from recreating removed units. Shared images remain referenced by these retained records.

The admin stock form sends a request key scoped to the signed-in admin. Retrying the same batch reuses stable unit IDs and never makes existing unavailable units available. A reused key with changed details returns a conflict. Automatic HTTP retries apply only to read requests. The admin Sell inventory breakdown includes Buy-only storage variants without adding them to trade-in quote eligibility.

### Buyer listing evidence

Optional listing details default to **Admin-entered**. Existing details are not automatically marked checked. For a detail the admin has personally checked, choose **Checked by admin** and enter a public check method (1–160 characters), such as reading battery health in device settings. The backend records the time and signed-in admin; client-supplied audit identity/time is ignored. Buyer responses include the method and recorded date, and omit the admin identity. This is an admin attestation for that specific detail, not independent certification of the phone.

Use **Review individual unit details** in Buy Inventory to review an available physical unit. Every saved review replaces its detail list; checks must be explicitly reconfirmed in that review. Editing a detail name or value in the form clears its checked selection. Reserved/unavailable units remain locked by the existing atomic availability check. Price, listing visibility, reservations and trade-in approval behavior are unchanged.

For a new batch, a checked detail means the admin checked it on every unit being added. Restocking copies detail values but resets their evidence to admin-entered. The request fingerprint includes the declared evidence and check method but excludes generated audit timestamps, preserving restock retry deduplication. Catalog offers distinguish evidence and recorded checks so checked and unchecked units are not combined into the same offer.

The Buy details dialog shows **Not provided** for missing battery health, device age, repair history and accessories, alongside any custom details. These remain optional attributes; missing information does not imply a fault. No new checked claims are inferred from lifecycle/QC status, device images or older records.

### Trade-in to resale lifecycle tracker

The Admin dashboard now includes a **Phone Lifecycle** tab. It displays the recorded request, inspection, offer, agreement, and final approval timestamps for each trade-in (25 per page). Missing historical timestamps are shown as **Not recorded**, even when the current order status is completed.

After an order has reached `completed` through the existing final approval action, an admin can append **Refurbishment started → Refurbishment completed → QC passed — ready for inventory** checkpoints. Each checkpoint records the server time and signed-in admin ID. The sequence is append-only; concurrent or stale updates return HTTP 409 and require a refresh. Existing orders need no data migration.

An independent **Record payout simulation** action is available once per completed trade-in for project demonstrations. It explicitly does not confirm payment or ID verification. It does not modify the agreed price, approval, order status, emails, or inventory. Operational history is excluded from ordinary order queries and exposed only by the protected admin lifecycle endpoints:

```
GET  /api/admin/phone-lifecycles?page=1
POST /api/admin/phone-lifecycles/:orderId/events
     { stage, expectedRevision }
```

This first tracker implementation ends at readiness for inventory. **Open Buy Inventory** opens the existing intake screen; the admin still enters resale units there. No resale unit or source-to-inventory link is created by a lifecycle checkpoint. Customer and executive actions retain their existing behavior.

1. Customers submit trade-in orders from the Sell flow; those orders stay in the order workflow for inspection, negotiation, and completion.
2. After the phone is refurbished and ready to sell, the admin adds one or more matching physical units in **Buy Inventory Management**, including storage, condition, resale price, and buyer-visible details.
3. **Trade-in Management** shows eligible models and customer trade-in history separately from resale inventory. Buy-only models are excluded from this screen.
4. The Buy page shows each model once with its storage and condition/price offers, disables purchase for unavailable offers, and refreshes stock in the background. A successful purchase reserves one physical unit; a cancellation releases that same unit.

Buy Inventory owns resale stock intake and variant-level sell price/listing. **Trade-in Management** contains **Models & received phones** and **Base offers & deduction rules**. Model cards show all requests placed (including cancelled requests), requests still in progress, completed acquisitions, and the sum of recorded final approved prices. **View orders & deals** opens model-specific history, including status, storage, order date, final purchase price and approval date. Completed legacy deals without a saved final approved price are labelled **Not recorded** and excluded from the value total. Counts describe cumulative completed acquisitions, not currently on-hand warehouse stock. Base offers and all questionnaire deductions share the existing pricing APIs; there is no separate device-age editor or dashboard pricing banner.

### Unified trade-in offer and inspection workflow

Sell Devices Management is the trade-in eligibility catalog: admins choose active models and storage variants, set each variant's starting offer, and manage questionnaire deductions. Existing flat and percentage deductions remain as configured; there is no safe universal conversion from a rupee amount to a percentage. Each Sell request stores the member's answers and a snapshot of the rules used for that quote, so later admin edits do not silently change an active request.

In Executive Management, select an executive name or their active-order count to view their assigned, non-terminal orders. The dialog uses the existing admin order list and loads open task status and service dates only on demand. Completed, delivered, and cancelled orders are excluded.

The executive dashboard uses a single order worklist with Active and History views. Pickup, delivery and inspection actions share one card per order; price and inspection details expand on demand. Identical undated legacy tasks are grouped for display, with started work taking precedence over pending/cancelled history. Conflicting open task reservations require admin review; no task records are erased.

Purchase delivery uses a separate seven-calendar-day deadline (IST), fixed when checkout succeeds. Active executives with free planning capacity are ranked by open task count and least recent assignment; checkout stays pending if nobody qualifies. Assignment creates an undated delivery task, and the executive selects a future tentative date/time during working hours. Only then is a daily place reserved atomically. Rescheduling releases the previous place; cancellation before start atomically releases the order, task, daily place and reserved phone. Managed deliveries are not untracked legacy tasks. Older purchases keep their existing workflow unless reassigned. Expired windows require admin review, not an automatic extension.

Trade-in dates continue to use the shared seven-day pickup window and configured lead time. Customer IMEI is optional only through an explicit skip choice; the executive independently records the physical IMEI before inspection can be approved. Missing declarations and mismatches require admin acknowledgment; an invalid or missing inspected IMEI blocks final approval.

Active executives are on duty by default for each service day (8 AM-8 PM IST). Admins can uncheck duty for an individual day to record leave or half-day unavailability. Existing daily bookings and explicit off-duty records are preserved, and the next day defaults to on duty independently.

1. A member chooses an enabled model and storage variant, answers the condition questionnaire, enters the device IMEI or explicitly requests executive verification, and provides the pickup address and schedule.
2. An admin assigns an executive to a pickup and inspection task. The executive receives the member-provided pickup address; trade-in tasks cannot be assigned as deliveries.
3. At pickup, the executive independently enters the physical IMEI and actual answers, compares them with any declaration, and submits notes. The server calculates the condition adjustment using the saved rule snapshot; the executive cannot enter a payout amount.
4. Admin reviews the inspected IMEI, condition answers, and calculated amount, then sends an offer to the member. A missing declaration or IMEI mismatch requires explicit admin confirmation and is recorded for final review.
5. The member accepts the offer or sends a counter offer. Admin can accept the member's amount, send a counter, or decline and close the request. Offer amounts and notes stay in the order's negotiation history.
6. Agreement moves the request to **Awaiting final approval**. Only the dedicated final admin approval action marks the trade-in complete, records the final approved amount, and sends the completion notice.

The customer-facing status sequence is **Pending → Assigned → Picked up → In verification → Awaiting customer approval → Awaiting final approval → Completed**. Buy inventory `Phone` records remain a separate resale-stock system and are not created automatically when a trade-in completes.

Buy inventory endpoints require an admin JWT:

```
GET    /api/admin/phones
POST   /api/admin/phones                         - Add one or more units; accepts quantity and optional multipart image
PATCH  /api/admin/phones/:phoneId                - Edit listing fields or availability
POST   /api/admin/phones/:phoneId/upload-image    - Replace listing image
DELETE /api/admin/phones/:phoneId                - Remove listing and its Cloudinary image
```

Images support JPEG, PNG, WebP, and AVIF up to 5 MB. Configure Cloudinary credentials only in the Render backend environment. When an exact matching Cloudinary image is absent or fails, the matching bundled iPhone image is used where available; otherwise the neutral image placeholder is shown until a matching image is added or uploaded.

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


### Customer and executive workflow refinements

Trade-in final approval and executive inspection accept only string order IDs containing exactly 24 hexadecimal characters. Both controllers construct a MongoDB ObjectId before querying; objects, arrays, operator payloads and malformed IDs return HTTP 400 without an order lookup. Executive queries also retain the assigned executive, trade-in type and allowed-status filters. Regression coverage includes adversarial inputs and validates the typed query and authorization scope.

The customer flow is **Device → Condition → Estimate → Pickup details → Review and submit**. Pickup date, address, contact preference and IMEI share one step. A final review displays all submitted condition answers and pickup details before any order is created. Each transition moves focus and scroll to the new step. Incomplete condition sections are identified and focused.

Both quote calculation and request submission validate every active condition question. Selecting no issues clears incompatible defects; box and charger each require an explicit present/missing answer. Customer and executive screens share `shared/tradeInQuestionRules.json`; the backend validates the same rules and saves them with the questionnaire snapshot for inspection. Flat and percentage deductions are preserved. Executive findings that differ from declared condition or IMEI require explanatory notes; IMEI mismatches continue to require admin review.

Price displays consistently distinguish **Base trade-in offer**, **Estimated offer**, **Inspection value**, **Proposed offer**, **Final agreed amount**, and **Final approved amount**. Completed trade-ins prominently show the saved final approved price. Historical final prices that were never recorded remain **Not recorded**. Uploading an ID displays **ID uploaded — awaiting verification** until the admin verifies it. Failed order/catalog reads do not imply empty inventory or no orders.

Submitting a trade-in requires `expectedEstimate: { basePrice, calculatedPrice }`, matching the estimate reviewed by the customer; changed pricing returns HTTP 409 before order creation. Customer accept/counter actions and admin negotiation responses require `expectedOffer: { offerCount, amount, offeredBy }` matching the latest pending offer. An outdated response returns HTTP 409 and asks the user to refresh. Order saves use optimistic concurrency; conflicting updates require a refresh rather than overwriting another person's change. Frontend and backend should be released together; older browser tabs must refresh before submitting these actions.

The executive records inspection findings and relays information at pickup. Customer offer acceptance remains in the customer's own account. Final admin approval completes the trade-in; there is no executive action that approves a payout or impersonates customer agreement. Ready-to-sell procurement remains an explicit intake action in Buy Inventory after refurbishment.

### Linking a trade-in to resale inventory

After a completed trade-in has a recorded QC pass, **Phone Lifecycle → Add linked resale unit** opens the existing inventory intake form with the model and storage filled in. Enter the condition and price and submit one unit. The lifecycle then displays the retained inventory unit and its availability. The link stays on the inventory record after removal, and a linked unit's model and storage cannot be moved to another variant.

The backend requires the `phone_source_trade_in_unique` partial unique index before accepting a linked intake. Mongoose creates it when automatic index creation is enabled. Check the index as part of any future deployment where automatic index creation is disabled. Ordinary unlinked intake and existing stock request deduplication continue to work.
