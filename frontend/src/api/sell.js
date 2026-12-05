import api from './client';

export async function fetchSellCatalog() {
  const { data } = await api.get('/api/sell/catalog');
  return data;
}

export async function fetchSellQuestions() {
  const { data } = await api.get('/api/sell/questions');
  return data;
}

export async function fetchAvailableSlots() {
  const { data } = await api.get('/api/sell/available-slots');
  return data;
}

export async function requestSellQuote(payload) {
  const { data } = await api.post('/api/sell/quote', payload);
  return data;
}

export async function submitSellRequest(payload) {
  const { data } = await api.post('/api/sell/submit', payload);
  return data;
}

