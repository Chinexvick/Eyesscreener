// Admin functions. Everything here runs only for users whose email is in ADMIN_EMAILS.
import crypto from 'node:crypto';
import { ApiError, clientIp } from './http.js';
import { one, query } from './db.js';
import { hashPassword, verifyPassword, isAdminEmail, rateLimit } from './auth.js';
import { PLANS, CHAINS, OFFICIAL_TOKENS, isAddress, lc } from './config.js';
import { verifyOrder, finalize, publicOrder } from './payments.js';
import { tokenDetail } from './service.js';
import { originalOf } from './logos.js';
import { socialUrl } from './links.js';
import { getSettings, savePrices, saveWallet, cleanWallet, setGreen, markListingsSeen } from './settings.js';
import { cleanProfile, publishProfile } from './profiles.js';
import { announceListings } from './telegram.js';
export { socialUrl };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const validPassword = (p) => typeof p === 'string' && p.length >= 10 && p.length <= 128 && /[A-Za-z]/.test(p) && /\d/.test(p);
const num = (v) => (v == null ? 0 : Number(v));

export async function audit(req, admin, action, target, detail) {
  await query('INSERT INTO admin_audit (admin_email, action, target, detail, ip) VALUES ($1,$2,$3,$4,$5)', [admin.email, action, target ? String(target).slice(0, 120) : null, detail ? String(detail).slice(0, 500) : null, clientIp(req)]).catch((e) => console.error('[audit]', e.message));
}

