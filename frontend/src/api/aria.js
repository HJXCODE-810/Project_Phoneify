import api from './client';

export async function startAriaSession(signal) {
  return (await api.post('/api/aria/session', {}, { signal, timeout: 100000 })).data;
}

export async function queryAria(action, orderId) {
  return (await api.post('/api/aria/query', { action, ...(orderId ? { orderId } : {}) })).data;
}
