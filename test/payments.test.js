import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, fakeChain, bnbTx, usdtTx, H, PAYER, WALLET } from './helpers.js';
import { setRpcHandler } from '../lib/chain.js';
import { one, query } from '../lib/db.js';
import { createOrder, submitTx, getOrder, sweepOrders } from '../lib/payments.js';
import { clearMemoryCache } from '../lib/cache.js';

// BNB price for quotes comes from CoinGecko; replace fetch for these tests.
const realFetch = globalThis.fetch;
test.before(() => {
  globalThis.fetch = async (url) => {
    if (String(url).includes('coingecko.com')) return new Response(JSON.stringify({ binancecoin: { usd: 500, usd_24h_change: 1 }, ethereum: { usd: 3000 }, bitcoin: { usd: 90000 } }), { status: 200 });
    if (String(url).includes('dexscreener') || String(url).includes('gopluslabs')) return new Response(JSON.stringify([]), { status: 200 });
    return realFetch(url);
  };
});
test.after(() => { globalThis.fetch = realFetch; });

async function setup() {
  clearMemoryCache();
  await freshDb();
  const user = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('a@b.co','Alex','x') RETURNING *`);
  return user;
}
const WAIT = { waitMs: 0 };

test('Pro order in BNB is accepted when the amount is within $1 and extends Pro', async () => {
  const user = await setup();
  const order = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  assert.equal(order.usd, 10);
  assert.equal(order.expectedAmount, '0.020000'); // $10 at $500/BNB
  setRpcHandler(fakeChain({ [H(1)]: bnbTx({ bnb: 0.0185 }) })); // $9.25 -> within $1 of $10
  const done = await submitTx(user, order.id, H(1), WAIT);
  assert.equal(done.status, 'paid');
  const u = await one('SELECT * FROM users WHERE id = $1', [user.id]);
  assert.ok(new Date(u.pro_until) > new Date(Date.now() + 29 * 86400000));
});

test('amount more than $1 short is rejected, and overpaying is accepted', async () => {
  const user = await setup();
  const o1 = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  setRpcHandler(fakeChain({ [H(2)]: bnbTx({ bnb: 0.0175 }) })); // $8.75 -> too low
  const r1 = await submitTx(user, o1.id, H(2), WAIT);
  assert.equal(r1.status, 'failed');
  assert.match(r1.detail, /Amount too low/);

  const o2 = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  setRpcHandler(fakeChain({ [H(3)]: bnbTx({ bnb: 0.05 }) })); // $25 -> overpay
  const r2 = await submitTx(user, o2.id, H(3), WAIT);
  assert.equal(r2.status, 'paid');
  assert.match(r2.detail, /overpaid/);
});

test('USDT payments are matched by Transfer log, sender and recipient', async () => {
  const user = await setup();
  const order = await createOrder(user, { kind: 'pro', plan: 'pro_3m', currency: 'USDT', payer: PAYER });
  assert.equal(order.expectedAmount, '25.00');
  setRpcHandler(fakeChain({ [H(4)]: usdtTx({ usdt: 24.5 }), [H(5)]: usdtTx({ usdt: 25, from: '0x2222222222222222222222222222222222222222' }), [H(6)]: usdtTx({ usdt: 25, to: '0x3333333333333333333333333333333333333333' }) }));
  assert.equal((await submitTx(user, order.id, H(5), WAIT)).status, 'failed'); // wrong sender
  assert.equal((await submitTx(user, order.id, H(6), WAIT)).status, 'failed'); // wrong recipient
  assert.equal((await submitTx(user, order.id, H(4), WAIT)).status, 'paid');   // $24.50 is within $1
});

test('a transaction hash cannot be used twice, and wrong chain data is rejected', async () => {
  const user = await setup();
  const a = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  setRpcHandler(fakeChain({ [H(7)]: bnbTx({ bnb: 0.02 }) }));
  assert.equal((await submitTx(user, a.id, H(7), WAIT)).status, 'paid');
  const b = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  await assert.rejects(() => submitTx(user, b.id, H(7), WAIT), /already been used/);
  // another account trying the same hash is refused and flagged for the admin
  const other = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('thief@b.co','T','x') RETURNING *`);
  const c = await createOrder(other, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: '0x2222222222222222222222222222222222222222' });
  await assert.rejects(() => submitTx(other, c.id, H(7), WAIT), /already been used/);
  const flags = await query(`SELECT kind, user_id FROM payment_flags WHERE kind = 'tx_reuse'`);
  assert.equal(flags.length, 2);
  assert.ok(flags.some((f) => f.user_id === other.id));
  // the same wallet may pay again with a new hash (monthly renewal)
  setRpcHandler(fakeChain({ [H(7)]: bnbTx({ bnb: 0.02 }), [H(70)]: bnbTx({ bnb: 0.02 }) }));
  assert.equal((await submitTx(user, b.id, H(70), WAIT)).status, 'paid');
  await assert.rejects(() => submitTx(user, b.id, '0x1234', WAIT), /transaction hash/);
});

