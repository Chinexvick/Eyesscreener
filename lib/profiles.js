// Token profiles: the banner, logo, links and description shown for a token. The admin can change any of them.
// A project owner pays once to claim their token, then sends updates. Updates go live at once when the payment came
// from the wallet that created or owns the contract. Every other update waits for the admin, because a paid stranger
// could otherwise point a real project's holders at a scam site.
import { ApiError } from './http.js';
import { one, query } from './db.js';
import { rateLimit } from './auth.js';
import { goplus } from './providers.js';
import { CHAINS, OFFICIAL_TOKENS, isAddress, isEvmAddress, lc } from './config.js';
import { socialUrl, siteUrl, imageUrl } from './links.js';

export const FIELDS = ['logo_url', 'banner_url', 'website', 'twitter', 'telegram', 'discord', 'description'];
const isFlagship = (chain, address) => OFFICIAL_TOKENS.some((t) => t.flagship && t.chain === chain && lc(t.address) === lc(address));

export function cleanProfile(b) {
  return {
    logo_url: imageUrl(b.logoUrl), banner_url: imageUrl(b.bannerUrl, { uploadOnly: true }), website: siteUrl(b.website),
    twitter: socialUrl('twitter', b.twitter), telegram: socialUrl('telegram', b.telegram), discord: socialUrl('discord', b.discord),
    description: String(b.description ?? '').replace(/[\u0000-\u001f<>]+/g, ' ').trim().slice(0, 500) || null,
  };
}
export const publicProfile = (p) => ({ logoUrl: p?.logo_url || '', bannerUrl: p?.banner_url || '', website: p?.website || '', twitter: p?.twitter || '', telegram: p?.telegram || '', discord: p?.discord || '', description: p?.description || '' });

export const getProfile = (chain, address) => one('SELECT * FROM profiles WHERE chain = $1 AND address = $2', [chain, lc(address)]);

// Profiles for many tokens at once, as a lookup function.
export async function profilesFor(list) {
  if (!list.length) return () => null;
  const rows = await query('SELECT * FROM profiles WHERE address = ANY($1::text[])', [list.map((t) => lc(t.address))]).catch(() => []);
  const map = new Map(rows.map((r) => [`${r.chain}:${r.address}`, r]));
  return (chain, address) => map.get(`${chain}:${lc(address)}`) || null;
}

export async function publishProfile(chain, address, p) {
  await query(
    `INSERT INTO profiles (chain, address, logo_url, banner_url, website, twitter, telegram, discord, description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (chain, address) DO UPDATE SET logo_url = $3, banner_url = $4, website = $5, twitter = $6, telegram = $7, discord = $8, description = $9, updated_at = now()`,
    [chain, lc(address), ...FIELDS.map((f) => p[f] ?? null)]);
}

// Did this wallet create the contract, or does it own it now?
export async function controlsToken(chain, address, wallet) {
  if (!isEvmAddress(wallet) || !isEvmAddress(address)) return false;
  const rec = (await goplus(chain, [address]).catch(() => ({})))[lc(address)];
  return Boolean(rec) && [rec.creator_address, rec.owner_address].some((a) => a && lc(a) === lc(wallet));
}

// Checked before we take any money.
export async function assertClaimable(user, chain, address, payer) {
  if (isFlagship(chain, address)) throw new ApiError(403, '$EYES is managed by the Dex Eyes team and cannot be claimed.');
  const mine = await one('SELECT status FROM claims WHERE chain = $1 AND lower(address) = $2 AND user_id = $3', [chain, lc(address), user.id]);
  if (mine) throw new ApiError(409, mine.status === 'revoked' ? 'Your access to this token was removed. Contact Dex Eyes.' : 'You have already claimed this token. You can edit it without paying again.');
  const other = await one('SELECT id FROM claims WHERE chain = $1 AND lower(address) = $2 AND approved', [chain, lc(address)]);
  if (other && !(await controlsToken(chain, address, payer))) throw new ApiError(409, 'This token is already managed by another account. If you created it, pay from the wallet that deployed the contract.');
}

const view = (c, live) => ({
  id: c.id, chain: c.chain, address: c.address, name: c.name, symbol: c.symbol, status: c.status, note: c.note, verified: c.verified,
  profile: publicProfile(['pending', 'rejected'].includes(c.status) && c.draft ? c.draft : live), updatedAt: c.updated_at,
});
export async function myClaims(user) {
  const rows = await query('SELECT * FROM claims WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [user.id]);
  const live = await profilesFor(rows);
  return rows.map((c) => view(c, live(c.chain, c.address)));
}

export async function submitProfile(user, id, body) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'Not found');
  await rateLimit(`profile:${user.id}`, 20, 3600);
  const c = await one('SELECT * FROM claims WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (!c) throw new ApiError(404, 'We could not find that token in your account');
  if (c.status === 'revoked') throw new ApiError(403, 'Your access to this token was removed. Contact Dex Eyes.');
  const p = cleanProfile(body);
  if (!FIELDS.some((f) => p[f])) throw new ApiError(400, 'Add at least one detail before you save');
  const verified = await controlsToken(c.chain, c.address, c.payer);
  let row;
  if (verified) {
    await publishProfile(c.chain, c.address, p);
    // The contract's own wallet outranks anyone else who claimed this token.
    await query(`UPDATE claims SET status = 'revoked', approved = false, note = 'The wallet that created this token now manages it.', updated_at = now() WHERE chain = $1 AND lower(address) = $2 AND id <> $3`, [c.chain, lc(c.address), c.id]);
    row = await one(`UPDATE claims SET status = 'live', approved = true, verified = true, draft = NULL, note = NULL, updated_at = now() WHERE id = $1 RETURNING *`, [c.id]);
  } else {
    row = await one(`UPDATE claims SET status = 'pending', verified = false, draft = $2::jsonb, note = NULL, updated_at = now() WHERE id = $1 AND status <> 'revoked' RETURNING *`, [c.id, JSON.stringify(p)]);
    if (!row) throw new ApiError(403, 'Your access to this token was removed. Contact Dex Eyes.');
  }
  return view(row, verified ? p : null);
}

