// Vercel builds use the explicitly configured Render origin. The local override
// and localhost default are available only to the Vite development server.
export function resolveApiBase(env, pageUrl) {
  const legacy = (env.VITE_API_BASE || '').trim();
  const configured = (env.VITE_API_URL || '').trim();
  const local = (env.VITE_API_LOCAL_URL || '').trim();
  const candidate = env.DEV ? local || legacy || configured || 'http://localhost:4000' : legacy || configured;
  if (!candidate) return null;
  try {
    const api = new URL(candidate);
    if (!['http:', 'https:'].includes(api.protocol) || api.username || api.password || api.search || api.hash || api.pathname !== '/') return null;
    const page = pageUrl ? new URL(pageUrl) : null;
    // An HTTPS deployment must not accidentally send auth or order calls to a local backend.
    if (!env.DEV && page?.protocol === 'https:' && (api.protocol !== 'https:' || api.hostname === 'localhost' || api.hostname.startsWith('127.') || api.hostname === '[::1]')) return null;
    return api.origin;
  } catch {
    return null;
  }
}

// Axios accepts absolute URLs by default. Only permit our own rooted API paths
// before attaching a bearer token.
export function isTrustedApiPath(path, baseUrl) {
  if (typeof path !== 'string' || path.length > 4096 || !baseUrl ||
      !(path.startsWith('/api/') || path === '/health')) return false;
  for (const character of path) {
    if (character === '\\' || character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127) return false;
  }
  try {
    const target = new URL(path, baseUrl);
    return target.origin === baseUrl && (target.pathname.startsWith('/api/') || target.pathname === '/health');
  } catch {
    return false;
  }
}
