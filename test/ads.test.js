import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { getSettings, saveSettings } from '../lib/settings.js';
import { adRows } from '../lib/service.js';
import { isAddress, isPool, addressKind, ENABLED_CHAINS, CHAINS } from '../lib/config.js';
import { clearMemoryCache } from '../lib/cache.js';

const real = globalThis.fetch;
test.before(() => { globalThis.fetch = async () => new Response('{}', { status: 200 }); });
test.after(() => { globalThis.fetch = real; });

test('home banners: at most five, unsafe links and images are dropped, other settings untouched', async () => {
  clearMemoryCache(); await freshDb();
  const before = await getSettings();
  await saveSettings({ banners: [
    { image: 'https://cdn.example.com/a.jpg', link: 'https://example.com', title: 'One', on: true, ad: true },
    { image: 'javascript:alert(1)', link: 'javascript:alert(1)', title: 'Bad', on: true },
    {}, {}, {}, { image: 'https://cdn.example.com/six.jpg', on: true },
  ] });
  clearMemoryCache();
  const s = await getSettings();
  assert.equal(s.banners.length <= 5, true);
  assert.equal(s.banners[0].title, 'One'); assert.equal(s.banners[0].ad, true);
  assert.ok(!JSON.stringify(s.banners).includes('javascript:'));
  assert.ok(!JSON.stringify(s.banners).includes('six.jpg'));
  assert.equal(s.announcementOn, before.announcementOn);
});

test('ads can be switched off, and $EYES is always in the rotation', async () => {
  clearMemoryCache(); await freshDb();
  await saveSettings({ ads: { popup: false, lists: true } }); clearMemoryCache();
  assert.deepEqual((await getSettings()).ads, { popup: false, lists: true });
  assert.equal((await adRows())[0].symbol.replace('$', ''), 'EYES');
});

test('addresses are recognised on every kind of chain', () => {
  assert.equal(ENABLED_CHAINS.length, 26);
  for (const c of ENABLED_CHAINS) assert.ok(CHAINS[c], c);
  for (const a of ['0xcBb6aFd32A53485681104f97CF52D2B0D28eF92f', 'TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR', '0x2::sui::SUI', 'So11111111111111111111111111111111111111112']) assert.ok(isAddress(a), a);
  assert.ok(!isAddress('0x123')); assert.ok(!isAddress('<script>'));
  assert.ok(isPool('0x' + 'a'.repeat(64)));
  assert.notEqual(addressKind('TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR'), addressKind('0xcBb6aFd32A53485681104f97CF52D2B0D28eF92f'));
});
