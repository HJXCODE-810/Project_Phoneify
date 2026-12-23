export const RATE_LIMIT_MESSAGE = 'Request limit reached. Please wait before trying again.';
export const isRateLimitError = error => error?.response?.status === 429;

export function retryAfterMs(response, now = Date.now()) {
  const header = response?.headers?.['retry-after'];
  const seconds = typeof header === 'string' && header.trim() !== '' ? Number(header) : NaN;
  const date = typeof header === 'string' ? Date.parse(header) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1000, seconds * 1000);
  if (Number.isFinite(date)) return Math.max(1000, date - now);
  const bodySeconds = response?.data?.retryAfterSeconds;
  return Number.isFinite(bodySeconds) && bodySeconds >= 0 ? Math.max(1000, bodySeconds * 1000) : 30_000;
}

export function requestScope(config) {
  const url = config?.url || '/';
  let path;
  try {
    // Axios supplies the actual Render/local baseURL. Path-only input without a
    // base (e.g. a synthetic test) needs no invented host or network request.
    path = config?.baseURL || !url.startsWith('/')
      ? new URL(url, config?.baseURL).pathname
      : url.split('?')[0].split('#')[0];
  } catch {
    return null;
  }
  const group = path.split('/')[2];
  if (!path.startsWith('/api/')) return null;
  if (group === 'phones' || (group === 'sell' && ['get', 'head'].includes(config?.method?.toLowerCase()))) return 'public';
  if (group === 'orders' || group === 'sell') return 'customer';
  return group;
}

export function createRateLimitTracker() {
  const deadlines = new Map();
  return {
    record(error, now = Date.now()) {
      const scope = requestScope(error.config);
      if (!scope || !isRateLimitError(error)) return;
      // ARIA business/voice quota errors are not transport throttling.
      if (scope === 'aria' && error.response.data?.code !== 'API_RATE_LIMIT' && !error.response.headers?.['retry-after']) return;
      const key = error.response.data?.scope === 'ip' ? 'ip' : scope;
      const until = Math.max(deadlines.get(key) || 0, now + retryAfterMs(error.response, now));
      deadlines.set(key, until);
      error.rateLimitUntil = until;
      if (scope === 'auth' && typeof error.response.data === 'string') {
        error.response.data = { message: error.response.data };
      } else if (scope !== 'auth') {
        error.message = RATE_LIMIT_MESSAGE;
        error.response.data = { ...((typeof error.response.data === 'object' && error.response.data) || {}), message: RATE_LIMIT_MESSAGE };
      }
    },
    blocked(config, now = Date.now()) {
      const scope = requestScope(config);
      if (!scope) return null;
      const until = Math.max(deadlines.get(scope) || 0, !['auth', 'aria'].includes(scope) ? deadlines.get('ip') || 0 : 0);
      if (until <= now) return null;
      const error = new Error(RATE_LIMIT_MESSAGE);
      error.config = config;
      error.response = { status: 429, data: { message: RATE_LIMIT_MESSAGE }, headers: {} };
      error.rateLimitUntil = until;
      return error;
    },
  };
}

// React Query must not immediately retry a throttled request or replay a mutation.
export const retryQuery = (failureCount, error) => !isRateLimitError(error) && failureCount < 1;
export const refetchAfterCooldown = query => !query.state.error?.rateLimitUntil || query.state.error.rateLimitUntil <= Date.now();
export const pollingInterval = (normal, query) => {
  const until = query.state.error?.rateLimitUntil;
  return until ? Math.max(1000, until - Date.now() + 250) : normal;
};
