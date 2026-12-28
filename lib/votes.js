// Community votes. One vote per member, per token, every 60 minutes. Counts are real votes only.
import { ApiError } from './http.js';
import { one, query } from './db.js';
import { rateLimit } from './auth.js';
import { CHAINS, isAddress, lc } from './config.js';
import { tokenExists } from './payments.js';

const COOLDOWN = `interval '1 hour'`;

function check(chain, address) {
  if (!CHAINS[chain]) throw new ApiError(400, 'Unsupported chain');
  if (!isAddress(address)) throw new ApiError(400, 'Invalid token address');
}

export async function voteInfo(user, chain, address) {
  check(chain, address);
  const a = lc(address);
  const r = await one(
    `WITH day AS (SELECT chain, lower(address) AS a, count(*) AS n FROM votes WHERE created_at > now() - interval '24 hours' GROUP BY 1, 2),
          me AS (SELECT coalesce((SELECT n FROM day WHERE chain = $1 AND a = $2), 0) AS n)
     SELECT (SELECT n FROM me)::int AS day, (SELECT count(*) FROM votes WHERE chain = $1 AND lower(address) = $2)::int AS total,
            (SELECT count(*) + 1 FROM day WHERE n > (SELECT n FROM me))::int AS rank,
            (SELECT last_at + ${COOLDOWN} FROM vote_state WHERE user_id = $3 AND chain = $1 AND address = $2 AND last_at > now() - ${COOLDOWN}) AS next_at`,
    [chain, a, user?.id || null]);
  return { votes24h: r.day, votesTotal: r.total, rank: r.day ? r.rank : null, waitMs: r.next_at ? Math.max(0, new Date(r.next_at) - Date.now()) : 0 };
}

export async function castVote(user, ip, chain, address) {
  check(chain, address);
  const a = lc(address);
  await rateLimit(`vote:${user.id}`, 120, 3600);
  // Many people can share one mobile network address, so this only stops mass voting from one place.
  await rateLimit(`vote:${ip}:${chain}:${a}`, 60, 3600);
  const known = await one('SELECT address FROM votes WHERE chain = $1 AND lower(address) = $2 LIMIT 1', [chain, a]);
  if (!known && !(await tokenExists(chain, address)).ok) throw new ApiError(404, 'We could not find this token on that chain');
  // One statement, so two quick taps can never both count.
  const r = await one(
    `WITH ok AS (
       INSERT INTO vote_state (user_id, chain, address, last_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id, chain, address) DO UPDATE SET last_at = now() WHERE vote_state.last_at <= now() - ${COOLDOWN} RETURNING 1
     ), v AS (INSERT INTO votes (chain, address, user_id) SELECT $2, $4, $1 FROM ok RETURNING 1)
     SELECT (SELECT count(*) FROM v)::int AS n`, [user.id, chain, a, known?.address || address]);
  const info = await voteInfo(user, chain, address);
  if (!r.n) throw new ApiError(429, `You have already voted for this token. You can vote again in ${Math.max(1, Math.ceil(info.waitMs / 60000))} min.`, 'vote_wait');
  return info;
}

export async function topVoted(chainKey, max = 50) {
  return query(
    `SELECT chain, min(address) AS address, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS day, count(*)::int AS total
     FROM votes WHERE ($1::text IS NULL OR chain = $1) GROUP BY chain, lower(address) ORDER BY day DESC, total DESC LIMIT $2`, [chainKey, max]);
}
