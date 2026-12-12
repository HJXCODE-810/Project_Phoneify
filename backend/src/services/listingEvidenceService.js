function normalizeDetails(value) {
  if (value === undefined) return { details: undefined };
  let entries = value;
  if (typeof entries === 'string') {
    try { entries = JSON.parse(entries); }
    catch { return { error: 'Phone details must be valid JSON data' }; }
  }
  if (!Array.isArray(entries)) return { error: 'Phone details must be a list' };
  if (entries.length > 30) return { error: 'A phone can have at most 30 optional details' };
  const details = [];
  for (const entry of entries) {
    const label = String(entry?.label || '').trim();
    const detailValue = String(entry?.value || '').trim();
    if (!label && !detailValue) continue;
    if (!label || !detailValue) return { error: 'Each optional detail needs both a label and a value' };
    if (label.length > 60 || detailValue.length > 300) return { error: 'Optional detail labels are limited to 60 characters and values to 300 characters' };
    if (entry.evidence !== undefined && !['admin-entered', 'admin-checked'].includes(entry.evidence)) return { error: 'Invalid detail evidence label' };
    const detail = { label, value: detailValue };
    if (entry.evidence === 'admin-checked') {
      if (typeof entry.checkMethod !== 'string' || !entry.checkMethod.trim() || entry.checkMethod.trim().length > 160) {
        return { error: 'Checked details need a check method of 1–160 characters' };
      }
      detail.evidence = 'admin-checked';
      detail.checkMethod = entry.checkMethod.trim();
    }
    details.push(detail);
  }
  return { details };
}

function recordDetailChecks(details, adminId, now = new Date()) {
  return (details || []).map((detail) => detail.evidence === 'admin-checked'
    ? { ...detail, checkedAt: now, checkedBy: adminId } : detail);
}

function toBuyerDetails(details) {
  return (details || []).map((detail) => ({
    label: detail.label, value: detail.value,
    ...(detail.evidence === 'admin-checked' && detail.checkMethod && detail.checkedAt ? {
      evidence: 'admin-checked', checkMethod: detail.checkMethod, checkedAt: detail.checkedAt,
    } : {}),
  }));
}

module.exports = { normalizeDetails, recordDetailChecks, toBuyerDetails };
