import api, { setToken, setUser } from './client';

export async function sendOtp(payload) {
  const { data } = await api.post('/api/auth/send-otp', payload);
  return data;
}

export async function verifyOtp(payload) {
  const { data } = await api.post('/api/auth/verify-otp', payload);
  if (!data?.token || !data?.user) throw new Error('Incomplete login response');
  setToken(data.token);
  setUser(data.user);
  return data;
}

export async function signup(payload) {
  const { data } = await api.post('/api/auth/signup', payload);
  return data;
}
