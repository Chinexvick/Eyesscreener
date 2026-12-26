// Logo vault: every remote logo is fetched once by us, checked, and stored in our own database.
// After that it is served from our domain, so a dead CDN, a deleted link or a slow host can no longer break it.
import dns from 'node:dns/promises';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { query } from './db.js';

const MAX_BYTES = 400_000;
const FRESH_DAYS = 30;

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:');
  }
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
}

// Only public https hosts; never an IP literal, a port, credentials or a private address.
export async function safeUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || net.isIP(u.hostname)) return null;
  if (!u.hostname.includes('.') || /\.(local|internal|localhost)$/i.test(u.hostname)) return null;
  try {
    const addrs = await dns.lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return null;
  } catch { return null; }
  return u;
}

// Identify the image by its first bytes, never by what the server claims.
export function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('latin1', 0, 3) === 'GIF') return 'image/gif';
  return null;
}

const HEADERS = { accept: 'image/png,image/webp,image/jpeg,image/gif;q=0.9,*/*;q=0.5', 'user-agent': 'DexEyes-logo/1.0' };

// Returns { buf, mime }, or { retry: true } when the site was slow or busy rather than missing the image.
async function attempt(raw) {
  let u = await safeUrl(raw);
  if (!u) return {};
  try {
    let res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: HEADERS });
    // Follow at most two redirects, re-checking every hop.
    for (let i = 0; i < 2 && res.status >= 300 && res.status < 400 && res.headers.get('location'); i++) {
      u = await safeUrl(new URL(res.headers.get('location'), u).href);
      if (!u) return {};
      res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: HEADERS });
    }
    if (res.status === 429 || res.status >= 500) return { retry: true };
    if (!res.ok || Number(res.headers.get('content-length') || 0) > MAX_BYTES * 3) return {};
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = sniff(buf);
    return mime && buf.length <= MAX_BYTES * 3 ? { buf, mime } : {};
  } catch { return { retry: true }; }
}

export const keyOf = (urls) => 'c:' + createHash('sha1').update(urls.join('\n')).digest('hex');

// Returns { mime, buf } for the first working address. `key` names the logo in our own store; `sources` is a list, or a function
// that finds the list, and is only used when we do not have the logo yet or our copy is old.
// A stored logo is never dropped: if it is old and no source answers, the old copy is served.
export async function vaultFetch(sources, { key, beforeFetch } = {}) {
  const list = Array.isArray(sources) ? [...new Set(sources)].slice(0, 6) : null;
  if (list && !list.length) return null;
  key ||= keyOf(list);
  const hit = (await query(`SELECT mime, data, created_at > now() - interval '${FRESH_DAYS} days' AS fresh FROM images WHERE owner = $1 ORDER BY created_at DESC LIMIT 1`, [key]).catch(() => []))[0];
  const stored = hit && { mime: hit.mime, buf: Buffer.from(hit.data, 'base64'), cached: true };
  if (stored && hit.fresh) return stored;
  if (!stored && beforeFetch) await beforeFetch();
  const urls = list || [...new Set(await sources())].slice(0, 6);
  const busy = [];
  const save = async (got) => {
    // Oversized logos are still served, just not stored.
    if (got.buf.length <= MAX_BYTES) {
      await query('DELETE FROM images WHERE owner = $1', [key]).catch(() => {});
      await query('INSERT INTO images (mime, data, bytes, owner) VALUES ($1, $2, $3, $4)', [got.mime, got.buf.toString('base64'), got.buf.length, key]).catch(() => {});
    }
    return { ...got, cached: false };
  };
  for (const u of urls) {
    const got = await attempt(u);
    if (got.buf) return save(got);
    if (got.retry) busy.push(u);
  }
  if (stored) return stored;
  // One more go at the sites that were only slow or busy.
  for (const u of busy.slice(0, 2)) { const got = await attempt(u); if (got.buf) return save(got); }
  return busy.length ? { busy: true } : null;
}
