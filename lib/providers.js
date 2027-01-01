import { CHAINS, lc } from './config.js';
import { cached } from './cache.js';
import { fetchJson } from './http.js';

const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

// ---------------- CoinGecko (market overview, native prices) ----------------
const CG = 'https://api.coingecko.com/api/v3';
const cgHeaders = () => (process.env.COINGECKO_API_KEY ? { 'x-cg-demo-api-key': process.env.COINGECKO_API_KEY } : {});

export function getMarket() {
  return cached('cg:market', 120, async () => {
    const [prices, global] = await Promise.all([
      fetchJson(`${CG}/simple/price?ids=binancecoin,ethereum,bitcoin&vs_currencies=usd&include_24hr_change=true&include_market_cap=true`, { headers: cgHeaders() }),
      fetchJson(`${CG}/global`, { headers: cgHeaders() }).catch(() => null),
    ]);
    const g = global?.data;
    return {
      bnb: { usd: prices.binancecoin?.usd, change24h: prices.binancecoin?.usd_24h_change, marketCap: prices.binancecoin?.usd_market_cap },
      eth: { usd: prices.ethereum?.usd, change24h: prices.ethereum?.usd_24h_change },
      btc: { usd: prices.bitcoin?.usd, change24h: prices.bitcoin?.usd_24h_change },
      global: g ? { marketCapUsd: g.total_market_cap?.usd, volumeUsd: g.total_volume?.usd, change24h: g.market_cap_change_percentage_24h_usd, btcDominance: g.market_cap_percentage?.btc, activeCryptos: g.active_cryptocurrencies } : null,
      updatedAt: new Date().toISOString(),
    };
  });
}

// Altcoin Season Index and Fear & Greed Index, read from CoinMarketCap's public pages. Both move slowly, so twice
// an hour is plenty. A number that is missing or more than a day old is left out rather than guessed.
async function cmcPage(path) {
  const r = await fetch(`https://coinmarketcap.com/charts/${path}/`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; DexEyes/1.0)', accept: 'text/html' }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} from coinmarketcap.com`);
  return r.text();
}
export function parseAltcoinIndex(html) {
  const m = /"now":\{[^}]*"altcoinIndex":"?(\d{1,3})"?[^}]*"timestamp":"?(\d{9,11})/.exec(html), v = m && Number(m[1]);
  if (!m || v > 100) throw new Error('altcoin index not found');
  return { value: v, at: Number(m[2]) * 1000 };
}
export function parseFearGreed(html) {
  const m = /"fearGreedIndexData":\{"currentIndex":\{"score":([\d.]+)[^}]*"name":"([A-Za-z ]{3,20})"[^}]*"updateTime":"([^"]+)"/.exec(html), v = m && Math.round(Number(m[1]));
  if (!m || v > 100) throw new Error('fear and greed index not found');
  return { value: v, name: m[2], at: Date.parse(m[3]) };
}
export async function getSentiment() {
  const fresh = (x) => (x && Date.now() - x.at < 864e5 ? x : null);
  const get = (key, path, parse) => cached(key, 1800, async () => parse(await cmcPage(path))).then(fresh).catch((e) => { console.error('[sentiment]', e.message); return null; });
  const [altcoin, fearGreed] = await Promise.all([get('cmc:alt', 'altcoin-season-index', parseAltcoinIndex), get('cmc:fng', 'fear-and-greed-index', parseFearGreed)]);
  return { altcoin, fearGreed, source: 'CoinMarketCap' };
}

export async function getBnbUsd() {
  const m = await getMarket();
  if (!m?.bnb?.usd) throw new Error('BNB price unavailable');
  return m.bnb.usd;
}

