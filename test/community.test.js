import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { one, query } from '../lib/db.js';
import { castVote, voteInfo } from '../lib/votes.js';
import { submitProfile, decideClaim, adminClaims, adminSave, assertClaimable, myClaims } from '../lib/profiles.js';
import { finalize, createOrder } from '../lib/payments.js';
import { listingMeta, votedRows } from '../lib/service.js';
import { clearMemoryCache } from '../lib/cache.js';
import { setRpcHandler } from '../lib/chain.js';

const TOKEN = '0x' + 'ab'.repeat(20), DEPLOYER = '0x' + '11'.repeat(20), STRANGER = '0x' + '22'.repeat(20), EYES = '0xcBb6aFd32A53485681104f97CF52D2B0D28eF92f';
const real = globalThis.fetch;
test.before(() => {
  setRpcHandler(async (m) => (m === 'eth_getCode' ? '0x6080' : null));
  globalThis.fetch = async (u) => new Response(JSON.stringify(String(u).includes('gopluslabs') ? { code: 1, result: { [TOKEN]: { creator_address: DEPLOYER, token_name: 'Test', token_symbol: 'TST' } } } : {}), { status: 200 });
});
test.after(() => { globalThis.fetch = real; });
const user = (e) => one('INSERT INTO users (email, name, pass_hash) VALUES ($1,$1,$1) RETURNING *', [e]);
async function claim(u, payer, r = { state: 'paid', paidUsd: 10, detail: 'ok' }) {
  const o = await createOrder(u, { kind: 'profile', currency: 'USDT', payer, token: { chain: 'bsc', address: TOKEN, name: 'Test', symbol: 'TST' } });
  assert.equal(o.usd, 10);
  await finalize(await one('SELECT * FROM orders WHERE id = $1', [o.id]), r);
  return one('SELECT * FROM claims WHERE user_id = $1', [u.id]);
}

test('one vote per token per hour, even with two taps at once', async () => {
  clearMemoryCache(); await freshDb();
  const a = await user('a@x.co'), b = await user('b@x.co');
  const two = await Promise.allSettled([castVote(a, '1', 'bsc', TOKEN), castVote(a, '1', 'bsc', TOKEN.toUpperCase().replace('0X', '0x'))]);
  assert.equal(two.filter((x) => x.status === 'fulfilled').length, 1);
  await castVote(b, '2', 'bsc', TOKEN); await castVote(b, '2', 'bsc', EYES);
  let i = await voteInfo(a, 'bsc', TOKEN);
  assert.equal(i.votes24h, 2); assert.equal(i.rank, 1); assert.ok(i.waitMs > 3500000);
  assert.equal((await voteInfo(null, 'bsc', EYES)).rank, 2);
  await query(`UPDATE vote_state SET last_at = now() - interval '61 minutes'`);
  assert.equal((await castVote(a, '1', 'bsc', TOKEN)).votes24h, 3);
  const rows = await votedRows(null);
  assert.deepEqual(rows.map((r) => r.votes24h), [3, 1]);
  await query(`UPDATE votes SET created_at = now() - interval '2 days'`);
  i = await voteInfo(a, 'bsc', TOKEN); assert.equal(i.votes24h, 0); assert.equal(i.votesTotal, 3); assert.equal(i.rank, null);
});

test('updates from the deployer wallet go live at once, others wait for the admin', async () => {
  clearMemoryCache(); await freshDb();
  const s = await user('s@x.co'), d = await user('d@x.co');
  const c = await claim(s, STRANGER);
  const banner = '/api/logo/' + '1'.repeat(8) + '-1111-1111-1111-' + '1'.repeat(12);
  const r = await submitProfile(s, c.id, { website: 'scam.example', twitter: '@test', bannerUrl: banner });
  assert.equal(r.status, 'pending'); assert.equal(await listingMeta('bsc', TOKEN), null);
  await assert.rejects(() => submitProfile(d, c.id, { website: 'x.example' }), /could not find/);
  const [p] = await adminClaims();
  await submitProfile(s, c.id, { website: 'swapped.example' });
  await assert.rejects(() => decideClaim(c.id, 'approve', { version: p.version }), /changed/);
  await decideClaim(c.id, 'approve', { version: (await adminClaims())[0].version });
  assert.equal((await listingMeta('bsc', TOKEN)).website, 'https://swapped.example/');
  await assert.rejects(() => assertClaimable(d, 'bsc', TOKEN, STRANGER), /another account/);
  const dc = await claim(d, DEPLOYER);
  const live = await submitProfile(d, dc.id, { website: 'real.example', discord: 'https://discord.gg/abc', bannerUrl: banner, description: '<b>Hi</b>' });
  assert.equal(live.status, 'live');
  const m = await listingMeta('bsc', TOKEN);
  assert.equal(m.website, 'https://real.example/'); assert.equal(m.profileBanner, banner); assert.ok(!/[<>]/.test(m.tagline));
  await assert.rejects(() => submitProfile(s, c.id, { website: 'again.example' }), /removed/);
  assert.equal((await myClaims(d))[0].profile.discord, 'https://discord.gg/abc');
  await assert.rejects(() => submitProfile(d, dc.id, { bannerUrl: 'https://evil.example/a.png' }), /Upload/);
});

test('a manual approval never counts as proof of the wallet, and $EYES cannot be claimed', async () => {
  clearMemoryCache(); await freshDb();
  const u = await user('m@x.co');
  const c = await claim(u, DEPLOYER, { paidUsd: 10, detail: 'Approved manually' });
  assert.equal(c.payer, null);
  assert.equal((await submitProfile(u, c.id, { website: 'a.example' })).status, 'pending');
  await assert.rejects(() => assertClaimable(u, 'bsc', EYES, DEPLOYER), /Dex Eyes team/);
  await adminSave({ chain: 'bsc', address: EYES, website: 'https://dexeyes.com', telegram: '@EYES' });
  const m = await listingMeta('bsc', EYES);
  assert.equal(m.website, 'https://dexeyes.com/'); assert.equal(m.official, true); assert.ok(m.logo);
});
