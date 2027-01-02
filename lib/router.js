import { ApiError, send, readJson, clientIp, assertSameOrigin } from './http.js';
import { query, one, hasDatabase } from './db.js';
import { getSettings, saveSettings, DEFAULT_PRICES, MIN_PRICE } from './settings.js';
import { telegramStatus, sendTest, announceListings } from './telegram.js';
import {
  hashPassword, verifyPassword, googleSignIn, googleClientId, setSessionCookie, clearSessionCookie, publicUser, currentUser, requireUser, rateLimit, isPro, tierOf,
} from './auth.js';
import {
  CHAINS, DEFAULT_CHAIN, PAYMENT_CHAIN, USDT_BSC, REQUIRED_CONFIRMATIONS, TOLERANCE_USD,
  PLANS, PLAN_TIERS, ENABLED_CHAINS, TRENDING_PLANS, FREE_LIMITS, OFFICIAL_TOKENS, ORDER_TTL_MIN, isAddress, isPool, lc,
} from './config.js';
import { vaultFetch } from './logovault.js';
import { relay, tokenSources, stockSources } from './logos.js';
import { getMarket, getSentiment, getTopBscCoins, gtOhlcv, gtAthAtl, gtInfo, dexTokens } from './providers.js';
import { listedBoard, adRows, listedRows, poolRows, volumeAll, votedRows, tokenDetail, resolveQuery, listingMeta, toRow, communityListings, logoFields } from './service.js';
import { createOrder, submitTx, getOrder, publicOrder, sweepOrders } from './payments.js';
import { stockAnalysis, stockRadar, stockSearch } from './stocks.js';
import { goplus } from './providers.js';
import * as adm from './admin.js';
import { myClaims, submitProfile, adminClaims, decideClaim, listClaimed, editable, adminSave } from './profiles.js';
import { castVote, voteInfo } from './votes.js';
import { sharePage } from './share.js';
import { forexBoard, forexAnalysis, FOREX_PAIRS } from './forex.js';

const chainOf = (url) => {
  const c = url.searchParams.get('chain') || DEFAULT_CHAIN;
  if (!CHAINS[c]) throw new ApiError(400, 'Unsupported chain');
  return c;
};
// Stocks and Forex are free for the launch month. Anonymous visitors are rate-limited per IP to protect the data quota.
async function gateStocksForex(req, msg) {
  if (!(await getSettings()).stocksForexFree) { const user = await requireUser(req); if (!isPro(user)) throw new ApiError(402, msg, 'pro_required'); return user; }
  const user = await currentUser(req).catch(() => null);
  if (user) return user;
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon';
  await rateLimit('mkt:' + ip, 60, 600);
  return null;
}

