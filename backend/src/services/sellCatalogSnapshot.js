const { getStorageKey, normalizeStorageLabel } = require('./phoneStorage');

function normalizeModel(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\bapple\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeStorage(value) {
  return getStorageKey(value);
}

function isListedOnBuyPage(phone) {
  return phone.isListed === true || (phone.isListed === undefined && phone.isAvailable === true);
}

function firstPhoneImage(phones) {
  for (const phone of phones) {
    const image = Array.isArray(phone.images)
      ? phone.images.find((url) => typeof url === 'string' && url.trim())
      : null;
    if (image) return image;
  }
  return null;
}

function buildSellCatalogSnapshot(devices, phones, orders, { includeInventory = true, includeBuyOnlyModels = false } = {}) {
  const rows = devices.map((device) => {
    const plainDevice = typeof device.toObject === 'function' ? device.toObject() : { ...device };
    const modelKeys = new Set([device.model, device.displayName, device.slug].map(normalizeModel).filter(Boolean));
    const matchingPhones = phones.filter((phone) => modelKeys.has(normalizeModel(phone.model)));
    const listedPhones = matchingPhones.filter(isListedOnBuyPage);
    const availablePhones = listedPhones.filter((phone) => phone.isAvailable === true);
    const inventoryImage = firstPhoneImage(availablePhones)
      || firstPhoneImage(listedPhones)
      || firstPhoneImage(matchingPhones);
    const matchingOrders = orders.filter((order) => {
      if (!order.isTradeIn) return false;
      const deviceId = order.tradeInDetails?.deviceId;
      if (deviceId) return String(deviceId) === String(device._id);
      return modelKeys.has(normalizeModel(order.tradeInDetails?.model));
    });
    const completedCount = matchingOrders.filter((order) => order.status === 'completed').length;
    const activeOrderCount = matchingOrders.filter((order) => !['cancelled', 'cancelled-by-customer'].includes(order.status)).length;
    const variants = (device.variants || []).map((variant) => {
      const plainVariant = variant.toObject?.() || variant;
      if (!includeInventory) return plainVariant;
      const storageKey = normalizeStorage(variant.storageLabel);
      const storagePhones = listedPhones.filter((phone) => normalizeStorage(phone.storage) === storageKey);
      return {
        ...plainVariant,
        inventory: {
          totalUnits: storagePhones.length,
          availableUnits: storagePhones.filter((phone) => phone.isAvailable === true).length,
        },
      };
    });

    const row = {
      ...plainDevice,
      soldCount: completedCount,
      tradeInOrderCount: activeOrderCount,
      hasSellCatalogEntry: true,
      variants,
    };

    if (includeInventory) {
      const inventoryVariants = [...variants];
      const knownStorage = new Set(variants.map((variant) => normalizeStorage(variant.storageLabel)));
      for (const phone of matchingPhones) {
        const storageKey = normalizeStorage(phone.storage);
        if (knownStorage.has(storageKey)) continue;
        knownStorage.add(storageKey);
        const units = listedPhones.filter((unit) => normalizeStorage(unit.storage) === storageKey);
        inventoryVariants.push({
          storageLabel: normalizeStorageLabel(phone.storage) || phone.storage,
          inventory: { totalUnits: units.length, availableUnits: units.filter((unit) => unit.isAvailable === true).length },
        });
      }
      row.inventory = {
        procuredUnits: matchingPhones.length,
        totalUnits: listedPhones.length,
        hiddenUnits: matchingPhones.length - listedPhones.length,
        availableUnits: availablePhones.length,
        isAvailable: availablePhones.length > 0,
        variants: inventoryVariants,
        ...(inventoryImage ? { image: inventoryImage } : {}),
      };
    }
    return row;
  });

  if (!includeInventory || !includeBuyOnlyModels) return rows;

  const knownModels = new Set();
  for (const device of devices) {
    [device.model, device.displayName, device.slug].map(normalizeModel).filter(Boolean).forEach((key) => knownModels.add(key));
  }

  const buyOnlyModels = new Map();
  for (const phone of phones) {
    const key = normalizeModel(phone.model);
    if (!key || knownModels.has(key)) continue;
    if (!buyOnlyModels.has(key)) buyOnlyModels.set(key, []);
    buyOnlyModels.get(key).push(phone);
  }

  const buyOnlyRows = Array.from(buyOnlyModels.entries()).map(([key, modelPhones]) => {
    const listedPhones = modelPhones.filter(isListedOnBuyPage);
    const availablePhones = listedPhones.filter((phone) => phone.isAvailable === true);
    const inventoryImage = firstPhoneImage(availablePhones)
      || firstPhoneImage(listedPhones)
      || firstPhoneImage(modelPhones);
    const storageLabels = Array.from(new Map(modelPhones.map((phone) => [normalizeStorage(phone.storage), normalizeStorageLabel(phone.storage) || phone.storage])).values());
    const variants = storageLabels.map((storageLabel) => {
      const storageKey = normalizeStorage(storageLabel);
      const storagePhones = listedPhones.filter((phone) => normalizeStorage(phone.storage) === storageKey);
      return {
        storageLabel,
        inventory: {
          totalUnits: storagePhones.length,
          availableUnits: storagePhones.filter((phone) => phone.isAvailable === true).length,
        },
      };
    });
    const model = modelPhones[0].model;
    return {
      _id: `buy-inventory-${key}`,
      model,
      displayName: model,
      slug: key,
      sortOrder: Number.MAX_SAFE_INTEGER,
      variants,
      soldCount: 0,
      tradeInOrderCount: orders.filter((order) => (
        order.isTradeIn &&
        !order.tradeInDetails?.deviceId &&
        normalizeModel(order.tradeInDetails?.model) === key &&
        !['cancelled', 'cancelled-by-customer'].includes(order.status)
      )).length,
      hasSellCatalogEntry: false,
      inventory: {
        procuredUnits: modelPhones.length,
        totalUnits: listedPhones.length,
        hiddenUnits: modelPhones.length - listedPhones.length,
        availableUnits: availablePhones.length,
        isAvailable: availablePhones.length > 0,
        variants,
        ...(inventoryImage ? { image: inventoryImage } : {}),
      },
    };
  });

  return [...rows, ...buyOnlyRows].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.model.localeCompare(b.model));
}

async function getSellCatalogSnapshot({ SellDevice, Phone, Order, includeInventory = true, includeBuyOnlyModels = false }) {
  const [devices, phones, orders] = await Promise.all([
    SellDevice.find().sort({ sortOrder: 1, model: 1 }),
    includeInventory ? Phone.find({ inventoryRemoved: { $ne: true } }).select('model storage isListed isAvailable images').lean() : Promise.resolve([]),
    Order.find({ isTradeIn: true }).select('isTradeIn status tradeInDetails.deviceId tradeInDetails.model').lean(),
  ]);

  return buildSellCatalogSnapshot(devices, phones, orders, { includeInventory, includeBuyOnlyModels });
}

module.exports = { buildSellCatalogSnapshot, getSellCatalogSnapshot };
