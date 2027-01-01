import crypto from 'node:crypto';
import { ApiError, sleep } from './http.js';
import { one, query } from './db.js';
import { rateLimit, isPro } from './auth.js';
import { getSettings } from './settings.js';
import { announceListings } from './telegram.js';
import { readToken } from './onchain.js';
import { getBnbUsd, dexTokens, goplus, gtOhlcv } from './providers.js';
import * as chain from './chain.js';
import { originalOf } from './logos.js';
import { assertClaimable } from './profiles.js';
import {
  CHAINS, USDT_BSC, USDT_DECIMALS, EYES_TOKEN, EYES_PAYMENTS, EYES_MIN_LIQUIDITY_USD, TRANSFER_TOPIC, REQUIRED_CONFIRMATIONS,
  TOLERANCE_USD, ORDER_TTL_MIN, PLANS, TRENDING_PLANS, isAddress, isEvmAddress, lc, OFFICIAL_TOKENS,
} from './config.js';

const TX_RE = /^0x[0-9a-fA-F]{64}$/;
const topicAddr = (t) => '0x' + String(t || '').slice(-40).toLowerCase();

export function publicOrder(o) {
  return {
    id: o.id, kind: o.kind, plan: o.plan, usd: Number(o.usd), currency: o.currency,
    expectedAmount: Number(o.expected_amount).toFixed(o.currency === 'USDT' ? 2 : o.currency === 'EYES' ? 0 : 6), quoteRate: Number(o.quote_rate),
    payTo: o.pay_to, tokenContract: o.currency === 'EYES' ? EYES_TOKEN : o.currency === 'USDT' ? USDT_BSC : null, payer: o.payer, txHash: o.tx_hash, status: o.status,
    paidUsd: o.paid_usd == null ? null : Number(o.paid_usd), confirmations: o.confirmations,
    requiredConfirmations: REQUIRED_CONFIRMATIONS, detail: o.detail, meta: o.meta,
    createdAt: o.created_at, expiresAt: o.expires_at, verifiedAt: o.verified_at,
  };
}

const cleanUrl = (v, max = 200) => {
  if (!v) return null;
  if (String(v).startsWith('/api/img?')) v = originalOf(String(v));
  if (!v) return null;
  const s = String(v).trim().slice(0, max);
  if (/^\/api\/logo\/[0-9a-f-]{36}$/i.test(s)) return s; // an image uploaded through Dex Eyes
  try { const u = new URL(s); return ['https:', 'http:'].includes(u.protocol) ? u.toString() : null; } catch { return null; }
};
const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