export function getTopBscCoins(limit = 25) {
  return cached(`cg:bsc-top:${limit}`, 300, async () => {
    const rows = await fetchJson(`${CG}/coins/markets?vs_currency=usd&category=binance-smart-chain&order=market_cap_desc&per_page=${limit}&page=1&sparkline=false&price_change_percentage=24h`, { headers: cgHeaders() });
    return rows.map((c) => ({ id: c.id, symbol: String(c.symbol).toUpperCase(), name: c.name, image: c.image, price: c.current_price, change24h: c.price_change_percentage_24h, marketCap: c.market_cap, volume24h: c.total_volume, rank: c.market_cap_rank }));
  });
}

// ---------------- DexScreener (live pair data) ----------------
const DS = 'https://api.dexscreener.com';

function pairToToken(p, wantAddr) {
  const base = p.baseToken || {};
  return {
    chain: Object.values(CHAINS).find((c) => c.dex === p.chainId)?.key || p.chainId,
    address: base.address || wantAddr,
    name: base.name, symbol: base.symbol,
    priceUsd: num(p.priceUsd),
    change: { m5: num(p.priceChange?.m5), h1: num(p.priceChange?.h1), h6: num(p.priceChange?.h6), h24: num(p.priceChange?.h24) },
    liquidityUsd: num(p.liquidity?.usd),
    volume24h: num(p.volume?.h24),
    txns24h: (p.txns?.h24?.buys || 0) + (p.txns?.h24?.sells || 0),
    buys24h: p.txns?.h24?.buys || 0, sells24h: p.txns?.h24?.sells || 0,
    fdv: num(p.fdv), marketCap: num(p.marketCap) ?? num(p.fdv),
    pairAddress: p.pairAddress, dex: p.dexId, quote: p.quoteToken?.symbol, pairUrl: p.url,
    createdAt: p.pairCreatedAt || null,
    image: p.info?.imageUrl || null,
    websites: (p.info?.websites || []).map((w) => w.url),
    socials: (p.info?.socials || []).map((s) => ({ type: s.type, url: s.url })),
  };
}

// Best (most liquid) pair per base token, for up to 30 addresses of one chain.
// DexScreener is primary. Any token it omits, or every token if it errors or rate-limits,
// is filled from GeckoTerminal so thin tokens never show up as "no pair".
export async function dexTokens(chainKey, addresses) {
  const chain = CHAINS[chainKey];
  if (!chain || !addresses.length) return {};
  const out = {};
  for (let i = 0; i < addresses.length; i += 30) {
    const batch = addresses.slice(i, i + 30);
    const key = `ds:${chain.dex}:${batch.map(lc).sort().join(',')}`;
    let pairs = [];
    if (chain.dex) try { pairs = await cached(key, 45, () => fetchJson(`${DS}/tokens/v1/${chain.dex}/${batch.join(',')}`)); } catch { /* fall back below */ }
    for (const p of pairs || []) {
      const a = lc(p.baseToken?.address);
      if (!batch.some((x) => lc(x) === a)) continue;
      const liq = p.liquidity?.usd || 0;
      if (!out[a] || liq > (out[a]._liq || 0)) out[a] = { ...pairToToken(p), _liq: liq };
    }
    const missing = batch.filter((x) => !out[lc(x)]);
    if (missing.length && chain.gt) Object.assign(out, await gtTokens(chainKey, missing).catch(() => ({})));
  }
  for (const v of Object.values(out)) delete v._liq;
  return out;
}

