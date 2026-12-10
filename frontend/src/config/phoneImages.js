const normalizeModelName = (modelName) => (
  typeof modelName === 'string'
    ? modelName.toLowerCase().replace(/\bapple\b/g, '').replace(/[^a-z0-9]/g, '')
    : ''
);

export const getDefaultPhoneImage = () => '/iphones/default-iphone.svg';

// Keep these paths aligned with the checked-in files in frontend/public/iphones.
export const iphoneImages = {
  'iPhone 6': '/iphones/iphone-6.avif',
  'iPhone 6s': '/iphones/iphone-6-s.avif',
  'iPhone 7': '/iphones/iphone-7.avif',
  'iPhone 7 Plus': '/iphones/iphone-7-plus.avif',
  'iPhone 8': '/iphones/iphone-8.avif',
  'iPhone 8 Plus': '/iphones/iphone-8-plus.png',
  'iPhone X': '/iphones/iphone-x.avif',
  'iPhone XR': '/iphones/iphone-xr.avif',
  'iPhone XS': '/iphones/iphone-xs.avif',
  'iPhone XS Max': '/iphones/iphone-xs-max.avif',
  'iPhone 11': '/iphones/iphone-11.avif',
  'iPhone 11 Pro': '/iphones/iphone-11-pro.avif',
  'iPhone 11 Pro Max': '/iphones/iphone-11-pro-max.avif',
  'iPhone 12': '/iphones/iphone-12.avif',
  'iPhone 12 mini': '/iphones/iphone-12-mini.avif',
  'iPhone 12 Pro': '/iphones/iphone-12-pro.avif',
  'iPhone 12 Pro Max': '/iphones/iphone-12-pro-max.avif',
  'iPhone 13': '/iphones/iphone-13.avif',
  'iPhone 13 mini': '/iphones/iphone-13-mini.avif',
  'iPhone 13 Pro': '/iphones/iphone-13-pro.avif',
  'iPhone 13 Pro Max': '/iphones/iphone-13-pro-max.avif',
  'iPhone 14': '/iphones/iphone-14.avif',
  'iPhone 14 Plus': '/iphones/iphone-14-plus.avif',
  'iPhone 14 Pro': '/iphones/iphone-14-pro.avif',
  'iPhone 14 Pro Max': '/iphones/iphone-14-pro-max.avif',
  'iPhone 15': '/iphones/iphone-15.avif',
  'iPhone 15 Plus': '/iphones/iphone-15-plus.avif',
  'iPhone 15 Pro': '/iphones/iphone-15-pro.avif',
  'iPhone 15 Pro Max': '/iphones/iphone-15-pro-max.avif',
  'iPhone 16': '/iphones/iphone-16.avif',
  'iPhone 16 Pro': '/iphones/iphone-16-pro.avif',
  'iPhone 16 Pro Max': '/iphones/iphone-16-pro-max.avif',
  'iPhone 17': '/iphones/iphone-17.avif',
  'iPhone 17 Pro': '/iphones/iphone-17-pro.avif',
  'iPhone 17 Pro Max': '/iphones/iphone-17-pro-max.avif',
};

export const getIphoneImage = (modelName) => {
  const normalizedModel = normalizeModelName(modelName);
  if (!normalizedModel) return null;

  const match = Object.entries(iphoneImages).find(([model]) => normalizeModelName(model) === normalizedModel);
  return match?.[1] || null;
};

export const getPhoneImageUrl = (model) => getIphoneImage(model) || getDefaultPhoneImage();

export default iphoneImages;
