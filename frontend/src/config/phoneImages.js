// iPhone Model Images Configuration
// Images should be placed in /public/iphones/ folder

export const getPhoneImageUrl = (model) => {
  // Convert model name to image filename
  const slug = model
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  
  return `/iphones/${slug}.png`;
};

// Default placeholder image if model image not found
export const getDefaultPhoneImage = () => {
  // Use Apple logo as fallback
  return '/iphones/default-iphone.svg';
};

// Predefined iPhone images mapping (for better control)
export const iphoneImages = {
  'iPhone 15 Pro Max': '/iphones/iphone-15-pro-max.png',
  'iPhone 15 Pro': '/iphones/iphone-15-pro.png',
  'iPhone 15 Plus': '/iphones/iphone-15-plus.png',
  'iPhone 15': '/iphones/iphone-15.png',
  'iPhone 14 Pro Max': '/iphones/iphone-14-pro-max.png',
  'iPhone 14 Pro': '/iphones/iphone-14-pro.png',
  'iPhone 14 Plus': '/iphones/iphone-14-plus.png',
  'iPhone 14': '/iphones/iphone-14.png',
  'iPhone 13 Pro Max': '/iphones/iphone-13-pro-max.png',
  'iPhone 13 Pro': '/iphones/iphone-13-pro.png',
  'iPhone 13 mini': '/iphones/iphone-13-mini.png',
  'iPhone 13': '/iphones/iphone-13.png',
  'iPhone 12 Pro Max': '/iphones/iphone-12-pro-max.png',
  'iPhone 12 Pro': '/iphones/iphone-12-pro.png',
  'iPhone 12 mini': '/iphones/iphone-12-mini.png',
  'iPhone 12': '/iphones/iphone-12.png',
  'iPhone 11 Pro Max': '/iphones/iphone-11-pro-max.png',
  'iPhone 11 Pro': '/iphones/iphone-11-pro.png',
  'iPhone 11': '/iphones/iphone-11.png',
  'iPhone XS Max': '/iphones/iphone-xs-max.png',
  'iPhone XS': '/iphones/iphone-xs.png',
  'iPhone XR': '/iphones/iphone-xr.png',
  'iPhone X': '/iphones/iphone-x.png',
};

// Get image with fallback
export const getIphoneImage = (modelName) => {
  // Try exact match first
  if (iphoneImages[modelName]) {
    return iphoneImages[modelName];
  }
  
  // Try partial match
  const lowerModel = modelName.toLowerCase();
  for (const [key, value] of Object.entries(iphoneImages)) {
    if (key.toLowerCase().includes(lowerModel) || lowerModel.includes(key.toLowerCase())) {
      return value;
    }
  }
  
  // Use placeholder API as temporary fallback (works without local images)
  // Replace this with actual images later
  const placeholderText = encodeURIComponent(modelName);
  return `https://via.placeholder.com/400x500/1f2937/10b981?text=${placeholderText}`;
};

export default iphoneImages;