async function gtTokens(chainKey, addresses) {
  const chain = CHAINS[chainKey];
  const out = {};
  const key = `gt:multi:${chain.gt}:${addresses.map(lc).sort().join(',')}`;
  const d = await cached(key, 60, () => fetchJson(`${GT}/networks/${chain.gt}/tokens/multi/${addresses.join(',')}?include=top_pools`));
  const pools = new Map((d?.included || []).filter((i) => i.type === 'pool').map((p) => [p.id, p.attributes]));
  for (const t of d?.data || []) {
    const a = t.attributes || {};
    const pa = pools.get(t.relationships?.top_pools?.data?.[0]?.id);
    if (num(a.price_usd) == null) continue;
    const orig = addresses.find((x) => lc(x) === lc(a.address)) || a.address;
    out[lc(a.address)] = {
      chain: chainKey, address: orig, name: a.name, symbol: a.symbol, priceUsd: num(a.price_usd),
      change: { m5: num(pa?.price_change_percentage?.m5), h1: num(pa?.price_change_percentage?.h1), h6: num(pa?.price_change_percentage?.h6), h24: num(pa?.price_change_percentage?.h24) },
      liquidityUsd: num(pa?.reserve_in_usd) ?? num(a.total_reserve_in_usd), volume24h: num(a.volume_usd?.h24),
      txns24h: (pa?.transactions?.h24?.buys || 0) + (pa?.transactions?.h24?.sells || 0),
      buys24h: pa?.transactions?.h24?.buys || 0, sells24h: pa?.transactions?.h24?.sells || 0,
      fdv: num(a.fdv_usd), marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      pairAddress: pa?.address || null, dex: null, quote: null,
      pairUrl: pa?.address ? `https://www.geckoterminal.com/${chain.gt}/pools/${pa.address}` : null,
      createdAt: pa?.pool_created_at ? Date.parse(pa.pool_created_at) : null,
      image: a.image_url && !String(a.image_url).includes('missing') ? a.image_url : null,
      websites: [], socials: [],
    };
  }
  return out;
}

export function dexSearch(q) {
  return cached(`ds:search:${lc(q)}`, 60, async () => {
    const d = await fetchJson(`${DS}/latest/dex/search?q=${encodeURIComponent(q)}`);
    const best = {};
    for (const p of d.pairs || []) {
      const chain = Object.values(CHAINS).find((c) => c.dex === p.chainId);
      if (!chain) continue;
      const k = `${chain.key}:${lc(p.baseToken?.address)}`;
      if (!best[k] || (p.liquidity?.usd || 0) > (best[k].liquidity?.usd || 0)) best[k] = p;
    }
    return Object.values(best).sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)).slice(0, 10).map((p) => pairToToken(p));
  });
}

// One call that finds every chain where an address has a live pair.
export function dexAcross(address) {
  return cached(`ds:across:${lc(address)}`, 60, async () => {
    const d = await fetchJson(`${DS}/latest/dex/tokens/${encodeURIComponent(address)}`);
    const best = {};
    for (const p of d.pairs || []) {
      const chain = Object.values(CHAINS).find((c) => c.dex === p.chainId);
      if (!chain || lc(p.baseToken?.address) !== lc(address)) continue;
      best[chain.key] = Math.max(best[chain.key] || 0, p.liquidity?.usd || 0);
    }
    return Object.entries(best).sort((a, b) => b[1] - a[1]).map(([chain, liquidityUsd]) => ({ chain, liquidityUsd }));
  });
}

// ---------------- GeckoTerminal (pool lists, charts) ----------------
const GT = 'https://api.geckoterminal.com/api/v2';

function poolToRow(pool, included, chainKey) {
  const a = pool.attributes;
  const baseId = pool.relationships?.base_token?.data?.id || '';
  const address = baseId.startsWith(`${CHAINS[chainKey].gt}_`) ? baseId.slice(CHAINS[chainKey].gt.length + 1) : baseId.split('_').pop();
  const tok = (included || []).find((i) => i.id === baseId)?.attributes;
  const name = tok?.name || String(a.name || '').split(' / ')[0];
  return {
    chain: chainKey, address, name, symbol: tok?.symbol || name,
    priceUsd: num(a.base_token_price_usd),
    change: { m5: num(a.price_change_percentage?.m5), h1: num(a.price_change_percentage?.h1), h6: num(a.price_change_percentage?.h6), h24: num(a.price_change_percentage?.h24) },
    liquidityUsd: num(a.reserve_in_usd), volume24h: num(a.volume_usd?.h24),
    txns24h: (a.transactions?.h24?.buys || 0) + (a.transactions?.h24?.sells || 0),
    buys24h: a.transactions?.h24?.buys || 0, sells24h: a.transactions?.h24?.sells || 0,
    fdv: num(a.fdv_usd), marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
    pairAddress: a.address, createdAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
    image: tok?.image_url && !String(tok.image_url).includes('missing') ? tok.image_url : null,
  };
}

