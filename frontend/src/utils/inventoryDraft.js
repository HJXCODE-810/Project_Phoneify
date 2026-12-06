import { parseStorageLabel } from './phoneStorage.js';

export function createInventoryDraft(phone) {
  const { amount, unit } = parseStorageLabel(phone.storage);
  return {
    model: phone.model || '',
    storageAmount: amount,
    storageUnit: unit,
    condition: phone.condition || '',
    price: String(phone.price ?? ''),
    details: (phone.details || []).map((detail) => ({ label: detail.label || '', value: detail.value || '' })),
  };
}