// Logo uploads: the browser shrinks the image, we check it really is a PNG, JPEG or WebP, then store it.
async function storeLogo(body, who) {
  const mm = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
  if (!mm) throw new ApiError(400, 'Choose a PNG, JPG or WebP image');
  const buf = Buffer.from(mm[2], 'base64');
  if (buf.length < 100 || buf.length > 600_000) throw new ApiError(413, 'Image is too large. Use one under 600 KB.');
  const magic = buf.subarray(0, 12);
  const ok = (mm[1] === 'image/png' && magic[0] === 0x89 && magic[1] === 0x50 && magic[2] === 0x4e && magic[3] === 0x47)
    || (mm[1] === 'image/jpeg' && magic[0] === 0xff && magic[1] === 0xd8)
    || (mm[1] === 'image/webp' && magic.toString('latin1', 0, 4) === 'RIFF' && magic.toString('latin1', 8, 12) === 'WEBP');
  if (!ok) throw new ApiError(400, 'That file is not a valid image');
  const row = await query('INSERT INTO images (mime, data, bytes, owner) VALUES ($1, $2, $3, $4) RETURNING id', [mm[1], buf.toString('base64'), buf.length, String(who)]);
  return { url: `/api/logo/${row[0].id}` };
}
function sendLogo(res, got) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!got || got.busy) {
    // A busy source is asked again soon; a token with no logo anywhere is rechecked every ten minutes.
    res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); res.setHeader('Cache-Control', got ? 'public, max-age=10, s-maxage=20' : 'public, max-age=120, s-maxage=600');
    return res.end('No image');
  }
  res.statusCode = 200; res.setHeader('Content-Type', got.mime); res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000');
  return res.end(got.buf);
}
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
    const { prices, wallet } = await getSettings();
    return send(res, 200, {
      chains: ENABLED_CHAINS.map((k) => CHAINS[k]).map((c) => ({ key: c.key, name: c.name, short: c.short, explorer: c.explorer })),
      defaultChain: DEFAULT_CHAIN, wallet, paymentChain: PAYMENT_CHAIN, usdt: USDT_BSC,
      googleClientId: googleClientId() || null, banners: (await getSettings()).banners.filter((b) => b.on && b.image).map(({ image, link, title, ad }) => ({ image, link, title, ad })), ads: (await getSettings()).ads, freeStocksForex: (await getSettings()).stocksForexFree, announcement: ((a) => (a.on && a.text ? { text: a.text, link: a.link } : null))((await getSettings()).announcement), trendingPlans: Object.values(TRENDING_PLANS).map((p) => ({ ...p, usd: prices[p.id] })), listingFeeUsd: prices.listing, profileFeeUsd: prices.profile, plans: Object.values(PLANS).map((p) => ({ ...p, usd: prices[p.id], tier: PLAN_TIERS[p.id] })), toleranceUsd: TOLERANCE_USD,
      requiredConfirmations: REQUIRED_CONFIRMATIONS, orderTtlMinutes: ORDER_TTL_MIN, freeLimits: FREE_LIMITS,
      comingSoon: OFFICIAL_TOKENS.filter((t) => t.pending).map((t) => ({ symbol: t.symbol, name: t.name, logo: /^https?:/.test(t.logo || '') ? relay([t.logo]) : t.logo, note: t.pending })),
      backend: { database: hasDatabase() },
    }, PUBLIC_CACHE);
  }

  if (path === 'market' && m === 'GET') {
    const [market, top, sentiment] = await Promise.all([getMarket(), getTopBscCoins(15).catch(() => []), getSentiment()]);
    return send(res, 200, { ...market, topBsc: top, sentiment }, PUBLIC_CACHE);
  }

  if (path === 'tokens' && m === 'GET') {
    const isAll = url.searchParams.get('chain') === 'all';
    const ck = isAll ? DEFAULT_CHAIN : chainOf(url);
    const tab = url.searchParams.get('tab') || 'listed';
    let rows;
    if (tab === 'listed') rows = await listedRows(isAll ? null : ck);
    else if (tab === 'trending' || tab === 'gainers') rows = await listedBoard(isAll ? null : ck, tab);
    else if (tab === 'votes') rows = await votedRows(isAll ? null : ck);
    else if (tab === 'volume' && isAll) rows = await volumeAll();
    else if (['new', 'volume'].includes(tab)) rows = await poolRows(ck, tab);
    else throw new ApiError(400, 'Unknown tab');
    return send(res, 200, { chain: ck, tab, rows, updatedAt: new Date().toISOString() }, tab === 'listed' ? { 'Cache-Control': 'public, s-maxage=10, stale-while-revalidate=10' } : PUBLIC_CACHE);
  }

  if (parts[0] === 'share' && parts.length === 3 && m === 'GET') {
    let address = ''; try { address = decodeURIComponent(parts[2]); } catch { /* shown as unknown */ }
    return sharePage(req, res, parts[1], address);
  }

  // Community votes: anyone can see the count, members can vote once an hour per token.
  if (path === 'vote' && m === 'GET') return send(res, 200, await voteInfo(await currentUser(req).catch(() => null), url.searchParams.get('chain') || '', url.searchParams.get('address') || ''));
  if (path === 'vote' && m === 'POST') {
    const user = await requireUser(req), b = await readJson(req);
    return send(res, 200, await castVote(user, clientIp(req), String(b.chain || ''), String(b.address || '')));
  }
  // Tokens this member has claimed, and updates to their profile.
  if (parts[0] === 'claims') {
    const user = await requireUser(req);
    if (parts.length === 1 && m === 'GET') return send(res, 200, { claims: await myClaims(user) });
    if (parts.length === 2 && m === 'POST') return send(res, 200, { claim: await submitProfile(user, parts[1], await readJson(req)) });
  }

  if (path === 'ads' && m === 'GET') {
    const st = await getSettings();
    return send(res, 200, { ads: await adRows(), popup: st.ads.popup, lists: st.ads.lists }, PUBLIC_CACHE);
  }

  if (path === 'token' && m === 'GET') {
    const ck = chainOf(url);
    const address = url.searchParams.get('address') || '';
    if (!isAddress(address)) throw new ApiError(400, 'Invalid token address');
    const d = await tokenDetail(ck, address);
    if (!d) throw new ApiError(404, 'We could not find this token on that chain');
    return send(res, 200, d, PUBLIC_CACHE);
  }

  // Logo uploads: the browser shrinks the image, we check it really is a PNG, JPEG or WebP, then store it.
  if (path === 'upload-logo' && m === 'POST') {
    const user = await requireUser(req);
    await rateLimit(`upload:${user.id}`, 30, 3600);
    return send(res, 200, await storeLogo(await readJson(req, 900_000), user.id));
  }
  if (parts[0] === 'logo' && parts[1] && m === 'GET') {
    if (!/^[0-9a-f-]{36}$/i.test(parts[1])) throw new ApiError(404, 'Not found');
    const img = (await query('SELECT mime, data FROM images WHERE id = $1', [parts[1]]))[0];
    if (!img) throw new ApiError(404, 'Not found');
    res.statusCode = 200; res.setHeader('Content-Type', img.mime); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(Buffer.from(img.data, 'base64'));
  }

  // Logo relay. Tries each address in turn and keeps the first one that works in our own store,
  // so the image keeps loading even if the original site goes away. Also keeps the card generator's canvas untainted.
  if (path === 'img' && m === 'GET') {
    const urls = url.searchParams.getAll('u').filter((x) => x && x.length < 600).slice(0, 6);
    if (!urls.length) throw new ApiError(400, 'Bad image address');
    return sendLogo(res, await vaultFetch(urls, { beforeFetch: () => rateLimit(`img:${clientIp(req)}`, 240, 60) }));
  }
  // Permanent logo addresses. The server decides where to look, so callers cannot plant a picture for a token or stock.
  if (parts[0] === 'icon' && m === 'GET') {
    const beforeFetch = () => rateLimit(`img:${clientIp(req)}`, 240, 60);
    if (parts[1] === 'stock' && parts.length === 3) {
      const sym = decodeURIComponent(parts[2]).toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9.\-]{0,11}$/.test(sym)) throw new ApiError(400, 'Invalid symbol');
      return sendLogo(res, await vaultFetch(stockSources(sym), { key: `s:${sym}`, beforeFetch }));
    }
    if (parts[1] === 'token' && parts.length === 4) {
      const ck = parts[2], address = decodeURIComponent(parts[3]);
      if (!Object.hasOwn(CHAINS, ck) || !isAddress(address)) throw new ApiError(400, 'Invalid token address');
      return sendLogo(res, await vaultFetch(async () => {
        const [meta, mk, info] = await Promise.all([listingMeta(ck, address).catch(() => null), dexTokens(ck, [address]).catch(() => ({})), gtInfo(ck, address).catch(() => null)]);
        return tokenSources(ck, address, meta?.logo, mk[lc(address)]?.image, info?.image);
      }, { key: `t:${ck}:${lc(address)}`, beforeFetch }));
    }
    throw new ApiError(404, 'Not found');
  }
  // Remembers the chosen theme for a year. A cookie set by the server outlives what phones keep for scripts.
  if (path === 'theme' && m === 'POST') {
    const t = (await readJson(req)).theme;
    if (t !== 'dark' && t !== 'light') throw new ApiError(400, 'Unknown theme');
    res.setHeader('Set-Cookie', `dex_theme=${t}; Path=/; SameSite=Lax; Max-Age=31536000${process.env.VERCEL_ENV ? '; Secure' : ''}`);
    return send(res, 200, { ok: true });
  }
  if (path === 'ath' && m === 'GET') {
    const ck = chainOf(url);
    const pool = url.searchParams.get('pool') || '';
    if (!isPool(pool)) throw new ApiError(400, 'Invalid pool');
    const r = await gtAthAtl(ck, pool).catch(() => null);
    return send(res, 200, { ath: r }, PUBLIC_CACHE);
  }
  if (path === 'chart' && m === 'GET') {
    const ck = chainOf(url);
    const pool = url.searchParams.get('pool') || '';
    if (!isPool(pool)) throw new ApiError(400, 'Invalid pool');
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
    return send(res, 200, { listings: rows.map((l) => ({ chain: l.chain, address: l.address, name: l.name, symbol: l.symbol, ...logoFields(l.chain, l.address, l.logo_url), createdAt: l.created_at })) }, PUBLIC_CACHE);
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
    const tier = tierOf(user);
    if (!tier || PLAN_TIERS[tier].reports != null) {
      const max = tier ? PLAN_TIERS[tier].reports : user ? FREE_LIMITS.investigatePerDay : FREE_LIMITS.investigateAnonPerDay;
      const key = user ? `inv:${user.id}` : `inv:ip:${clientIp(req)}`;
      if (hasDatabase()) {
        try { await rateLimit(key, max, 86400); }
        catch (e) { if (e.status === 429) throw new ApiError(429, user ? `You have used your ${max} free reports today. ${tier ? 'Upgrade your plan for more.' : 'Go Pro for more reports.'}` : `Free visitors get ${max} reports a day. Create a free account for ${FREE_LIMITS.investigatePerDay}, or go Pro for unlimited.`, 'quota'); throw e; }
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
      await gateStocksForex(req, 'Forex pair analysis is a Pro feature.');
      return send(res, 200, await forexAnalysis(url.searchParams.get('pair')), { 'Cache-Control': 'private, max-age=120' });
    }
  }

  // ------------- stocks (Pro) -------------
  if (parts[0] === 'stocks') {
    await gateStocksForex(req, 'Stock analysis and the stock radar are Pro features.');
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
    if (parts[1] === 'google' && m === 'POST') {
      await rateLimit(`google:${clientIp(req)}`, 30, 900);
      const u = await googleSignIn((await readJson(req)).credential);
      setSessionCookie(res, u.id);
      return send(res, 200, { user: publicUser(u) });
    }
    if (parts[1] === 'login' && m === 'POST') {
      const b = await readJson(req);
      const email = String(b.email || '').trim().toLowerCase();
      await rateLimit(`login:${clientIp(req)}:${email}`, 10, 900);
      const u = await one('SELECT * FROM users WHERE lower(email) = $1', [email]);
      if (!u || !verifyPassword(String(b.password || ''), u.pass_hash)) throw new ApiError(401, 'Incorrect email or password');
      if (u.banned) throw new ApiError(403, 'This account has been suspended. Contact support.');
      await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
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
      return send(res, 200, { order: await submitTx(user, parts[1], b.txHash, { payer: b.payer }) });
    }
  }

  // ------------- admin -------------
  if (parts[0] === 'admin') {
    if (parts[1] === 'start' && m === 'POST') return send(res, 200, await adm.adminStart(req, await readJson(req)));
    if (parts[1] === 'key' && m === 'POST') return send(res, 200, await adm.adminVerifyKey(req, await readJson(req)));
    if (parts[1] === 'setup' && m === 'POST') { const a = await adm.adminSetup(req, res, await readJson(req)); return send(res, 201, { admin: adm.publicAdmin(a) }, { 'Set-Cookie': res.getHeader('Set-Cookie') }); }
    if (parts[1] === 'login' && m === 'POST') { const a = await adm.adminLogin(req, res, await readJson(req)); return send(res, 200, { admin: adm.publicAdmin(a) }, { 'Set-Cookie': res.getHeader('Set-Cookie') }); }
    if (parts[1] === 'logout' && m === 'POST') { adm.clearAdminCookie(res); return send(res, 200, { ok: true }, { 'Set-Cookie': res.getHeader('Set-Cookie') }); }
    if (parts[1] === 'me' && m === 'GET') return send(res, 200, { admin: adm.publicAdmin(await adm.currentAdmin(req)) });
    const user = await adm.requireAdmin(req);
    if (parts[1] === 'upload-logo' && m === 'POST') { await rateLimit('upload:admin', 60, 3600); return send(res, 200, await storeLogo(await readJson(req, 900_000), 'admin')); }
    const q = Object.fromEntries(url.searchParams.entries());
    const body = m === 'POST' ? await readJson(req) : {};
    const sub = parts[1], id = parts[2], act = parts[3];
    if (sub === 'overview' && m === 'GET') return send(res, 200, await adm.overview());
    if (sub === 'orders' && !id && m === 'GET') return send(res, 200, await adm.listOrders(q));
    if (sub === 'orders.csv' && m === 'GET') {
      const csv = await adm.ordersCsv(q);
      await adm.audit(req, user, 'export_orders', null, JSON.stringify(q).slice(0, 200));
      res.statusCode = 200; res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="dexeyes-orders.csv"'); res.setHeader('Cache-Control', 'no-store');
      return res.end(csv);
    }
    if (sub === 'orders' && id && !act && m === 'GET') return send(res, 200, await adm.orderDetail(id));
    if (sub === 'orders' && id && act === 'recheck' && m === 'POST') { const o = await adm.recheckOrder(id); await adm.audit(req, user, 'order_recheck', id); return send(res, 200, { order: o }); }
    if (sub === 'orders' && id && act === 'approve' && m === 'POST') return send(res, 200, { order: await adm.approveOrder(req, user, id, body.note) });
    if (sub === 'orders' && id && act === 'reject' && m === 'POST') return send(res, 200, { order: await adm.rejectOrder(req, user, id, body.note) });
    if (sub === 'flags' && !id && m === 'GET') return send(res, 200, { flags: await adm.listFlags(q) });
    if (sub === 'flags' && id && act === 'resolve' && m === 'POST') { await adm.resolveFlag(req, user, id, body.note); return send(res, 200, { ok: true }); }
    if (sub === 'users' && !id && m === 'GET') return send(res, 200, { users: await adm.listUsers(q) });
    if (sub === 'users' && id && act === 'pro' && m === 'POST') return send(res, 200, { user: await adm.setPro(req, user, id, body) });
    if (sub === 'users' && id && act === 'suspend' && m === 'POST') { await adm.setBan(req, user, id, body.banned !== false, body.note); return send(res, 200, { ok: true }); }
    if (sub === 'wallets' && m === 'GET') return send(res, 200, { wallets: await adm.wallets() });
    if (sub === 'settings' && !id && m === 'GET') return send(res, 200, { settings: await getSettings() });
    if (sub === 'settings' && !id && m === 'POST') {
      const st = await saveSettings(body);
      await adm.audit(req, user, 'settings_change', null, `message ${st.announcement.on ? 'on' : 'off'}, ${st.banners.filter((x) => x.on && x.image).length} home banners on, ad popup ${st.ads.popup ? 'on' : 'off'}, stocks/forex ${st.stocksForexFree ? 'free' : 'Pro'}`);
      return send(res, 200, { settings: st });
    }
    if (sub === 'boosts' && !id && m === 'GET') return send(res, 200, { boosts: await adm.listBoosts() });
    if (sub === 'boosts' && !id && m === 'POST') return send(res, 201, { boost: await adm.giveBoost(req, user, body) });
    if (sub === 'boosts' && id && act === 'end' && m === 'POST') { await adm.endBoost(req, user, id); return send(res, 200, { ok: true }); }
    if (sub === 'listings' && !id && m === 'GET') {
      const { green } = await getSettings({ fresh: true }), tag = (l) => ({ ...l, green: green.has(lc(`${l.chain}:${l.address}`)) });
      return send(res, 200, { listings: (await adm.listListings()).map(tag), official: adm.officialList().map(tag) });
    }
    if (sub === 'listings' && id === 'seen' && m === 'POST') { await adm.markListingsSeen(); return send(res, 200, { ok: true }); }
    if (sub === 'badge' && m === 'POST') { await adm.setBadge(req, user, body); return send(res, 200, { ok: true }); }
    if (sub === 'notices' && m === 'GET') return send(res, 200, await adm.notices());
    if (sub === 'pricing' && !id && m === 'GET') { const st = await getSettings({ fresh: true }); return send(res, 200, { prices: st.prices, defaults: DEFAULT_PRICES, min: MIN_PRICE, wallet: st.wallet }); }
    if (sub === 'pricing' && !id && m === 'POST') return send(res, 200, { prices: await adm.changePrices(req, user, body.prices) });
    if (sub === 'wallet' && m === 'POST') return send(res, 200, { wallet: await adm.changeWallet(req, user, body) });
    if (sub === 'telegram' && !id && m === 'GET') return send(res, 200, telegramStatus());
    if (sub === 'telegram' && id === 'test' && m === 'POST') { await sendTest(); await adm.audit(req, user, 'telegram_test'); return send(res, 200, { ok: true }); }
    if (sub === 'listings' && !id && m === 'POST') return send(res, 201, { listing: await adm.createListing(req, user, body) });
    if (sub === 'listings' && id && act === 'status' && m === 'POST') { await adm.setListingStatus(req, user, id, body.status); return send(res, 200, { ok: true }); }
    if (sub === 'listings' && id && act === 'delete' && m === 'POST') { await adm.deleteListing(req, user, id); return send(res, 200, { ok: true }); }
    if (sub === 'claims' && !id && m === 'GET') return send(res, 200, { claims: await adminClaims() });
    if (sub === 'claims' && id && act && m === 'POST') {
      const c = act === 'list' ? await listClaimed(id) : await decideClaim(id, act, body);
      if (act === 'list') await announceListings();
      await adm.audit(req, user, act === 'list' ? 'listing_create' : 'token_update_' + act, `${c.chain}:${c.address}`, body.note || c.symbol);
      return send(res, 200, { ok: true });
    }
    if (sub === 'profile' && m === 'GET') return send(res, 200, await editable(q.chain, q.address));
    if (sub === 'profile' && m === 'POST') {
      const t = await adminSave(body);
      await adm.audit(req, user, 'token_edit', `${t.chain}:${t.address}`, t.symbol);
      return send(res, 200, { ok: true });
    }
    if (sub === 'audit' && m === 'GET') return send(res, 200, { log: await adm.auditLog() });
    if (sub === 'sweep' && m === 'POST') { await adm.audit(req, user, 'sweep'); return send(res, 200, await sweepOrders()); }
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
