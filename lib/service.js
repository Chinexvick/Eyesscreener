// Combines the data providers into the shapes the website uses.
import { CHAINS, ENABLED_CHAINS, OFFICIAL_TOKENS, lc, isAddress, addressKind } from './config.js';
import { hasDatabase, query } from './db.js';
import { getSettings } from './settings.js';
import { profilesFor } from './profiles.js';
import { topVoted } from './votes.js';
import { dexTokens, gtPools, goplus, dexSearch, gtInfo, dexPairs, dexAcross } from './providers.js';
import { analyse, signalScore } from './risk.js';
import { readContract, readToken, recentWhaleMoves } from './onchain.js';
import { buildDetails } from './details.js';
import { logoList } from './logos.js';
import { buildDeep } from './deep.js';

export function officialFor(chainKey) {
  return OFFICIAL_TOKENS.filter((t) => t.chain === chainKey && t.address && !t.pending);
}
// The green badge is a choice the admin makes per token. Order and listing do not depend on it.
const isGreen = async (chain, address) => (await getSettings()).green.has(lc(`${chain}:${address}`));
export const officialByAddress = (chainKey, address) =>
  OFFICIAL_TOKENS.find((t) => t.chain === chainKey && t.address && lc(t.address) === lc(address));

export async function communityListings() {
  if (!hasDatabase()) return [];
  try { return await query(`SELECT * FROM listings WHERE status = 'live' ORDER BY created_at DESC LIMIT 200`); } catch (e) { console.error('[listings] query failed:', e.message); return []; }
}

export async function listingMeta(chainKey, address) {
  const off = officialByAddress(chainKey, address);
  const p = hasDatabase() ? (await profilesFor([{ address }]))(chainKey, address) : null;
  // What the owner or the admin saved on the token's profile comes before everything else.
  const own = (m) => (p ? { ...m, logo: p.logo_url || m.logo, tagline: p.description || m.tagline, banner: p.banner_url || m.banner, profileBanner: p.banner_url, website: p.website || m.website, twitter: p.twitter || m.twitter, telegram: p.telegram || m.telegram, discord: p.discord } : m);
  if (off) return own({ official: await isGreen(chainKey, address), listed: true, name: off.name, symbol: off.symbol, logo: off.logo, tagline: off.tagline, banner: off.banner, slug: off.slug });
  if (!hasDatabase()) return null;
  try {
    const rows = await query(`SELECT * FROM listings WHERE chain = $1 AND lower(address) = $2 AND status = 'live'`, [chainKey, lc(address)]);
    const l = rows[0];
    if (l) return own({ official: await isGreen(chainKey, address), listed: true, name: l.name, symbol: l.symbol, logo: l.logo_url, tagline: l.description, website: l.website, twitter: l.twitter, telegram: l.telegram });
  } catch { /* ignore */ }
  return p ? own({ official: false, listed: false }) : null;
}

function logoFields(chain, address, ...cands) {
  const l = logoList(chain, address, ...cands);
  return { logo: l[0] || null, logoAlts: l.slice(1) };
}
export { logoFields };

// Pool feeds often lack token images; DexScreener usually has them.
async function fillImages(chainKey, rows) {
  const missing = rows.filter((r) => !r.image).map((r) => r.address);
  if (!missing.length) return;
  const mk = await dexTokens(chainKey, missing).catch(() => ({}));
  for (const r of rows) if (!r.image && mk[lc(r.address)]?.image) r.image = mk[lc(r.address)].image;
}

function riskView(a) { return a ? { level: a.level, score: a.score } : null; }

// Normalised row used by tables.
export function toRow(market, meta, secRecord) {
  const a = analyse({ sec: secRecord, market, name: market?.name, symbol: market?.symbol });
  const safety = a.score;
  return {
    chain: market.chain, address: market.address,
    name: meta?.name || market.name, symbol: meta?.symbol || market.symbol,
    ...logoFields(market.chain, market.address, meta?.logo, market.image),
    priceUsd: market.priceUsd, change24h: market.change?.h24 ?? null, change1h: market.change?.h1 ?? null,
    liquidityUsd: market.liquidityUsd, volume24h: market.volume24h, txns24h: market.txns24h,
    marketCap: market.marketCap, fdv: market.fdv, createdAt: market.createdAt, pairAddress: market.pairAddress,
    listed: Boolean(meta?.listed), official: Boolean(meta?.official),
    risk: riskView(a), signal: signalScore({ market, safety }),
    tags: a.flags.filter((f) => f.status !== 'good').map((f) => ({ id: f.id, tag: f.tag, status: f.status })),
  };
}

