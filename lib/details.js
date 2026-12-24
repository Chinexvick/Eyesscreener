// Shapes everything an investor wants to check before buying: taxes, trade limits,
// holder / whale breakdown, owner and deployer positions, liquidity lock and big recent moves.
const DEAD = new Set(['0x000000000000000000000000000000000000dead', '0x0000000000000000000000000000000000000000', '0x0000000000000000000000000000000000000001']);
const lc = (s) => String(s || '').toLowerCase();
// A lock only counts while it is still running. GoPlus keeps reporting expired locks as locked.
export function lockInfo(h) {
  const flagged = h.is_locked === 1 || h.is_locked === '1';
  if (!flagged) return { locked: false, expired: false, unlocksAt: null };
  const ends = (Array.isArray(h.locked_detail) ? h.locked_detail : []).map((d) => Date.parse(d.end_time)).filter((n) => !Number.isNaN(n));
  if (!ends.length) return { locked: true, expired: false, unlocksAt: null };
  const last = Math.max(...ends);
  return { locked: last > Date.now(), expired: last <= Date.now(), unlocksAt: new Date(last).toISOString() };
}
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

export function buildDetails({ sec, onchain, market, whales }) {
  sec = sec || {};
  const yes = (k) => sec[k] === '1' || sec[k] === 1;
  const known = (k) => sec[k] !== undefined && sec[k] !== '';
  const price = market?.priceUsd ?? null;
  const usd = (tokens) => (tokens != null && price != null ? tokens * price : null);

  const limitView = (x) => (x ? (x.unlimited ? { unlimited: true } : { tokens: x.tokens, pctSupply: x.pctSupply, usd: usd(x.tokens), fn: x.fn }) : null);
  const L = onchain?.limits || {};

  const pairs = new Set((sec.dex || []).map((d) => lc(d.pair)));
  const ownerAddr = lc(sec.owner_address), creatorAddr = lc(sec.creator_address);
  const labelFor = (h) => {
    const a = lc(h.address);
    if (DEAD.has(a)) return 'Burn address';
    if (pairs.has(a)) return 'Liquidity pool';
    if (a === ownerAddr) return 'Owner';
    if (a === creatorAddr) return 'Deployer';
    if (h.tag) return String(h.tag);
    if (h.is_locked === 1 || h.is_locked === '1') return 'Locked';
    if (h.is_contract === 1 || h.is_contract === '1') return 'Contract';
    return 'Wallet';
  };
  const holders = (Array.isArray(sec.holders) ? sec.holders : []).slice(0, 10).map((h) => ({
    address: h.address, percent: Number(h.percent || 0) * 100, label: labelFor(h),
    locked: h.is_locked === 1 || h.is_locked === '1',
    isContract: h.is_contract === 1 || h.is_contract === '1',
    usd: onchain?.totalSupply && price != null ? (Number(h.percent || 0) * Number(onchain.totalSupply) / 10 ** (onchain.decimals ?? 18)) * price : null,
  }));
  const walletHolders = holders.filter((h) => h.label === 'Wallet' || h.label === 'Owner' || h.label === 'Deployer');
  const lp = (Array.isArray(sec.lp_holders) ? sec.lp_holders : []).slice(0, 6).map((h) => ({
    address: h.address, percent: Number(h.percent || 0) * 100,
    ...(() => { const li = lockInfo(h); const burned = DEAD.has(lc(h.address)); return { locked: li.locked || burned, expired: li.expired, unlocksAt: li.unlocksAt }; })(),
    tag: h.tag || (DEAD.has(lc(h.address)) ? 'Burned' : null),
  }));

  // Owner-only switches cannot be used once ownership is renounced for real (no hidden owner, no take-back).
  const locked = (DEAD.has(ownerAddr) || !ownerAddr) && !yes('hidden_owner') && !yes('can_take_back_ownership');
  const own = (k) => !locked && yes(k);
  return {
    taxes: {
      buy: num(sec.buy_tax), sell: num(sec.sell_tax), transfer: num(sec.transfer_tax),
      changeable: own('slippage_modifiable'), perWallet: own('personal_slippage_modifiable'),
      known: known('buy_tax') || known('sell_tax'),
    },
    limits: {
      maxBuy: limitView(L.maxBuy), maxSell: limitView(L.maxSell), maxWallet: limitView(L.maxWallet),
      antiWhale: known('is_anti_whale') ? yes('is_anti_whale') : null, limitsChangeable: own('anti_whale_modifiable'),
      cooldown: own('trading_cooldown'), supply: onchain?.totalSupply ? Number(onchain.totalSupply) / 10 ** (onchain.decimals ?? 18) : null,
      readFromContract: Boolean(onchain),
    },
    controls: {
      honeypot: yes('is_honeypot'), cannotBuy: yes('cannot_buy'), cannotSellAll: yes('cannot_sell_all'),
      pausable: own('transfer_pausable'), blacklist: own('is_blacklisted'), whitelist: yes('is_whitelisted'),
      mintable: yes('is_mintable'), proxy: yes('is_proxy'), hiddenOwner: yes('hidden_owner'), takeBackOwnership: yes('can_take_back_ownership'),
      selfDestruct: yes('selfdestruct'), openSource: yes('is_open_source'), externalCalls: own('external_call'),
    },
    owner: sec.owner_address ? { address: sec.owner_address, renounced: DEAD.has(ownerAddr) || !ownerAddr, balancePct: num(sec.owner_percent) != null ? num(sec.owner_percent) * 100 : null } : { renounced: true },
    deployer: sec.creator_address ? { address: sec.creator_address, balancePct: num(sec.creator_percent) != null ? num(sec.creator_percent) * 100 : null } : null,
    holders: { count: num(sec.holder_count), top: holders, topWalletsPct: walletHolders.reduce((s, h) => s + h.percent, 0) },
    liquidity: { holders: lp, totalLpHolders: num(sec.lp_holder_count) },
    whaleMoves: whales || { available: false, moves: [] },
  };
}
