import crypto from 'node:crypto';
import { ApiError } from './http.js';
import { one, query } from './db.js';
import { PLAN_TIERS } from './config.js';

const COOKIE = 'dex_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) {
    if (process.env.VERCEL_ENV === 'production') throw new ApiError(503, 'Server is not configured (SESSION_SECRET)');
    return 'dev-only-secret-change-me';
  }
  return s;
}

const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(pw, stored) {
  const [alg, s, h] = String(stored).split('$');
  if (alg !== 'scrypt' || !s || !h) return false;
  const hash = crypto.scryptSync(pw, Buffer.from(s, 'base64url'), 64, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(h, 'base64url');
  return want.length === hash.length && crypto.timingSafeEqual(want, hash);
}

export function makeSession(userId) {
  const payload = b64(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + MAX_AGE }));
  return `${payload}.${sign(payload)}`;
}

export function readSession(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!raw) return null;
  const val = decodeURIComponent(raw.slice(COOKIE.length + 1));
  const [payload, sig] = val.split('.');
  if (!payload || !sig) return null;
  const good = sign(payload);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
}

export function setSessionCookie(res, userId) {
  const secure = process.env.VERCEL_ENV ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(makeSession(userId))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`);
}
export function clearSessionCookie(res) {
  const secure = process.env.VERCEL_ENV ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

export const adminEmails = () => (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
export const isAdminEmail = (email) => adminEmails().includes(String(email || '').toLowerCase());

// The Pro tier a member is on right now (admins get the top tier). Members who paid before tiers existed count as Pro Plus.
export function tierOf(u) {
  if (!u) return null;
  if (adminEmails().includes(String(u.email || '').toLowerCase())) return 'pro_12m';
  if (u.pro_until && new Date(u.pro_until) > new Date()) return PLAN_TIERS[u.pro_plan] ? u.pro_plan : 'pro_3m';
  return null;
}
export const publicUser = (u) => u && ({
  plan: tierOf(u), tier: tierOf(u) ? PLAN_TIERS[tierOf(u)].name : null, limits: tierOf(u) ? PLAN_TIERS[tierOf(u)] : null,
  id: u.id, email: u.email, name: u.name, proUntil: u.pro_until,
  isPro: Boolean(adminEmails().includes(String(u.email || '').toLowerCase()) || (u.pro_until && new Date(u.pro_until) > new Date())), createdAt: u.created_at,
});

export async function currentUser(req) {
  const s = readSession(req);
  if (!s) return null;
  const u = await one('SELECT * FROM users WHERE id = $1', [s.uid]);
  if (!u || u.banned) return null;
  return u;
}

export async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) throw new ApiError(401, 'Please sign in', 'auth_required');
  return u;
}

export const isPro = (u) => Boolean(u && (adminEmails().includes(String(u.email || '').toLowerCase()) || (u.pro_until && new Date(u.pro_until) > new Date())));

// Fixed-window rate limiter backed by the database.
export async function rateLimit(key, max, windowSec) {
  const bucket = Math.floor(Date.now() / 1000 / windowSec);
  const row = await one(
    `INSERT INTO rate_limits (key, bucket, count) VALUES ($1, $2, 1)
     ON CONFLICT (key, bucket) DO UPDATE SET count = rate_limits.count + 1 RETURNING count`,
    [key, bucket],
  );
  if (row.count > max) throw new ApiError(429, 'Too many requests. Please try again shortly.', 'rate_limited');
  return row.count;
}

// ---- Google sign-in ----
export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();

// Verifies a Google ID token with Google, checks it was issued for this site and that the email is verified.
export async function verifyGoogleCredential(credential, fetchImpl = fetch) {
  const cid = googleClientId();
  if (!cid) throw new ApiError(503, 'Google sign-in is not set up yet');
  const tok = String(credential || '');
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(tok) || tok.length > 4096) throw new ApiError(400, 'Google sign-in failed. Try again.');
  const r = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tok)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) throw new ApiError(401, 'Google sign-in failed. Try again.');
  const p = await r.json().catch(() => ({}));
  const okIss = p.iss === 'accounts.google.com' || p.iss === 'https://accounts.google.com';
  if (p.aud !== cid || !okIss || Number(p.exp) * 1000 < Date.now() || String(p.email_verified) !== 'true' || !p.email) throw new ApiError(401, 'Google sign-in failed. Try again.');
  return { email: String(p.email).toLowerCase(), name: String(p.name || p.given_name || p.email.split('@')[0]).slice(0, 60) };
}

// Finds the account for a verified Google email, or creates one. Google already proved the email, so no password is needed.
export async function googleSignIn(credential, fetchImpl) {
  const g = await verifyGoogleCredential(credential, fetchImpl);
  let u = await one('SELECT * FROM users WHERE lower(email) = $1', [g.email]);
  if (u?.banned) throw new ApiError(403, 'This account has been suspended. Contact support.');
  if (!u) u = await one('INSERT INTO users (email, name, pass_hash) VALUES ($1,$2,$3) RETURNING *', [g.email, g.name.length >= 2 ? g.name : 'Dex Eyes user', hashPassword(crypto.randomBytes(24).toString('hex') + 'a1')]);
  else await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  return u;
}
