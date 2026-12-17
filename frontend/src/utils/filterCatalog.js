export const PRICE_RANGES = [
  { value: 'all', label: 'All prices' },
  { value: 'under20', label: 'Under ₹20,000', min: 0, max: 20000 },
  { value: '20to40', label: '₹20,000 to under ₹40,000', min: 20000, max: 40000 },
  { value: '40to60', label: '₹40,000 to under ₹60,000', min: 40000, max: 60000 },
  { value: '60plus', label: '₹60,000 and above', min: 60000, max: Infinity },
];

export function filterCatalog(products, model, rangeValue) {
  const query = model.trim().toLowerCase();
  const range = PRICE_RANGES.find((item) => item.value === rangeValue);
  return products.flatMap((product) => {
    if (query && !product.model.toLowerCase().includes(query)) return [];
    if (!range || range.value === 'all') return [product];
    const variants = product.variants.flatMap((variant) => {
      const offers = variant.offers.filter((offer) =>
        Number.isFinite(offer.price) && offer.price >= range.min && offer.price < range.max);
      if (!offers.length) return [];
      return [{ ...variant, offers, availableUnits: offers.reduce((sum, offer) => sum + offer.availableUnits, 0) }];
    });
    if (!variants.length) return [];
    const availableUnits = variants.reduce((sum, variant) => sum + variant.availableUnits, 0);
    return [{ ...product, variants, availableUnits, isAvailable: availableUnits > 0 }];
  });
}
