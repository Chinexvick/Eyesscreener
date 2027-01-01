// Direct contract reads (limits, supply, decimals) and recent large transfers, on any supported chain.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { CHAINS, TRANSFER_TOPIC } from './config.js';
import { cached } from './cache.js';

const selector = (sig) => '0x' + bytesToHex(keccak_256(utf8ToBytes(sig))).slice(0, 8);
const lc = (s) => String(s || '').toLowerCase();

async function post(chain, body, timeoutMs = 7000) {
  let last;
  for (const url of chain.rpcs) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
      if (!r.ok) throw new Error(`RPC ${r.status}`);
      return await r.json();
    } catch (e) { last = e; } finally { clearTimeout(t); }
  }
  throw last || new Error('RPC unreachable');
}

// Mixed-case EVM addresses carry a built-in spelling check (EIP-55). All-lowercase ones do not, so they pass.
export function checksumOk(address) {
  const body = String(address).slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  const hash = bytesToHex(keccak_256(utf8ToBytes(body.toLowerCase())));
  return [...body].every((c, i) => c === (parseInt(hash[i], 16) >= 8 ? c.toUpperCase() : c.toLowerCase()));
}

// ABI string (or the old bytes32 style) as plain text.
function text(hex) {
  const h = String(hex || '').replace(/^0x/, '');
  if (h.length < 64) return null;
  const long = h.length >= 192, len = long ? Math.min(parseInt(h.slice(64, 128), 16) || 0, 100) : 32;
  const s = Buffer.from(long ? h.slice(128, 128 + len * 2) : h.slice(0, 64), 'hex').toString('utf8').replace(/[\u0000-\u001f<>\ufffd]/g, '').trim();
  return s.slice(0, 60) || null;
}
// Name and symbol straight from a token contract. null when the address is not a token on that chain.
export function readToken(chainKey, address) {
  return cached(`ot:${chainKey}:${lc(address)}`, 600, async () => {
    const res = await post(CHAINS[chainKey], [CORE.name, CORE.symbol, CORE.totalSupply].map((data, id) => ({ jsonrpc: '2.0', id, method: 'eth_call', params: [{ to: address, data }, 'latest'] })));
    const by = new Map((Array.isArray(res) ? res : [res]).map((r) => [r.id, r.result]));
    const symbol = text(by.get(1));
    return { token: symbol && big(by.get(2)) != null ? { name: text(by.get(0)) || symbol, symbol } : null };
  }).then((r) => r.token);
}

// Names projects commonly use for their anti-whale limits. Any that the contract answers are reported.
const MAX_TX = ['maxTxAmount', '_maxTxAmount', '_mxTxAmount', 'mxTxAmount', 'maxTransactionAmount', '_maxTransactionAmount', 'maxTransactionAmountTxn', 'maxTransferAmount', 'maxBuyAmount', '_maxBuyAmount', 'maxBuy', 'maxTx'];
const MAX_SELL = ['maxSellAmount', '_maxSellAmount', 'maxSell', 'maxSellTransactionAmount'];
const MAX_WALLET = ['maxWallet', '_maxWallet', 'maxWalletAmount', '_maxWalletAmount', 'maxWalletSize', '_maxWalletSize', 'maxHolding', '_maxHolding', 'maxHoldingAmount', '_maxHoldingAmount', 'maxAmountPerWallet', 'walletLimit', '_walletMax', 'maxBalance'];
const FUNCS = [...MAX_TX.map((n) => [n, 'tx']), ...MAX_SELL.map((n) => [n, 'sell']), ...MAX_WALLET.map((n) => [n, 'wallet'])]
  .map(([name, kind]) => ({ name, kind, data: selector(`${name}()`) }));
const CORE = { decimals: selector('decimals()'), totalSupply: selector('totalSupply()'), owner: selector('owner()'), name: selector('name()'), symbol: selector('symbol()') };

const big = (hex) => { try { return hex && hex !== '0x' && hex.length >= 66 ? BigInt(hex.slice(0, 66)) : null; } catch { return null; } };

