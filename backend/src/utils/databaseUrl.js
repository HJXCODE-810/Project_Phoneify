function isSupabaseSessionPooler(value) {
  if (typeof value !== 'string' || value.length > 4096) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return ['postgres:', 'postgresql:'].includes(url.protocol) && url.port === '5432'
      && (host === 'pooler.supabase.com' || host.endsWith('.pooler.supabase.com'));
  } catch {
    return false;
  }
}

module.exports = { isSupabaseSessionPooler };
