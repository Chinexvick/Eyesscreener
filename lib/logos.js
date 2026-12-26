// Logo sources in order of preference. The browser tries each one until an image loads,
// then falls back to a letter avatar.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { CHAINS } from './config.js';

const TW = { bsc: 'smartchain', ethereum: 'ethereum', base: 'base', polygon: 'polygon', arbitrum: 'arbitrum', optimism: 'optimism', avalanche: 'avalanchec', tron: 'tron', linea: 'linea', mantle: 'mantle', zksync: 'zksync', scroll: 'scroll', cronos: 'cronos', sonic: 'sonic' };

export function checksum(addr) {
  const a = String(addr || '').toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(a)) return null;
  const h = bytesToHex(keccak_256(utf8ToBytes(a)));
  return '0x' + [...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');
}

// DexScreener's own per-token image store, by their chain ids.
const DS = Object.fromEntries(Object.values(CHAINS).map((c) => [c.key, c.dex]));
// Gives back the first original address inside a relay path, for places that store a plain link.
export const originalOf = (l) => { if (!l) return null; if (!l.startsWith('/api/img?')) return /^https?:/.test(l) ? l : null; return new URLSearchParams(l.slice(9)).get('u'); };
export const relay = (urls) => '/api/img?' + urls.map((u) => 'u=' + encodeURIComponent(u)).join('&');

export function logoList(chain, address, ...candidates) {
  const own = [], remote = [];
  const add = (u) => { if (u && typeof u === 'string' && !/missing/.test(u) && !own.includes(u) && !remote.includes(u)) (u.startsWith('/') ? own : remote).push(u); };
  for (const c of candidates) add(c);
  if (DS[chain] && address) add(`https://dd.dexscreener.com/ds-data/tokens/${DS[chain]}/${encodeURIComponent(address)}.png`);
  if (chain === 'solana' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address || '')) add(`https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/${address}/logo.png`);
  const cs0 = checksum(address);
  if (chain === 'tron') add(`https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/tron/assets/${address}/logo.png`);
  if (cs0 && TW[chain]) add(`https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${TW[chain]}/assets/${cs0}/logo.png`);
  // Our own uploads load directly; everything else is fetched once by us and served from our domain.
  // The last entry is the token's permanent logo address: our server looks the logo up itself, so it still works when a link above has died.
  const fixed = DS[chain] && address ? [`/api/icon/token/${chain}/${encodeURIComponent(address)}`] : [];
  return [...own, ...(remote.length ? [relay(remote)] : []), ...fixed];
}

// Every place we know of that may hold a logo for this token, best first.
export function tokenSources(chain, address, ...candidates) {
  const r = logoList(chain, address, ...candidates.filter((c) => /^https:/.test(c || ''))).find((l) => l.startsWith('/api/img?'));
  return r ? new URLSearchParams(r.slice(9)).getAll('u') : [];
}

export function stockSources(sym) {
  const dash = encodeURIComponent(sym.replace('.', '-')), raw = encodeURIComponent(sym);
  return [`https://financialmodelingprep.com/image-stock/${dash}.png`, `https://images.financialmodelingprep.com/symbol/${dash}.png`, `https://assets.parqet.com/logos/symbol/${raw}?format=png`, `https://eodhd.com/img/logos/US/${dash}.png`];
}