// -------- create order --------
export async function createOrder(user, body) {
  await rateLimit(`order:${user.id}`, 12, 3600);
  const kind = body.kind;
  const currency = body.currency;
  if (!['listing', 'pro', 'trending', 'profile'].includes(kind)) throw new ApiError(400, 'Unknown order type');
  if (!['BNB', 'USDT', 'EYES'].includes(currency)) throw new ApiError(400, 'Pay with BNB, USDT (BEP-20) or $EYES');
  const payer = String(body.payer || '').trim();
  if (!isEvmAddress(payer)) throw new ApiError(400, 'Enter the wallet address you will pay from (0x…)');

  const { prices, wallet } = await getSettings({ fresh: true });
  let usd, plan = null, meta = {};
  if (kind === 'pro') {
    const p = PLANS[body.plan];
    if (!p) throw new ApiError(400, 'Choose a Pro plan');
    usd = prices[p.id]; plan = p.id;
  } else {
    const tp = kind === 'trending' ? TRENDING_PLANS[body.plan] : null;
    if (kind === 'trending' && !tp) throw new ApiError(400, 'Choose how long you want to trend');
    usd = tp ? prices[tp.id] : prices[kind]; if (tp) plan = tp.id;
    const t = body.token || {};
    const chainKey = String(t.chain || '');
    if (!CHAINS[chainKey]) throw new ApiError(400, 'Choose a supported chain');
    const address = String(t.address || '').trim();
    if (!isAddress(address)) throw new ApiError(400, 'Enter a valid token contract address');
    if (kind === 'listing') {
      if (OFFICIAL_TOKENS.some((o) => o.chain === chainKey && o.address && lc(o.address) === lc(address))) throw new ApiError(409, 'This token is already an official Dex Eyes listing');
      const dup = await one('SELECT id FROM listings WHERE chain = $1 AND lower(address) = $2', [chainKey, lc(address)]);
      if (dup) throw new ApiError(409, 'This token is already listed');
    }
    if (kind === 'profile') await assertClaimable(user, chainKey, address, payer);
    const exists = await tokenExists(chainKey, address);
    if (!exists.ok) throw new ApiError(400, `We could not find a token contract at that address on ${CHAINS[chainKey].name}. Check the address and the chain.`);
    meta = {
      chain: chainKey, address,
      name: cleanText(t.name, 40) || exists.name || 'Token', symbol: cleanText(t.symbol, 20).toUpperCase() || exists.symbol || '?',
      logo_url: cleanUrl(t.logoUrl), website: cleanUrl(t.website), twitter: cleanUrl(t.twitter), telegram: cleanUrl(t.telegram),
      description: cleanText(t.description, 300),
    };
    // One open listing order per token at a time
    await query(`UPDATE orders SET status = 'expired', detail = 'Replaced by a newer order' WHERE user_id = $1 AND kind = $3 AND status = 'awaiting_payment' AND meta->>'address' = $2`, [user.id, address, kind]);
  }

  // A payer wallet can only have one open order at a time (stops someone else claiming a payment made from your wallet).
  const clash = await one(
    `SELECT id FROM orders WHERE lower(payer) = $1 AND user_id <> $2 AND (status = 'verifying' OR (status = 'awaiting_payment' AND expires_at > now())) LIMIT 1`,
    [lc(payer), user.id],
  );
  if (clash) throw new ApiError(409, 'That wallet address already has an open order on another account. Wait for it to finish or use a different wallet.');

  let rate = 1, expected;
  if (currency === 'BNB') {
    rate = await getBnbUsd();
    expected = (Math.ceil((usd / rate) * 1e6) / 1e6).toFixed(6);
  } else if (currency === 'EYES') {
    const q = await eyesQuote(usd);
    rate = q.perUsd; expected = q.amount; // rate = how many EYES one dollar buys right now
  } else expected = usd.toFixed(2);

  const row = await one(
    `INSERT INTO orders (user_id, kind, plan, usd, currency, quote_rate, expected_amount, pay_to, payer, meta, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb, now() + ($11 || ' minutes')::interval) RETURNING *`,
    [user.id, kind, plan, usd, currency, rate, expected, wallet, payer, JSON.stringify(meta), String(ORDER_TTL_MIN)],
  );
  return publicOrder(row);
}

// How many $EYES an order costs right now. We use the lower of the live price and the last hour's average, so a quick
// price spike cannot be used to pay with fewer tokens. The quote is locked into the order.
export async function eyesQuote(usd) {
  const off = () => new ApiError(503, 'Paying with $EYES is unavailable right now. Please use BNB or USDT.');
  if (!EYES_PAYMENTS) throw off();
  const d = (await dexTokens('bsc', [EYES_TOKEN]).catch(() => ({})))[lc(EYES_TOKEN)];
  if (!d || !(d.priceUsd > 0) || (d.liquidityUsd || 0) < EYES_MIN_LIQUIDITY_USD) throw off();
  let price = d.priceUsd;
  if (d.pairAddress) {
    const c = await gtOhlcv('bsc', d.pairAddress, '1H').catch(() => []);
    const closes = c.map((x) => x.c).filter((x) => x > 0);
    if (closes.length >= 10) price = Math.min(price, closes.reduce((s, x) => s + x, 0) / closes.length);
  }
  return { price, perUsd: Math.round((1 / price) * 1e8) / 1e8, amount: String(Math.ceil(usd / price)) };
}

let eyesDecimals = null;
async function getEyesDecimals() {
  if (eyesDecimals != null) return eyesDecimals;
  try { const r = await chain.rpc('eth_call', [{ to: EYES_TOKEN, data: '0x313ce567' }, 'latest']); const n = parseInt(r, 16); if (n >= 0 && n <= 36) return (eyesDecimals = n); } catch { /* use 18 */ }
  return 18;
}

