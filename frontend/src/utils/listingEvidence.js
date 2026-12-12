const commonDetails = [
  { label: 'Battery health', aliases: ['batteryhealth', 'batteryhealthpercentage'] },
  { label: 'Device age', aliases: ['age', 'deviceage', 'phoneage'] },
  { label: 'Repair history', aliases: ['repairhistory', 'repairs'] },
  { label: 'Accessories', aliases: ['accessories', 'includedaccessories'] },
];

export function listingEvidenceRows(details = []) {
  const provided = details.filter((detail) => typeof detail.label === 'string' && detail.label.trim() && typeof detail.value === 'string' && detail.value.trim());
  const keys = new Set(provided.map((detail) => detail.label.toLowerCase().replace(/[^a-z0-9]/g, '')));
  return [...provided, ...commonDetails.filter((item) => !item.aliases.some((alias) => keys.has(alias))).map((item) => ({ label: item.label, value: '', missing: true }))];
}

// New stock always needs its own explicit check, even when copied from checked stock.
export function copyListingDetails(details = []) {
  return details.map((detail) => ({ label: detail.label || '', value: detail.value || '', evidence: 'admin-entered', checkMethod: '' }));
}
