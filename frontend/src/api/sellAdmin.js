import client from './client';

// Get all sell devices for admin management
export async function getAllSellDevices() {
  const response = await client.get('/api/admin/sell/devices');
  return response.data;
}

// Add new sell device
export async function addSellDevice(deviceData) {
  const response = await client.post('/api/admin/sell/devices', deviceData);
  return response.data;
}

// Update sell device
export async function updateSellDevice(deviceId, deviceData) {
  const response = await client.patch(`/api/admin/sell/devices/${deviceId}`, deviceData);
  return response.data;
}

// Delete sell device
export async function deleteSellDevice(deviceId) {
  const response = await client.delete(`/api/admin/sell/devices/${deviceId}`);
  return response.data;
}

// Add variant to device
export async function addSellVariant(deviceId, variantData) {
  const response = await client.post(`/api/admin/sell/devices/${deviceId}/variants`, variantData);
  return response.data;
}

// Update variant
export async function updateSellVariant(deviceId, variantId, variantData) {
  const response = await client.patch(`/api/admin/sell/devices/${deviceId}/variants/${variantId}`, variantData);
  return response.data;
}

// Delete variant
export async function deleteSellVariant(deviceId, variantId) {
  const response = await client.delete(`/api/admin/sell/devices/${deviceId}/variants/${variantId}`);
  return response.data;
}

// Upload device image
export async function uploadDeviceImage(deviceId, formData) {
  const url = `/api/admin/sell/devices/${deviceId}/upload-image`;

  const response = await client.post(url, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
}

// Sync sold counts from orders
export async function syncSoldCounts() {
  const response = await client.post('/api/admin/sell/sync-sold-counts');
  return response.data;
}