export async function tokenExists(chainKey, address) {
  try {
    if (chainKey === 'bsc') {
      const code = await chain.getCode(address);
      if (code && code !== '0x') return { ok: true };
    }
    const sec = await goplus(chainKey, [address]);
    const rec = sec[lc(address)];
    if (rec && Object.keys(rec).length) return { ok: true, name: rec.token_name, symbol: rec.token_symbol };
    const dx = await dexTokens(chainKey, [address]);
    const d = dx[lc(address)];
    if (d) return { ok: true, name: d.name, symbol: d.symbol };
    const own = !CHAINS[chainKey].goplus && CHAINS[chainKey].rpcs.length && isEvmAddress(address) ? await readToken(chainKey, address) : null;
    if (own) return { ok: true, ...own };
  } catch { /* fall through */ }
  return { ok: false };
}

// -------- core verification (pure given the chain client) --------
export async function checkPayment(order, now = Date.now()) {
  const hash = order.tx_hash;
  const tx = await chain.getTx(hash);
  if (!tx) return { state: 'pending', detail: 'Transaction not found on BNB Chain yet. Waiting for it to appear…' };
  if (!tx.blockNumber) return { state: 'pending', detail: 'Transaction is pending. Waiting for it to be mined…' };
  const receipt = await chain.getReceipt(hash);
  if (!receipt) return { state: 'pending', detail: 'Transaction is being confirmed…' };
  if (receipt.status !== '0x1') return { state: 'failed', detail: 'That transaction failed on-chain (reverted). Send the payment again and submit the new hash.', flag: 'reverted' };

  const blockNo = parseInt(tx.blockNumber, 16);
  const head = await chain.getBlockNumber();
  const confirmations = Math.max(0, head - blockNo + 1);
  const block = await chain.getBlock(blockNo);
  const ts = block ? parseInt(block.timestamp, 16) * 1000 : now;
  if (ts < new Date(order.created_at).getTime() - 15000) {
    return { state: 'failed', detail: 'That transaction was made before this order was created. Please send a new payment for this order.', flag: 'pre_order' };
  }

  const wallet = lc(order.pay_to), payer = lc(order.payer);
  let paidAmount, paidUsd;
  if (order.currency === 'BNB') {
    if (lc(tx.to) !== wallet) return { state: 'failed', detail: 'That transaction was not sent to the Dex Eyes payment wallet.', flag: 'wrong_recipient' };
    if (lc(tx.from) !== payer) return { state: 'failed', detail: `That transaction was sent from a different wallet than the one you entered (${order.payer.slice(0, 8)}…).`, flag: 'wrong_sender' };
    paidAmount = Number((BigInt(tx.value) * 1000000n) / 10n ** 18n) / 1e6;
    paidUsd = paidAmount * Number(order.quote_rate);
  } else if (order.currency === 'EYES') {
    // Only Transfer events emitted by the official $EYES contract count. A look-alike token is a different contract address.
    const logs = (receipt.logs || []).filter((l) => lc(l.address) === lc(EYES_TOKEN) && l.topics?.[0] === TRANSFER_TOPIC && topicAddr(l.topics[2]) === wallet);
    if (!logs.length) return { state: 'failed', detail: 'No transfer of the official $EYES token to the Dex Eyes payment wallet was found in that transaction. Tokens with the same name but a different contract do not count.', flag: 'wrong_recipient' };
    const mine = logs.filter((l) => topicAddr(l.topics[1]) === payer);
    if (!mine.length) return { state: 'failed', detail: `The $EYES was sent from a different wallet than the one you entered (${order.payer.slice(0, 8)}…).`, flag: 'wrong_sender' };
    const total = mine.reduce((s, l) => s + BigInt(l.data), 0n);
    paidAmount = Number((total * 1000000n) / 10n ** BigInt(await getEyesDecimals())) / 1e6;
    paidUsd = paidAmount / Number(order.quote_rate);
  } else {
    const logs = (receipt.logs || []).filter((l) => lc(l.address) === lc(USDT_BSC) && l.topics?.[0] === TRANSFER_TOPIC && topicAddr(l.topics[2]) === wallet);
    if (!logs.length) return { state: 'failed', detail: 'No USDT (BEP-20) transfer to the Dex Eyes payment wallet was found in that transaction.', flag: 'wrong_recipient' };
    const mine = logs.filter((l) => topicAddr(l.topics[1]) === payer);
    if (!mine.length) return { state: 'failed', detail: `The USDT was sent from a different wallet than the one you entered (${order.payer.slice(0, 8)}…).`, flag: 'wrong_sender' };
    const total = mine.reduce((s, l) => s + BigInt(l.data), 0n);
    paidAmount = Number((total * 1000000n) / 10n ** BigInt(USDT_DECIMALS)) / 1e6;
    paidUsd = paidAmount;
  }
  paidUsd = Math.round(paidUsd * 100) / 100;
  if (paidUsd + TOLERANCE_USD < Number(order.usd)) {
    return { state: 'failed', detail: `Amount too low: we received about $${paidUsd.toFixed(2)} but this order is $${Number(order.usd).toFixed(2)} (we accept up to $${TOLERANCE_USD} less). Send the difference in a new transaction on a new order.`, paidAmount, paidUsd, flag: 'amount_low' };
  }
  if (confirmations < REQUIRED_CONFIRMATIONS) {
    return { state: 'pending', detail: `Payment found. Confirming ${confirmations}/${REQUIRED_CONFIRMATIONS}…`, confirmations, paidAmount, paidUsd };
  }
  return { state: 'paid', detail: paidUsd > Number(order.usd) + TOLERANCE_USD ? `Payment confirmed (overpaid by about $${(paidUsd - Number(order.usd)).toFixed(2)})` : 'Payment confirmed', confirmations, paidAmount, paidUsd };
}

