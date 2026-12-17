const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function escapeText(value) {
  return value.replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#x27;').replaceAll('/', '&#x2F;');
}

function sanitizeRequest(value) {
  let remaining = 50000;
  function visit(item, depth) {
    if (--remaining < 0 || depth > 32) throw new RangeError('Request too complex');
    if (typeof item === 'string') return escapeText(item);
    if (Array.isArray(item)) return item.map((entry) => visit(entry, depth + 1));
    if (!item || typeof item !== 'object') return item;
    const entries = Object.entries(item).filter(([key]) =>
      key.length <= 256 && !BLOCKED_KEYS.has(key) && !key.startsWith('$') && !key.includes('.'));
    return Object.fromEntries(entries.map(([key, entry]) => [key, visit(entry, depth + 1)]));
  }
  return visit(value, 0);
}

module.exports = { sanitizeRequest };