// Listed tokens (official first, then community listings) with live data.
async function activeBoosts(chainKey) {
  try {
    const rows = await query(`SELECT DISTINCT ON (chain, lower(address)) chain, address, name, symbol, logo_url, usd::float AS usd, ends_at FROM boosts WHERE ends_at > now() ORDER BY chain, lower(address), ends_at DESC`);
    return rows.filter((b) => !chainKey || b.chain === chainKey);
  } catch { return []; }
}

export async function listedRows(chainKey, withBoosts = false) {
  const community = (await communityListings()).filter((l) => !chainKey || l.chain === chainKey);
  const boosts = withBoosts ? await activeBoosts(chainKey) : [];
  const boostOf = (c, a) => boosts.find((b) => b.chain === c && lc(b.address) === lc(a));
  const entries = [
    ...OFFICIAL_TOKENS.filter((t) => t.address && !t.pending && (!chainKey || t.chain === chainKey)).map((t) => ({ chain: t.chain, address: t.address, meta: { listed: true, name: t.name, symbol: t.symbol, logo: t.logo, slug: t.slug, flagship: t.flagship, banner: t.banner } })),
    ...community.filter((l) => !officialByAddress(l.chain, l.address)).map((l) => ({ chain: l.chain, address: l.address, meta: { listed: true, name: l.name, symbol: l.symbol, logo: l.logo_url } })),
  ];
  for (const b of boosts) if (!entries.some((e) => e.chain === b.chain && lc(e.address) === lc(b.address))) entries.push({ chain: b.chain, address: b.address, meta: { official: false, listed: false, name: b.name, symbol: b.symbol, logo: b.logo_url } });
  const [prof, { green }] = await Promise.all([profilesFor(entries), getSettings()]);
  for (const e of entries) { e.meta.official = e.meta.listed && green.has(lc(`${e.chain}:${e.address}`)); e.boost = boostOf(e.chain, e.address); e.meta.logo = prof(e.chain, e.address)?.logo_url || e.meta.logo; }
  const byChain = {};
  for (const e of entries) (byChain[e.chain] ||= []).push(e);
  const out = [];
  await Promise.all(Object.entries(byChain).map(async ([ck, list]) => {
    const addrs = list.map((e) => e.address);
    const [mk, sec] = await Promise.all([dexTokens(ck, addrs).catch(() => ({})), goplus(ck, addrs).catch(() => ({}))]);
    for (const e of list) {
      const m = mk[lc(e.address)] || { chain: ck, address: e.address, name: e.meta.name, symbol: e.meta.symbol, priceUsd: null, change: {}, liquidityUsd: null, volume24h: null, txns24h: 0 };
      const row = toRow(m, e.meta, sec[lc(e.address)]);
      row.noPair = m.priceUsd == null;
      row.flagship = Boolean(e.meta.flagship); row.banner = e.meta.banner || null;
      row.boosted = Boolean(e.boost); row.boostUsd = e.boost?.usd || 0; row.boostEndsAt = e.boost?.ends_at || null;
      out.push(row);
    }
  }));
  // Official tokens keep the order they have in the config (EYES, PLEKO, ZUBA, GRACIA ...), community listings follow.
  const rank = (r) => { const i = OFFICIAL_TOKENS.findIndex((t) => t.chain === r.chain && t.address && lc(t.address) === lc(r.address)); return i < 0 ? 1e6 : i; };
  return out.sort((a, b) => (rank(a) - rank(b)) || ((b.liquidityUsd || 0) - (a.liquidityUsd || 0)));
}

// The sponsored slots: $EYES always, then every token with a running boost. Shown with an "Ad" label.
export async function adRows() {
  const rows = (await listedRows(null, true)).filter((r) => r.flagship || r.boosted);
  return rows.sort((a, b) => (Number(b.flagship) - Number(a.flagship)) || (b.boostUsd - a.boostUsd))
    .map((r) => ({ chain: r.chain, address: r.address, name: r.name, symbol: r.symbol, logo: r.logo, logoAlts: r.logoAlts, priceUsd: r.priceUsd, change24h: r.change24h, marketCap: r.marketCap, liquidityUsd: r.liquidityUsd, volume24h: r.volume24h, txns24h: r.txns24h, signal: r.signal, flagship: r.flagship, risk: r.risk, endsAt: r.boostEndsAt }));
}

