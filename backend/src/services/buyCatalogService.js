const { getStorageKey, normalizeStorageLabel } = require('./phoneStorage');
const { toBuyerDetails } = require('./listingEvidenceService');

function normalizeModelKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\bapple\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function toPlainPhone(phone) {
  return typeof phone?.toObject === 'function' ? phone.toObject() : { ...phone };
}

function isListedOnBuyPage(phone) {
  return phone.isListed === true || (phone.isListed === undefined && phone.isAvailable === true);
}

function offerKey(phone) {
  return JSON.stringify({
    condition: String(phone.condition || '').trim().toLowerCase(),
    price: Number(phone.price || 0),
    details: toBuyerDetails(phone.details)
      .map((detail) => ({
        label: String(detail.label || '').trim().toLowerCase(),
        value: String(detail.value || '').trim(),
        evidence: detail.evidence || 'admin-entered',
        checkMethod: detail.checkMethod || '',
        checkedAt: detail.checkedAt || null,
      }))
      .sort((left, right) => left.label.localeCompare(right.label) || left.value.localeCompare(right.value)),
  });
}

function toBuyerPhone(phone) {
  return {
    _id: phone._id,
    model: phone.model,
    storage: normalizeStorageLabel(phone.storage) || phone.storage,
    condition: phone.condition,
    price: phone.price,
    details: toBuyerDetails(phone.details),
    images: phone.images || [],
    isListed: phone.isListed,
    isAvailable: phone.isAvailable === true,
  };
}

function buildBuyCatalog(phones, { includeHidden = false } = {}) {
  const groups = new Map();
  for (const entry of phones || []) {
    const phone = toPlainPhone(entry);
    const key = normalizeModelKey(phone.model);
    if (!key || (!includeHidden && !isListedOnBuyPage(phone))) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(phone);
  }

  return Array.from(groups.entries()).map(([key, modelPhones]) => {
    const listedPhones = modelPhones.filter(isListedOnBuyPage);
    const variantSource = includeHidden ? modelPhones : listedPhones;
    const variantsByStorage = new Map();

    for (const phone of variantSource) {
      const storageKey = getStorageKey(phone.storage);
      if (!variantsByStorage.has(storageKey)) variantsByStorage.set(storageKey, []);
      variantsByStorage.get(storageKey).push(phone);
    }

    const variants = Array.from(variantsByStorage.entries()).map(([storageKey, sourceUnits]) => {
      const units = includeHidden ? sourceUnits : sourceUnits.filter(isListedOnBuyPage);
      const offersByKey = new Map();
      for (const phone of units) {
        const key = offerKey(phone);
        if (!offersByKey.has(key)) offersByKey.set(key, []);
        offersByKey.get(key).push(phone);
      }

      const offers = Array.from(offersByKey.values()).map((offerUnits) => {
        const availableUnits = offerUnits.filter((phone) => phone.isAvailable === true);
        const samplePhone = availableUnits[0] || offerUnits[0];
        return {
          condition: samplePhone.condition || '',
          price: Number(samplePhone.price || 0),
          details: toBuyerDetails(samplePhone.details),
          image: samplePhone.images?.[0] || '',
          totalUnits: offerUnits.length,
          availableUnits: availableUnits.length,
          samplePhone: toBuyerPhone(samplePhone),
        };
      });

      const listedUnits = units.filter(isListedOnBuyPage);
      return {
        storageLabel: normalizeStorageLabel(sourceUnits[0]?.storage) || sourceUnits[0]?.storage || 'Unknown storage',
        totalUnits: listedUnits.length,
        availableUnits: listedUnits.filter((phone) => phone.isAvailable === true).length,
        hiddenUnits: units.length - listedUnits.length,
        offers,
      };
    });

    const availableUnits = listedPhones.filter((phone) => phone.isAvailable === true).length;
    const images = listedPhones.find((phone) => phone.isAvailable === true && phone.images?.[0])
      || listedPhones.find((phone) => phone.images?.[0])
      || modelPhones.find((phone) => phone.images?.[0]);

    return {
      key,
      model: modelPhones[0].model,
      image: images?.images?.[0] || '',
      totalUnits: listedPhones.length,
      availableUnits,
      isAvailable: availableUnits > 0,
      variants,
      ...(includeHidden ? { units: modelPhones } : {}),
    };
  }).sort((left, right) => left.model.localeCompare(right.model));
}

module.exports = { buildBuyCatalog, normalizeModelKey };
