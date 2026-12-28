// Checks the links and pictures people give for a token.
import { ApiError } from './http.js';
import { originalOf } from './logos.js';

// Accepts a full link, a link without https://, or just @name.
const SOCIAL = {
  telegram: { base: 'https://t.me/', hosts: ['t.me', 'telegram.me'], name: 'Telegram', eg: 'https://t.me/yourgroup or @name' },
  twitter: { base: 'https://x.com/', hosts: ['x.com', 'twitter.com'], name: 'X', eg: 'https://x.com/yourname or @name' },
  discord: { hosts: ['discord.gg', 'discord.com'], name: 'Discord', eg: 'https://discord.gg/yourinvite' },
};
const parse = (v) => { try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v); } catch { return null; } };

export function socialUrl(kind, value) {
  const v = String(value || '').trim(), s = SOCIAL[kind];
  if (!v) return null;
  if (s.base && /^@?\w{2,40}$/.test(v)) return s.base + v.replace('@', '');
  const u = parse(v);
  if (u && ['http:', 'https:'].includes(u.protocol) && s.hosts.includes(u.hostname.replace(/^(www|mobile)\./, '')) && u.pathname.length > 1) return ('https://' + u.host + u.pathname + u.search).slice(0, 200);
  throw new ApiError(400, `Check the ${s.name} link. It should look like ${s.eg}`);
}

export function siteUrl(value) {
  const v = String(value || '').trim();
  if (!v) return null;
  const u = parse(v);
  if (!u || !['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.') || u.username || u.toString().length > 200) throw new ApiError(400, 'Check the website link. It should look like https://yourproject.com');
  return u.toString();
}

const UPLOAD = /^\/api\/logo\/[0-9a-f-]{36}$/i;
export function imageUrl(value, { uploadOnly = false } = {}) {
  const v = String(value || '').trim();
  if (!v) return null;
  if (UPLOAD.test(v)) return v; // uploaded through Dex Eyes
  if (!uploadOnly) {
    if (/^\/assets\/[\w./-]+$/.test(v)) return v;
    const o = originalOf(v);
    if (o && o.startsWith('https://') && o.length <= 300) return o;
  }
  throw new ApiError(400, 'Upload the picture again');
}