export function gtPools(chainKey, kind) {
  const chain = CHAINS[chainKey];
  const path = { trending: 'trending_pools', new: 'new_pools', top: 'pools?sort=h24_volume_usd_desc' }[kind];
  if (!chain || !path) throw new Error('bad pool list');
  if (!chain.gt) return Promise.resolve([]);
  const url = `${GT}/networks/${chain.gt}/${path}${path.includes('?') ? '&' : '?'}include=base_token`;
  return cached(`gt:${chainKey}:${kind}`, 60, async () => {
    try {
      const d = await fetchJson(url);
      const seen = new Set();
      const rows = [];
      for (const p of d.data || []) {
        const row = poolToRow(p, d.included, chainKey);
        if (!row.address || seen.has(lc(row.address))) continue;
        seen.add(lc(row.address));
        rows.push(row);
      }
      if (rows.length) return rows;
      throw new Error('empty');
    } catch (e) {
      // GeckoTerminal is rate limited or down: build the same list from DexScreener instead.
      const rows = await dexList(chainKey, kind);
      if (!rows.length) throw e;
      return rows;
    }
  });
}

// DexScreener has no pool lists, but it publishes boosted and newly profiled tokens per chain.
async function dexList(chainKey, kind) {
  const chain = CHAINS[chainKey];
  const feeds = kind === 'new' ? ['token-profiles/latest/v1', 'token-boosts/latest/v1'] : kind === 'trending' ? ['token-boosts/top/v1', 'token-boosts/latest/v1'] : ['token-boosts/top/v1', 'token-profiles/latest/v1'];
  const addrs = [];
  for (const f of feeds) {
    const list = await cached(`ds:feed:${f}`, 120, () => fetchJson(`${DS}/${f}`)).catch(() => []);
    for (const t of list || []) if (t.chainId === chain.dex && t.tokenAddress && !addrs.includes(t.tokenAddress)) addrs.push(t.tokenAddress);
  }
  const mk = await dexTokens(chainKey, addrs.slice(0, 30)).catch(() => ({}));
  const rows = Object.values(mk).filter((r) => r.priceUsd != null);
  if (kind === 'new') rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  else rows.sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0));
  return rows;
}

// Chart fallback: when GeckoTerminal will not answer, draw a rough line from DexScreener's
// price changes (5m, 1h, 6h, 24h). Marked as approximate so the page can say so.
async function approxCandles(chainKey, pool, tf) {
  const chain = CHAINS[chainKey];
  if (!chain.dex) return [];
  const d = await cached(`ds:pair:${chain.dex}:${lc(pool)}`, 60, () => fetchJson(`${DS}/latest/dex/pairs/${chain.dex}/${pool}`));
  const p = (d?.pairs || [])[0];
  const price = num(p?.priceUsd);
  if (!p || price == null) return [];
  const now = Date.now(), pc = p.priceChange || {};
  const at = (ms, chg) => (chg == null ? null : { t: now - ms, c: price / (1 + Number(chg) / 100) });
  const pts = [at(864e5, pc.h24), at(216e5, pc.h6), at(36e5, pc.h1), at(3e5, pc.m5), { t: now, c: price }].filter(Boolean).sort((a, b) => a.t - b.t);
  const span = { '1H': 36e5, '24H': 864e5, '7D': 864e5, '30D': 864e5 }[tf] || 864e5;
  return pts.filter((x) => now - x.t <= span + 1).map((x) => ({ t: x.t, o: x.c, h: x.c, l: x.c, c: x.c, v: 0, approx: true }));
}