// Trending and Top Gainers start with the listed tokens ($EYES first, then paid boosts). When that is a short
// list, as on a chain with no listings yet, it is filled up with what is really trending on the chain's DEXes.
const BOARD_MIN = 20;
export async function listedBoard(chainKey, kind) {
  const [mine, eyes] = await Promise.all([listedRows(chainKey, kind !== 'gainers'), chainKey && kind !== 'gainers' && !OFFICIAL_TOKENS.some((t) => t.flagship && t.chain === chainKey) ? listedRows(OFFICIAL_TOKENS.find((t) => t.flagship)?.chain).catch(() => []) : []]);
  // A token that paid stays visible even if its market data is briefly missing.
  const rows = sortBoard([...eyes.filter((r) => r.flagship), ...mine].filter((r) => !r.noPair || (kind !== 'gainers' && (r.flagship || r.boosted))), kind);
  if (rows.length >= BOARD_MIN) return rows;
  const pools = (await Promise.all((chainKey ? [chainKey] : ['bsc', 'ethereum', 'solana', 'base']).map((k) => poolRows(k, kind).catch(() => [])))).map((l) => l.filter((r) => kind !== 'gainers' || (r.change24h || 0) > 0));
  const have = new Set(rows.map((r) => `${r.chain}:${lc(r.address)}`));
  const more = [];
  for (let i = 0; i < 20; i++) for (const l of pools) if (l[i] && !have.has(`${l[i].chain}:${lc(l[i].address)}`)) { have.add(`${l[i].chain}:${lc(l[i].address)}`); more.push(l[i]); }
  return [...rows, ...more.slice(0, BOARD_MIN - rows.length)];
}
function sortBoard(rows, kind) {
  if (kind === 'gainers') return rows.sort((a, b) => (Number(b.flagship) - Number(a.flagship)) || ((b.change24h ?? -999) - (a.change24h ?? -999)));
  const heat = (r) => (r.volume24h || 0) + (r.txns24h || 0) * 20;
  // $EYES first, then paid boosts (bigger tier first), then everyone else by activity.
  return rows.sort((a, b) => (Number(b.flagship) - Number(a.flagship)) || (Number(b.boosted) - Number(a.boosted)) || (b.boostUsd - a.boostUsd) || (heat(b) - heat(a)));
}

// Pool-based lists (trending / new / gainers / volume) with security scores attached.
export async function poolRows(chainKey, kind) {
  const base = { trending: 'trending', new: 'new', gainers: 'top', volume: 'top' }[kind] || 'trending';
  let rows = await gtPools(chainKey, base);
  if (kind === 'gainers') rows = rows.filter((r) => (r.liquidityUsd || 0) >= 10000).sort((a, b) => (b.change.h24 ?? -999) - (a.change.h24 ?? -999));
  if (kind === 'volume') {
    // Huge volume on an empty pool is wash trading, so pools need real liquidity to rank here.
    const real = rows.filter((r) => (r.liquidityUsd || 0) >= 10000);
    rows = (real.length ? real : [...rows]).sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0));
  }
  rows = rows.slice(0, 20);
  await fillImages(chainKey, rows);
  const sec = await goplus(chainKey, rows.map((r) => r.address)).catch(() => ({}));
  const metas = await Promise.all(rows.map((r) => listingMeta(chainKey, r.address)));
  return rows.map((r, i) => toRow(r, metas[i], sec[lc(r.address)]));
}

// Highest volume across the main chains, so one busy data source never empties the list.
export async function volumeAll() {
  const lists = await Promise.all(['bsc', 'ethereum', 'solana', 'base'].map((k) => poolRows(k, 'volume').catch(() => [])));
  return lists.flat().sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0)).slice(0, 20);
}