// returns { decimals, totalSupply, limits: {maxBuy, maxSell, maxWallet} each {raw, tokens, pctSupply, fn} }
export function readContract(chainKey, address) {
  return cached(`oc:${chainKey}:${lc(address)}`, 600, async () => {
    const chain = CHAINS[chainKey];
    const calls = [...Object.entries(CORE).slice(0, 3).map(([k, d]) => ({ k, data: d })), ...FUNCS.map((f) => ({ k: f.name, data: f.data, kind: f.kind }))];
    const body = calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: 'eth_call', params: [{ to: address, data: c.data }, 'latest'] }));
    const res = await post(chain, body);
    const byId = new Map((Array.isArray(res) ? res : [res]).map((r) => [r.id, r.result]));
    const val = (i) => big(byId.get(i));
    const decimals = Number(val(0) ?? 18n);
    const supply = val(1);
    const ownerHex = byId.get(2);
    const out = { decimals, totalSupply: supply == null ? null : supply.toString(), owner: ownerHex && ownerHex.length >= 66 ? '0x' + ownerHex.slice(26, 66) : null, limits: {} };
    const toTokens = (raw) => Number(raw) / 10 ** decimals;
    for (let i = 3; i < calls.length; i++) {
      const c = calls[i], v = val(i);
      if (v == null || v === 0n) continue;
      const slot = c.kind === 'tx' ? 'maxBuy' : c.kind === 'sell' ? 'maxSell' : 'maxWallet';
      if (out.limits[slot]) continue;
      // Anything >= total supply is "no effective limit"
      if (supply && v >= supply) { out.limits[slot] = { unlimited: true, fn: c.k }; continue; }
      out.limits[slot] = { raw: v.toString(), tokens: toTokens(v), pctSupply: supply ? Number((v * 1000000n) / supply) / 10000 : null, fn: c.k };
    }
    return out;
  });
}

// Large recent transfers (last ~3 hours on BSC-speed chains). Best effort: public nodes cap log ranges.
const BLOCKS_BACK = { bsc: 3600, ethereum: 900, base: 5400, polygon: 3000, arbitrum: 12000, optimism: 5400, avalanche: 3000, robinhood: 12000 };
export function recentWhaleMoves(chainKey, address, { decimals = 18, priceUsd, totalSupply, minUsd = 2000, minPct = 0.25 }) {
  return cached(`wm:${chainKey}:${lc(address)}`, 120, async () => {
    const chain = CHAINS[chainKey];
    const head = await post(chain, { jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] });
    const to = parseInt(head.result, 16);
    const from = to - (BLOCKS_BACK[chainKey] || 3000);
    const r = await post(chain, { jsonrpc: '2.0', id: 2, method: 'eth_getLogs', params: [{ address, fromBlock: '0x' + from.toString(16), toBlock: '0x' + to.toString(16), topics: [TRANSFER_TOPIC] }] }, 9000);
    if (r.error || !Array.isArray(r.result)) return { available: false, moves: [] };
    const supply = totalSupply ? BigInt(totalSupply) : null;
    const moves = [];
    for (const l of r.result) {
      if (!l.topics || l.topics.length !== 3) continue;
      const v = BigInt(l.data);
      const tokens = Number(v) / 10 ** decimals;
      const usd = priceUsd != null ? tokens * priceUsd : null;
      const pct = supply ? Number((v * 100000n) / supply) / 1000 : null;
      if ((usd != null && usd >= minUsd) || (pct != null && pct >= minPct)) {
        moves.push({ from: '0x' + l.topics[1].slice(26), to: '0x' + l.topics[2].slice(26), tokens, usd, pctSupply: pct, tx: l.transactionHash, block: parseInt(l.blockNumber, 16) });
      }
    }
    moves.sort((a, b) => (b.usd || 0) - (a.usd || 0) || b.block - a.block);
    return { available: true, scannedBlocks: to - from, count: moves.length, moves: moves.slice(0, 10) };
  });
}
