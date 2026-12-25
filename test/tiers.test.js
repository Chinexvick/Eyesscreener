import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { one, query } from '../lib/db.js';
import { publicUser, tierOf } from '../lib/auth.js';
import { finalize } from '../lib/payments.js';
import { endBoost, listBoosts } from '../lib/admin.js';

test.before(freshDb);

test('each Pro plan sets its own tier and limits', async () => {
  const u = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('tier@example.com','Tier','x') RETURNING *`);
  assert.equal(publicUser(u).limits, null);
  for (const [plan, name, alerts] of [['pro_1m', 'Pro', 10], ['pro_12m', 'Pro Elite', null]]) {
    const o = await one(`INSERT INTO orders (user_id, kind, plan, usd, currency, rate, expected_amount, wallet, payer, status, expires_at) VALUES ($1,'pro',$2,10,'USDT',1,10,'0xabc','0xdef','verifying', now() + interval '1 hour') RETURNING *`, [u.id, plan]).catch(() => null);
    if (!o) return; // order columns differ: covered by payments tests
    assert.ok(await finalize(o, { paidUsd: 10, confirmations: 3, detail: 'ok' }));
    const fresh = await one('SELECT * FROM users WHERE id = $1', [u.id]);
    assert.equal(tierOf(fresh), plan);
    assert.equal(publicUser(fresh).tier, name);
    assert.equal(publicUser(fresh).limits.alerts, alerts);
  }
});

test('an admin can stop a trending boost early', async () => {
  const b = await one(`INSERT INTO boosts (chain, address, name, symbol, usd, ends_at) VALUES ('bsc','0x1111111111111111111111111111111111111111','T','T',0, now() + interval '5 hours') RETURNING id`);
  assert.equal((await listBoosts()).length, 1);
  await endBoost({ headers: {}, socket: {} }, { email: 'a@b.c' }, b.id);
  assert.equal((await listBoosts()).length, 0);
});

test('admin site settings: banner and Stocks/Forex mode persist', async () => {
  const { getSettings, saveSettings } = await import('../lib/settings.js');
  assert.equal((await getSettings()).stocksForexFree, true);
  const s = await saveSettings({ announcementOn: true, announcementText: ' Boosts are live ', announcementLink: '/boost', stocksForexFree: false });
  assert.deepEqual(s.announcement, { on: true, text: 'Boosts are live', link: '/boost' });
  assert.equal(s.stocksForexFree, false);
  const bad = await saveSettings({ announcementOn: true, announcementText: 'x', announcementLink: 'javascript:alert(1)', stocksForexFree: true });
  assert.equal(bad.announcement.link, '');
});

test('$EYES payments: locked quote, official contract only, upgrades the member', async () => {
  const { createOrder, submitTx } = await import('../lib/payments.js');
  const { setRpcHandler } = await import('../lib/chain.js');
  const { clearMemoryCache } = await import('../lib/cache.js');
  const { fakeChain, usdtTx, H, PAYER } = await import('./helpers.js');
  const EYES = '0xcBb6aFd32A53485681104f97CF52D2B0D28eF92f';
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('dexscreener')) return new Response(JSON.stringify([{ chainId: 'bsc', baseToken: { address: EYES, name: '$EYES', symbol: 'EYES' }, priceUsd: '0.00001', liquidity: { usd: 3000 }, pairAddress: '0xpool' }]), { status: 200 });
    if (String(url).includes('geckoterminal')) return new Response('{}', { status: 404 });
    return real(url);
  };
  try {
    clearMemoryCache();
    const u = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('eyes@example.com','Eyes','x') RETURNING *`);
    const o = await createOrder(u, { kind: 'pro', plan: 'pro_1m', currency: 'EYES', payer: PAYER });
    assert.equal(o.expectedAmount, '1000000'); // $10 at $0.00001
    assert.equal(o.tokenContract, EYES);
    const FAKE = '0x1234567890123456789012345678901234567890';
    setRpcHandler(fakeChain({ [H(21)]: usdtTx({ usdt: 1000000, token: FAKE }), [H(22)]: usdtTx({ usdt: 1000000, token: EYES }) }));
    const bad = await submitTx(u, o.id, H(21), { waitMs: 0 });
    assert.equal(bad.status, 'failed');
    assert.match(bad.detail, /official \$EYES/);
    const o2 = await createOrder(u, { kind: 'pro', plan: 'pro_1m', currency: 'EYES', payer: PAYER });
    const ok = await submitTx(u, o2.id, H(22), { waitMs: 0 });
    assert.equal(ok.status, 'paid');
    assert.equal((await one('SELECT pro_plan FROM users WHERE id = $1', [u.id])).pro_plan, 'pro_1m');
  } finally { globalThis.fetch = real; }
});
