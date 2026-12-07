import api from './client';

export async function getAdminPhones() {
  const { data } = await api.get('/api/admin/phones');
  return data;
}

export async function addBuyPhone(formData) {
  const { data } = await api.post('/api/admin/phones', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function setBuyVariantPrice(payload) {
  const { data } = await api.patch('/api/admin/phones/variant-price', payload);
  return data;
}

export async function setBuyVariantListing(payload) {
  const { data } = await api.patch('/api/admin/phones/variant-listing', payload);
  return data;
}

export async function updateBuyPhone(phoneId, payload) {
  const { data } = await api.patch(`/api/admin/phones/${phoneId}`, payload);
  return data;
}

export async function uploadBuyPhoneImage(phoneId, formData) {
  const { data } = await api.post(`/api/admin/phones/${phoneId}/upload-image`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function deleteBuyPhone(phoneId) {
  const { data } = await api.delete(`/api/admin/phones/${phoneId}`);
  return data;
}
