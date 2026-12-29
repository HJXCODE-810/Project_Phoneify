import api from './client';

export async function getExecutiveTasks() {
  const { data } = await api.get('/api/executive/tasks');
  return data;
}

export async function updateTaskStatus(payload) {
  const { data } = await api.post('/api/executive/update-task-status', payload);
  return data;
}

export async function reportUnavailableToday(taskId, reason) {
  const { data } = await api.post(`/api/executive/tasks/${taskId}/unavailable-today`, { reason });
  return data;
}

export async function schedulePurchaseDelivery(taskId, dateKey, tentativeTime) {
  const { data } = await api.post(`/api/executive/tasks/${encodeURIComponent(taskId)}/delivery-schedule`, { dateKey, tentativeTime });
  return data;
}

export async function getVerificationOrders() {
  const { data } = await api.get('/api/executive/verification-orders');
  return data;
}

export async function submitVerification(payload) {
  const { data } = await api.post('/api/executive/submit-verification', payload);
  return data;
}