// Most voted: real community votes in the last 24 hours, then all-time votes. Nothing is pinned or boosted here.
export async function votedRows(chainKey) {
  const top = (await topVoted(chainKey)).filter((t) => CHAINS[t.chain]);
  const by = {};
  for (const t of top) (by[t.chain] ||= []).push(t.address);
  const got = new Map();
  await Promise.all(Object.entries(by).map(async ([ck, addrs]) => {
    const [mk, sec, metas] = await Promise.all([dexTokens(ck, addrs).catch(() => ({})), goplus(ck, addrs).catch(() => ({})), Promise.all(addrs.map((a) => listingMeta(ck, a)))]);
    addrs.forEach((a, i) => {
      const m = mk[lc(a)] || { chain: ck, address: a, name: metas[i]?.name || sec[lc(a)]?.token_name || 'Token', symbol: metas[i]?.symbol || sec[lc(a)]?.token_symbol || '?', priceUsd: null, change: {} };
      got.set(`${ck}:${lc(a)}`, { ...toRow(m, metas[i], sec[lc(a)]), noPair: m.priceUsd == null });
    });
  }));
  return top.map((t) => ({ ...got.get(`${t.chain}:${lc(t.address)}`), votes24h: t.day, votesTotal: t.total }));
}

// Everything we know about a contract in one flat object for the profile card.
function buildProfile({ chainKey, address, rec, onchain, market, info, pairs, meta }) {
  const yes = (k) => rec?.[k] === '1' || rec?.[k] === 1;
  const dec = onchain?.decimals ?? (rec?.decimals != null ? Number(rec.decimals) : null);
  const supply = onchain?.totalSupply != null && dec != null ? Number(onchain.totalSupply) / 10 ** dec : (rec?.total_supply ? Number(rec.total_supply) : null);
  const created = market?.createdAt || pairs?.reduce((m, p) => (p.createdAt && (!m || p.createdAt < m) ? p.createdAt : m), null) || null;
  return {
    description: meta?.tagline || info?.description || null, categories: info?.categories || [],
    decimals: dec, totalSupply: supply, priceUsd: market?.priceUsd ?? null,
    fdv: market?.fdv ?? null, marketCap: market?.marketCap ?? null, createdAt: created,
    deployer: rec?.creator_address || info?.developer || null, deployerPct: rec?.creator_percent != null && rec.creator_percent !== '' ? Number(rec.creator_percent) * 100 : info?.developerPct ?? null,
    owner: rec?.owner_address || null, holderCount: Number(rec?.holder_count) || info?.holders || null,
    lpHolderCount: Number(rec?.lp_holder_count) || null, gtScore: info?.gtScore ?? null, verified: info?.verified || false, coingeckoId: info?.coingeckoId || null,
    flags: rec?._solana ? { openSource: null, proxy: null, mintable: yes('is_mintable'), honeypot: null } : { openSource: rec?.is_open_source != null ? yes('is_open_source') : null, proxy: rec?.is_proxy != null ? yes('is_proxy') : null, mintable: rec?.is_mintable != null ? yes('is_mintable') : null, honeypot: rec?.is_honeypot != null ? yes('is_honeypot') : null },
    pairs: pairs || [], websites: [...new Map([...(meta?.website ? [meta.website] : []), ...(market?.websites || []), ...(info?.websites || [])].filter((u) => !/(^|\/\/)(www\.)?(t\.me|x\.com|twitter\.com|discord\.(gg|com)|telegram\.)/i.test(u)).map((u) => [u.replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/, '').toLowerCase(), u])).values()], socials: mergeSocials(meta, market, info),
    contractName: rec?.token_name || null,
  };
}

// Links given with a listing come first; the data providers fill in whatever is missing.
export function mergeSocials(meta, market, info) {
  const own = ['telegram', 'twitter', 'discord'].filter((k) => meta?.[k]).map((type) => ({ type, url: meta[type] }));
  const found = (market?.socials?.length ? market.socials : info?.socials) || [];
  return [...own, ...found.filter((s) => !own.some((o) => o.type === String(s.type).toLowerCase()))];
}

