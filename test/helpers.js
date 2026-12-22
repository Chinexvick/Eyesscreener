import { PGlite } from '@electric-sql/pglite';
import { setTestDb } from '../lib/db.js';

export async function freshDb() {
  const pg = new PGlite();
  setTestDb({ query: (t, p) => pg.query(t, p) });
  return pg;
}

export const WALLET = '0x767AA18BF7198F44A68CCc852E75D48484B92fdE';
export const PAYER = '0x1111111111111111111111111111111111111111';
const hex = (n) => '0x' + BigInt(n).toString(16);
const pad = (a) => '0x' + a.toLowerCase().replace('0x', '').padStart(64, '0');

// Simulated BNB Chain: txs keyed by hash
export function fakeChain(txs, { head = 1000 } = {}) {
  return async (method, params) => {
    const h = params?.[0];
    switch (method) {
      case 'eth_getTransactionByHash': return txs[h]?.tx ?? null;
      case 'eth_getTransactionReceipt': return txs[h]?.receipt ?? null;
      case 'eth_blockNumber': return hex(head);
      case 'eth_getBlockByNumber': return { timestamp: hex(Math.floor((txs.__time || Date.now()) / 1000)) };
      case 'eth_getCode': return '0x6080';
      default: throw new Error('unexpected rpc ' + method);
    }
  };
}
export const bnbTx = ({ from = PAYER, to = WALLET, bnb, block = 995, ok = true }) => ({
  tx: { hash: 'x', from, to, value: hex(BigInt(Math.round(bnb * 1e6)) * 10n ** 12n), blockNumber: hex(block), input: '0x' },
  receipt: { status: ok ? '0x1' : '0x0', blockNumber: hex(block), logs: [] },
});
export const usdtTx = ({ from = PAYER, to = WALLET, usdt, block = 995, token = '0x55d398326f99059fF775485246999027B3197955' }) => ({
  tx: { hash: 'x', from, to: token, value: '0x0', blockNumber: hex(block), input: '0xa9059cbb' },
  receipt: { status: '0x1', blockNumber: hex(block), logs: [{ address: token, topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad(from), pad(to)], data: hex(BigInt(Math.round(usdt * 100)) * 10n ** 16n) }] },
});
export const H = (n) => '0x' + String(n).padStart(64, '0');
