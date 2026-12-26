import test from 'node:test';
import assert from 'node:assert/strict';
import { sniff, safeUrl, keyOf } from '../lib/logovault.js';
import { logoList, originalOf } from '../lib/logos.js';
test('sniff', () => {
  assert.equal(sniff(Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47]), Buffer.alloc(20)])), 'image/png');
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(sniff(Buffer.from('<html>not an image at all</html>')), null);
});
test('safeUrl blocks private and odd targets', async () => {
  for (const u of ['http://example.com/a.png', 'https://127.0.0.1/a.png', 'https://localhost/a.png', 'https://10.0.0.1/a.png', 'https://user:pw@example.com/a.png', 'https://example.com:8443/a.png', 'https://[::1]/a.png', 'file:///etc/passwd', 'nonsense'])
    assert.equal(await safeUrl(u), null, u);
});
test('logoList: own first, one relay for the rest', () => {
  const l = logoList('bsc', '0x6Ec90334d89dBdc89E08A133271be3d104128Edb', '/api/logo/11111111-1111-1111-1111-111111111111', 'https://x.test/a.png');
  assert.equal(l[0], '/api/logo/11111111-1111-1111-1111-111111111111');
  assert.equal(l.length, 3);
  assert.equal(l[2], '/api/icon/token/bsc/0x6Ec90334d89dBdc89E08A133271be3d104128Edb');
  assert.ok(l[1].startsWith('/api/img?u='));
  assert.ok(l[1].includes(encodeURIComponent('https://x.test/a.png')));
  assert.ok(l[1].includes('dd.dexscreener.com'));
  assert.equal(originalOf(l[1]), 'https://x.test/a.png');
  assert.equal(originalOf('/api/logo/abc'), null);
  assert.equal(keyOf(['a']), keyOf(['a']));
});
