// Deep analysis layer: turns raw security, on-chain and market data into scored categories,
// holder concentration metrics, price-impact estimates and a written analyst verdict.
// Everything here is rule based and computed from live data. No external model is involved.
const clamp = (n, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const lc = (s) => String(s || '').toLowerCase();
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);
const money = (n) => (n == null ? 'n/a' : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`);
const pct = (n, d = 1) => `${Number(n).toFixed(d).replace(/\.0+$/, '')}%`;

function step(v, table) { // table: [[limit, score], ...] ascending, last entry is the fallback
  for (const [lim, sc] of table) if (v <= lim) return sc;
  return table[table.length - 1][1];
}

export function buildDeep({ details, market, sec, analysis, onchain }) {
  const d = details || {};
  const c = d.controls || {}, tx = d.taxes || {}, lim = d.limits || {};
  const liq = market?.liquidityUsd ?? null;
  const price = market?.priceUsd ?? null;
  const hasSec = Boolean(sec && Object.keys(sec).length);
  const top = d.holders?.top || [];

  // ---------- holders ----------
  const sum = (arr) => arr.reduce((s, h) => s + h.percent, 0);
  const pool = top.filter((h) => h.label === 'Liquidity pool');
  const burn = top.filter((h) => h.label === 'Burn address');
  const locked = top.filter((h) => h.label === 'Locked');
  const contracts = top.filter((h) => h.label === 'Contract');
  const wallets = top.filter((h) => h.label === 'Wallet' || h.label === 'Owner' || h.label === 'Deployer');
  const topSum = sum(top);
  const conc = {
    top1: top[0]?.percent ?? null,
    top3: sum(top.slice(0, 3)),
    top5: sum(top.slice(0, 5)),
    top10: topSum,
    inPools: sum(pool), burned: sum(burn), lockedOther: sum(locked), inContracts: sum(contracts),
    topWallets: sum(wallets), largestWallet: wallets.length ? Math.max(...wallets.map((h) => h.percent)) : null,
    insiders: (d.owner?.balancePct || 0) + (d.deployer?.balancePct || 0),
    rest: Math.max(0, 100 - topSum),
    holderCount: d.holders?.count ?? null,
  };
  let acc = 0, nakamoto = null;
  const sorted = [...top].filter((h) => !['Liquidity pool', 'Burn address', 'Locked'].includes(h.label)).sort((a, b) => b.percent - a.percent);
  for (let i = 0; i < sorted.length; i++) { acc += sorted[i].percent; if (acc >= 51) { nakamoto = i + 1; break; } }
  const tiers = [
    { key: 'whale', label: 'Whales (5% or more)', min: 5, max: 101 },
    { key: 'large', label: 'Large (1% to 5%)', min: 1, max: 5 },
    { key: 'mid', label: 'Mid (under 1%)', min: 0, max: 1 },
  ].map((t) => { const m = wallets.filter((h) => h.percent >= t.min && h.percent < t.max); return { key: t.key, label: t.label, count: m.length, pct: r1(sum(m)) }; });

  // ---------- price impact (constant-product estimate) ----------
  const reserve = liq ? liq / 2 : null;
  const buyTax = tx.buy ?? 0, sellTax = tx.sell ?? 0;
  const sizes = [100, 500, 1000, 5000, 10000, 50000].filter((s) => !liq || s <= liq * 4);
  const impact = reserve ? sizes.map((usd) => {
    const net = usd * (1 - buyTax);
    const slipBuy = net / (reserve + net);
    const sell = net * (1 - slipBuy);
    const slipSell = sell / (reserve + sell);
    const back = sell * (1 - slipSell) * (1 - sellTax);
    return { usd, buyImpact: r1(slipBuy * 100), sellImpact: r1(slipSell * 100), roundTripLoss: r1((1 - back / usd) * 100), back: Math.round(back) };
  }) : [];
  const sensible = reserve ? Math.round((0.01 * reserve) / (1 - 0.01)) : null; // buy size with about 1% impact

  // ---------- flow ----------
  const buys = market?.buys24h ?? 0, sells = market?.sells24h ?? 0;
  const ageDays = market?.createdAt ? Math.max(0, (Date.now() - market.createdAt) / 864e5) : null;
  const flow = {
    buys, sells, buyShare: buys + sells ? r1((buys / (buys + sells)) * 100) : null,
    volLiq: liq && market?.volume24h != null ? r1(market.volume24h / liq) : null,
    liqMcap: liq && market?.marketCap ? r1((liq / market.marketCap) * 100) : null,
    ageDays: ageDays == null ? null : r1(ageDays),
    marketCap: market?.marketCap ?? null, volume24h: market?.volume24h ?? null, liquidityUsd: liq,
  };
  // whale flow from recent large transfers: a transfer from the pool is a buy, to the pool is a sell
  const poolSet = new Set([...(sec?.dex || []).map((x) => lc(x.pair)), lc(market?.pairAddress)]);
  let wBuy = 0, wSell = 0, wOther = 0;
  for (const m of d.whaleMoves?.moves || []) {
    const v = m.usd || 0;
    if (poolSet.has(lc(m.from))) wBuy += v; else if (poolSet.has(lc(m.to))) wSell += v; else wOther += v;
  }
  const whaleFlow = d.whaleMoves?.available ? { buyUsd: Math.round(wBuy), sellUsd: Math.round(wSell), transferUsd: Math.round(wOther), count: d.whaleMoves.moves.length, blocks: d.whaleMoves.scannedBlocks } : null;

  // ---------- category scores ----------
  const scores = {};
  if (hasSec) {
    let s = 100;
    if (c.honeypot) s = 0;
    if (c.cannotBuy || c.cannotSellAll) s -= 50;
    if (!c.openSource) s -= 15;
    if (c.mintable) s -= 15;
    if (c.proxy) s -= 10;
    if (c.hiddenOwner) s -= 20;
    if (c.takeBackOwnership) s -= 20;
    if (c.selfDestruct) s -= 20;
    if (c.blacklist) s -= 10;
    if (c.pausable) s -= 10;
    if (c.externalCalls) s -= 5;
    if (tx.changeable) s -= 8;
    if (!d.owner?.renounced) s -= 8;
    scores.contract = clamp(s);
  } else scores.contract = null;

  if (liq != null) {
    const base = step(liq, [[1000, 5], [5000, 25], [25000, 45], [100000, 65], [500000, 85], [Infinity, 100]]);
    const lp = (d.liquidity?.holders || []).reduce((a, h) => a + (h.locked ? h.percent : 0), 0);
    const known = (d.liquidity?.holders || []).length > 0;
    scores.liquidity = clamp(base * (known ? 0.55 + 0.45 * Math.min(1, lp / 100) : 0.8));
  } else scores.liquidity = null;

  if (top.length) {
    let s = step(conc.topWallets, [[10, 100], [20, 88], [30, 74], [45, 55], [60, 35], [Infinity, 15]]);
    if (conc.largestWallet != null && conc.largestWallet > 10) s -= 15;
    if (conc.insiders > 5) s -= 15;
    if (conc.holderCount != null) s -= conc.holderCount < 100 ? 15 : conc.holderCount < 500 ? 5 : 0;
    scores.holders = clamp(s);
  } else scores.holders = null;

  if (hasSec) {
    const mt = Math.max(buyTax, sellTax);
    let s = step(mt, [[0.0001, 100], [0.03, 92], [0.05, 82], [0.1, 58], [0.2, 28], [Infinity, 5]]);
    if (c.honeypot) s = 0;
    const mb = lim.maxBuy && !lim.maxBuy.unlimited ? lim.maxBuy.pctSupply : null;
    if (mb != null && mb < 0.3) s -= 10;
    if (lim.limitsChangeable) s -= 5;
    if (lim.cooldown) s -= 5;
    if (tx.perWallet) s -= 15;
    scores.trading = clamp(s);
  } else scores.trading = null;

  if (market && liq != null) {
    let s = 70;
    if (flow.volLiq != null) s += flow.volLiq < 0.02 ? -25 : flow.volLiq < 0.1 ? -8 : flow.volLiq <= 5 ? 12 : -5;
    if (flow.buyShare != null && buys + sells >= 20) s += flow.buyShare < 30 ? -12 : flow.buyShare > 70 ? -4 : 6;
    if (flow.ageDays != null) s += flow.ageDays < 1 ? -25 : flow.ageDays < 7 ? -12 : flow.ageDays > 90 ? 8 : 0;
    if (flow.liqMcap != null) s += flow.liqMcap < 2 ? -20 : flow.liqMcap < 5 ? -8 : flow.liqMcap > 15 ? 6 : 0;
    scores.market = clamp(s);
  } else scores.market = null;

  const W = { contract: 0.3, liquidity: 0.25, holders: 0.2, trading: 0.15, market: 0.1 };
  let wsum = 0, tot = 0;
  for (const k of Object.keys(W)) if (scores[k] != null) { tot += scores[k] * W[k]; wsum += W[k]; }
  let overall = wsum ? Math.round(tot / wsum) : null;
  if (c.honeypot) overall = Math.min(overall ?? 0, 5);
  const labels = { contract: 'Contract', liquidity: 'Liquidity', holders: 'Holders', trading: 'Trading rules', market: 'Market activity' };
  const radar = Object.keys(W).map((k) => ({ key: k, label: labels[k], score: scores[k] == null ? null : Math.round(scores[k]) }));
  const grade = overall == null ? null : overall >= 85 ? 'A' : overall >= 72 ? 'B' : overall >= 58 ? 'C' : overall >= 40 ? 'D' : 'F';

  // ---------- confidence ----------
  const have = { 'contract security data': hasSec, 'on-chain limits': Boolean(onchain), 'live market data': Boolean(market), 'top holders': top.length > 0, 'liquidity lock data': (d.liquidity?.holders || []).length > 0 };
  const got = Object.values(have).filter(Boolean).length;
  const confidence = { pct: Math.round((got / 5) * 100), level: got >= 5 ? 'High' : got >= 4 ? 'Good' : got >= 3 ? 'Fair' : 'Low', missing: Object.keys(have).filter((k) => !have[k]) };

  // ---------- stance ----------
  let stance = overall == null ? 'Not enough data' : overall >= 80 ? 'Solid' : overall >= 62 ? 'Reasonable' : overall >= 45 ? 'Speculative' : 'High risk';
  if (liq != null && liq < 5000 && ['Solid', 'Reasonable'].includes(stance)) stance = 'Speculative';
  const lpTotal = (d.liquidity?.holders || []).reduce((a, h) => a + (h.locked ? h.percent : 0), 0);
  if ((d.liquidity?.holders || []).length && lpTotal < 50 && stance === 'Solid') stance = 'Reasonable';
  if (c.honeypot || c.cannotSellAll) stance = 'Avoid';

  const strengths = [], concerns = [], checklist = [];
  const good = (t) => strengths.push(t), bad = (t) => concerns.push(t);
  if (hasSec) {
    if (!c.honeypot) good('No honeypot behaviour found, so selling should work.'); else bad('Flagged as a honeypot. Selling is blocked or trapped. Do not buy.');
    if (c.openSource) good('Source code is verified and can be read by anyone.'); else bad('Source code is not verified, so nobody can check what the contract really does.');
    if (d.owner?.renounced) good('Ownership is renounced. The deployer cannot change the contract through owner-only functions.'); else bad('Ownership is not renounced. The owner can still call privileged functions.');
    if (c.mintable) bad('The contract can mint new tokens, which can dilute holders.');
    if (c.pausable) bad('Trading can be paused by the owner.');
    if (c.blacklist) bad('Wallets can be blacklisted from trading.');
    if (c.hiddenOwner || c.takeBackOwnership) bad('Hidden owner or take-back-ownership logic found, so renouncing may not be final.');
    if (c.proxy) bad('The contract is an upgradeable proxy, so its code can be swapped.');
    if (tx.changeable) bad('Tax can be changed after launch. Today\'s numbers may not hold.');
    if (!c.mintable && !c.pausable && !c.blacklist && !c.hiddenOwner && !c.proxy) good('No mint, pause, blacklist, hidden-owner or proxy controls found.');
  }
  if (tx.known) {
    const mt = Math.max(buyTax, sellTax) * 100;
    if (mt <= 5) good(`Low tax: ${pct(buyTax * 100)} buy and ${pct(sellTax * 100)} sell.`); else if (mt > 10) bad(`High tax: ${pct(buyTax * 100)} buy and ${pct(sellTax * 100)} sell eats into every trade.`); else bad(`Moderate tax of ${pct(buyTax * 100)} buy and ${pct(sellTax * 100)} sell.`);
  }
  if (liq != null) {
    if (liq >= 100000) good(`Healthy liquidity of ${money(liq)}.`); else if (liq < 5000) bad(`Very thin liquidity of ${money(liq)}. A small sell can move the price sharply and exits are hard.`); else bad(`Modest liquidity of ${money(liq)}. Keep position sizes small.`);
    const lpPct = (d.liquidity?.holders || []).reduce((a, h) => a + (h.locked ? h.percent : 0), 0);
    if ((d.liquidity?.holders || []).length) { if (lpPct >= 80) good(`${Math.round(lpPct)}% of liquidity is locked or burned, so a rug pull through liquidity removal is unlikely.`); else bad(`Only ${Math.round(lpPct)}% of liquidity is locked or burned${(d.liquidity.holders || []).some((h) => h.expired) ? '. A lock on most of the rest has expired, so it can be withdrawn' : '. The rest could be pulled'}.`); }
  }
  if (top.length) {
    if (conc.topWallets <= 20) good(`Supply is spread out. The top wallets together hold ${pct(conc.topWallets)} outside pools and burns.`); else if (conc.topWallets > 40) bad(`Top wallets hold ${pct(conc.topWallets)} of supply outside pools and burns. A few sellers could crash the price.`); else bad(`Top wallets hold ${pct(conc.topWallets)} of supply outside pools and burns.`);
    if (conc.largestWallet != null && conc.largestWallet >= 10) bad(`One wallet holds ${pct(conc.largestWallet)}.`);
    if (conc.insiders > 5) bad(`Owner and deployer wallets still hold ${pct(conc.insiders)} combined.`); else if (d.deployer) good('Deployer holds almost none of the supply.');
    if (nakamoto) bad(`Just ${nakamoto} wallet${nakamoto > 1 ? 's' : ''} control more than half the tracked supply.`);
  }
  if (lim.maxBuy && !lim.maxBuy.unlimited) bad(`Max buy per transaction is ${pct(lim.maxBuy.pctSupply, 2)} of supply${lim.maxBuy.usd != null ? ` (about ${money(lim.maxBuy.usd)})` : ''}.`);
  if (lim.maxWallet && !lim.maxWallet.unlimited) bad(`Max wallet is ${pct(lim.maxWallet.pctSupply, 2)} of supply${lim.maxWallet.usd != null ? ` (about ${money(lim.maxWallet.usd)})` : ''}, so you cannot accumulate beyond it.`);
  if (flow.ageDays != null) { if (flow.ageDays < 3) bad(`Very new pair, only ${flow.ageDays < 1 ? 'hours' : Math.round(flow.ageDays) + ' days'} old.`); else if (flow.ageDays > 90) good(`Trading for ${Math.round(flow.ageDays)} days.`); }
  if (flow.volLiq != null && flow.volLiq < 0.02) bad('Almost no trading volume relative to liquidity. The price may be stale or the token inactive.');
  if (flow.liqMcap != null && flow.liqMcap < 2) bad(`Liquidity is only ${pct(flow.liqMcap)} of market cap, so the quoted market cap is not realistic to cash out.`);
  if (whaleFlow && whaleFlow.sellUsd > whaleFlow.buyUsd * 2 && whaleFlow.sellUsd > 1000) bad(`Large wallets sold about ${money(whaleFlow.sellUsd)} in the last few hours versus ${money(whaleFlow.buyUsd)} bought.`);
  if (whaleFlow && whaleFlow.buyUsd > whaleFlow.sellUsd * 2 && whaleFlow.buyUsd > 1000) good(`Large wallets bought about ${money(whaleFlow.buyUsd)} in the last few hours versus ${money(whaleFlow.sellUsd)} sold.`);

  // ---------- checklist before buying ----------
  const slip = Math.ceil(Math.max(buyTax, sellTax) * 100 + 2);
  if (hasSec && tx.known) checklist.push({ status: slip > 12 ? 'warn' : 'good', text: `Set slippage to at least ${slip}% (tax plus a small buffer) or the buy may fail.` });
  if (sensible) checklist.push({ status: sensible < 200 ? 'warn' : 'good', text: `About ${money(sensible)} buys with roughly 1% price impact. Larger orders move the price noticeably.` });
  if (impact.length) { const x = impact.find((i) => i.usd >= 1000) || impact[impact.length - 1]; checklist.push({ status: x.roundTripLoss > 15 ? 'warn' : 'good', text: `Buying then selling ${money(x.usd)} loses about ${pct(x.roundTripLoss)} to tax and price impact.` }); }
  if (lim.maxBuy && !lim.maxBuy.unlimited && lim.maxBuy.usd != null) checklist.push({ status: 'warn', text: `Contract caps a single buy at about ${money(lim.maxBuy.usd)}. Split bigger orders.` });
  if (lim.maxWallet && !lim.maxWallet.unlimited && lim.maxWallet.usd != null) checklist.push({ status: 'warn', text: `You cannot hold more than about ${money(lim.maxWallet.usd)} in one wallet.` });
  checklist.push({ status: c.openSource ? 'good' : 'warn', text: c.openSource ? 'Read the verified contract on the explorer if you plan a large position.' : 'Contract is not verified. Treat any amount you put in as at risk.' });
  checklist.push({ status: 'good', text: 'Check the official website and socials listed on this page. Scam copies reuse the same name with a different contract.' });

  const headline = {
    Solid: 'The contract and market data look healthy. No major red flags in this scan.',
    Reasonable: 'Mostly sound, with a few points worth checking before you size a position.',
    Speculative: 'Real weaknesses found. Only suitable as a small, high-risk position.',
    'High risk': 'Serious weaknesses found. Most of the risk here is yours to carry.',
    Avoid: 'Do not buy. The contract can trap your funds.',
    'Not enough data': 'We could not read enough data to score this token. Treat it as high risk.',
  }[stance];

  return {
    overall, grade, stance, headline, scores, radar, confidence,
    concentration: Object.fromEntries(Object.entries(conc).map(([k, v]) => [k, typeof v === 'number' ? r1(v) : v])),
    nakamoto, tiers, impact, sensibleBuyUsd: sensible, flow, whaleFlow, strengths, concerns, checklist,
    map: {
      nodes: top.map((h) => ({ address: h.address, label: h.label, percent: r1(h.percent), usd: h.usd })),
      rest: r1(conc.rest),
    },
  };
}
