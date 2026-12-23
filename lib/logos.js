// Logo sources in order of preference. The browser tries each one until an image loads,
// then falls back to a letter avatar.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

const TW = { bsc: 'smartchain', ethereum: 'ethereum', base: 'base', polygon: 'polygon', arbitrum: 'arbitrum', optimism: 'optimism', avalanche: 'avalanchec' };

export function checksum(addr) {
  const a = String(addr || '').toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(a)) return null;
  const h = bytesToHex(keccak_256(utf8ToBytes(a)));
  return '0x' + [...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');
}

export function logoList(chain, address, ...candidates) {
  const list = [];
  for (const c of candidates) if (c && typeof c === 'string' && !list.includes(c) && !/missing/.test(c)) list.push(c);
  if (chain === 'solana' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address || '')) list.push(`https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/${address}/logo.png`);
  const cs = checksum(address);
  if (cs && TW[chain]) list.push(`https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${TW[chain]}/assets/${cs}/logo.png`);
  return list;
}
