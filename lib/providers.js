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
export async function dexTokens(chainKey, addresses) {
  const chain = CHAINS[chainKey];
  if (!chain || !addresses.length) return {};
  const out = {};
  for (let i = 0; i < addresses.length; i += 30) {
    const batch = addresses.slice(i, i + 30);
    const key = `ds:${chain.dex}:${batch.map(lc).sort().join(',')}`;
    const pairs = await cached(key, 45, () => fetchJson(`${DS}/tokens/v1/${chain.dex}/${batch.join(',')}`));
    for (const p of pairs || []) {
      const a = lc(p.baseToken?.address);
      if (!batch.some((x) => lc(x) === a)) continue;
      const liq = p.liquidity?.usd || 0;
      if (!out[a] || liq > (out[a]._liq || 0)) out[a] = { ...pairToToken(p), _liq: liq };
    }
  }
  for (const v of Object.values(out)) delete v._liq;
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

// ---------------- GeckoTerminal (pool lists, charts) ----------------
const GT = 'https://api.geckoterminal.com/api/v2';

function poolToRow(pool, included, chainKey) {
  const a = pool.attributes;
  const baseId = pool.relationships?.base_token?.data?.id || '';
  const address = baseId.split('_').pop();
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
  const url = `${GT}/networks/${chain.gt}/${path}${path.includes('?') ? '&' : '?'}include=base_token`;
  return cached(`gt:${chainKey}:${kind}`, 60, async () => {
    const d = await fetchJson(url);
    const seen = new Set();
    const rows = [];
    for (const p of d.data || []) {
      const row = poolToRow(p, d.included, chainKey);
      if (!row.address || seen.has(lc(row.address))) continue;
      seen.add(lc(row.address));
      rows.push(row);
    }
    return rows;
  });
}

export function gtOhlcv(chainKey, pool, tf = '24H') {
  const chain = CHAINS[chainKey];
  const cfg = { '1H': ['minute', 1, 60], '24H': ['minute', 15, 96], '7D': ['hour', 1, 168], '30D': ['hour', 4, 180] }[tf] || ['hour', 1, 72];
  return cached(`gt:ohlcv:${chainKey}:${lc(pool)}:${tf}`, 120, async () => {
    const d = await fetchJson(`${GT}/networks/${chain.gt}/pools/${pool}/ohlcv/${cfg[0]}?aggregate=${cfg[1]}&limit=${cfg[2]}&currency=usd`);
    const list = d?.data?.attributes?.ohlcv_list || [];
    return list.map((r) => ({ t: r[0] * 1000, o: r[1], h: r[2], l: r[3], c: r[4], v: r[5] })).sort((a, b) => a.t - b.t);
  });
}

// ---------------- GoPlus (contract security) ----------------
const GP = 'https://api.gopluslabs.io/api/v1/token_security';

// The free GoPlus API only answers for the FIRST address of a multi-address request, so each
// address is requested on its own (limited concurrency) and cached for 30 minutes.
async function goplusOne(chain, address) {
  const a = lc(address);
  return cached(`gp:${chain.goplus}:${a}`, 1800, async () => {
    const d = await fetchJson(`${GP}/${chain.goplus}?contract_addresses=${a}`, { timeoutMs: 12000 });
    if (d.code !== 1) throw new Error(`GoPlus: ${d.message}`);
    return d.result?.[a] || {};
  });
}

export async function goplus(chainKey, addresses) {
  const chain = CHAINS[chainKey];
  if (!chain || !addresses.length) return {};
  const list = [...new Set(addresses.map(lc))];
  const out = {};
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const a = list[i++];
      try { const r = await goplusOne(chain, a); if (r && Object.keys(r).length) out[a] = r; } catch { /* leave unscored */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
  return out;
}

// ---------------- Twelve Data (stocks) ----------------
const TD = 'https://api.twelvedata.com';

async function tdGet(path, params, ttl) {
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) throw Object.assign(new Error('Stock data is not configured'), { status: 503, code: 'stocks_unconfigured' });
  const qs = new URLSearchParams({ ...params, apikey: key }).toString();
  return cached(`td:${path}:${new URLSearchParams(params).toString()}`, ttl, async () => {
    const d = await fetchJson(`${TD}/${path}?${qs}`, { timeoutMs: 12000 });
    if (d?.status === 'error') {
      throw Object.assign(new Error(d.code === 401 ? 'The Twelve Data API key was rejected' : (d.message || 'Stock data error')), { status: d.code === 429 ? 429 : 502, code: d.code === 401 ? 'stocks_key_invalid' : 'stocks_error' });
    }
    return d;
  });
}

export const tdQuote = (symbol) => tdGet('quote', { symbol }, 300);
export const tdSeries = (symbol, outputsize = 260) => tdGet('time_series', { symbol, interval: '1day', outputsize: String(outputsize) }, 900);
export const tdSearch = (q) => tdGet('symbol_search', { symbol: q, outputsize: '8' }, 3600);
