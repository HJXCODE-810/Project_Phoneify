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
  const input = String(value || '');
  if (!input || input.length > 32) return { amount: '', unit: 'GB' };

  let index = 0;
  const isWhitespace = (character) => character !== undefined && character.trim() === '';
  while (isWhitespace(input[index])) index += 1;

  const digitsStart = index;
  while (input[index] >= '0' && input[index] <= '9') index += 1;
  if (digitsStart === index) return { amount: '', unit: 'GB' };

  const amount = input.slice(digitsStart, index);
  while (isWhitespace(input[index])) index += 1;
  const unitStart = index;
  while (
    (input[index] >= 'a' && input[index] <= 'z') ||
    (input[index] >= 'A' && input[index] <= 'Z')
  ) index += 1;
  const unit = input.slice(unitStart, index).toUpperCase() || 'GB';
  while (isWhitespace(input[index])) index += 1;
  if (index !== input.length || !['GB', 'TB'].includes(unit)) return { amount: '', unit: 'GB' };

  const canonical = formatStorageLabel(amount, unit);
  if (!canonical) return { amount: '', unit: 'GB' };
  const separator = canonical.indexOf(' ');
  return { amount: canonical.slice(0, separator), unit: canonical.slice(separator + 1) };
}