export async function tokenDetail(chainKey, address) {
  const [mk, sec, meta, info, pairs] = await Promise.all([
    dexTokens(chainKey, [address]).catch(() => ({})),
    goplus(chainKey, [address]).catch(() => ({})),
    listingMeta(chainKey, address),
    gtInfo(chainKey, address).catch(() => null),
    dexPairs(chainKey, address).catch(() => []),
  ]);
  const market = mk[lc(address)] || null;
  const rec = sec[lc(address)];
  const c = CHAINS[chainKey];
  // Chains without a security feed: ask the contract itself, so a token with no market yet still has a page.
  const own = !market && !c.goplus && !c.type && c.rpcs.length ? await readToken(chainKey, address).catch(() => null) : null;
  if (!market && !own && !(rec && Object.keys(rec).length)) return null;
  const onchain = CHAINS[chainKey].type ? null : await readContract(chainKey, address).catch(() => null);
  const a = analyse({ sec: rec, market, onchain, name: meta?.name || market?.name || rec?.token_name || own?.name, symbol: meta?.symbol || market?.symbol || rec?.token_symbol || own?.symbol });
  const whales = CHAINS[chainKey].type ? { available: false, moves: [] } : await recentWhaleMoves(chainKey, address, { decimals: onchain?.decimals ?? 18, priceUsd: market?.priceUsd ?? null, totalSupply: onchain?.totalSupply ?? null }).catch(() => ({ available: false, moves: [] }));
  const details = buildDetails({ sec: rec, onchain, market, whales });
  const deep = buildDeep({ details, market, sec: rec, analysis: a, onchain });
  return {
    chain: chainKey, chainName: c.name, address,
    name: meta?.name || market?.name || rec?.token_name || own?.name || 'Unknown token', symbol: meta?.symbol || market?.symbol || rec?.token_symbol || own?.symbol || '?',
    ...logoFields(chainKey, address, meta?.logo, market?.image, info?.image), banner: meta?.banner || null, tagline: meta?.tagline || null,
    listed: Boolean(meta?.listed), official: Boolean(meta?.official), flagship: Boolean(meta?.slug === 'eyes'),
    market, analysis: a, details, deep, signal: signalScore({ market, safety: a.score }),
    links: {
      explorer: `${c.explorer}${c.explorerPath || (c.type === 'ton' ? '/' : '/token/')}${address}`, swap: c.swap(address), dexscreener: market?.pairUrl || null,
      website: meta?.website || market?.websites?.[0] || info?.websites?.[0] || null, socials: mergeSocials(meta, market, info),
    },
    profile: buildProfile({ chainKey, address, rec, onchain, market, info, pairs, meta }),
    holders: rec ? { count: Number(rec.holder_count) || null, supply: rec.total_supply || null } : null,
  };
}

// Resolve a free-text query (symbol, name or address) to candidate tokens.
export async function resolveQuery(q, chainHint) {
  q = String(q || '').trim();
  if (isAddress(q)) {
    const pool = ENABLED_CHAINS.filter((k) => CHAINS[k].type === addressKind(q));
    // Ask once which chains trade this address; only if that finds nothing do we check the main chains one by one.
    if (!(chainHint && pool.includes(chainHint))) {
      const live = (await dexAcross(q).catch(() => [])).filter((x) => pool.includes(x.chain));
      if (live.length) return [{ chain: live[0].chain, address: q }];
    }
    const chains = chainHint && pool.includes(chainHint) ? [chainHint] : [...pool.slice(0, 6), ...pool.filter((k) => !CHAINS[k].dex)];
    const found = await Promise.all(chains.map(async (ck) => {
      const [mk, sec] = await Promise.all([dexTokens(ck, [q]).catch(() => ({})), goplus(ck, [q]).catch(() => ({}))]);
      const own = !mk[lc(q)] && !CHAINS[ck].goplus && !CHAINS[ck].type ? await readToken(ck, q).catch(() => null) : null;
      return { chain: ck, market: mk[lc(q)], sec: sec[lc(q)] || own };
    }));
    const hit = found.filter((f) => f.market || (f.sec && Object.keys(f.sec).length)).sort((a, b) => (b.market?.liquidityUsd || 0) - (a.market?.liquidityUsd || 0))[0];
    return hit ? [{ chain: hit.chain, address: q }] : [];
  }
  const official = OFFICIAL_TOKENS.filter((t) => t.address && !t.pending && (lc(t.symbol) === lc(q) || lc(t.name).replace('$', '') === lc(q).replace('$', '')));
  const res = official.map((t) => ({ chain: t.chain, address: t.address }));
  if (q.length >= 2) {
    const s = await dexSearch(q).catch(() => []);
    for (const r of s) if (ENABLED_CHAINS.includes(r.chain) && !res.some((x) => x.chain === r.chain && lc(x.address) === lc(r.address))) res.push({ chain: r.chain, address: r.address });
  }
  return res.slice(0, 6);
}
