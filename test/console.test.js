import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, fakeChain, usdtTx, H, PAYER, WALLET } from './helpers.js';
import { query, one } from '../lib/db.js';
import { clearMemoryCache } from '../lib/cache.js';
import { getSettings, savePrices, saveWallet, setGreen, clearSettingsCache, DEFAULT_PRICES } from '../lib/settings.js';
import { createOrder, submitTx } from '../lib/payments.js';
import { changeWallet, createListing, notices, markListingsSeen, walletWatch } from '../lib/admin.js';
import { listingMeta } from '../lib/service.js';
import { getProfile, adminClaims, listClaimed, adminSave } from '../lib/profiles.js';
import { hashPassword } from '../lib/auth.js';
import { parseAltcoinIndex, parseFearGreed } from '../lib/providers.js';
import { listingMessage, announceListings } from '../lib/telegram.js';
import { setRpcHandler } from '../lib/chain.js';

const req = { headers: {}, socket: {} };
const NEW = '0x52908400098527886E0F7030069857D2E4169EE7'; // EIP-55 sample address
const WKC = '0x6Ec90334d89dBdc89E08A133271be3d104128Edb', CHOP = '6oRgRQDZ8RyjbcQZJpsoxUMCXBNXWMgQwPCx4UgRpump';
async function setup() {
  await freshDb(); clearMemoryCache(); clearSettingsCache(); delete process.env.TELEGRAM_BOT_TOKEN;
  const user = await one(`INSERT INTO users (email, name, pass_hash) VALUES ('a@x.io','A','x') RETURNING *`);
  const admin = await one(`INSERT INTO admin_accounts (email, pass_hash) VALUES ('boss@x.io',$1) RETURNING *`, [hashPassword('Strong-pass-123')]);
  return { user, admin };
}

test('a new price is used by the next order, an open order keeps its own, and bad prices are refused', async () => {
  const { user } = await setup();
  const first = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'USDT', payer: PAYER });
  assert.equal(first.usd, 10);
  await savePrices({ pro_1m: 15.5 });
  const next = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'USDT', payer: PAYER });
  assert.equal(next.usd, 15.5); assert.equal(next.expectedAmount, '15.50');
  assert.equal(Number((await one('SELECT usd FROM orders WHERE id = $1', [first.id])).usd), 10);
  for (const bad of [0, 1, -5, 'x', 1e9]) await assert.rejects(savePrices({ listing: bad }), /between/);
  assert.equal((await getSettings()).prices.listing, DEFAULT_PRICES.listing);
});

test('changing the payment wallet needs the password, a valid address, and only affects new orders', async () => {
  const { user, admin } = await setup();
  await walletWatch();
  const old = await createOrder(user, { kind: 'pro', plan: 'pro_1m', currency: 'USDT', payer: PAYER });
  const go = (o) => changeWallet(req, admin, { wallet: NEW, wallet2: NEW, password: 'Strong-pass-123', ...o });
  await assert.rejects(go({ password: 'nope' }), /password/);
  await assert.rejects(go({ wallet2: WALLET }), /do not match/);
  await assert.rejects(go({ wallet: NEW.replace('886E', '886e') }), /typing mistake/);
  await assert.rejects(go({ wallet: '0x55d398326f99059fF775485246999027B3197955' }), /token contract/);
  assert.equal((await getSettings({ fresh: true })).wallet, WALLET);
  await go();
  const o = await createOrder(user, { kind: 'pro', plan: 'pro_3m', currency: 'USDT', payer: PAYER });
  assert.equal(o.payTo, NEW); assert.equal(old.payTo, WALLET);
  assert.match((await walletWatch()).detail, /boss@x\.io/);
  // Money sent to the old wallet does not pay for a new order, money sent to the new one does.
  setRpcHandler(fakeChain({ [H(1)]: usdtTx({ usdt: 25 }), [H(2)]: usdtTx({ usdt: 25, to: NEW }) }));
  assert.equal((await submitTx(user, o.id, H(1), { waitMs: 0 })).status, 'failed');
  assert.equal((await submitTx(user, o.id, H(2), { waitMs: 0 })).status, 'paid');
});

test('orders are refused when the settings cannot be read, instead of using an old wallet', async () => {
  await setup();
  await query('ALTER TABLE settings RENAME COLUMN value TO v2');
  clearSettingsCache();
  await assert.rejects(getSettings({ fresh: true }));
  assert.equal((await getSettings()).wallet, WALLET);
});

test('green badges: WKC is gold, CHOPLIFE is green, the admin can change both, $EYES cannot lose it', async () => {
  const { admin } = await setup();
  await createListing(req, admin, { chain: 'solana', address: CHOP, name: 'CHOPLIFE', symbol: 'CHOP' });
  assert.equal((await listingMeta('bsc', WKC)).official, false); assert.equal((await listingMeta('bsc', WKC)).listed, true);
  assert.equal((await listingMeta('solana', CHOP)).official, true);
  await setGreen('bsc', WKC, true); await setGreen('solana', CHOP, false);
  assert.equal((await listingMeta('bsc', WKC)).official, true); assert.equal((await listingMeta('solana', CHOP)).official, false);
  await assert.rejects(setGreen('bsc', '0xcBb6aFd32A53485681104f97CF52D2B0D28eF92f', false), /always/);
});

