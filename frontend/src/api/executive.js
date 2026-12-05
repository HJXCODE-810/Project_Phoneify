import api from './client';

export async function getExecutiveTasks() {
  const { data } = await api.get('/api/executive/tasks');
  return data;
}

export async function updateTaskStatus(payload) {
  const { data } = await api.post('/api/executive/update-task-status', payload);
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

export async function updateCustomerResponse(payload) {
  const { data } = await api.post('/api/executive/customer-response', payload);
  return data;
}

// NEW: Submit afterVisitPrice (negotiated price after inspection)
export async function updateAfterVisitPrice(payload) {
  const { data } = await api.post('/api/executive/update-after-visit-price', payload);
  return data;
}