// Marks the order paid and applies its effect (Pro days / live listing) in one atomic statement.
export async function finalize(order, r, from = ['verifying', 'awaiting_payment']) {
  const days = order.kind === 'pro' ? PLANS[order.plan]?.days || 0 : 0;
  const tp = order.kind === 'trending' ? TRENDING_PLANS[order.plan] : null;
  const rows = await query(
    `WITH o AS (
       UPDATE orders SET status = 'paid', paid_amount = $2, paid_usd = $3, confirmations = $4, detail = $5, verified_at = now(), last_check_at = now()
       WHERE id = $1 AND status = ANY($7::text[]) RETURNING id, user_id, kind, meta, payer
     ), u AS (
       UPDATE users SET pro_until = GREATEST(COALESCE(pro_until, now()), now()) + ($6 || ' days')::interval, pro_plan = $10
       WHERE id IN (SELECT user_id FROM o WHERE kind = 'pro') RETURNING id
     ), l AS (
       INSERT INTO listings (chain, address, name, symbol, logo_url, website, twitter, telegram, description, user_id, order_id)
       SELECT meta->>'chain', meta->>'address', meta->>'name', meta->>'symbol', meta->>'logo_url', meta->>'website', meta->>'twitter', meta->>'telegram', meta->>'description', user_id, id
       FROM o WHERE kind = 'listing'
       ON CONFLICT (chain, lower(address)) DO NOTHING RETURNING id
     ), b AS (
       INSERT INTO boosts (chain, address, name, symbol, logo_url, website, twitter, telegram, usd, user_id, order_id, starts_at, ends_at)
       SELECT meta->>'chain', meta->>'address', meta->>'name', meta->>'symbol', meta->>'logo_url', meta->>'website', meta->>'twitter', meta->>'telegram', $8::numeric, user_id, id, now(),
         GREATEST(now(), COALESCE((SELECT max(ends_at) FROM boosts WHERE chain = o.meta->>'chain' AND lower(address) = lower(o.meta->>'address')), now())) + ($9 || ' hours')::interval
       FROM o WHERE kind = 'trending' RETURNING id
     ), c AS (
       INSERT INTO claims (chain, address, name, symbol, user_id, order_id, payer)
       SELECT meta->>'chain', meta->>'address', meta->>'name', meta->>'symbol', user_id, id, CASE WHEN $11::boolean THEN payer END
       FROM o WHERE kind = 'profile' ON CONFLICT (chain, lower(address), user_id) DO NOTHING RETURNING id
     )
     SELECT (SELECT count(*) FROM o)::int AS applied`,
    [order.id, r.paidAmount ?? null, r.paidUsd ?? null, r.confirmations ?? 0, r.detail, String(days), from, tp ? Number(order.usd) : 0, String(tp ? tp.hours : 0), order.kind === 'pro' ? order.plan : null,
      r.state === 'paid'], // the wallet counts as proof only when we saw it pay on chain, never after a manual approval
  );
  const applied = rows[0]?.applied === 1;
  if (applied && order.kind === 'listing') await announceListings();
  return applied;
}

