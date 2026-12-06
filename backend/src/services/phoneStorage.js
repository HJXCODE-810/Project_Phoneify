const STORAGE_PATTERN = /^\s*(\d+)\s*(GB|TB)?\s*$/i;

function normalizeStorageLabel(value, defaultUnit = 'GB') {
  const match = String(value ?? '').match(STORAGE_PATTERN);
  if (!match) return null;

  let amount = Number(match[1]);
  let unit = (match[2] || defaultUnit).toUpperCase();
  if (!Number.isSafeInteger(amount) || amount <= 0 || !['GB', 'TB'].includes(unit)) return null;

  if (unit === 'GB' && amount % 1024 === 0) {
    amount /= 1024;
    unit = 'TB';
  }

  return `${amount} ${unit}`;
}

function getStorageKey(value) {
  const normalized = normalizeStorageLabel(value);
  return normalized
    ? normalized.toLowerCase().replace(/\s+/g, '')
    : String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseStorageLabel(value) {
  const normalized = normalizeStorageLabel(value);
  if (!normalized) return { amount: '', unit: 'GB' };
  const [, amount, unit] = normalized.match(/^(\d+)\s+(GB|TB)$/);
  return { amount, unit };
}

module.exports = { getStorageKey, normalizeStorageLabel, parseStorageLabel };