// ---- admin ----
export async function adminClaims() {
  const rows = await query(`SELECT c.*, u.email FROM claims c LEFT JOIN users u ON u.id = c.user_id ORDER BY (c.status = 'pending') DESC, c.updated_at DESC LIMIT 200`);
  const live = await profilesFor(rows);
  const on = new Set([...OFFICIAL_TOKENS.map((t) => `${t.chain}:${lc(t.address)}`), ...(await query('SELECT chain, address FROM listings')).map((l) => `${l.chain}:${lc(l.address)}`)]);
  return rows.map((c) => ({ ...view(c, live(c.chain, c.address)), listed: on.has(`${c.chain}:${lc(c.address)}`), email: c.email, payer: c.payer, version: new Date(c.updated_at).toISOString(), current: publicProfile(live(c.chain, c.address)) }));
}
export async function decideClaim(id, action, { note, version } = {}) {
  const c = await one('SELECT * FROM claims WHERE id = $1', [id]);
  if (!c) throw new ApiError(404, 'Not found');
  if (action === 'revoke') { await query(`UPDATE claims SET status = 'revoked', approved = false, note = $2, updated_at = now() WHERE id = $1`, [id, String(note || '').slice(0, 300) || null]); return c; }
  // Only what the admin has actually looked at can be approved, never an edit sent a moment later.
  if (c.status !== 'pending' || new Date(c.updated_at).toISOString() !== version) throw new ApiError(409, 'This update has changed since you opened it. Refresh and look again.');
  if (action === 'approve') {
    const r = await one(`UPDATE claims SET status = 'live', approved = true, draft = NULL, note = NULL, updated_at = now() WHERE id = $1 AND status = 'pending' AND draft = $2::jsonb RETURNING id`, [id, JSON.stringify(c.draft)]);
    if (!r) throw new ApiError(409, 'This update has changed since you opened it. Refresh and look again.');
    await publishProfile(c.chain, c.address, c.draft);
  } else if (action === 'reject') {
    if (String(note || '').trim().length < 4) throw new ApiError(400, 'Write a short reason so the owner knows what to fix');
    await query(`UPDATE claims SET status = 'rejected', note = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`, [id, String(note).trim().slice(0, 300)]);
  } else throw new ApiError(400, 'Unknown action');
  return c;
}
// A token update only changes the token's page. This puts the same token on the Listed tab too, when the admin says so.
export async function listClaimed(id) {
  const c = await one('SELECT * FROM claims WHERE id = $1', [id]);
  if (!c) throw new ApiError(404, 'Not found');
  if (c.status !== 'live') throw new ApiError(409, 'Approve the update first, then list the token');
  if (OFFICIAL_TOKENS.some((t) => t.chain === c.chain && lc(t.address) === lc(c.address))) throw new ApiError(409, 'That token is already listed');
  const p = (await getProfile(c.chain, c.address)) || {};
  const row = await one(`INSERT INTO listings (chain, address, name, symbol, logo_url, website, twitter, telegram, description, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (chain, lower(address)) DO NOTHING RETURNING id`,
  [c.chain, c.address, c.name, c.symbol, p.logo_url || null, p.website || null, p.twitter || null, p.telegram || null, p.description || null, null]);
  if (!row) throw new ApiError(409, 'That token is already in Listings. If it is hidden, show it from there.');
  return c;
}
// What the edit form starts from: what is showing now, whether it came from a profile, the listing or the built-in list.
export async function editable(chain, address) {
  if (!CHAINS[chain] || !isAddress(address)) throw new ApiError(400, 'Enter a valid token');
  const [p, l] = await Promise.all([getProfile(chain, address), one('SELECT * FROM listings WHERE chain = $1 AND lower(address) = $2', [chain, lc(address)])]);
  const off = OFFICIAL_TOKENS.find((t) => t.chain === chain && lc(t.address) === lc(address));
  const base = l || (off ? { logo_url: off.logo, description: off.tagline } : {});
  return { chain, address, name: l?.name || off?.name || '', symbol: l?.symbol || off?.symbol || '', canRename: Boolean(l), profile: publicProfile(p || base) };
}
export async function adminSave(b) {
  const chain = String(b.chain || ''), address = String(b.address || '').trim();
  if (!CHAINS[chain] || !isAddress(address)) throw new ApiError(400, 'Enter a valid token');
  const p = cleanProfile(b), name = String(b.name || '').trim().slice(0, 40), symbol = String(b.symbol || '').trim().toUpperCase().slice(0, 20);
  const l = await one('SELECT id FROM listings WHERE chain = $1 AND lower(address) = $2', [chain, lc(address)]);
  if (l) {
    if (name.length < 2 || !symbol) throw new ApiError(400, 'Enter the token name and symbol');
    // The listing is kept in step, so a field cleared here does not come back from the old listing.
    await query('UPDATE listings SET name = $2, symbol = $3, logo_url = COALESCE($4, logo_url), website = $5, twitter = $6, telegram = $7, description = $8 WHERE id = $1', [l.id, name, symbol, p.logo_url, p.website, p.twitter, p.telegram, p.description]);
  }
  await publishProfile(chain, address, p);
  return { chain, address, symbol };
}
