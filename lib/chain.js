// Minimal BNB Chain JSON-RPC client with failover between public nodes.
import { BSC_RPCS } from './config.js';

let handler = null; // tests can replace the transport
export function setRpcHandler(fn) { handler = fn; }

export async function rpc(method, params = []) {
  if (handler) return handler(method, params);
  let lastErr;
  for (const url of BSC_RPCS) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: ctl.signal });
      const j = await r.json();
      if (j.error) { lastErr = new Error(j.error.message || 'RPC error'); if (/rate|limit|too many/i.test(lastErr.message)) continue; throw lastErr; }
      return j.result;
    } catch (e) { lastErr = e; } finally { clearTimeout(t); }
  }
  throw lastErr || new Error('No RPC endpoint reachable');
}

export const getTx = (h) => rpc('eth_getTransactionByHash', [h]);
export const getReceipt = (h) => rpc('eth_getTransactionReceipt', [h]);
export const getBlockNumber = async () => parseInt(await rpc('eth_blockNumber'), 16);
export const getBlock = (n) => rpc('eth_getBlockByNumber', ['0x' + n.toString(16), false]);
export const getCode = (a) => rpc('eth_getCode', [a, 'latest']);
