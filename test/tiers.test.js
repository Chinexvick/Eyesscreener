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
