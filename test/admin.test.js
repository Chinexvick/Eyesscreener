import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, fakeChain, bnbTx, H, PAYER } from './helpers.js';
import { setRpcHandler } from '../lib/chain.js';
import { one, query } from '../lib/db.js';
import { createOrder, submitTx } from '../lib/payments.js';
import * as adm from '../lib/admin.js';
import { isAdminEmail } from '../lib/auth.js';
import { clearMemoryCache } from '../lib/cache.js';

const realFetch = globalThis.fetch;
test.before(() => {
  process.env.ADMIN_EMAILS = 'boss@example.com';
  process.env.ADMIN_SETUP_KEY = 'setup-key-0123456789abcdef';
  globalThis.fetch = async (url) => (String(url).includes('coingecko.com')
    ? new Response(JSON.stringify({ binancecoin: { usd: 500, usd_24h_change: 1 }, ethereum: { usd: 3000 }, bitcoin: { usd: 90000 } }), { status: 200 })
    : new Response('[]', { status: 200 }));
});
test.after(() => { globalThis.fetch = realFetch; });
const fakeRes = () => ({ cookie: '', setHeader(k, v) { if (k === 'Set-Cookie') this.cookie = v; } });
const KEY = 'setup-key-0123456789abcdef';
const setupAdmin = async (pw = 'Strong-pass-123') => { const { ticket } = await adm.adminVerifyKey(req, { email: 'boss@example.com', key: KEY }); return adm.adminSetup(req, null, { email: 'boss@example.com', ticket, password: pw, password2: pw }); };
const req = { headers: {}, socket: { remoteAddress: '1.2.3.4' }, method: 'POST' };

test('admin setup needs the allow-listed email and the private key, and works only once', async () => {
  clearMemoryCache(); await freshDb();
  assert.ok(isAdminEmail('BOSS@example.com'));
  assert.equal((await adm.adminStart(req, { email: 'boss@example.com' })).step, 'key');
  assert.equal((await adm.adminStart(req, { email: 'stranger@example.com' })).step, 'password');
  await assert.rejects(() => adm.adminVerifyKey(req, { email: 'boss@example.com', key: 'wrong-key' }), /not valid/);
  await assert.rejects(() => adm.adminVerifyKey(req, { email: 'other@example.com', key: KEY }), /not valid/);
  const t = (await adm.adminVerifyKey(req, { email: 'boss@example.com', key: KEY })).ticket;
  await assert.rejects(() => adm.adminSetup(req, null, { email: 'boss@example.com', ticket: 'forged.ticket', password: 'Strong-pass-123', password2: 'Strong-pass-123' }), /not valid/);
  await assert.rejects(() => adm.adminSetup(req, null, { email: 'boss@example.com', ticket: t, password: 'short1', password2: 'short1' }), /at least 10/);
  await assert.rejects(() => adm.adminSetup(req, null, { email: 'boss@example.com', ticket: t, password: 'Strong-pass-123', password2: 'Different-123' }), /do not match/);
  const u = await adm.adminSetup(req, null, { email: 'boss@example.com', ticket: t, password: 'Strong-pass-123', password2: 'Strong-pass-123' });
  assert.equal((await adm.adminStart(req, { email: 'boss@example.com' })).step, 'password');
  assert.equal(u.email, 'boss@example.com');
  assert.equal((await adm.adminLogin(req, fakeRes(), { email: 'boss@example.com', password: 'Strong-pass-123' })).email, 'boss@example.com');
  await assert.rejects(() => adm.adminLogin(req, fakeRes(), { email: 'boss@example.com', password: 'wrong-pass-123' }), /Incorrect/);
  const r = fakeRes(); await adm.adminLogin(req, r, { email: 'boss@example.com', password: 'Strong-pass-123' });
  assert.ok((await adm.currentAdmin({ headers: { cookie: r.cookie.split(';')[0] } })).id);
  assert.equal(await adm.currentAdmin({ headers: { cookie: 'dex_admin=bad.sig' } }), null);
  assert.equal(await adm.currentAdmin({ headers: {} }), null);
  await assert.rejects(() => adm.adminVerifyKey(req, { email: 'boss@example.com', key: KEY }), /not valid/);
});