// GeckoTerminal skips intervals with no trades. Thin tokens then show a handful of dots, so
// carry the last close forward to draw a continuous line.
function fillGaps(raw, cfg) {
  if (raw.length < 1) return raw;
  const step = ({ minute: 60, hour: 3600 }[cfg[0]] * cfg[1]) * 1000;
  const end = Math.floor(Date.now() / step) * step, start = end - (cfg[2] - 1) * step;
  const byT = new Map(raw.map((c) => [Math.floor(c.t / step) * step, c]));
  const out = [];
  let last = raw.find((c) => c.t >= start) ? null : raw[raw.length - 1];
  for (let t = start; t <= end; t += step) {
    const c = byT.get(t);
    if (c) { out.push(c); last = c; } else if (last) out.push({ t, o: last.c, h: last.c, l: last.c, c: last.c, v: 0 });
  }
  return out;
}

export function gtOhlcv(chainKey, pool, tf = '24H') {
  const chain = CHAINS[chainKey];
  const cfg = { '1H': ['minute', 1, 60], '24H': ['minute', 15, 96], '7D': ['hour', 1, 168], '30D': ['hour', 4, 180] }[tf] || ['hour', 1, 72];
  return cached(`gt:ohlcv:${chainKey}:${lc(pool)}:${tf}`, 120, async () => {
    let d;
    try { d = await fetchJson(`${GT}/networks/${chain.gt}/pools/${pool}/ohlcv/${cfg[0]}?aggregate=${cfg[1]}&limit=${cfg[2]}&currency=usd`); }
    catch (e) { const a = await approxCandles(chainKey, pool, tf).catch(() => []); if (a.length > 1) return a; throw e; }
    const list = d?.data?.attributes?.ohlcv_list || [];
    const raw = list.map((r) => ({ t: r[0] * 1000, o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] })).sort((a, b) => a.t - b.t);
    return fillGaps(raw, cfg);
  });
}

// All-time high and low from the pool's daily candles (up to about 2.7 years, or the pool's whole life if younger).
export function gtAthAtl(chainKey, pool) {
  const chain = CHAINS[chainKey];
  return cached(`gt:ath:${chainKey}:${lc(pool)}`, 600, async () => {
    const d = await fetchJson(`${GT}/networks/${chain.gt}/pools/${pool}/ohlcv/day?aggregate=1&limit=1000&currency=usd`);
    const rows = (d?.data?.attributes?.ohlcv_list || []).map((r) => ({ t: r[0] * 1000, h: Number(r[2]), l: Number(r[3]) })).filter((r) => r.h > 0 && r.l > 0);
    if (!rows.length) return null;
    const hi = rows.reduce((a, r) => (r.h > a.h ? r : a), rows[0]);
    const lo = rows.reduce((a, r) => (r.l < a.l ? r : a), rows[0]);
    const first = rows.reduce((a, r) => Math.min(a, r.t), rows[0].t);
    return { ath: { price: hi.h, t: hi.t }, atl: { price: lo.l, t: lo.t }, since: first, days: rows.length };
  });
}

// Token profile from GeckoTerminal: description, logo, links, categories, holder count.
// Rate limited and optional, so a failure just means a thinner profile.
export function gtInfo(chainKey, address) {
  const chain = CHAINS[chainKey];
  if (!chain.gt) return Promise.resolve(null);
  return cached(`gt:info:${chainKey}:${lc(address)}`, 3600, async () => {
    const d = await fetchJson(`${GT}/networks/${chain.gt}/tokens/${address}/info`, { timeoutMs: 9000 });
    const a = d?.data?.attributes;
    if (!a) return {};
    const social = [];
    if (a.twitter_handle) social.push({ type: 'twitter', url: `https://x.com/${a.twitter_handle}` });
    if (a.telegram_handle) social.push({ type: 'telegram', url: `https://t.me/${a.telegram_handle}` });
    if (a.discord_url) social.push({ type: 'discord', url: a.discord_url });
    return {
      image: a.image?.large || a.image_url || null, description: a.description || null,
      websites: (a.websites || []).filter(Boolean), socials: social, categories: a.categories || [],
      gtScore: num(a.gt_score), verified: Boolean(a.gt_verified), holders: num(a.holders?.count),
      holderDistribution: a.holders?.distribution_percentage || null, coingeckoId: a.coingecko_coin_id || null,
      developer: a.developer_address || null, developerPct: num(a.developer_holding_percentage),
    };
  }).then((v) => (v && Object.keys(v).length ? v : null));
}

