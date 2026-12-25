import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './helpers.js';
import { one } from '../lib/db.js';
import { googleSignIn, verifyGoogleCredential } from '../lib/auth.js';

const JWT = 'aaa.bbb.ccc';
const reply = (p, ok = true) => async () => ({ ok, json: async () => p });
const good = { aud: 'cid-123', iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 600), email: 'New.Person@Gmail.com', email_verified: 'true', name: 'New Person' };

test.before(async () => { await freshDb(); process.env.GOOGLE_CLIENT_ID = 'cid-123'; });

test('google sign-in creates the account once, then signs the same person in', async () => {
  const u = await googleSignIn(JWT, reply(good));
  assert.equal(u.email, 'new.person@gmail.com');
  assert.equal(u.name, 'New Person');
  const again = await googleSignIn(JWT, reply(good));
  assert.equal(again.id, u.id);
  assert.equal((await one(`SELECT count(*)::int AS n FROM users WHERE lower(email) = 'new.person@gmail.com'`)).n, 1);
});

test('google tokens for another app, unverified emails and bad tokens are refused', async () => {
  await assert.rejects(() => verifyGoogleCredential(JWT, reply({ ...good, aud: 'someone-else' })), /failed/);
  await assert.rejects(() => verifyGoogleCredential(JWT, reply({ ...good, email_verified: 'false' })), /failed/);
  await assert.rejects(() => verifyGoogleCredential(JWT, reply({ ...good, iss: 'evil.example' })), /failed/);
  await assert.rejects(() => verifyGoogleCredential(JWT, reply({ ...good, exp: '1' })), /failed/);
  await assert.rejects(() => verifyGoogleCredential('not a token', reply(good)), /failed/);
  await assert.rejects(() => verifyGoogleCredential(JWT, reply({}, false)), /failed/);
});
