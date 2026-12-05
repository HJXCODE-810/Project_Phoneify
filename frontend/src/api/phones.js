import api from './client';

export async function listPhones() {
  const { data } = await api.get('/api/phones');
  return data;
}

export async function getAvailablePhones() {
  const { data } = await api.get('/api/phones');
  return data;
}
