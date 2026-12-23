const MAX_SELL_MODEL_LENGTH = 120;

function normalizeSellModel(value) {
  if (typeof value !== 'string' || value.length > MAX_SELL_MODEL_LENGTH) return null;

  let normalized = '';
  let pendingSpace = false;
  for (const character of value) {
    if (character.trim() === '') {
      if (normalized) pendingSpace = true;
      continue;
    }
    if (pendingSpace) normalized += ' ';
    normalized += character;
    pendingSpace = false;
  }

  return normalized || null;
}

function isAsciiAlphaNumeric(character) {
  if (character === undefined) return false;
  return (
    (character >= 'a' && character <= 'z') ||
    (character >= 'A' && character <= 'Z') ||
    (character >= '0' && character <= '9') ||
    character === '_'
  );
}

function slugifySellModel(value) {
  const normalized = normalizeSellModel(value);
  if (!normalized) return '';

  let slug = '';
  let pendingDash = false;
  for (const character of normalized.normalize('NFKD').toLowerCase()) {
    const codePoint = character.codePointAt(0);
    if (codePoint >= 0x0300 && codePoint <= 0x036f) continue;

    const isAsciiAlphaNumeric =
      (character >= 'a' && character <= 'z') ||
      (character >= '0' && character <= '9');
    if (isAsciiAlphaNumeric) {
      if (pendingDash && slug) slug += '-';
      slug += character;
      pendingDash = false;
    } else if (slug) {
      pendingDash = true;
    }
  }
  return slug;
}

function buildSellDisplayName(brand, value) {
  const cleanModel = normalizeSellModel(value) || '';
  if (!cleanModel || brand === 'Android') return cleanModel;

  const withoutApplePrefix = cleanModel.slice(0, 6).toLowerCase() === 'apple '
    ? cleanModel.slice(6)
    : cleanModel;
  const startsWithIphone = withoutApplePrefix.slice(0, 6).toLowerCase() === 'iphone';
  const followingCharacter = withoutApplePrefix[6];
  const formattedModel = startsWithIphone && !isAsciiAlphaNumeric(followingCharacter)
    ? `iPhone${withoutApplePrefix.slice(6)}`
    : withoutApplePrefix;

  return `Apple ${formattedModel}`;
}

function getLegacySellModelNames(device) {
  return [...new Set([device?.displayName, device?.model].map(normalizeSellModel).filter(Boolean))];
}

module.exports = {
  MAX_SELL_MODEL_LENGTH,
  buildSellDisplayName,
  getLegacySellModelNames,
  normalizeSellModel,
  slugifySellModel,
};
