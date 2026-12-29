// Bounded, process-local aggregate observability. Never log request paths,
// identifiers, addresses, headers, payloads, or conversation content.
const GROUPS = new Set(['auth', 'public', 'customer', 'executive', 'admin', 'cron', 'aria', 'support', 'other']);
const POLICIES = new Set(['auth', 'public', 'customer', 'executive', 'admin', 'ip', 'write', 'auth-signup', 'auth-send', 'auth-verify', 'auth-fail', 'aria-quota', 'support-stream', 'other']);

function requestGroup(path, method) {
  const [, prefix, group, endpoint] = path.toLowerCase().split('/');
  if (prefix !== 'api' || method === 'OPTIONS') return null;
  if (group === 'phones' || (group === 'sell' && ['GET', 'HEAD'].includes(method))) return 'public';
  if (group === 'orders' || group === 'sell') return 'customer';
  if (group === 'admin' && ['trigger-daily-summary', 'job-status', 'daily-summary-payloads', 'daily-summary-mark-sent'].includes(endpoint)) return 'cron';
  return GROUPS.has(group) ? group : 'other';
}

function createRateLimitMonitor({ now = Date.now, emit = event => console.log(JSON.stringify(event)) } = {}) {
  let windowStart = now();
  let totals = new Map();
  let rejectedByPolicy = new Map();

  function record(group, status, policy) {
    if (!GROUPS.has(group)) return;
    const count = totals.get(group) || { requests: 0, rejected429: 0 };
    count.requests++;
    if (status === 429) {
      count.rejected429++;
      const key = POLICIES.has(policy) ? policy : group === 'auth' ? 'auth' : group === 'aria' ? 'aria-quota' : 'other';
      rejectedByPolicy.set(key, (rejectedByPolicy.get(key) || 0) + 1);
    }
    totals.set(group, count);
  }

  function flush() {
    const end = now();
    if (totals.size) {
      const requests = [...totals.values()].reduce((sum, count) => sum + count.requests, 0);
      const rejected429 = [...totals.values()].reduce((sum, count) => sum + count.rejected429, 0);
      emit({
        event: 'rate_limit_summary', level: rejected429 ? 'warning' : 'info',
        windowStart: new Date(windowStart).toISOString(), windowEnd: new Date(end).toISOString(),
        requests, rejected429, rejectionRatePercent: Number((100 * rejected429 / requests).toFixed(2)),
        groups: Object.fromEntries(totals), rejectedByPolicy: Object.fromEntries(rejectedByPolicy),
      });
    }
    totals = new Map();
    rejectedByPolicy = new Map();
    windowStart = end;
  }

  function middleware(req, res, next) {
    const group = requestGroup(req.path, req.method);
    if (group) res.once('finish', () => record(group, res.statusCode, res.locals.rateLimitScope));
    next();
  }

  return { middleware, record, flush };
}

module.exports = { createRateLimitMonitor, requestGroup };