// Every trading pair for a token (best liquidity first), from DexScreener.
export async function dexPairs(chainKey, address) {
  const chain = CHAINS[chainKey];
  if (!chain.dex) return [];
  const pairs = await cached(`ds:pairs:${chain.dex}:${lc(address)}`, 60, () => fetchJson(`${DS}/tokens/v1/${chain.dex}/${address}`));
  return (pairs || []).filter((p) => lc(p.baseToken?.address) === lc(address)).map((p) => ({
    dex: p.dexId, version: (p.labels || [])[0] || null, quote: p.quoteToken?.symbol, pairAddress: p.pairAddress, url: p.url,
    liquidityUsd: num(p.liquidity?.usd), volume24h: num(p.volume?.h24), priceUsd: num(p.priceUsd), createdAt: p.pairCreatedAt || null,
    txns24h: (p.txns?.h24?.buys || 0) + (p.txns?.h24?.sells || 0),
  })).sort((a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0)).slice(0, 8);
}

// ---------------- GoPlus (contract security) ----------------
const GP = 'https://api.gopluslabs.io/api/v1/token_security';

// The free GoPlus API only answers for the FIRST address of a multi-address request, so each
// address is requested on its own (limited concurrency) and cached for 30 minutes.
// Solana security data has different fields. It is mapped onto the same shape the EVM checks use,
// so the safety score, holder map and analyst report work unchanged.
export function normalizeSolana(r) {
  if (!r || !Object.keys(r).length) return {};
  const on = (x) => x && (x.status === '1' || x.status === 1);
  const auth = (x) => (x?.authority || [])[0]?.address || '';
  const fee = r.transfer_fee?.current_fee_rate?.fee_rate;
  const taxFrac = fee != null && fee !== '' ? Number(fee) / 10000 : 0;
  const meta = r.metadata || {};
  const dex = (r.dex || []).map((d) => ({ pair: d.id, name: d.dex_name, liquidity: d.tvl, liquidity_type: 'SPL' }));
  return {
    token_name: meta.name, token_symbol: meta.symbol, description: meta.description,
    total_supply: r.total_supply, holder_count: r.holder_count,
    is_honeypot: '0', cannot_sell_all: on(r.non_transferable) ? '1' : '0',
    is_mintable: on(r.mintable) ? '1' : '0',
    owner_address: auth(r.mintable) || auth(r.freezable) || '',
    transfer_pausable: on(r.freezable) ? '1' : '0',
    hidden_owner: on(r.balance_mutable_authority) ? '1' : '0',
    selfdestruct: on(r.closable) ? '1' : '0',
    is_open_source: '1', is_proxy: '0',
    buy_tax: String(taxFrac), sell_tax: String(taxFrac), slippage_modifiable: on(r.transfer_fee_upgradable) ? '1' : '0',
    creator_address: (r.creators || [])[0]?.address || '', creator_percent: '0',
    holders: (r.holders || []).map((h) => ({ address: h.account, percent: h.percent, is_locked: h.is_locked, tag: h.tag, is_contract: 0, locked_detail: h.locked_detail })),
    lp_holders: (r.lp_holders || []).map((h) => ({ address: h.account, percent: h.percent, is_locked: h.is_locked, tag: h.tag, locked_detail: h.locked_detail })),
    dex, trusted_token: r.trusted_token, metadata_mutable: on(r.metadata_mutable) ? '1' : '0', _solana: true,
  };
}

async function goplusOne(chain, address) {
  const sol = chain.key === 'solana';
  const cased = sol || chain.type === 'tron', a = cased ? address : lc(address);
  return cached(`gp:${chain.goplus}:${lc(address)}`, 1800, async () => {
    const url = sol ? `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${a}` : `${GP}/${chain.goplus}?contract_addresses=${a}`;
    const d = await fetchJson(url, { timeoutMs: 12000 });
    if (d.code !== 1) throw new Error(`GoPlus: ${d.message}`);
    const rec = d.result?.[a] || (cased ? Object.values(d.result || {})[0] : null) || {};
    return sol ? normalizeSolana(rec) : rec;
  });
}