async function setState(order, patch) {
  await query(
    `UPDATE orders SET status = COALESCE($2, status), detail = COALESCE($3, detail), confirmations = COALESCE($4, confirmations),
       paid_amount = COALESCE($5, paid_amount), paid_usd = COALESCE($6, paid_usd), last_check_at = now(), attempts = attempts + 1
     WHERE id = $1 AND status IN ('verifying', 'awaiting_payment', 'failed')`,
    [order.id, patch.status || null, patch.detail || null, patch.confirmations ?? null, patch.paidAmount ?? null, patch.paidUsd ?? null],
  );
}

// Checks an order's transaction. With waitMs > 0 it keeps polling until confirmed (fast "within seconds" path).
export async function verifyOrder(order, { waitMs = 0 } = {}) {
  const deadline = Date.now() + waitMs;
  let last;
  for (;;) {
    try { last = await checkPayment(order); } catch (e) { last = { state: 'pending', detail: 'Could not reach BNB Chain just now. Retrying…' }; }
    if (last.state === 'paid') { await finalize(order, last); break; }
    if (last.state === 'failed') { await recordFlag({ kind: last.flag || 'failed', order, detail: last.detail }); await setState(order, { status: 'failed', detail: last.detail, paidAmount: last.paidAmount, paidUsd: last.paidUsd }); break; }
    await setState(order, { status: 'verifying', detail: last.detail, confirmations: last.confirmations, paidAmount: last.paidAmount, paidUsd: last.paidUsd });
    if (Date.now() + 2500 > deadline) break;
    await sleep(2500);
  }
  return one('SELECT * FROM orders WHERE id = $1', [order.id]);
}

// Suspicious or failed payment attempts, shown to the admin. One row per order, kind and hash.
export async function recordFlag({ kind, order, otherOrderId = null, detail, txHash }) {
  try {
    await query(
      `INSERT INTO payment_flags (kind, order_id, other_order_id, user_id, tx_hash, wallet, detail) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT DO NOTHING`,
      [kind, order.id, otherOrderId, order.user_id, (txHash || order.tx_hash || null), order.payer, String(detail || '').slice(0, 400)],
    );
  } catch (e) { console.error('[flag]', e.message); }
}

