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

async function download(raw) {
  const u = await safeUrl(raw);
  if (!u) return null;
  try {
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { accept: 'image/*', 'user-agent': 'DexEyes-logo/1.0' } });
    let res = r;
    // Follow at most two redirects, re-checking every hop.
    for (let i = 0; i < 2 && res.status >= 300 && res.status < 400 && res.headers.get('location'); i++) {
      const next = await safeUrl(new URL(res.headers.get('location'), u).href);
      if (!next) return null;
      res = await fetch(next, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { accept: 'image/*', 'user-agent': 'DexEyes-logo/1.0' } });
    }
    if (!res.ok) return null;
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES * 3) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const mime = sniff(buf);
    if (!mime || buf.length > MAX_BYTES * 3) return null;
    return { buf, mime };
  } catch { return null; }
}

export const keyOf = (urls) => 'c:' + createHash('sha1').update(urls.join('\n')).digest('hex');

// Returns { mime, buf } for the first working address, from our own store when we already have it.
export async function vaultFetch(urls) {
  urls = [...new Set(urls)].slice(0, 6);
  if (!urls.length) return null;
  const key = keyOf(urls);
  const hit = (await query(`SELECT mime, data FROM images WHERE owner = $1 AND created_at > now() - interval '${FRESH_DAYS} days' ORDER BY created_at DESC LIMIT 1`, [key]).catch(() => []))[0];
  if (hit) return { mime: hit.mime, buf: Buffer.from(hit.data, 'base64'), cached: true };
  for (const u of urls) {
    const got = await download(u);
    if (!got) continue;
    // Keep the original when it is small enough; oversized logos are still served this once, just not stored.
    if (got.buf.length <= MAX_BYTES) {
      await query('DELETE FROM images WHERE owner = $1', [key]).catch(() => {});
      await query('INSERT INTO images (mime, data, bytes, owner) VALUES ($1, $2, $3, $4)', [got.mime, got.buf.toString('base64'), got.buf.length, key]).catch(() => {});
    }
    return { ...got, cached: false };
  }
  return null;
}