// ---- Separate admin sessions: own table, own cookie, only sent to /api/admin, short lived ----
const COOKIE = 'dex_admin', MAX_AGE = 60 * 60 * 8;
const secret = () => (process.env.SESSION_SECRET || 'dev-only-secret-change-me') + ':admin-v1';
const sign = (d) => crypto.createHmac('sha256', secret()).update(d).digest('base64url');
function setAdminCookie(res, id) {
  const payload = Buffer.from(JSON.stringify({ aid: id, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
  const secure = process.env.VERCEL_ENV ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${payload}.${sign(payload)}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secure}`);
}
export function clearAdminCookie(res) {
  const secure = process.env.VERCEL_ENV ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}
export async function currentAdmin(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!raw) return null;
  const [payload, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!payload || !sig) return null;
  const good = sign(payload);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  let p; try { p = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!(p.exp > Date.now() / 1000)) return null;
  const a = await one('SELECT * FROM admin_accounts WHERE id = $1', [p.aid]);
  // Access ends the moment the email is removed from ADMIN_EMAILS.
  return a && isAdminEmail(a.email) ? a : null;
}
export async function requireAdmin(req) {
  const a = await currentAdmin(req);
  if (!a) throw new ApiError(401, 'Admin sign-in required', 'admin_auth');
  return a;
}
export const publicAdmin = (a) => a && ({ email: a.email, lastLoginAt: a.last_login_at });

// ---- One sign-in, three steps ----
// 1. email  -> the server says whether this is a first-time setup (ask for the setup key) or a normal sign-in.
//    Any email that is not an allow-listed admin is treated exactly like a returning admin, so the form
//    cannot be used to discover who the admins are. A wrong password then fails with one generic error.
// 2. key    -> checked in constant time; success returns a 10-minute ticket bound to that email.
// 3. password (twice) + ticket -> creates the account. After that the setup path is closed for good.
const setupKeyOk = (given) => {
  const key = process.env.ADMIN_SETUP_KEY || '';
  if (key.length < 16) return false;
  const a = Buffer.from(String(given || '')), b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const mkTicket = (email) => { const p = Buffer.from(JSON.stringify({ e: email, x: Math.floor(Date.now() / 1000) + 600 })).toString('base64url'); return `${p}.${sign('ticket:' + p)}`; };
function readTicket(t, email) {
  const [p, sig] = String(t || '').split('.');
  if (!p || !sig) return false;
  const good = sign('ticket:' + p);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); return d.e === email && d.x > Date.now() / 1000; } catch { return false; }
}
const BAD_SETUP = 'Setup details are not valid.';

export async function adminStart(req, body) {
  await rateLimit(`adminstart:${clientIp(req)}`, 30, 900);
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Enter a valid email address.');
  const first = isAdminEmail(email) && (process.env.ADMIN_SETUP_KEY || '').length >= 16
    && !(await one('SELECT id FROM admin_accounts WHERE lower(email) = $1', [email]));
  return { step: first ? 'key' : 'password' };
}

export async function adminVerifyKey(req, body) {
  await rateLimit(`adminkey:${clientIp(req)}`, 8, 3600);
  const email = String(body.email || '').trim().toLowerCase();
  const exists = await one('SELECT id FROM admin_accounts WHERE lower(email) = $1', [email]);
  if (!EMAIL_RE.test(email) || !isAdminEmail(email) || exists || !setupKeyOk(body.key)) throw new ApiError(403, BAD_SETUP);
  return { ticket: mkTicket(email) };
}

export async function adminSetup(req, res, body) {
  await rateLimit(`adminsetup:${clientIp(req)}`, 8, 3600);
  const email = String(body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || !isAdminEmail(email) || !readTicket(body.ticket, email)) throw new ApiError(403, BAD_SETUP);
  if (!validPassword(body.password)) throw new ApiError(400, 'Use at least 10 characters with a letter and a number.');
  if (body.password !== body.password2) throw new ApiError(400, 'The two passwords do not match.');
  const exists = await one('SELECT id FROM admin_accounts WHERE lower(email) = $1', [email]);
  if (exists) throw new ApiError(403, BAD_SETUP);
  const a = await one('INSERT INTO admin_accounts (email, pass_hash) VALUES ($1,$2) RETURNING *', [email, hashPassword(body.password)]);
  await audit(req, a, 'admin_setup', a.email, 'Admin account created');
  if (res) setAdminCookie(res, a.id);
  return a;
}

export async function adminLogin(req, res, body) {
  const email = String(body.email || '').trim().toLowerCase();
  await rateLimit(`adminlogin:${clientIp(req)}`, 12, 900);
  await rateLimit(`adminlogin-acct:${email}`, 8, 900);
  const a = await one('SELECT * FROM admin_accounts WHERE lower(email) = $1', [email]);
  const ok = a && isAdminEmail(a.email) && verifyPassword(String(body.password || ''), a.pass_hash);
  if (!ok) throw new ApiError(401, 'Incorrect email or password');
  await query('UPDATE admin_accounts SET last_login_at = now() WHERE id = $1', [a.id]);
  setAdminCookie(res, a.id);
  await audit(req, a, 'admin_login', a.email);
  return a;
}

export async function overview() {
  const stats = await one(`
    SELECT (SELECT count(*) FROM users)::int AS users,
           (SELECT count(*) FROM users WHERE created_at > now() - interval '7 days')::int AS new_users_7d,
           (SELECT count(*) FROM users WHERE pro_until > now())::int AS pro,
           (SELECT coalesce(sum(paid_usd),0) FROM orders WHERE status = 'paid')::float AS revenue,
           (SELECT coalesce(sum(paid_usd),0) FROM orders WHERE status = 'paid' AND verified_at > now() - interval '30 days')::float AS revenue_30d,
           (SELECT coalesce(sum(paid_usd),0) FROM orders WHERE status = 'paid' AND verified_at > now() - interval '1 day')::float AS revenue_24h,
           (SELECT count(*) FROM orders WHERE status = 'paid')::int AS paid_orders,
           (SELECT count(*) FROM orders WHERE status IN ('verifying'))::int AS verifying,
           (SELECT count(*) FROM orders WHERE status = 'awaiting_payment' AND expires_at > now())::int AS awaiting,
           (SELECT count(*) FROM orders WHERE status = 'failed')::int AS failed,
           (SELECT count(*) FROM payment_flags WHERE NOT resolved)::int AS open_flags,
           (SELECT count(*) FROM claims WHERE status = 'pending')::int AS pending_updates,
           (SELECT count(*) FROM listings WHERE official = false)::int AS listings,
           (SELECT count(*) FROM listings WHERE user_id IS NOT NULL AND created_at > $1::timestamptz)::int AS new_listings,
           (SELECT count(*) FROM users WHERE pro_until > now() AND pro_until < now() + interval '7 days')::int AS expiring`, [(await getSettings()).listingsSeenAt || '2000-01-01']);
  const series = await query(`
    SELECT to_char(d::date, 'YYYY-MM-DD') AS day,
           coalesce((SELECT sum(paid_usd) FROM orders WHERE status = 'paid' AND verified_at::date = d::date), 0)::float AS usd,
           coalesce((SELECT count(*) FROM orders WHERE status = 'paid' AND verified_at::date = d::date), 0)::int AS orders,
           coalesce((SELECT count(*) FROM users WHERE created_at::date = d::date), 0)::int AS signups
    FROM generate_series(now() - interval '13 days', now(), interval '1 day') AS d ORDER BY d`);
  const plans = await query(`SELECT coalesce(plan, kind) AS plan, count(*)::int AS n, coalesce(sum(paid_usd),0)::float AS usd FROM orders WHERE status = 'paid' GROUP BY 1 ORDER BY 3 DESC`);
  const currency = await query(`SELECT currency, count(*)::int AS n, coalesce(sum(paid_usd),0)::float AS usd FROM orders WHERE status = 'paid' GROUP BY 1`);
  return { stats, series, plans, currency, walletAlert: await walletWatch() };
}

// Payment-wallet watch: remembers the receiving wallet. If the configured wallet ever differs from the last one seen,
// the change is written to the audit log and shown as a red banner on the admin overview for 30 days.
export async function walletWatch() {
  const cur = lc((await getSettings({ fresh: true })).wallet);
  const last = await one(`SELECT target FROM admin_audit WHERE action IN ('wallet_seen','wallet_changed') ORDER BY created_at DESC LIMIT 1`);
  if (!last) await query(`INSERT INTO admin_audit (admin_email, action, target, detail) VALUES ('system','wallet_seen',$1,'First wallet recorded')`, [cur]);
  else if (last.target !== cur) await query(`INSERT INTO admin_audit (admin_email, action, target, detail) VALUES ('system','wallet_changed',$1,$2)`, [cur, `Payment wallet changed from ${last.target} to ${cur}`]);
  const ch = await one(`SELECT detail, created_at FROM admin_audit WHERE action = 'wallet_changed' AND created_at > now() - interval '30 days' ORDER BY created_at DESC LIMIT 1`);
  return ch ? { detail: ch.detail, at: ch.created_at } : null;
}

function orderFilter(q) {
  const where = [], args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace('?', '$' + args.length)); };
  if (q.status && q.status !== 'all') add('o.status = ?', q.status);
  if (q.kind && q.kind !== 'all') add('o.kind = ?', q.kind);
  if (q.wallet) add('lower(o.payer) = ?', lc(q.wallet));
  if (q.flagged === '1') where.push('EXISTS (SELECT 1 FROM payment_flags f WHERE f.order_id = o.id AND NOT f.resolved)');
  if (q.q) { args.push('%' + String(q.q).toLowerCase().trim() + '%'); const n = '$' + args.length; where.push(`(lower(u.email) LIKE ${n} OR lower(o.tx_hash) LIKE ${n} OR lower(o.payer) LIKE ${n} OR lower(o.meta->>'symbol') LIKE ${n} OR lower(o.meta->>'address') LIKE ${n} OR o.id::text LIKE ${n})`); }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

export async function listOrders(q) {
  const f = orderFilter(q);
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 40)), offset = Math.max(0, Number(q.offset) || 0);
  const rows = await query(
    `SELECT o.*, u.email, (SELECT count(*) FROM payment_flags f WHERE f.order_id = o.id AND NOT f.resolved)::int AS flags,
            (SELECT count(*) FROM orders x WHERE lower(x.payer) = lower(o.payer) AND x.status = 'paid')::int AS wallet_paid
     FROM orders o JOIN users u ON u.id = o.user_id ${f.sql} ORDER BY o.created_at DESC LIMIT ${limit} OFFSET ${offset}`, f.args);
  const total = await one(`SELECT count(*)::int AS n FROM orders o JOIN users u ON u.id = o.user_id ${f.sql}`, f.args);
  return { total: total.n, orders: rows.map((o) => ({ ...publicOrder(o), email: o.email, userId: o.user_id, flags: o.flags, walletPaid: o.wallet_paid, submittedAt: o.submitted_at, attempts: o.attempts })) };
}

export async function ordersCsv(q) {
  const f = orderFilter(q);
  const rows = await query(`SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id ${f.sql} ORDER BY o.created_at DESC LIMIT 5000`, f.args);
  const esc = (v) => { let t = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const head = ['created', 'verified', 'email', 'type', 'plan_or_token', 'usd', 'currency', 'expected_amount', 'paid_usd', 'status', 'payer_wallet', 'tx_hash', 'detail'];
  const lines = [head.join(',')];
  for (const o of rows) lines.push([o.created_at.toISOString?.() || o.created_at, o.verified_at?.toISOString?.() || o.verified_at || '', o.email, o.kind, o.plan || o.meta?.symbol || '', o.usd, o.currency, o.expected_amount, o.paid_usd ?? '', o.status, o.payer, o.tx_hash || '', o.detail || ''].map(esc).join(','));
  return lines.join('\n');
}

export async function orderDetail(id) {
  const o = await one('SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = $1', [id]);
  if (!o) throw new ApiError(404, 'Order not found');
  const flags = await query('SELECT * FROM payment_flags WHERE order_id = $1 OR other_order_id = $1 ORDER BY created_at DESC', [id]);
  const sameWallet = await query(`SELECT id, status, kind, plan, paid_usd, tx_hash, created_at FROM orders WHERE lower(payer) = $1 AND id <> $2 ORDER BY created_at DESC LIMIT 20`, [lc(o.payer), id]);
  return { order: { ...publicOrder(o), email: o.email }, flags, sameWallet };
}

export async function recheckOrder(id) {
  const o = await one('SELECT * FROM orders WHERE id = $1', [id]);
  if (!o) throw new ApiError(404, 'Order not found');
  if (!o.tx_hash) throw new ApiError(400, 'This order has no transaction hash yet');
  if (o.status === 'paid') return publicOrder(o);
  await query(`UPDATE orders SET status = 'verifying', attempts = 0 WHERE id = $1 AND status IN ('failed','verifying')`, [id]);
  return publicOrder(await verifyOrder({ ...o, status: 'verifying' }, { waitMs: 8000 }));
}

// Manual decisions. Used when a payment is real but the automatic check cannot see it (for example an odd token).
export async function approveOrder(req, admin, id, note) {
  if (!note || String(note).trim().length < 4) throw new ApiError(400, 'Write a short reason for the manual approval.');
  const o = await one('SELECT * FROM orders WHERE id = $1', [id]);
  if (!o) throw new ApiError(404, 'Order not found');
  if (o.status === 'paid') throw new ApiError(409, 'This order is already paid.');
  const ok = await finalize(o, { paidAmount: null, paidUsd: Number(o.usd), confirmations: 0, detail: `Approved manually by admin: ${String(note).slice(0, 160)}` }, ['verifying', 'awaiting_payment', 'failed', 'expired']);
  if (!ok) throw new ApiError(409, 'The order could not be approved in its current state.');
  await audit(req, admin, 'order_approve', id, note);
  return publicOrder(await one('SELECT * FROM orders WHERE id = $1', [id]));
}

export async function rejectOrder(req, admin, id, note) {
  const o = await one('SELECT * FROM orders WHERE id = $1', [id]);
  if (!o) throw new ApiError(404, 'Order not found');
  if (o.status === 'paid') throw new ApiError(409, 'A paid order cannot be rejected here. Revoke the member\'s Pro instead.');
  await query(`UPDATE orders SET status = 'failed', detail = $2 WHERE id = $1`, [id, `Rejected by admin${note ? ': ' + String(note).slice(0, 160) : ''}`]);
  await audit(req, admin, 'order_reject', id, note);
  return publicOrder(await one('SELECT * FROM orders WHERE id = $1', [id]));
}

export async function listFlags(q) {
  const open = q.resolved === '1' ? 'true' : 'false';
  const rows = await query(`
    SELECT f.*, u.email, o.status AS order_status, o.plan, o.usd, ou.email AS other_email, oo.tx_hash AS other_tx
    FROM payment_flags f LEFT JOIN users u ON u.id = f.user_id LEFT JOIN orders o ON o.id = f.order_id
    LEFT JOIN orders oo ON oo.id = f.other_order_id LEFT JOIN users ou ON ou.id = oo.user_id
    WHERE f.resolved = ${open} ORDER BY f.created_at DESC LIMIT 200`);
  return rows.map((f) => ({ id: f.id, kind: f.kind, orderId: f.order_id, otherOrderId: f.other_order_id, email: f.email, otherEmail: f.other_email, txHash: f.tx_hash, wallet: f.wallet, detail: f.detail, orderStatus: f.order_status, plan: f.plan, usd: f.usd == null ? null : Number(f.usd), resolved: f.resolved, createdAt: f.created_at }));
}

export async function resolveFlag(req, admin, id, note) {
  await query('UPDATE payment_flags SET resolved = true, resolved_by = $2 WHERE id = $1', [id, admin.email]);
  await audit(req, admin, 'flag_resolve', id, note);
}

export async function listUsers(q) {
  const args = [], where = [];
  if (q.q) { args.push('%' + String(q.q).toLowerCase().trim() + '%'); where.push(`(lower(u.email) LIKE $1 OR lower(u.name) LIKE $1)`); }
  if (q.filter === 'pro') where.push('u.pro_until > now()');
  if (q.filter === 'banned') where.push('u.banned');
  const rows = await query(
    `SELECT u.id, u.email, u.name, u.is_admin, u.banned, u.pro_until, u.created_at,
            (SELECT count(*) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid')::int AS paid_orders,
            (SELECT coalesce(sum(paid_usd),0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid')::float AS spent,
            (SELECT array_agg(DISTINCT lower(payer)) FROM orders o WHERE o.user_id = u.id) AS wallets
     FROM users u ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY u.created_at DESC LIMIT 100`, args);
  return rows.map((u) => ({ id: u.id, email: u.email, name: u.name, isAdmin: u.is_admin, banned: u.banned, proUntil: u.pro_until, isPro: Boolean(u.pro_until && new Date(u.pro_until) > new Date()), createdAt: u.created_at, paidOrders: u.paid_orders, spent: u.spent, wallets: u.wallets || [] }));
}

export async function setPro(req, admin, userId, body) {
  const u = await one('SELECT * FROM users WHERE id = $1', [userId]);
  if (!u) throw new ApiError(404, 'Member not found');
  if (body.action === 'revoke') {
    await query('UPDATE users SET pro_until = NULL WHERE id = $1', [userId]);
    await audit(req, admin, 'pro_revoke', u.email, body.note);
  } else if (body.action === 'grant') {
    const days = Math.round(Number(body.days));
    if (!(days >= 1 && days <= 3650)) throw new ApiError(400, 'Choose between 1 and 3650 days.');
    await query(`UPDATE users SET pro_until = GREATEST(COALESCE(pro_until, now()), now()) + ($2 || ' days')::interval WHERE id = $1`, [userId, String(days)]);
    await audit(req, admin, 'pro_grant', u.email, `${days} days. ${body.note || ''}`);
  } else throw new ApiError(400, 'Unknown action');
  return one('SELECT id, email, pro_until FROM users WHERE id = $1', [userId]);
}

export async function setBan(req, admin, userId, banned, note) {
  const u = await one('SELECT * FROM users WHERE id = $1', [userId]);
  if (!u) throw new ApiError(404, 'Member not found');
  if (u.is_admin || isAdminEmail(u.email)) throw new ApiError(400, 'Admin accounts cannot be suspended here.');
  await query('UPDATE users SET banned = $2 WHERE id = $1', [userId, Boolean(banned)]);
  await audit(req, admin, banned ? 'user_suspend' : 'user_restore', u.email, note);
}

export async function wallets() {
  const rows = await query(`
    SELECT lower(o.payer) AS wallet, count(*)::int AS orders, count(*) FILTER (WHERE o.status = 'paid')::int AS paid,
           coalesce(sum(o.paid_usd) FILTER (WHERE o.status = 'paid'), 0)::float AS usd,
           count(DISTINCT o.user_id)::int AS accounts, count(DISTINCT lower(o.tx_hash))::int AS hashes, max(o.created_at) AS last_at,
           coalesce(max(fl.n), 0)::int AS flags
    FROM orders o
    LEFT JOIN (SELECT lower(wallet) AS w, count(*) AS n FROM payment_flags WHERE NOT resolved GROUP BY 1) fl ON fl.w = lower(o.payer)
    GROUP BY lower(o.payer) ORDER BY max(o.created_at) DESC LIMIT 200`);
  return rows;
}

export async function listListings() {
  return query(`SELECT l.*, u.email FROM listings l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.created_at DESC LIMIT 200`);
}

export async function createListing(req, admin, b) {
  const chain = String(b.chain || '');
  if (!CHAINS[chain]) throw new ApiError(400, 'Choose a supported chain');
  const address = String(b.address || '').trim();
  if (!isAddress(address)) throw new ApiError(400, 'Enter a valid contract address');
  const name = String(b.name || '').trim().slice(0, 40), symbol = String(b.symbol || '').trim().toUpperCase().slice(0, 12);
  if (name.length < 2 || !symbol) throw new ApiError(400, 'Enter the token name and symbol');
  const url = (v) => { if (String(v || '').startsWith('/api/img?')) v = originalOf(v); if (/^\/api\/logo\/[0-9a-f-]{36}$/i.test(String(v || ''))) return String(v); try { const x = new URL(String(v)); return ['http:', 'https:'].includes(x.protocol) ? x.toString() : null; } catch { return null; } };
  const profile = b.bannerUrl ? cleanProfile(b) : null;
  if (profile && !profile.banner_url) throw new ApiError(400, 'Upload the banner again');
  const row = await one(
    `INSERT INTO listings (chain, address, name, symbol, logo_url, website, twitter, telegram, description, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (chain, lower(address)) DO NOTHING RETURNING *`,
    [chain, address, name, symbol, url(b.logoUrl), url(b.website), socialUrl('twitter', b.twitter), socialUrl('telegram', b.telegram), String(b.description || '').slice(0, 300), null]);
  if (!row) throw new ApiError(409, 'That token is already listed');
  // A token's page reads the profile, so the banner is saved there together with the details typed in this form.
  if (profile) await publishProfile(chain, address, profile);
  await announceListings();
  await audit(req, admin, 'listing_create', `${chain}:${address}`, `${symbol} (free listing)`);
  return row;
}

export async function setListingStatus(req, admin, id, status) {
  if (!['live', 'hidden'].includes(status)) throw new ApiError(400, 'Bad status');
  await query('UPDATE listings SET status = $2 WHERE id = $1 AND official = false', [id, status]);
  await audit(req, admin, 'listing_' + status, id);
}
export async function deleteListing(req, admin, id) {
  const l = await one('SELECT * FROM listings WHERE id = $1 AND official = false', [id]);
  if (!l) throw new ApiError(404, 'Listing not found');
  await query('DELETE FROM listings WHERE id = $1', [id]);
  await audit(req, admin, 'listing_delete', `${l.chain}:${l.address}`, l.symbol);
}

export async function auditLog() {
  return query('SELECT * FROM admin_audit ORDER BY created_at DESC LIMIT 200');
}
export const PLAN_LIST = Object.values(PLANS);

// ---- What is new since the admin last opened Listings. Polled by the console for its badges and pop-up notices ----
export async function notices() {
  const since = (await getSettings()).listingsSeenAt || '2000-01-01';
  const [n, listings] = await Promise.all([
    one(`SELECT (SELECT count(*) FROM payment_flags WHERE NOT resolved)::int AS flags, (SELECT count(*) FROM claims WHERE status = 'pending')::int AS claims`),
    query(`SELECT l.id, l.chain, l.address, l.name, l.symbol, l.created_at, u.email FROM listings l JOIN users u ON u.id = l.user_id WHERE l.created_at > $1::timestamptz ORDER BY l.created_at DESC LIMIT 50`, [since]),
  ]);
  return { ...n, listings };
}
export { markListingsSeen };

// ---- Prices, payment wallet and green badges ----
export async function changePrices(req, admin, b) {
  const { before, prices } = await savePrices(b);
  const diff = Object.keys(prices).filter((k) => prices[k] !== before[k]).map((k) => `${k} $${before[k]} to $${prices[k]}`);
  if (diff.length) await audit(req, admin, 'prices_change', null, diff.join(', '));
  return prices;
}
// Needs the password again: whoever controls this address receives every payment.
export async function changeWallet(req, admin, b) {
  await rateLimit(`adminwallet:${admin.id}`, 6, 3600);
  if (!verifyPassword(String(b.password || ''), admin.pass_hash)) {
    await audit(req, admin, 'wallet_refused', null, 'Wrong password while changing the payment wallet');
    throw new ApiError(403, 'That password is not correct.');
  }
  const wallet = cleanWallet(b.wallet);
  if (lc(wallet) !== lc(b.wallet2)) throw new ApiError(400, 'The two addresses do not match.');
  const r = await saveWallet(wallet);
  if (lc(r.before) !== lc(wallet)) await audit(req, admin, 'wallet_changed', lc(wallet), `Payment wallet changed from ${lc(r.before)} to ${lc(wallet)} by ${admin.email}`);
  return wallet;
}
export async function setBadge(req, admin, b) {
  await setGreen(String(b.chain || ''), String(b.address || '').trim(), b.green === true);
  await audit(req, admin, b.green === true ? 'badge_green' : 'badge_gold', `${b.chain}:${b.address}`);
}

export const officialList = () => OFFICIAL_TOKENS.map((t) => ({ chain: t.chain, address: t.address, name: t.name, symbol: t.symbol }));

// ---- Trending boosts by hand: give a token trending time for free, or stop one early ----
export async function listBoosts() {
  return query(`SELECT id, chain, address, name, symbol, usd::float AS usd, starts_at, ends_at, order_id FROM boosts WHERE ends_at > now() ORDER BY ends_at DESC LIMIT 100`);
}
export async function giveBoost(req, admin, b) {
  const chain = String(b.chain || ''), address = String(b.address || '').trim();
  if (!CHAINS[chain] || !isAddress(address)) throw new ApiError(400, 'Choose the chain and enter a valid contract address');
  const hours = Math.round(Number(b.hours));
  if (!(hours >= 1 && hours <= 720)) throw new ApiError(400, 'Hours must be between 1 and 720');
  const d = await tokenDetail(chain, address).catch(() => null);
  const name = String(b.name || d?.name || '').trim().slice(0, 40), symbol = String(b.symbol || d?.symbol || '').trim().toUpperCase().slice(0, 12);
  if (!name || !symbol) throw new ApiError(404, 'We could not find that token. Check the chain and address.');
  const row = await one(
    `INSERT INTO boosts (chain, address, name, symbol, logo_url, usd, starts_at, ends_at)
     VALUES ($1,$2,$3,$4,$5,0, now(), GREATEST(now(), COALESCE((SELECT max(ends_at) FROM boosts WHERE chain = $1 AND lower(address) = lower($2)), now())) + ($6 || ' hours')::interval) RETURNING *`,
    [chain, address, name, symbol, originalOf(d?.logo), String(hours)]);
  await audit(req, admin, 'boost_give', `${chain}:${address}`, `${symbol} trending for ${hours}h (free)`);
  return row;
}
export async function endBoost(req, admin, id) {
  const row = await one(`UPDATE boosts SET ends_at = now() WHERE id = $1 AND ends_at > now() RETURNING chain, address, symbol`, [id]);
  if (!row) throw new ApiError(404, 'That boost is not active');
  await audit(req, admin, 'boost_end', `${row.chain}:${row.address}`, `${row.symbol} trending stopped`);
}
