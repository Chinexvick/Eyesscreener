// New-listing posts in the Dex Eyes Telegram channel. Switched on by two environment variables on the host:
// TELEGRAM_BOT_TOKEN (from @BotFather, secret) and TELEGRAM_CHANNEL (defaults to @dexeyes). The bot has to be an
// admin of the channel. Without the token everything here quietly does nothing.
import { ApiError } from './http.js';
import { query } from './db.js';
import { CHAINS } from './config.js';
import { dexTokens } from './providers.js';

const SITE = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://eyesscreener.vercel.app')).replace(/\/+$/, '');
const token = () => (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const channel = () => (process.env.TELEGRAM_CHANNEL || '@dexeyes').trim();
export const telegramStatus = () => ({ connected: Boolean(token()), channel: channel() });

const esc = (v) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(2)}`);
const price = (n) => (n >= 1 ? `$${n.toFixed(4)}` : `$${n.toFixed(14).replace(/^(0\.0*\d{4})\d*$/, '$1').replace(/0+$/, '')}`);

export function listingMessage(l, market) {
  const url = `${SITE}/t/${encodeURIComponent(l.chain)}/${encodeURIComponent(l.address)}`;
  const facts = market ? [market.priceUsd > 0 && `Price: ${price(market.priceUsd)}`, market.marketCap > 0 && `Market cap: ${money(market.marketCap)}`, market.liquidityUsd > 0 && `Liquidity: ${money(market.liquidityUsd)}`].filter(Boolean) : [];
  return {
    text: [`<b>New listing on Dex Eyes</b>`, '', `<b>${esc(l.name)} ($${esc(String(l.symbol).replace(/^\$/, ''))})</b>`, `Chain: ${esc(CHAINS[l.chain]?.name || l.chain)}`, ...facts, '', `<code>${esc(l.address)}</code>`, '', url].join('\n'),
    url,
  };
}

async function send(text, url) {
  let r, j;
  try {
    r = await fetch(`https://api.telegram.org/bot${token()}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ chat_id: channel(), text, parse_mode: 'HTML', ...(url ? { link_preview_options: { url, prefer_large_media: true }, reply_markup: { inline_keyboard: [[{ text: 'View on Dex Eyes', url }]] } } : {}) }),
    });
    j = await r.json();
  } catch { throw new Error('Telegram could not be reached'); } // never pass the original error on: its text can hold the bot token
  if (!j?.ok) throw new Error(`Telegram refused the message: ${String(j?.description || r.status).slice(0, 160)}`);
}

// Posts every live listing from the last day that has not been posted yet. Each row is claimed before it is sent,
// so two requests at once cannot post it twice, and a failed post is released for the next try.
export async function announceListings() {
  if (!token()) return 0;
  let done = 0;
  try {
    const rows = await query(`UPDATE listings SET announced_at = now() WHERE announced_at IS NULL AND status = 'live' AND created_at > now() - interval '1 day' RETURNING id, chain, address, name, symbol`);
    for (const l of rows) {
      try {
        const mk = (await dexTokens(l.chain, [l.address]).catch(() => ({})))[l.address.toLowerCase()];
        const msg = listingMessage(l, mk);
        await send(msg.text, msg.url); done++;
      } catch (e) {
        console.error('[telegram]', e.message);
        await query('UPDATE listings SET announced_at = NULL WHERE id = $1', [l.id]);
      }
    }
  } catch (e) { console.error('[telegram]', e.message); }
  return done;
}

export async function sendTest() {
  if (!token()) throw new ApiError(400, 'The bot is not connected yet.');
  try { await send('Dex Eyes is connected. New listings will be posted here.'); } catch (e) { throw new ApiError(502, e.message); }
}
