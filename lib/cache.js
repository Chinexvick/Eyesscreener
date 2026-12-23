import { hasDatabase, query } from './db.js';

const mem = new Map();

// Memory first, then the database (shared between function instances), then the source.
// If the source fails, a stale value is served rather than an error.
export async function cached(key, ttlSec, loader) {
  const now = Date.now();
  const m = mem.get(key);
  if (m && m.exp > now) return m.value;

  let stale = m ? m.value : null;
  if (hasDatabase()) {
    try {
      const rows = await query('SELECT value, expires_at FROM api_cache WHERE key = $1', [key]);
      if (rows[0]) {
        const exp = new Date(rows[0].expires_at).getTime();
        stale = rows[0].value;
        if (exp > now) { mem.set(key, { value: stale, exp: Math.min(exp, now + ttlSec * 1000) }); return stale; }
      }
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
    if (stale != null) return stale;
    throw e;
  }
}

export function clearMemoryCache() { mem.clear(); }
