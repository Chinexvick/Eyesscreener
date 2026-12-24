// Turns real contract-security data (GoPlus) and live market data (DexScreener / GeckoTerminal)
// into a 0-100 safety score, a list of checks and a clear summary. Rule based, no LLM.
import { lockInfo } from './details.js';
const DEAD = new Set(['0x000000000000000000000000000000000000dead', '0x0000000000000000000000000000000000000000']);
const clamp = (n, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const flag = (id, label, tag, status, detail) => ({ id, label, tag, status, detail });
const pctStr = (n) => `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`;
const money = (n) => (n == null ? 'n/a' : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);

export function analyse({ sec, market, name, symbol, onchain }) {
  const label = name || sec?.token_name || symbol || 'This token';
  const sym = symbol || sec?.token_symbol || '';
  const flags = [];
  const facts = {};

  if (!sec || !Object.keys(sec).length) {
    return {
      score: null, level: 'unknown', verdict: 'Security data unavailable', flags: [], facts,
      summary: `${label}${sym ? ` (${sym})` : ''} has not been indexed by our contract-security provider yet, so we cannot score it. ` +
        'New or very small tokens are often missing. Treat it as high risk until you have checked the contract yourself.',
    };
  }

  let score = 100;
  const n = (k) => (sec[k] === '' || sec[k] == null ? null : Number(sec[k]));
  const yes = (k) => sec[k] === '1' || sec[k] === 1;

  // Honeypot / cannot sell
  const honeypot = yes('is_honeypot');
  const cannotSell = yes('cannot_sell_all') || yes('cannot_buy');
  if (honeypot) { score = Math.min(score, 5); }
  if (cannotSell) score -= 50;
  flags.push(flag('honeypot', 'Honeypot check', 'Honeypot', honeypot ? 'bad' : (cannotSell ? 'bad' : 'good'),
    honeypot ? 'Flagged as a honeypot: buying works but selling is blocked or trapped' : cannotSell ? 'Buying or selling everything is restricted by the contract' : 'No honeypot behaviour detected'));

  // Taxes
  const buyTax = n('buy_tax'), sellTax = n('sell_tax');
  facts.buyTax = buyTax; facts.sellTax = sellTax;
  const maxTax = Math.max(buyTax || 0, sellTax || 0);
  if (maxTax > 0.1) score -= 25; else if (maxTax > 0.05) score -= 10;
  flags.push(flag('tax', 'Buy / sell tax', 'High tax', buyTax == null && sellTax == null ? 'warn' : maxTax > 0.1 ? 'bad' : maxTax > 0.05 ? 'warn' : 'good',
    buyTax == null && sellTax == null ? 'Tax could not be read' : `Buy ${pctStr(buyTax || 0)} · Sell ${pctStr(sellTax || 0)}`));

  // Liquidity lock
  const lpHolders = Array.isArray(sec.lp_holders) ? sec.lp_holders : [];
  let lpLocked = null;
  if (lpHolders.length) {
    lpLocked = lpHolders.reduce((s, h) => s + ((lockInfo(h).locked || DEAD.has(String(h.address).toLowerCase())) ? Number(h.percent || 0) : 0), 0);
    const expired = lpHolders.reduce((s, h) => s + (lockInfo(h).expired ? Number(h.percent || 0) : 0), 0);
    if (expired > 0.1) facts.lpExpiredPct = Math.round(expired * 100);
  }
  facts.lpLockedPct = lpLocked == null ? null : Math.round(lpLocked * 100);
  const liq = market?.liquidityUsd ?? null;
  if (lpLocked == null) {
    if (!liq) score -= 15;
    flags.push(flag('lp', 'Liquidity locked', 'Unlocked LP', liq ? 'warn' : 'bad', liq ? 'Lock status could not be read (e.g. concentrated-liquidity pool)' : 'No liquidity pool found, so the token cannot be traded safely'));
  } else {
    if (lpLocked < 0.5) score -= 20; else if (lpLocked < 0.8) score -= 10;
    flags.push(flag('lp', 'Liquidity locked', 'Unlocked LP', lpLocked >= 0.8 ? 'good' : lpLocked >= 0.5 ? 'warn' : 'bad', `${Math.round(lpLocked * 100)}% of liquidity-pool tokens are locked or burned${facts.lpExpiredPct ? `. Another ${facts.lpExpiredPct}% sat in a lock that has expired` : ''}`));
  }

  // Liquidity depth
  if (liq != null) {
    if (liq < 1000) score -= 15; else if (liq < 5000) score -= 8;
    flags.push(flag('depth', 'Liquidity depth', 'Thin liquidity', liq < 1000 ? 'bad' : liq < 10000 ? 'warn' : 'good', `${money(liq)} of liquidity. Small pools mean big price swings and hard exits`));
  }

  // Ownership
  const owner = String(sec.owner_address || '').toLowerCase();
  const renounced = !owner || DEAD.has(owner);
  const hiddenOwner = yes('hidden_owner'), takeBack = yes('can_take_back_ownership');
  if (hiddenOwner || takeBack) score -= 20; else if (!renounced) score -= 6;
  flags.push(flag('owner', 'Ownership', 'Owner not renounced', hiddenOwner || takeBack ? 'bad' : renounced ? 'good' : 'warn',
    hiddenOwner ? 'The contract has a hidden owner' : takeBack ? 'Ownership can be taken back after renouncing' : renounced ? 'Ownership is renounced' : 'The owner can still change contract settings'));

  // Mint
  const mint = yes('is_mintable');
  if (mint) score -= 15;
  flags.push(flag('mint', 'Mint function', 'Mintable', mint ? 'bad' : 'good', mint ? 'The owner can create new tokens, which dilutes holders' : 'No mint function found'));

  // Source code
  const open = yes('is_open_source'), proxy = yes('is_proxy');
  const sol = Boolean(sec._solana);
  if (!sol) { if (!open) score -= 15; if (proxy) score -= 8; }
  if (!sol) flags.push(flag('verified', 'Source code', 'Unverified', !open ? 'warn' : proxy ? 'warn' : 'good',
    !open ? 'Contract source is not verified' : proxy ? 'Verified, but it is an upgradeable proxy (logic can change)' : 'Verified source code'));

  // Dangerous functions
  // With ownership renounced (and no hidden owner or take-back), owner-only switches can no longer be used.
  const locked = renounced && !hiddenOwner && !takeBack;
  const risky = [];
  if (!locked && yes('transfer_pausable')) risky.push('can pause transfers');
  if (!locked && yes('is_blacklisted')) risky.push('has a blacklist');
  if (!locked && yes('slippage_modifiable')) risky.push('tax can be changed');
  if (!locked && yes('personal_slippage_modifiable')) risky.push('per-wallet tax');
  if (!locked && yes('trading_cooldown')) risky.push('trade cooldown');
  if (yes('selfdestruct')) risky.push('can self-destruct');
  if (!locked && yes('external_call')) risky.push('external calls');
  if (!locked && yes('anti_whale_modifiable')) risky.push('limits can change');
  score -= Math.min(25, risky.length * 6) + (yes('selfdestruct') ? 10 : 0);
  flags.push(flag('controls', 'Owner controls', 'Risky controls', risky.length === 0 ? 'good' : (yes('selfdestruct') || risky.length >= 3) ? 'bad' : 'warn',
    risky.length ? `Contract ${risky.join(', ')}` : locked ? 'Ownership is renounced, so nobody can change tax, limits or trading' : 'No risky owner controls found'));

  // Trading limits read straight from the contract (max buy / sell / wallet)
  if (onchain) {
    const L = onchain.limits || {};
    const lim = (x) => (x && !x.unlimited && x.pctSupply != null ? x : null);
    const mb = lim(L.maxBuy), mw = lim(L.maxWallet), ms = lim(L.maxSell);
    const parts = [];
    if (mb) parts.push(`max buy ${pctStr(mb.pctSupply / 100)} of supply`);
    if (ms) parts.push(`max sell ${pctStr(ms.pctSupply / 100)}`);
    if (mw) parts.push(`max wallet ${pctStr(mw.pctSupply / 100)}`);
    const tight = (mb && mb.pctSupply < 0.3) || (mw && mw.pctSupply < 0.5) || (ms && ms.pctSupply < 0.3);
    if (tight) score -= 4;
    const mutable = !locked && yes('anti_whale_modifiable');
    flags.push(flag('limits', 'Trading limits', 'Trade limits', tight || mutable ? 'warn' : 'good',
      parts.length ? `Contract enforces ${parts.join(', ')}${mutable ? '. The owner can change these limits' : ''}` : 'No max buy, max sell or max wallet limit, so there is no cap on trades'));
  }

  // Holder concentration
  const holders = Array.isArray(sec.holders) ? sec.holders : [];
  const pairs = new Set((sec.dex || []).map((d) => String(d.pair || '').toLowerCase()));
  const tokenAddr = '';
  const top10 = holders.filter((h) => !DEAD.has(String(h.address).toLowerCase()) && !pairs.has(String(h.address).toLowerCase()) && h.is_locked !== 1 && h.is_locked !== '1' && String(h.address).toLowerCase() !== tokenAddr)
    .slice(0, 10).reduce((s, h) => s + Number(h.percent || 0), 0);
  facts.top10Pct = holders.length ? Math.round(top10 * 100) : null;
  facts.holders = n('holder_count');
  if (holders.length) {
    if (top10 > 0.5) score -= 15; else if (top10 > 0.3) score -= 8;
    flags.push(flag('holders', 'Holder concentration', 'Whale heavy', top10 > 0.5 ? 'bad' : top10 > 0.3 ? 'warn' : 'good', `Top 10 holders own ${Math.round(top10 * 100)}% of supply`));
  }
  const creator = n('creator_percent');
  if (creator != null && creator > 0.1) { score -= 5; flags.push(flag('creator', 'Deployer holdings', 'Deployer holds a lot', 'warn', `The deployer still holds ${pctStr(creator)} of supply`)); }

  // Age
  if (market?.createdAt) {
    const days = (Date.now() - market.createdAt) / 86400000;
    facts.ageDays = Math.round(days);
    if (days < 7) { score -= 5; flags.push(flag('age', 'Pair age', 'Very new', 'warn', `Trading for only ${Math.max(1, Math.round(days))} day(s)`)); }
  }

  score = Math.round(clamp(score));
  const level = score >= 75 ? 'low' : score >= 50 ? 'medium' : 'high';
  const verdict = honeypot ? 'Likely scam: honeypot' : score >= 75 ? 'Looks relatively safe' : score >= 50 ? 'Proceed with caution' : 'High risk';
  const bad = flags.filter((f) => f.status === 'bad');
  const warn = flags.filter((f) => f.status === 'warn');
  const parts = [`${label}${sym ? ` (${sym})` : ''} scores ${score}/100 for contract safety: ${verdict.toLowerCase()}.`];
  if (bad.length) parts.push(`${bad.length} critical issue${bad.length > 1 ? 's' : ''}: ${bad.map((f) => f.label.toLowerCase()).join(', ')}.`);
  if (warn.length) parts.push(`${warn.length} warning${warn.length > 1 ? 's' : ''}: ${warn.map((f) => f.label.toLowerCase()).join(', ')}.`);
  if (!bad.length && !warn.length) parts.push('No red flags were found in the contract checks.');
  if (market?.priceUsd != null) {
    const ch = market.change?.h24;
    parts.push(`It trades at ${money(market.liquidityUsd)} liquidity and ${money(market.volume24h)} 24h volume${ch != null ? `, ${ch >= 0 ? 'up' : 'down'} ${Math.abs(ch).toFixed(1)}% in 24 hours` : ''}.`);
  } else parts.push('No trading pair was found yet.');
  parts.push('This is an automated check, not financial advice.');

  return { score, level, verdict, summary: parts.join(' '), flags, facts };
}

// Composite 0-100 "Dex Eyes Score": safety, liquidity depth, activity and 24h momentum.
export function signalScore({ market, safety }) {
  if (!market || market.priceUsd == null) return null;
  const liq = market.liquidityUsd || 0;
  const liqScore = clamp(((Math.log10(Math.max(liq, 1)) - 3) / 3) * 100);
  const vol = market.volume24h || 0;
  const act = clamp(((market.txns24h || 0) / 400) * 100) * 0.5 + clamp((vol / Math.max(liq, 1)) * 100) * 0.5;
  const h24 = market.change?.h24 ?? 0;
  const mom = clamp(50 + Math.max(-50, Math.min(50, h24)) - (h24 > 150 ? 20 : 0));
  const s = safety == null ? 40 : safety;
  return Math.round(clamp(0.35 * s + 0.25 * liqScore + 0.2 * act + 0.2 * mom));
}
