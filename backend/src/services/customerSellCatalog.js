function buildCustomerSellCatalog(devices = []) {
  if (!Array.isArray(devices)) return [];

  return devices
    .filter((device) => device && device.isActive !== false)
    .map((device) => ({
      ...device,
      // Treat legacy variants without an explicit flag as active, matching the schema default.
      variants: Array.isArray(device.variants)
        ? device.variants.filter((variant) => variant && variant.isActive !== false)
        : [],
    }))
    .filter((device) => device.variants.length > 0);
}

module.exports = { buildCustomerSellCatalog };
