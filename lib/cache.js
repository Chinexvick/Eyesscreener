import { hasDatabase, query } from './db.js';

const mem = new Map();

// Memory first, then the database (shared between function instances), then the source.
// If the source fails, a stale value is served rather than an error.
const inflight = new Map();
export function cached(key, ttlSec, loader) {
  const m = mem.get(key);
  if (m && m.exp > Date.now()) return Promise.resolve(m.value);
  // Visitors asking for the same thing at the same moment share one lookup.
  if (inflight.has(key)) return inflight.get(key);
  const p = load(key, ttlSec, loader, m).finally(() => { if (inflight.get(key) === p) inflight.delete(key); });
  inflight.set(key, p);
  return p;
}

async function load(key, ttlSec, loader, m) {
  const now = Date.now();
  if (hasDatabase()) {
    try {
      // An expired value stays in the database: sending it over only to replace it used up the monthly data allowance.
      const r = (await query('SELECT expires_at, value FROM api_cache WHERE key = $1 AND expires_at > now()', [key]))[0];
      if (r) { mem.set(key, { value: r.value, exp: Math.min(new Date(r.expires_at).getTime(), now + ttlSec * 1000) }); return r.value; }
    } catch { /* cache is best effort */ }
  }
  try {
    const value = await loader();
    mem.set(key, { value, exp: now + ttlSec * 1000 });
    if (hasDatabase()) {
      // Awaited: a serverless function can be frozen right after responding, dropping a floating write.
      await query(
        `INSERT INTO api_cache (key, value, expires_at) VALUES ($1, $2::jsonb, now() + ($3 || ' seconds')::interval)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
        [key, JSON.stringify(value), String(ttlSec)],
      ).catch((e) => { console.error('[cache] write failed:', e.message); });
    }
    return value;
  } catch (e) {
    if (m && m.value != null) return m.value;
    const old = hasDatabase() ? (await query('SELECT value FROM api_cache WHERE key = $1', [key]).catch(() => []))[0] : null;
    if (old && old.value != null) return old.value;
    throw e;
  }
}

export function clearMemoryCache() { mem.clear(); inflight.clear(); }
