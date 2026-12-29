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

function requestPath(config) {
  const url = config?.url || '/';
  try {
    return config?.baseURL || !url.startsWith('/')
      ? new URL(url, config?.baseURL).pathname
      : url.split('?')[0].split('#')[0];
  } catch {
    return null;
  }
}

export function requestScope(config) {
  const path = requestPath(config);
  if (!path?.startsWith('/api/')) return null;
  const [, , group, endpoint] = path.toLowerCase().split('/');
  const method = (config?.method || 'get').toLowerCase();
  if (group === 'auth') {
    return { signup: 'auth-signup', 'send-otp': 'auth-send', 'verify-otp': 'auth-verify' }[endpoint] || 'auth';
  }
  if (group === 'phones' || (group === 'sell' && ['get', 'head'].includes(method))) return 'public';
  if (group === 'orders' || group === 'sell') return 'customer';
  return group;
}

export function isLimitedWrite(config) {
  const path = requestPath(config);
  if (!path?.startsWith('/api/') || !['post', 'put', 'patch', 'delete'].includes((config?.method || 'get').toLowerCase())) return false;
  const [, , group, endpoint] = path.toLowerCase().split('/');
  if (group === 'sell' && endpoint === 'quote') return false;
  if (group === 'aria') return endpoint === 'session';
  return ['orders', 'sell', 'admin', 'executive', 'support'].includes(group);
}

export function createRateLimitTracker() {
  const deadlines = new Map();
  return {
    clearSession() {
      for (const key of ['write', 'customer', 'admin', 'executive', 'support', 'aria']) deadlines.delete(key);
    },
    record(error, now = Date.now()) {
      const scope = requestScope(error.config);
      if (!scope || !isRateLimitError(error)) return;
      // ARIA business/voice quota errors are not transport throttling.
      if (scope === 'aria' && error.response.data?.code !== 'API_RATE_LIMIT' && !error.response.headers?.['retry-after']) return;
      const serverScope = error.response.data?.scope;
      if (serverScope === 'auth-fail') return;
      const key = ['ip', 'write'].includes(serverScope) ? serverScope : scope;
      const until = Math.max(deadlines.get(key) || 0, now + retryAfterMs(error.response, now));
      deadlines.set(key, until);
      error.rateLimitUntil = until;
      if (scope.startsWith('auth') && typeof error.response.data === 'string') {
        error.response.data = { message: error.response.data };
      } else if (!scope.startsWith('auth')) {
        error.message = RATE_LIMIT_MESSAGE;
        error.response.data = { ...((typeof error.response.data === 'object' && error.response.data) || {}), message: RATE_LIMIT_MESSAGE };
      }
    },
    blocked(config, now = Date.now()) {
      const scope = requestScope(config);
      if (!scope) return null;
      const until = Math.max(
        deadlines.get(scope) || 0,
        isLimitedWrite(config) ? deadlines.get('write') || 0 : 0,
        !scope.startsWith('auth') && scope !== 'aria' ? deadlines.get('ip') || 0 : 0,
      );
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
