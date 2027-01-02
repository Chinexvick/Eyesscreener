import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { query, setTestDb } from '../lib/db.js';
import { cached, clearMemoryCache } from '../lib/cache.js';
import { clearSettingsCache } from '../lib/settings.js';
import { listedRows } from '../lib/service.js';

test('visitors asking at the same moment share one lookup, and a saved value is reused', async () => {
  await freshDb(); clearMemoryCache();
  let n = 0; const load = async () => { n++; await new Promise((r) => setTimeout(r, 20)); return { n }; };
  const got = await Promise.all(Array.from({ length: 50 }, () => cached('k', 60, load)));
  assert.equal(n, 1); assert.ok(got.every((x) => x.n === 1));
  clearMemoryCache();
  assert.deepEqual(await cached('k', 60, load), { n: 1 }); assert.equal(n, 1);
});

test('an expired value is refreshed, and only used again when the source fails', async () => {
  await freshDb(); clearMemoryCache();
  await cached('k', 60, async () => 'old');
  await query(`UPDATE api_cache SET expires_at = now() - interval '1 hour'`); clearMemoryCache();
  assert.equal(await cached('k', 60, async () => { throw new Error('down'); }), 'old');
  assert.equal(await cached('k', 60, async () => 'new'), 'new');
  clearMemoryCache();
  await assert.rejects(cached('never-seen', 60, async () => { throw new Error('down'); }), /down/);
});

test('if the database stops, the official tokens still show', async () => {
  clearMemoryCache(); clearSettingsCache();
  setTestDb({ query: async () => { throw new Error('402 quota'); } });
  const old = globalThis.fetch; globalThis.fetch = async () => { throw new Error('offline'); };
  try { const rows = await listedRows(null, true); assert.equal(rows[0].symbol, 'EYES'); assert.ok(rows.length >= 7); }
  finally { globalThis.fetch = old; setTestDb(null); clearMemoryCache(); clearSettingsCache(); }
});
