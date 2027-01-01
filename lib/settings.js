// Site settings the admin can change from the console without a redeploy.
import { query } from './db.js';
import { ApiError } from './http.js';
import {
  FREE_STOCKS_FOREX, PAYMENT_WALLET, LISTING_FEE_USD, PROFILE_FEE_USD, PLANS, TRENDING_PLANS, TOLERANCE_USD,
  DEFAULT_GREEN, OFFICIAL_TOKENS, USDT_BSC, EYES_TOKEN, isEvmAddress, isAddress, CHAINS, lc,
} from './config.js';
import { checksumOk } from './onchain.js';

let cache = null, at = 0;
export const clearSettingsCache = () => { cache = null; };

// Every price the admin can change, with the built-in price as the starting point.
export const DEFAULT_PRICES = {
  listing: LISTING_FEE_USD, profile: PROFILE_FEE_USD,
  ...Object.fromEntries([...Object.values(PLANS), ...Object.values(TRENDING_PLANS)].map((p) => [p.id, p.usd])),
};
// Payments may fall short by the tolerance, so a price has to sit clearly above it.
export const MIN_PRICE = Math.max(2, Math.ceil(TOLERANCE_USD * 2));
const okPrice = (v) => Number.isFinite(v) && v >= MIN_PRICE && v <= 100000;
const json = (v) => { try { return JSON.parse(v); } catch { return null; } };

function parse(raw) {
  const saved = json(raw.prices || 'null') || {};
  const prices = Object.fromEntries(Object.entries(DEFAULT_PRICES).map(([k, d]) => [k, okPrice(Number(saved[k])) ? Number(saved[k]) : d]));
  const green = json(raw.green_badges || 'null');
  return {
    announcement: { on: raw.announcement_on === '1', text: raw.announcement_text || '', link: raw.announcement_link || '' },
    // Home carousel: up to 5 slots, in order. An empty list means the built-in Dex Eyes banner.
    banners: parseBanners(raw.home_banners),
    ads: { popup: raw.ads_popup !== '0', lists: raw.ads_lists !== '0' },
    // Stocks and Forex stay free unless the admin switches them to Pro (or the STOCKS_FOREX_PRO env var is set).
    stocksForexFree: raw.stocks_forex_pro != null ? raw.stocks_forex_pro !== '1' : FREE_STOCKS_FOREX,
    prices,
    wallet: isEvmAddress(raw.payment_wallet) ? raw.payment_wallet : PAYMENT_WALLET,
    green: new Set((Array.isArray(green) ? green : DEFAULT_GREEN).map(lc)),
    listingsSeenAt: raw.listings_seen_at || null,
  };
}

// fresh: read the database now and fail if it cannot be read. Used wherever money is involved, so an order
// is never created with an old price or an old wallet.
export async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - at < 15_000) return cache;
  let rows;
  try { rows = await query('SELECT key, value FROM settings'); } catch (e) { if (fresh) throw e; return cache || parse({}); }
  cache = parse(Object.fromEntries(rows.map((r) => [r.key, r.value])));
  at = Date.now();
  return cache;
}

const put = (k, v) => query('INSERT INTO settings (key, value, updated_at) VALUES ($1,$2, now()) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [k, String(v)]);

export async function savePrices(b) {
  const now = (await getSettings({ fresh: true })).prices, next = { ...now };
  for (const k of Object.keys(DEFAULT_PRICES)) {
    if (b?.[k] === undefined) continue;
    const v = Math.round(Number(b[k]) * 100) / 100;
    if (!okPrice(v)) throw new ApiError(400, `Every price must be between $${MIN_PRICE} and $100,000.`);
    next[k] = v;
  }
  await put('prices', JSON.stringify(next));
  clearSettingsCache();
  return { before: now, prices: next };
}

// Payments cannot be reversed, so a typo here would lose real money: the address is checked in every way we can.
export function cleanWallet(v) {
  const w = String(v || '').trim();
  if (!isEvmAddress(w) || /^0x0{40}$/.test(w)) throw new ApiError(400, 'Enter a BNB Chain wallet address (0x followed by 40 characters).');
  if (!checksumOk(w)) throw new ApiError(400, 'That address has a typing mistake in it. Copy it again from your wallet.');
  if ([USDT_BSC, EYES_TOKEN, ...OFFICIAL_TOKENS.map((t) => t.address)].some((a) => lc(a) === lc(w))) throw new ApiError(400, 'That is a token contract, not a wallet.');
  return w;
}
export async function saveWallet(v) {
  const wallet = cleanWallet(v), before = (await getSettings({ fresh: true })).wallet;
  await put('payment_wallet', wallet);
  clearSettingsCache();
  return { before, wallet };
}

export async function setGreen(chain, address, on) {
  if (!CHAINS[chain] || !isAddress(address)) throw new ApiError(400, 'Enter a valid token');
  if (!on && OFFICIAL_TOKENS.some((t) => t.flagship && t.chain === chain && lc(t.address) === lc(address))) throw new ApiError(400, '$EYES always keeps the green badge.');
  const set = new Set((await getSettings({ fresh: true })).green), k = lc(`${chain}:${address}`);
  if (on) set.add(k); else set.delete(k);
  await put('green_badges', JSON.stringify([...set]));
  clearSettingsCache();
}
export const markListingsSeen = async () => { await put('listings_seen_at', new Date().toISOString()); clearSettingsCache(); };

export const BANNER_SLOTS = 5;
const okLink = (u) => (/^(https:\/\/|\/(?!\/))[^\s"'<>\\]*$/.test(u) ? u.slice(0, 300) : '');
const okImage = (u) => (/^\/api\/logo\/[0-9a-f-]{36}$/i.test(u) || /^\/assets\/[\w./-]+$/.test(u) || /^https:\/\/[^\s"'<>\\()]+$/.test(u) ? u.slice(0, 400) : '');
function cleanBanner(x) {
  return { image: okImage(String(x?.image || '').trim()), link: okLink(String(x?.link || '').trim()), title: String(x?.title || '').trim().slice(0, 80), on: Boolean(x?.on), ad: Boolean(x?.ad) };
}
function parseBanners(v) {
  try { const l = JSON.parse(v || '[]'); return Array.isArray(l) ? l.slice(0, BANNER_SLOTS).map(cleanBanner) : []; } catch { return []; }
}

export async function saveSettings(b) {
  const link = String(b.announcementLink || '').trim();
  if (Array.isArray(b.banners)) await put('home_banners', JSON.stringify(b.banners.slice(0, BANNER_SLOTS).map(cleanBanner)));
  if (b.ads) { await put('ads_popup', b.ads.popup === false ? '0' : '1'); await put('ads_lists', b.ads.lists === false ? '0' : '1'); }
  if (b.announcementOn === undefined && b.stocksForexFree === undefined) { clearSettingsCache(); return getSettings(); }
  await put('announcement_on', b.announcementOn ? '1' : '0');
  await put('announcement_text', String(b.announcementText || '').trim().slice(0, 200));
  await put('announcement_link', /^(https?:\/\/|\/)/.test(link) ? link.slice(0, 300) : '');
  await put('stocks_forex_pro', b.stocksForexFree === false ? '1' : '0');
  clearSettingsCache();
  return getSettings();
}
