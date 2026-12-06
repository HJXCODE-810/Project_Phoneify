export function formatStorageLabel(amountValue, unitValue = 'GB') {
  const amount = Number(amountValue);
  let unit = String(unitValue || 'GB').toUpperCase();
  if (!Number.isSafeInteger(amount) || amount <= 0 || !['GB', 'TB'].includes(unit)) return '';
  if (unit === 'GB' && amount % 1024 === 0) {
    unit = 'TB';
    return `${amount / 1024} ${unit}`;
  }
  return `${amount} ${unit}`;
}

export function parseStorageLabel(value) {
  const match = String(value || '').match(/^\s*(\d+)\s*(GB|TB)?\s*$/i);
  if (!match) return { amount: '', unit: 'GB' };
  const canonical = formatStorageLabel(match[1], match[2] || 'GB');
  const parsed = canonical.match(/^(\d+)\s+(GB|TB)$/);
  return parsed ? { amount: parsed[1], unit: parsed[2] } : { amount: '', unit: 'GB' };
}
