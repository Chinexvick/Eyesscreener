// Site settings the admin can change from the console without a redeploy.
import { query } from './db.js';
import { FREE_STOCKS_FOREX } from './config.js';

let cache = null, at = 0;
export const clearSettingsCache = () => { cache = null; };

export async function getSettings() {
  if (cache && Date.now() - at < 15_000) return cache;
  const rows = await query('SELECT key, value FROM settings').catch(() => []);
  const raw = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  cache = {
    announcement: { on: raw.announcement_on === '1', text: raw.announcement_text || '', link: raw.announcement_link || '' },
    // Stocks and Forex stay free unless the admin switches them to Pro (or the STOCKS_FOREX_PRO env var is set).
    stocksForexFree: raw.stocks_forex_pro != null ? raw.stocks_forex_pro !== '1' : FREE_STOCKS_FOREX,
  };
  at = Date.now();
  return cache;
}

export async function saveSettings(b) {
  const put = (k, v) => query('INSERT INTO settings (key, value, updated_at) VALUES ($1,$2, now()) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [k, String(v)]);
  const link = String(b.announcementLink || '').trim();
  await put('announcement_on', b.announcementOn ? '1' : '0');
  await put('announcement_text', String(b.announcementText || '').trim().slice(0, 200));
  await put('announcement_link', /^(https?:\/\/|\/)/.test(link) ? link.slice(0, 300) : '');
  await put('stocks_forex_pro', b.stocksForexFree === false ? '1' : '0');
  clearSettingsCache();
  return getSettings();
}
