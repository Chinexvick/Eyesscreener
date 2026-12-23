import { tdQuote, tdSeries, tdSearch } from './providers.js';
import { POPULAR_STOCKS } from './config.js';

const clamp = (n, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sma = (c, n) => (c.length >= n ? avg(c.slice(-n)) : null);
const pct = (a, b) => (b ? ((a - b) / b) * 100 : null);

function rsi(closes, n = 14) {
  if (closes.length <= n) return null;
  let g = 0, l = 0;
  for (let i = closes.length - n; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) g += d; else l -= d;
  }
  if (l === 0) return 100;
  return 100 - 100 / (1 + g / l);
}

export function computeAnalysis(symbol, values, quote) {
  const rows = [...values].reverse().map((v) => ({ date: v.datetime, c: Number(v.close), h: Number(v.high), l: Number(v.low), v: Number(v.volume) })).filter((r) => Number.isFinite(r.c));
  if (rows.length < 30) return null;
  const closes = rows.map((r) => r.c);
  const last = closes[closes.length - 1];
  const rets = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const mean = avg(rets);
  const vol = Math.sqrt(avg(rets.map((r) => (r - mean) ** 2))) * Math.sqrt(252) * 100;
  let peak = closes[0], mdd = 0;
  for (const c of closes) { peak = Math.max(peak, c); mdd = Math.min(mdd, (c - peak) / peak); }
  const year = closes.slice(-252);
  const s20 = sma(closes, 20), s50 = sma(closes, 50), s200 = sma(closes, 200);
  const r14 = rsi(closes);
  const ch = (n) => (closes.length > n ? pct(last, closes[closes.length - 1 - n]) : null);

  let trend = 'Sideways';
  if (s50 && s200) trend = last > s50 && s50 > s200 ? 'Uptrend' : last < s50 && s50 < s200 ? 'Downtrend' : 'Mixed';
  else if (s20 && s50) trend = last > s20 && s20 > s50 ? 'Uptrend' : last < s20 && s20 < s50 ? 'Downtrend' : 'Mixed';
  const momentum = r14 == null ? 'Neutral' : r14 > 70 ? 'Overbought' : r14 < 30 ? 'Oversold' : 'Neutral';

  // Safety score: calmer, shallower-drawdown stocks score higher.
  const safety = Math.round(clamp(100 - Math.max(0, vol - 12) * 1.6 - Math.abs(mdd * 100) * 0.9));
  const level = safety >= 70 ? 'low' : safety >= 45 ? 'medium' : 'high';
  const flags = [];
  flags.push({ id: 'vol', label: 'Volatility', status: vol < 25 ? 'good' : vol < 40 ? 'warn' : 'bad', detail: `${vol.toFixed(0)}% annualised price swings` });
  flags.push({ id: 'dd', label: 'Drawdown', status: mdd > -0.15 ? 'good' : mdd > -0.3 ? 'warn' : 'bad', detail: `Worst fall from a peak was ${(mdd * 100).toFixed(0)}% over this period` });
  flags.push({ id: 'trend', label: 'Trend', status: trend === 'Uptrend' ? 'good' : trend === 'Downtrend' ? 'bad' : 'warn', detail: `${trend}${s50 ? ` (price ${last > s50 ? 'above' : 'below'} the 50-day average)` : ''}` });
  flags.push({ id: 'rsi', label: 'Momentum (RSI 14)', status: momentum === 'Neutral' ? 'good' : 'warn', detail: r14 == null ? 'Not enough data' : `${r14.toFixed(0)}: ${momentum.toLowerCase()}` });

  const hi = Math.max(...year), lo = Math.min(...year);
  const outlook = `${symbol} is in a ${trend.toLowerCase()} and ${momentum === 'Neutral' ? 'momentum is neutral' : `looks ${momentum.toLowerCase()}`}. ` +
    `Price swings are ${vol < 25 ? 'moderate' : vol < 40 ? 'elevated' : 'very high'} (${vol.toFixed(0)}% a year) and the worst drop was ${(mdd * 100).toFixed(0)}%. ` +
    `It trades ${(((hi - last) / hi) * 100).toFixed(0)}% below its 52-week high. This is an automated, rule-based read of past prices, not investment advice.`;

  return {
    symbol, name: quote?.name || symbol, exchange: quote?.exchange || null, currency: quote?.currency || 'USD',
    price: last, change1d: quote?.percent_change != null ? Number(quote.percent_change) : ch(1), change5d: ch(5), change1m: ch(21), change3m: ch(63), change1y: ch(251),
    high52: hi, low52: lo, sma20: s20, sma50: s50, sma200: s200, rsi: r14, volatility: vol, maxDrawdown: mdd * 100,
    trend, momentum, risk: { level, score: safety }, flags, outlook,
    series: rows.slice(-120).map((r) => ({ t: r.date, c: r.c })),
    asOf: rows[rows.length - 1].date,
  };
}

export async function stockAnalysis(symbol) {
  const sym = String(symbol || '').toUpperCase().replace(/[^A-Z0-9.\-:]/g, '').slice(0, 15);
  if (!sym) throw Object.assign(new Error('Enter a stock symbol'), { status: 400 });
  const [series, quote] = await Promise.all([tdSeries(sym), tdQuote(sym).catch(() => null)]);
  const a = computeAnalysis(sym, series.values || [], quote);
  if (!a) throw Object.assign(new Error(`Not enough price history for ${sym}`), { status: 404 });
  return a;
}

export async function stockRadar() {
  const out = [];
  for (const s of POPULAR_STOCKS) {
    try { const a = await stockAnalysis(s); out.push({ ...a, series: a.series.slice(-30) }); }
    catch (e) { if (e.code === 'stocks_key_invalid' || e.code === 'stocks_unconfigured') throw e;
      if (e.code === 'stocks_busy') { out.push({ symbol: s, error: 'Loading, refresh in a minute' }); continue; } out.push({ symbol: s, error: e.message }); }
  }
  return out.sort((a, b) => (a.risk?.score ?? 999) - (b.risk?.score ?? 999));
}

export const stockSearch = async (q) => {
  const d = await tdSearch(q);
  return (d.data || []).filter((r) => /stock|etf/i.test(r.instrument_type || '') || r.country).slice(0, 8).map((r) => ({ symbol: r.symbol, name: r.instrument_name, exchange: r.exchange, country: r.country, type: r.instrument_type }));
};