test('admin sees orders, wallets with several payments, flags, and can grant or revoke Pro', async () => {
  clearMemoryCache(); await freshDb();
  const admin = await setupAdmin();
  const user = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('buyer@b.co','Buyer','x') RETURNING *`);
  const a = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  setRpcHandler(fakeChain({ [H(1)]: bnbTx({ bnb: 0.02 }), [H(2)]: bnbTx({ bnb: 0.02 }) }));
  assert.equal((await submitTx(user, a.id, H(1), { waitMs: 0 })).status, 'paid');
  const b = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  assert.equal((await submitTx(user, b.id, H(2), { waitMs: 0 })).status, 'paid');
  const c = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'BNB', payer: PAYER });
  await assert.rejects(() => submitTx(user, c.id, H(1), { waitMs: 0 }), /already been used/);

  const ov = await adm.overview();
  assert.equal(ov.stats.paid_orders, 2);
  assert.equal(ov.stats.pro, 1);
  assert.equal(ov.stats.open_flags, 1);
  const list = await adm.listOrders({ status: 'paid' });
  assert.equal(list.total, 2);
  const w = await adm.wallets();
  assert.equal(w.length, 1);
  assert.equal(w[0].paid, 2);
  assert.equal(w[0].hashes, 2);
  const flags = await adm.listFlags({});
  assert.equal(flags[0].kind, 'tx_reuse');
  await adm.resolveFlag(req, admin, flags[0].id, 'checked');
  assert.equal((await adm.listFlags({})).length, 0);

  const csv = await adm.ordersCsv({});
  assert.match(csv.split('\n')[0], /tx_hash/);
  assert.equal(csv.split('\n').length, 4);

  await adm.setPro(req, admin, user.id, { action: 'revoke' });
  assert.equal((await one('SELECT pro_until FROM users WHERE id = $1', [user.id])).pro_until, null);
  await adm.setPro(req, admin, user.id, { action: 'grant', days: 30 });
  assert.ok(new Date((await one('SELECT pro_until FROM users WHERE id = $1', [user.id])).pro_until) > new Date());
  const bossUser = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('boss@example.com','B','x') RETURNING *`);
  await assert.rejects(() => adm.setBan(req, admin, bossUser.id, true), /cannot be suspended/);
  await adm.setBan(req, admin, user.id, true);
  assert.equal((await one('SELECT banned FROM users WHERE id = $1', [user.id])).banned, true);
  assert.ok((await adm.auditLog()).length >= 4);
});

test('manual approval needs a reason and grants Pro exactly once', async () => {
  clearMemoryCache(); await freshDb();
  const admin = await setupAdmin();
  const user = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('buyer@b.co','Buyer','x') RETURNING *`);
  const o = await createOrder(user, { kind: 'pro', plan: 'pro_3m', currency: 'USDT', payer: PAYER });
  await assert.rejects(() => adm.approveOrder(req, admin, o.id, ''), /reason/);
  const done = await adm.approveOrder(req, admin, o.id, 'Paid with exchange transfer, verified by hand');
  assert.equal(done.status, 'paid');
  await assert.rejects(() => adm.approveOrder(req, admin, o.id, 'again please'), /already paid/);
  const u = await one('SELECT pro_until FROM users WHERE id = $1', [user.id]);
  assert.ok(new Date(u.pro_until) > new Date(Date.now() + 89 * 86400000) && new Date(u.pro_until) < new Date(Date.now() + 91 * 86400000));
});

test('free listings keep Telegram and X links, and those win over links found elsewhere', async () => {
  clearMemoryCache(); await freshDb();
  const admin = await setupAdmin();
  const base = { chain: 'bsc', address: '0x' + 'ab'.repeat(20), name: 'Test Coin', symbol: 'tst' };
  await assert.rejects(() => adm.createListing(req, admin, { ...base, telegram: 'https://x.com/wrongbox' }), /Telegram link/);
  await assert.rejects(() => adm.createListing(req, admin, { ...base, twitter: 'javascript:alert(1)' }), /X link/);
  const l = await adm.createListing(req, admin, { ...base, telegram: '@testcoin', twitter: 'x.com/testcoin' });
  assert.equal(l.telegram, 'https://t.me/testcoin'); assert.equal(l.twitter, 'https://x.com/testcoin');
  assert.equal(adm.socialUrl('telegram', 'https://t.me/+AbC-12_x'), 'https://t.me/+AbC-12_x');
  assert.equal(adm.socialUrl('twitter', ''), null);
  const { listingMeta, mergeSocials } = await import('../lib/service.js');
  const meta = await listingMeta('bsc', base.address);
  assert.deepEqual(mergeSocials(meta, { socials: [{ type: 'twitter', url: 'https://x.com/old' }, { type: 'discord', url: 'https://discord.gg/a' }] }, null).map((s) => s.url),
    ['https://t.me/testcoin', 'https://x.com/testcoin', 'https://discord.gg/a']);
});
