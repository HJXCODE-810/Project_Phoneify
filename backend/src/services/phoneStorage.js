const MAX_STORAGE_LABEL_LENGTH = 32;

function isWhitespace(character) {
  return character !== undefined && character.trim() === '';
}

function isAsciiDigit(character) {
  return character !== undefined && character >= '0' && character <= '9';
}

function normalizeStorageLabel(value, defaultUnit = 'GB') {
  const input = String(value ?? '');
  if (!input || input.length > MAX_STORAGE_LABEL_LENGTH) return null;

  let index = 0;
  while (isWhitespace(input[index])) index += 1;

  const digitsStart = index;
  while (isAsciiDigit(input[index])) index += 1;
  if (digitsStart === index) return null;

  let amount = Number(input.slice(digitsStart, index));
  while (isWhitespace(input[index])) index += 1;

  const unitStart = index;
  while (
    input[index] !== undefined &&
    ((input[index] >= 'a' && input[index] <= 'z') || (input[index] >= 'A' && input[index] <= 'Z'))
  ) index += 1;
  const providedUnit = input.slice(unitStart, index).toUpperCase();
  while (isWhitespace(input[index])) index += 1;
  if (index !== input.length) return null;

  let unit = providedUnit || String(defaultUnit).toUpperCase();
  if (!Number.isSafeInteger(amount) || amount <= 0 || !['GB', 'TB'].includes(unit)) return null;

  if (unit === 'GB' && amount % 1024 === 0) {
    amount /= 1024;
    unit = 'TB';
  }

  return `${amount} ${unit}`;
}

function getStorageKey(value) {
  const normalized = normalizeStorageLabel(value);
  if (normalized) return normalized.toLowerCase().replace(' ', '');

  let key = '';
  for (const character of String(value || '').slice(0, MAX_STORAGE_LABEL_LENGTH).toLowerCase()) {
    if ((character >= 'a' && character <= 'z') || (character >= '0' && character <= '9')) key += character;
  }
  return key;
}

function parseStorageLabel(value) {
  const normalized = normalizeStorageLabel(value);
  if (!normalized) return { amount: '', unit: 'GB' };
  const separator = normalized.indexOf(' ');
  return { amount: normalized.slice(0, separator), unit: normalized.slice(separator + 1) };
}

module.exports = { getStorageKey, normalizeStorageLabel, parseStorageLabel };