export async function goplus(chainKey, addresses) {
  const chain = CHAINS[chainKey];
  if (!chain || !chain.goplus || !addresses.length) return {};
  const list = [...new Map(addresses.map((x) => [lc(x), x])).values()];
  const out = {};
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const a = list[i++];
      try { const r = await goplusOne(chain, a); if (r && Object.keys(r).length) out[lc(a)] = r; } catch { /* leave unscored */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  return out;
}

// ---------------- Twelve Data (stocks) ----------------
const TD = 'https://api.twelvedata.com';

// Twelve Data's "basic" plan allows 8 credits a minute and 800 a day. One credit per symbol.
// Calls queue behind a one-minute window so bursts wait instead of failing, and results are cached
// for a long time so the daily budget is shared by every visitor.
const tdWindow = [];
async function tdBudget(credits) {
  const LIMIT = 8, MAX_WAIT = 22000, started = Date.now();
  for (;;) {
    const now = Date.now();
    while (tdWindow.length && now - tdWindow[0].t > 60000) tdWindow.shift();
    const used = tdWindow.reduce((a, e) => a + e.c, 0);
    if (used + credits <= LIMIT) { tdWindow.push({ t: now, c: credits }); return; }
    const wait = tdWindow[0] ? 60000 - (now - tdWindow[0].t) + 150 : 500;
    if (now - started + wait > MAX_WAIT) throw Object.assign(new Error('The market data provider is busy. Try again in a minute.'), { status: 429, code: 'stocks_busy' });
    await sleepMs(Math.min(wait, 2500));
  }
}
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

async function tdGet(path, params, ttl, credits = 1) {
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) throw Object.assign(new Error('Market data is not configured'), { status: 503, code: 'stocks_unconfigured' });
  const qs = new URLSearchParams({ ...params, apikey: key }).toString();
  return cached(`td:${path}:${new URLSearchParams(params).toString()}`, ttl, async () => {
    await tdBudget(credits);
    let d;
    try { d = await fetchJson(`${TD}/${path}?${qs}`, { timeoutMs: 12000 }); }
    catch (e) {
      if (/HTTP 429/.test(e.message)) throw Object.assign(new Error('The market data provider is busy. Try again in a minute.'), { status: 429, code: 'stocks_busy' });
      throw e;
    }
    if (d?.status === 'error' || (d?.code && d?.message && !d.symbol && !d.meta)) {
      const busy = d.code === 429;
      throw Object.assign(new Error(d.code === 401 ? 'The Twelve Data API key was rejected' : busy ? 'The market data provider is busy. Try again in a minute.' : (d.message || 'Market data error')), { status: busy ? 429 : 502, code: d.code === 401 ? 'stocks_key_invalid' : busy ? 'stocks_busy' : 'stocks_error' });
    }
    return d;
  });
}

// One request for many symbols (costs one credit per symbol). Returns { SYMBOL: quote }.
export async function tdQuotes(symbols, ttl = 1800) {
  const list = [...new Set(symbols)];
  const d = await tdGet('quote', { symbol: list.join(',') }, ttl, list.length);
  const out = {};
  if (list.length === 1) { if (d.symbol) out[d.symbol] = d; return out; }
  for (const k of list) if (d[k] && d[k].symbol && d[k].status !== 'error') out[k] = d[k];
  return out;
}

export const tdQuote = (symbol) => tdGet('quote', { symbol }, 900);
export const tdSeries = (symbol, outputsize = 260) => tdGet('time_series', { symbol, interval: '1day', outputsize: String(outputsize) }, 14400);
export const tdSearch = (q) => tdGet('symbol_search', { symbol: q, outputsize: '8' }, 3600);
