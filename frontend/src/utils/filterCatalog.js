import { parseStorageLabel } from './phoneStorage';

export const PRICE_RANGES = [
  { value: 'all', label: 'All prices' },
  { value: 'under20', label: 'Under ₹20,000', min: 0, max: 20000 },
  { value: '20to40', label: '₹20,000 to under ₹40,000', min: 20000, max: 40000 },
  { value: '40to60', label: '₹40,000 to under ₹60,000', min: 40000, max: 60000 },
  { value: '60plus', label: '₹60,000 and above', min: 60000, max: Infinity },
];

function storageLabel(value) {
  const { amount, unit } = parseStorageLabel(value);
  return amount ? `${amount} ${unit}` : '';
}

function storageInGB(value) {
  const { amount, unit } = parseStorageLabel(value);
  return amount ? Number(amount) * (unit === 'TB' ? 1024 : 1) : Infinity;
}

export function compareStorageLabels(left, right) {
  const a = storageInGB(left);
  const b = storageInGB(right);
  return a === b ? String(left).localeCompare(String(right)) : a < b ? -1 : 1;
}

function conditionKey(value) {
  return String(value || '').trim().toLowerCase();
}

export function getCatalogFilterOptions(products) {
  const storage = new Set();
  const conditions = new Map();
  for (const product of products) {
    for (const variant of product.variants) {
      const label = storageLabel(variant.storageLabel);
      if (label) storage.add(label);
      for (const offer of variant.offers) {
        const key = conditionKey(offer.condition);
        if (key && !conditions.has(key)) conditions.set(key, String(offer.condition).trim());
      }
    }
  }
  return {
    storage: [...storage].sort(compareStorageLabels),
    conditions: [...conditions.entries()].map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}

export function filterCatalog(products, model, rangeValue, { storage = 'all', condition = 'all' } = {}) {
  const query = model.trim().toLowerCase();
  const range = PRICE_RANGES.find((item) => item.value === rangeValue);
  const hasPrice = range && range.value !== 'all';
  const selectedStorage = storageLabel(storage);
  return products.flatMap((product) => {
    if (query && !product.model.toLowerCase().includes(query)) return [];
    const variants = product.variants.flatMap((variant) => {
      if (storage !== 'all' && (!selectedStorage || storageLabel(variant.storageLabel) !== selectedStorage)) return [];
      const offers = variant.offers.filter((offer) => {
        if (condition !== 'all' && conditionKey(offer.condition) !== conditionKey(condition)) return false;
        return !hasPrice || (Number.isFinite(offer.price) && offer.price >= range.min && offer.price < range.max);
      });
      if (!offers.length) return [];
      return [{ ...variant, offers,
        availableUnits: offers.reduce((sum, offer) => sum + offer.availableUnits, 0),
        totalUnits: offers.reduce((sum, offer) => sum + (offer.totalUnits ?? offer.availableUnits), 0),
      }];
    }).sort((a, b) => compareStorageLabels(a.storageLabel, b.storageLabel));
    if (!variants.length) return [];
    const availableUnits = variants.reduce((sum, variant) => sum + variant.availableUnits, 0);
    const totalUnits = variants.reduce((sum, variant) => sum + variant.totalUnits, 0);
    return [{ ...product, variants, availableUnits, totalUnits, isAvailable: availableUnits > 0 }];
  });
}
