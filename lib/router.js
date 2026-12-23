import { ApiError, send, readJson, clientIp, assertSameOrigin } from './http.js';
import { query, one, hasDatabase } from './db.js';
import {
  hashPassword, verifyPassword, setSessionCookie, clearSessionCookie, publicUser, currentUser, requireUser, rateLimit, isPro,
} from './auth.js';
import {
  CHAINS, DEFAULT_CHAIN, PAYMENT_WALLET, PAYMENT_CHAIN, USDT_BSC, REQUIRED_CONFIRMATIONS, TOLERANCE_USD, LISTING_FEE_USD,
  PLANS, FREE_LIMITS, OFFICIAL_TOKENS, ORDER_TTL_MIN, isAddress, lc,
} from './config.js';
import { getMarket, getTopBscCoins, gtOhlcv, dexTokens } from './providers.js';
import { listedRows, poolRows, tokenDetail, resolveQuery, listingMeta, toRow, communityListings, logoFields } from './service.js';
import { createOrder, submitTx, getOrder, publicOrder, sweepOrders } from './payments.js';
import { stockAnalysis, stockRadar, stockSearch } from './stocks.js';
import { goplus } from './providers.js';
import { forexBoard, forexAnalysis, FOREX_PAIRS } from './forex.js';

const chainOf = (url) => {
  const c = url.searchParams.get('chain') || DEFAULT_CHAIN;
  if (!CHAINS[c]) throw new ApiError(400, 'Unsupported chain');
  return c;
};
const PUBLIC_CACHE = { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function validPassword(p) { return typeof p === 'string' && p.length >= 8 && p.length <= 128 && /[A-Za-z]/.test(p) && /\d/.test(p); }

export async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  // On Vercel every /api/... request is rewritten to /api/index?__p=<original path>.
  const rewritten = url.searchParams.get('__p');
  const path = (rewritten != null ? rewritten : url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
  const parts = path.split('/').filter(Boolean);
  const m = req.method;
  assertSameOrigin(req);

  // ------------- public data -------------
  if (path === 'config' && m === 'GET') {
    return send(res, 200, {
      chains: Object.values(CHAINS).map((c) => ({ key: c.key, name: c.name, short: c.short, explorer: c.explorer })),
      defaultChain: DEFAULT_CHAIN, wallet: PAYMENT_WALLET, paymentChain: PAYMENT_CHAIN, usdt: USDT_BSC,
      listingFeeUsd: LISTING_FEE_USD, plans: Object.values(PLANS), toleranceUsd: TOLERANCE_USD,
      requiredConfirmations: REQUIRED_CONFIRMATIONS, orderTtlMinutes: ORDER_TTL_MIN, freeLimits: FREE_LIMITS,
      comingSoon: OFFICIAL_TOKENS.filter((t) => t.pending).map((t) => ({ symbol: t.symbol, name: t.name, logo: t.logo, note: t.pending })),
      backend: { database: hasDatabase() },
    }, PUBLIC_CACHE);
  }

  if (path === 'market' && m === 'GET') {
    const [market, top] = await Promise.all([getMarket(), getTopBscCoins(15).catch(() => [])]);
    return send(res, 200, { ...market, topBsc: top }, PUBLIC_CACHE);
  }

  if (path === 'tokens' && m === 'GET') {
    const ck = chainOf(url);
    const tab = url.searchParams.get('tab') || 'listed';
    let rows;
    if (tab === 'listed') rows = await listedRows(url.searchParams.get('all') ? null : ck);
    else if (['trending', 'new', 'gainers', 'volume'].includes(tab)) rows = await poolRows(ck, tab);
    else throw new ApiError(400, 'Unknown tab');
    return send(res, 200, { chain: ck, tab, rows, updatedAt: new Date().toISOString() }, PUBLIC_CACHE);
  }

  if (path === 'token' && m === 'GET') {
    const ck = chainOf(url);
    const address = url.searchParams.get('address') || '';
    if (!isAddress(address)) throw new ApiError(400, 'Invalid token address');
    const d = await tokenDetail(ck, address);
    if (!d) throw new ApiError(404, 'We could not find this token on that chain');
    return send(res, 200, d, PUBLIC_CACHE);
  }

  if (path === 'chart' && m === 'GET') {
    const ck = chainOf(url);
    const pool = url.searchParams.get('pool') || '';
    if (!isAddress(pool)) throw new ApiError(400, 'Invalid pool');
    const candles = await gtOhlcv(ck, pool, url.searchParams.get('tf') || '24H');
    return send(res, 200, { candles }, PUBLIC_CACHE);
  }

  if (path === 'quotes' && m === 'POST') {
    const body = await readJson(req);
    const list = (Array.isArray(body.tokens) ? body.tokens : []).filter((t) => CHAINS[t.chain] && isAddress(t.address)).slice(0, 60);
    const by = {};
    for (const t of list) (by[t.chain] ||= []).push(t.address);
    const rows = [];
    await Promise.all(Object.entries(by).map(async ([ck, addrs]) => {
      const [mk, sec] = await Promise.all([dexTokens(ck, addrs).catch(() => ({})), goplus(ck, addrs).catch(() => ({}))]);
      for (const a of addrs) {
        const meta = await listingMeta(ck, a);
        const mkt = mk[lc(a)] || { chain: ck, address: a, name: meta?.name, symbol: meta?.symbol, change: {}, priceUsd: null };
        const row = toRow(mkt, meta, sec[lc(a)]);
        row.noPair = mkt.priceUsd == null;
        rows.push(row);
      }
    }));
    return send(res, 200, { rows });
  }

  if (path === 'listings' && m === 'GET') {
    const rows = await communityListings();
    return send(res, 200, { listings: rows.map((l) => ({ chain: l.chain, address: l.address, name: l.name, symbol: l.symbol, logo: l.logo_url, createdAt: l.created_at })) }, PUBLIC_CACHE);
  }

  // ------------- investigator / radar -------------
  if (path === 'search' && m === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) return send(res, 200, { results: [] });
    const cands = await resolveQuery(q, null);
    const byChain = {};
    cands.forEach((c) => (byChain[c.chain] ||= []).push(c.address));
    const mk = {};
    await Promise.all(Object.entries(byChain).map(async ([ck, a]) => { mk[ck] = await dexTokens(ck, a).catch(() => ({})); }));
    const results = await Promise.all(cands.map(async (c) => {
      const x = mk[c.chain]?.[lc(c.address)];
      const meta = await listingMeta(c.chain, c.address);
      return { chain: c.chain, address: c.address, name: meta?.name || x?.name || 'Token', symbol: meta?.symbol || x?.symbol || '', ...logoFields(c.chain, c.address, meta?.logo, x?.image), liquidityUsd: x?.liquidityUsd ?? null, listed: Boolean(meta?.listed) };
    }));
    return send(res, 200, { results }, { 'Cache-Control': 'public, s-maxage=20' });
  }

  if (path === 'investigate' && m === 'GET') {
    const user = await currentUser(req).catch(() => null);
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) throw new ApiError(400, 'Enter a token name, symbol or contract address');
    if (!isPro(user)) {
      const max = user ? FREE_LIMITS.investigatePerDay : FREE_LIMITS.investigateAnonPerDay;
      const key = user ? `inv:${user.id}` : `inv:ip:${clientIp(req)}`;
      if (hasDatabase()) {
        try { await rateLimit(key, max, 86400); }
        catch (e) { if (e.status === 429) throw new ApiError(429, user ? `You have used your ${max} free reports today. Go Pro for unlimited reports.` : `Free visitors get ${max} reports a day. Create a free account for ${FREE_LIMITS.investigatePerDay}, or go Pro for unlimited.`, 'quota'); throw e; }
      }
    }
    const cands = await resolveQuery(q, url.searchParams.get('chain') || null);
    if (!cands.length) return send(res, 200, { found: false, query: q });
    const detail = await tokenDetail(cands[0].chain, cands[0].address);
    if (!detail) return send(res, 200, { found: false, query: q });
    const others = await Promise.all(cands.slice(1, 5).map(async (c) => { const d = await dexTokens(c.chain, [c.address]).catch(() => ({})); const x = d[lc(c.address)]; return x ? { chain: c.chain, address: c.address, name: x.name, symbol: x.symbol, liquidityUsd: x.liquidityUsd } : { chain: c.chain, address: c.address }; }));
    return send(res, 200, { found: true, query: q, token: detail, others });
  }

  if (path === 'risk-radar' && m === 'GET') {
    const ck = chainOf(url);
    const [listed, trending, fresh] = await Promise.all([listedRows(ck), poolRows(ck, 'trending').catch(() => []), poolRows(ck, 'new').catch(() => [])]);
    const seen = new Set();
    const rows = [...listed, ...trending, ...fresh].filter((r) => { const k = lc(r.address); if (seen.has(k)) return false; seen.add(k); return true; });
    const counts = { low: 0, medium: 0, high: 0, unknown: 0 };
    rows.forEach((r) => { counts[r.risk?.level || 'unknown']++; });
    rows.sort((a, b) => (a.risk?.score ?? 101) - (b.risk?.score ?? 101));
    return send(res, 200, { chain: ck, counts, rows }, PUBLIC_CACHE);
  }

  // ------------- forex -------------
  if (parts[0] === 'forex') {
    // The majors board, currency strength and the pair list are public. Pair analysis is Pro.
    if (parts[1] === 'board' && m === 'GET') return send(res, 200, { ...(await forexBoard()), pairs: FOREX_PAIRS }, { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' });
    if (parts[1] === 'analysis' && m === 'GET') {
      const user = await requireUser(req);
      if (!isPro(user)) throw new ApiError(402, 'Forex pair analysis is a Pro feature.', 'pro_required');
      return send(res, 200, await forexAnalysis(url.searchParams.get('pair')), { 'Cache-Control': 'private, max-age=120' });
    }
  }

  // ------------- stocks (Pro) -------------
  if (parts[0] === 'stocks') {
    const user = await requireUser(req);
    if (!isPro(user)) throw new ApiError(402, 'Stock analysis and the stock radar are Pro features.', 'pro_required');
    if (parts[1] === 'analysis' && m === 'GET') return send(res, 200, await stockAnalysis(url.searchParams.get('symbol')), { 'Cache-Control': 'private, max-age=60' });
    if (parts[1] === 'radar' && m === 'GET') return send(res, 200, { rows: await stockRadar() }, { 'Cache-Control': 'private, max-age=120' });
    if (parts[1] === 'search' && m === 'GET') return send(res, 200, { results: await stockSearch(url.searchParams.get('q') || '') }, { 'Cache-Control': 'private, max-age=300' });
  }

  // ------------- auth -------------
  if (parts[0] === 'auth') {
    if (parts[1] === 'me' && m === 'GET') {
      const u = await currentUser(req);
      return send(res, 200, { user: publicUser(u) });
    }
    if (parts[1] === 'signup' && m === 'POST') {
      await rateLimit(`signup:${clientIp(req)}`, 10, 3600);
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      const name = String(b.name || '').trim().slice(0, 60);
      if (name.length < 2) throw new ApiError(400, 'Enter your name');
      if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Enter a valid email address');
      if (!validPassword(b.password)) throw new ApiError(400, 'Use at least 8 characters with a letter and a number');
      const exists = await one('SELECT id FROM users WHERE lower(email) = $1', [email]);
      if (exists) throw new ApiError(409, 'An account with this email already exists. Try signing in.');
      const u = await one('INSERT INTO users (email, name, pass_hash) VALUES ($1,$2,$3) RETURNING *', [email, name, hashPassword(b.password)]);
      setSessionCookie(res, u.id);
      return send(res, 201, { user: publicUser(u) });
    }
    if (parts[1] === 'login' && m === 'POST') {
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      await rateLimit(`login:${clientIp(req)}:${email}`, 10, 900);
      const u = await one('SELECT * FROM users WHERE lower(email) = $1', [email]);
      if (!u || !verifyPassword(String(b.password || ''), u.pass_hash)) throw new ApiError(401, 'Incorrect email or password');
      setSessionCookie(res, u.id);
      return send(res, 200, { user: publicUser(u) });
    }
    if (parts[1] === 'logout' && m === 'POST') { clearSessionCookie(res); return send(res, 200, { ok: true }); }
    if (parts[1] === 'password' && m === 'POST') {
      const u = await requireUser(req);
      const b = await readJson(req);
      if (!verifyPassword(String(b.current || ''), u.pass_hash)) throw new ApiError(401, 'Your current password is incorrect');
      if (!validPassword(b.next)) throw new ApiError(400, 'Use at least 8 characters with a letter and a number');
      await query('UPDATE users SET pass_hash = $2 WHERE id = $1', [u.id, hashPassword(b.next)]);
      return send(res, 200, { ok: true });
    }
  }

  // ------------- orders -------------
  if (parts[0] === 'orders') {
    const user = await requireUser(req);
    if (parts.length === 1 && m === 'GET') {
      const rows = await query('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [user.id]);
      return send(res, 200, { orders: rows.map(publicOrder) });
    }
    if (parts.length === 1 && m === 'POST') return send(res, 201, { order: await createOrder(user, await readJson(req)) });
    if (parts.length === 2 && m === 'GET') return send(res, 200, { order: await getOrder(user, parts[1]) });
    if (parts.length === 3 && parts[2] === 'tx' && m === 'POST') {
      const b = await readJson(req);
      return send(res, 200, { order: await submitTx(user, parts[1], b.txHash) });
    }
  }

  // ------------- admin -------------
  if (parts[0] === 'admin') {
    const user = await requireUser(req);
    if (!user.is_admin) throw new ApiError(403, 'Admins only');
    if (parts[1] === 'overview' && m === 'GET') {
      const orders = await query(`SELECT o.*, u.email FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 100`);
      const listings = await query(`SELECT * FROM listings ORDER BY created_at DESC LIMIT 100`);
      const stats = await one(`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM users WHERE pro_until > now())::int AS pro, (SELECT coalesce(sum(paid_usd),0) FROM orders WHERE status='paid')::float AS revenue`);
      return send(res, 200, { stats, orders: orders.map((o) => ({ ...publicOrder(o), email: o.email })), listings });
    }
    if (parts[1] === 'listings' && parts[2] && parts[3] === 'status' && m === 'POST') {
      const b = await readJson(req);
      if (!['live', 'hidden'].includes(b.status)) throw new ApiError(400, 'Bad status');
      await query('UPDATE listings SET status = $2 WHERE id = $1 AND official = false', [parts[2], b.status]);
      return send(res, 200, { ok: true });
    }
  }

  // ------------- cron -------------
  if (path === 'cron/sweep') {
    const ok = !process.env.CRON_SECRET || req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
    if (!ok) throw new ApiError(401, 'Unauthorized');
    return send(res, 200, await sweepOrders());
  }

  throw new ApiError(404, 'Not found');
}

export async function handler(req, res) {
  try {
    await route(req, res);
  } catch (e) {
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    if (status >= 500) console.error('[api]', req.method, req.url, e.stack || e.message);
    if (!res.headersSent) send(res, status, { error: status >= 500 && status !== 503 && status !== 502 ? 'Something went wrong. Please try again.' : e.message, code: e.code || (status === 500 ? 'server_error' : 'error') });
  }
}