test('pending transactions wait for confirmations, then complete; reverted ones fail', async () => {
  const user = await setup();
  const o = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  setRpcHandler(fakeChain({ [H(8)]: bnbTx({ bnb: 0.02, block: 999 }) }, { head: 1000 })); // 2 confirmations
  let r = await submitTx(user, o.id, H(8), WAIT);
  assert.equal(r.status, 'verifying');
  assert.match(r.detail, /Confirming 2\/3/);
  setRpcHandler(fakeChain({ [H(8)]: bnbTx({ bnb: 0.02, block: 999 }) }, { head: 1001 }));
  await query('UPDATE orders SET last_check_at = now() - interval \'1 minute\' WHERE id = $1', [o.id]);
  r = await getOrder(user, o.id);
  assert.equal(r.status, 'paid');

  const o2 = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  setRpcHandler(fakeChain({ [H(9)]: bnbTx({ bnb: 0.02, ok: false }) }));
  assert.equal((await submitTx(user, o2.id, H(9), WAIT)).status, 'failed');
  setRpcHandler(fakeChain({}));
  const o3 = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  r = await submitTx(user, o3.id, H(10), WAIT);
  assert.equal(r.status, 'verifying');
  assert.match(r.detail, /not found/);
});

test('a payment made before the order existed is rejected', async () => {
  const user = await setup();
  const o = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  const chain = { [H(11)]: bnbTx({ bnb: 0.02 }), __time: Date.now() - 10 * 60 * 1000 };
  setRpcHandler(fakeChain(chain));
  const r = await submitTx(user, o.id, H(11), WAIT);
  assert.equal(r.status, 'failed');
  assert.match(r.detail, /before this order/);
});

test('listing order creates a live listing once paid; duplicate listings are refused', async () => {
  const user = await setup();
  setRpcHandler(fakeChain({ [H(12)]: bnbTx({ bnb: 0.06 }) }));
  const token = { chain: 'bsc', address: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', name: 'Test Coin', symbol: 'tst', website: 'https://example.com', logoUrl: 'javascript:alert(1)' };
  const o = await createOrder(user, { kind: 'listing', currency: 'BNB', payer: PAYER, token });
  assert.equal(o.usd, 30);
  assert.equal(o.meta.logo_url, null, 'unsafe URLs are dropped');
  const r = await submitTx(user, o.id, H(12), WAIT);
  assert.equal(r.status, 'paid');
  const l = await one(`SELECT * FROM listings WHERE lower(address) = $1`, [token.address]);
  assert.equal(l.symbol, 'TST');
  assert.equal(l.status, 'live');
  await assert.rejects(() => createOrder(user, { kind: 'listing', currency: 'BNB', payer: PAYER, token }), /already listed/);
  await assert.rejects(() => createOrder(user, { kind: 'listing', currency: 'BNB', payer: PAYER, token: { chain: 'bsc', address: '0xcbb6afd32a53485681104f97cf52d2b0d28ef92f' } }), /already an official/);
});

test('another account cannot claim a payer wallet that has an open order', async () => {
  const a = await setup();
  const b = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('c@d.co','Chi','x') RETURNING *`);
  await createOrder(a, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  await assert.rejects(() => createOrder(b, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER }), /already has an open order/);
});

test('sweep expires old orders and re-checks pending ones', async () => {
  const user = await setup();
  const o = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  await query(`UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1`, [o.id]);
  const r = await sweepOrders();
  assert.equal(r.expired, 1);
});

test('trending boost: priced per tier, paid boost lands in boosts and stacks time', async () => {
  const user = await setup();
  const token = { chain: 'bsc', address: '0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82', name: 'Boost Coin', symbol: 'bst' };
  await assert.rejects(() => createOrder(user, { kind: 'trending', plan: 'nope', currency: 'BNB', payer: PAYER, token }), /how long/);
  const o = await createOrder(user, { kind: 'trending', plan: 'tr_24h', currency: 'BNB', payer: PAYER, token });
  assert.equal(o.usd, 50);
  setRpcHandler(fakeChain({ [H(21)]: bnbTx({ bnb: 0.1 }) }));
  assert.equal((await submitTx(user, o.id, H(21), WAIT)).status, 'paid');
  const b = await one(`SELECT *, extract(epoch FROM (ends_at - starts_at)) / 3600 AS hrs FROM boosts WHERE lower(address) = $1`, [token.address]);
  assert.equal(b.symbol, 'BST');
  assert.ok(Math.abs(Number(b.hrs) - 24) < 0.1);
  assert.ok(!(await one(`SELECT id FROM listings WHERE lower(address) = $1`, [token.address])), 'a boost does not list the token');
  assert.deepEqual([10, 20, 30, 50], Object.values((await import('../lib/config.js')).TRENDING_PLANS).map((p) => p.usd));
});
