import api from './client';

export async function startAriaSession() {
  return (await api.post('/api/aria/session', {})).data;
}

export async function queryAria(action, orderId) {
  return (await api.post('/api/aria/query', { action, ...(orderId ? { orderId } : {}) })).data;
}
