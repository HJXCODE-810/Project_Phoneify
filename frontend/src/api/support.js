import api, { getToken, logout } from './client';
import { isTrustedApiPath } from '../utils/apiBase';

export async function openSupportConversation(orderId, category) {
  return (await api.post('/api/support/conversations', { orderId, category })).data.conversation;
}

export async function listSupportConversations(params = {}) {
  return (await api.get('/api/support/conversations', { params })).data;
}

export async function getSupportConversation(id) {
  return (await api.get(`/api/support/conversations/${encodeURIComponent(id)}`)).data.conversation;
}

export async function getSupportMessages(id, params = {}) {
  return (await api.get(`/api/support/conversations/${encodeURIComponent(id)}/messages`, { params })).data;
}

export async function sendSupportMessage(id, text, clientMessageId) {
  return (await api.post(`/api/support/conversations/${encodeURIComponent(id)}/messages`, { text, clientMessageId })).data;
}

export async function closeSupportConversation(id, resolutionSummary) {
  return (await api.post(`/api/support/conversations/${encodeURIComponent(id)}/close`, { resolutionSummary })).data.conversation;
}

const pause = (ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve();
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
  const stop = () => { clearTimeout(timer); resolve(); };
  signal.addEventListener('abort', stop, { once: true });
});

// Fetch streaming allows a normal Authorization header; native EventSource does not.
export async function listenSupportEvents(path, onChange, signal) {
  const baseUrl = api.defaults.baseURL;
  if (!isTrustedApiPath(path, baseUrl)) return;
  let retryMs = 3000;
  while (!signal.aborted) {
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${getToken()}`, Accept: 'text/event-stream' },
        cache: 'no-store', signal,
      });
      if (response.status === 401) {
        logout();
        window.location.replace('/login');
        return;
      }
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'));
        if (Number.isFinite(seconds) && seconds > 0) retryMs = Math.min(seconds * 1000, 60_000);
        throw new Error('Support connection limit reached');
      }
      if (!response.ok || !response.body) throw new Error('Support updates unavailable');
      retryMs = 3000;
      onChange(); // Catch updates between the previous connection and this one.
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > 16_384) throw new Error('Support update too large');
        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) !== -1) {
          const event = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (event.startsWith('event: change')) onChange();
        }
      }
    } catch (error) {
      if (signal.aborted) break;
    }
    await pause(retryMs, signal);
    retryMs = Math.min(retryMs * 2, 30_000);
  }
}