// -------- submit a transaction hash --------
export async function submitTx(user, orderId, txHashRaw, { waitMs = 20000, payer: payerRaw } = {}) {
  const txHash = String(txHashRaw || '').trim();
  if (!TX_RE.test(txHash)) throw new ApiError(400, 'That does not look like a transaction hash (0x followed by 64 characters)');
  await rateLimit(`tx:${user.id}`, 30, 3600);
  const order = await one('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [orderId, user.id]);
  if (!order) throw new ApiError(404, 'Order not found');
  if (order.status === 'paid') return publicOrder(order);
  if (order.status === 'expired' || (order.status === 'awaiting_payment' && new Date(order.expires_at) < new Date())) {
    await query(`UPDATE orders SET status = 'expired' WHERE id = $1 AND status = 'awaiting_payment'`, [order.id]);
    throw new ApiError(410, 'This order has expired. Start a new one (prices are locked for 60 minutes).');
  }
  // The sender wallet can be corrected here: it is what the transaction is checked against.
  const wallet = payerRaw ? String(payerRaw).trim() : '';
  if (wallet && lc(wallet) !== lc(order.payer)) {
    if (!isEvmAddress(wallet)) throw new ApiError(400, 'Enter the wallet address you paid from (0x followed by 40 characters)');
    const clash = await one(`SELECT id FROM orders WHERE lower(payer) = $1 AND user_id <> $2 AND (status = 'verifying' OR (status = 'awaiting_payment' AND expires_at > now())) LIMIT 1`, [lc(wallet), user.id]);
    if (clash) throw new ApiError(409, 'That wallet address already has an open order on another account.');
    await query(`UPDATE orders SET payer = $2 WHERE id = $1 AND user_id = $3 AND status IN ('awaiting_payment','failed')`, [order.id, wallet, user.id]);
    order.payer = wallet;
  }
  // A hash can only ever pay for one order. A second use (same or another account) is refused and flagged.
  const used = await one('SELECT id, user_id, payer FROM orders WHERE lower(tx_hash) = $1 AND id <> $2', [txHash.toLowerCase(), order.id]);
  if (used) {
    await recordFlag({ kind: 'tx_reuse', order, otherOrderId: used.id, txHash: txHash.toLowerCase(), detail: used.user_id === user.id ? 'Same account tried to reuse a transaction hash on a different order.' : 'A different account tried to use a transaction hash that already paid another order.' });
    throw new ApiError(409, 'This transaction hash has already been used for another order. Each payment can only be claimed once.');
  }
  try {
    const rows = await query(
      `UPDATE orders SET tx_hash = $2, status = 'verifying', submitted_at = now(), attempts = 0, detail = 'Checking the transaction…'
       WHERE id = $1 AND user_id = $3 AND status IN ('awaiting_payment', 'failed', 'verifying') RETURNING *`,
      [order.id, txHash.toLowerCase(), user.id],
    );
    if (!rows[0]) throw new ApiError(409, 'This order can no longer accept a transaction');
    const updated = await verifyOrder(rows[0], { waitMs });
    return publicOrder(updated);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (String(e.message).includes('orders_tx_uq') || e.code === '23505') {
      await recordFlag({ kind: 'tx_reuse', order, txHash: txHash.toLowerCase(), detail: 'Duplicate hash caught by the database (simultaneous claim).' });
      throw new ApiError(409, 'This transaction hash has already been used for another order. Each payment can only be claimed once.');
    }
    throw e;
  }
}

// -------- status polling (re-checks pending orders) --------
export async function getOrder(user, id, { recheck = true } = {}) {
  let o = await one('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (!o) throw new ApiError(404, 'Order not found');
  if (o.status === 'awaiting_payment' && new Date(o.expires_at) < new Date()) {
    await query(`UPDATE orders SET status = 'expired' WHERE id = $1 AND status = 'awaiting_payment'`, [o.id]);
    o = { ...o, status: 'expired' };
  }
  if (recheck && o.status === 'verifying' && o.tx_hash) {
    const age = o.last_check_at ? Date.now() - new Date(o.last_check_at).getTime() : Infinity;
    if (age > 2000) o = await verifyOrder(o, { waitMs: 0 });
  }
  return publicOrder(o);
}

// -------- background sweep (cron) --------
export async function sweepOrders() {
  const expired = await query(`UPDATE orders SET status = 'expired' WHERE status = 'awaiting_payment' AND expires_at < now() RETURNING id`);
  const stuck = await query(`UPDATE orders SET status = 'failed', detail = 'Transaction was never found on BNB Chain. If you did pay, submit the hash again.' WHERE status = 'verifying' AND submitted_at < now() - interval '45 minutes' AND confirmations = 0 RETURNING id`);
  const pending = await query(`SELECT * FROM orders WHERE status = 'verifying' AND tx_hash IS NOT NULL ORDER BY submitted_at LIMIT 25`);
  let paid = 0;
  for (const o of pending) { const r = await verifyOrder(o, { waitMs: 0 }); if (r.status === 'paid') paid++; }
  await announceListings(); // picks up any post Telegram refused earlier
  return { expired: expired.length, failed: stuck.length, checked: pending.length, paid };
}

export const proStatus = (u) => ({ isPro: isPro(u), proUntil: u.pro_until });
export const newId = () => crypto.randomUUID();