test('a listing added by the admin keeps its banner, and paid listings show up as new until seen', async () => {
  const { user, admin } = await setup();
  const bannerUrl = '/api/logo/11111111-1111-1111-1111-111111111111';
  await createListing(req, admin, { chain: 'core', address: PAYER, name: 'Core Thing', symbol: 'CTH', bannerUrl, telegram: '@corething' });
  const p = await getProfile('core', PAYER);
  assert.equal(p.banner_url, bannerUrl); assert.equal(p.telegram, 'https://t.me/corething');
  await assert.rejects(createListing(req, admin, { chain: 'core', address: WALLET, name: 'Bad One', symbol: 'BAD', bannerUrl: 'https://evil.example/x.png' }), /again/);
  assert.equal(await one('SELECT id FROM listings WHERE symbol = $1', ['BAD']), null);
  assert.equal((await notices()).listings.length, 0);
  await query(`INSERT INTO listings (chain, address, name, symbol, user_id) VALUES ('assetchain',$1,'Paid','PAID',$2)`, [WALLET, user.id]);
  assert.equal((await notices()).listings[0].symbol, 'PAID');
  await markListingsSeen();
  assert.equal((await notices()).listings.length, 0);
});

test('Telegram: each listing is posted once, a failed post is tried again, and the token never leaks', async (t) => {
  const { user } = await setup();
  await query(`INSERT INTO listings (chain, address, name, symbol, user_id) VALUES ('assetchain',$1,'A <b> & Co','ACO',$2)`, [WALLET, user.id]);
  assert.equal(await announceListings(), 0); // not connected
  process.env.TELEGRAM_BOT_TOKEN = '123:secret';
  const real = globalThis.fetch, sent = [], logs = []; let ok = false;
  t.mock.method(console, 'error', (...a) => logs.push(a.join(' ')));
  globalThis.fetch = async (u, o) => { if (!ok) throw new Error(`connect failed ${u}`); sent.push(JSON.parse(o.body)); return { status: 200, json: async () => ({ ok: true }) }; };
  try {
    assert.equal(await announceListings(), 0); ok = true;
    assert.deepEqual((await Promise.all([announceListings(), announceListings()])).sort(), [0, 1]);
    assert.equal(await announceListings(), 0);
  } finally { globalThis.fetch = real; delete process.env.TELEGRAM_BOT_TOKEN; }
  assert.equal(sent.length, 1); assert.equal(sent[0].chat_id, '@dexeyes'); assert.match(sent[0].text, /A &lt;b&gt; &amp; Co \(\$ACO\)/);
  assert.ok(logs.length && !logs.join().includes('secret'));
  assert.match(listingMessage({ chain: 'bsc', address: WKC, name: 'W', symbol: 'W' }, { priceUsd: 0.0000000123456, marketCap: 2500 }).text, /Price: \$0\.00000001234\nMarket cap: \$2\.5K/);
});

test('market indexes are read from the page and never guessed', () => {
  assert.deepEqual(parseAltcoinIndex('{"now":{"name":"","altcoinIndex":"38","altcoinMarketcap":"1.2","timestamp":"1798793114"}'), { value: 38, at: 1798793114000 });
  assert.equal(parseFearGreed('"fearGreedIndexData":{"currentIndex":{"score":15,"maxScore":100,"name":"Extreme fear","updateTime":"2027-01-01T08:38:10.033Z"}').value, 15);
  assert.throws(() => parseAltcoinIndex('<html></html>')); assert.throws(() => parseFearGreed('blocked'));
});

test('an accepted token update can be put on the Listed tab, once, with its full symbol', async () => {
  const { user, admin } = await setup();
  const addr = '0xFB77149621c7d9c76778452C11bB9394F81B923b';
  const c = await one(`INSERT INTO claims (chain, address, name, symbol, user_id, status) VALUES ('bsc',$1,'Emptycoin','MTY',$2,'pending') RETURNING *`, [addr, user.id]);
  await assert.rejects(listClaimed(c.id), /Approve the update first/);
  await query(`UPDATE claims SET status = 'live' WHERE id = $1`, [c.id]);
  assert.equal((await adminClaims())[0].listed, false);
  await listClaimed(c.id);
  assert.equal((await adminClaims())[0].listed, true);
  assert.equal((await listingMeta('bsc', addr)).listed, true);
  await assert.rejects(listClaimed(c.id), /already in Listings/);
  await adminSave({ chain: 'bsc', address: addr, name: 'Crystal Stones', symbol: 'crystal stones' });
  assert.equal((await one('SELECT symbol FROM listings')).symbol, 'CRYSTAL STONES');
  assert.ok(admin);
});
