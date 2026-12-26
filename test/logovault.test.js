import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import dns from 'node:dns/promises';
import { freshDb } from './helpers.js';
import { query } from '../lib/db.js';
import { vaultFetch } from '../lib/logovault.js';
import { route } from '../lib/router.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 7)]);
dns.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
const real = globalThis.fetch;
const net = (fn) => { const calls = []; globalThis.fetch = async (u) => { calls.push(String(u)); return fn(String(u), calls.length); }; return calls; };
const img = () => new Response(PNG, { status: 200 });
test.after(() => { globalThis.fetch = real; });

async function call(method, url, body) {
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method, url, headers: { host: 'x', 'content-type': 'application/json' } });
  const h = {}; let out;
  const res = { statusCode: 200, setHeader: (k, v) => { h[k.toLowerCase()] = v; }, getHeader: (k) => h[k.toLowerCase()], writeHead(s, hh) { this.statusCode = s; Object.assign(h, hh); }, end: (b) => { out = b; } };
  await route(req, res);
  return { status: res.statusCode, headers: h, body: out };
}

test('an old stored logo is kept when every source is dead', async () => {
  await freshDb();
  net(img);
  assert.ok((await vaultFetch(['https://a.test/x.png'], { key: 's:OLD' })).buf);
  await query("UPDATE images SET created_at = now() - interval '90 days'");
  net(() => new Response('gone', { status: 404 }));
  const again = await vaultFetch(['https://a.test/x.png'], { key: 's:OLD' });
  assert.deepEqual(again.buf, PNG);
});

test('a busy source is tried a second time, a missing logo is not', async () => {
  await freshDb();
  net((u, n) => (n === 1 ? new Response('', { status: 429 }) : img()));
  assert.ok((await vaultFetch(['https://b.test/x.png'])).buf);
  const calls = net(() => new Response('', { status: 404 }));
  assert.equal(await vaultFetch(['https://c.test/x.png']), null);
  assert.equal(calls.length, 1);
});

test('stock logo address: fetched once, then served from our store; callers cannot choose the source', async () => {
  await freshDb();
  const calls = net((u) => (u.includes('parqet') ? img() : new Response('', { status: 404 })));
  const a = await call('GET', '/api/icon/stock/BRK.B?u=https://evil.test/x.png');
  assert.equal(a.status, 200); assert.equal(a.headers['content-type'], 'image/png');
  assert.ok(!calls.some((u) => u.includes('evil')));
  const n = calls.length;
  assert.equal((await call('GET', '/api/icon/stock/brk.b')).status, 200);
  assert.equal(calls.length, n);
  await assert.rejects(call('GET', '/api/icon/stock/%2e%2e%2fx'));
  await assert.rejects(call('GET', '/api/icon/token/bsc/nope'));
});

test('theme choice is saved in a one-year cookie', async () => {
  await freshDb();
  const r = await call('POST', '/api/theme', { theme: 'dark' });
  assert.match(r.headers['set-cookie'], /^dex_theme=dark; Path=\/; SameSite=Lax; Max-Age=31536000/);
  await assert.rejects(call('POST', '/api/theme', { theme: 'x; Domain=evil' }));
});
