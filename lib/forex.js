// Forex markets from Twelve Data: a majors board, currency strength, a converter and a
// rule-based pair analysis. The board is one batched request cached for a long time so it
// stays inside the data plan's daily credit budget.
import { tdQuotes, tdQuote, tdSeries } from './providers.js';

export const FOREX_BOARD = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'USD/CHF', 'AUD/USD', 'USD/CAD', 'NZD/USD', 'XAU/USD'];
export const FOREX_EXTRA = ['USD/NGN', 'USD/ZAR', 'USD/KES', 'USD/GHS', 'EUR/GBP', 'EUR/JPY', 'GBP/JPY', 'EUR/CHF', 'AUD/JPY', 'EUR/AUD', 'GBP/CAD', 'USD/CNH', 'USD/INR', 'USD/MXN', 'USD/TRY', 'XAG/USD', 'USD/SGD', 'USD/AED'];
export const FOREX_PAIRS = [...FOREX_BOARD, ...FOREX_EXTRA];

const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const sma = (c, n) => (c.length >= n ? avg(c.slice(-n)) : null);
const pct = (a, b) => (b ? ((a - b) / b) * 100 : null);
const clamp = (n, a = 0, b = 100) => Math.max(a, Math.min(b, n));

export function pipSize(pair, price) {
  if (pair.startsWith('XAU')) return 0.1;
  if (pair.startsWith('XAG')) return 0.01;
  if (pair.endsWith('/JPY')) return 0.01;
  if (price != null && price > 20) return 0.01;
  return 0.0001;
}

function quoteView(q) {
  const price = num(q.close), hi = num(q.high), lo = num(q.low);
  const w = q.fifty_two_week || {};
  const h52 = num(w.high), l52 = num(w.low);
  return {
    pair: q.symbol, name: q.name, price, open: num(q.open), high: hi, low: lo, prev: num(q.previous_close),
    change: num(q.change), changePct: num(q.percent_change), open_: Boolean(q.is_market_open),
    high52: h52, low52: l52, rangePos: h52 != null && l52 != null && h52 > l52 && price != null ? Math.round(((price - l52) / (h52 - l52)) * 100) : null,
    dayPips: hi != null && lo != null ? Math.round((hi - lo) / pipSize(q.symbol, price)) : null,
    at: q.last_quote_at ? q.last_quote_at * 1000 : null,
  };
}

// Currency strength from the USD pairs: a currency gains when it rises against its partner.
export function strength(rows) {
  const sums = {}, cnt = {};
  for (const r of rows) {
    if (!/^[A-Z]{3}\/[A-Z]{3}$/.test(r.pair) || r.pair.startsWith('XA') || r.changePct == null) continue;
    const [b, q] = r.pair.split('/');
    sums[b] = (sums[b] || 0) + r.changePct; cnt[b] = (cnt[b] || 0) + 1;
    sums[q] = (sums[q] || 0) - r.changePct; cnt[q] = (cnt[q] || 0) + 1;
  }
  const out = Object.keys(sums).map((c) => ({ currency: c, score: Number((sums[c] / cnt[c]).toFixed(3)) }));
  const m = Math.max(0.05, ...out.map((o) => Math.abs(o.score)));
  return out.map((o) => ({ ...o, index: Math.round(50 + (o.score / m) * 50 * 0.9) })).sort((a, b) => b.score - a.score);
}

export async function forexBoard() {
  const q = await tdQuotes(FOREX_BOARD, 1800);
  const rows = FOREX_BOARD.map((p) => (q[p] ? quoteView(q[p]) : { pair: p, error: true }));
  const good = rows.filter((r) => !r.error);
  return { rows, strength: strength(good), asOf: good.length ? Math.max(...good.map((r) => r.at || 0)) || Date.now() : Date.now() };
}

export async function forexRate(pair) {
  pair = String(pair || '').toUpperCase();
  if (!FOREX_PAIRS.includes(pair)) throw Object.assign(new Error('That pair is not supported'), { status: 400 });
  const cached = FOREX_BOARD.includes(pair) ? (await tdQuotes(FOREX_BOARD, 1800))[pair] : await tdQuote(pair);
  if (!cached) throw Object.assign(new Error('Rate unavailable'), { status: 502 });
  return quoteView(cached);
}

function rsi(closes, n = 14) {
  if (closes.length <= n) return null;
  let g = 0, l = 0;
  for (let i = closes.length - n; i < closes.length; i++) { const d = closes[i] - closes[i - 1]; if (d >= 0) g += d; else l -= d; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
function atr(rows, n = 14) {
  if (rows.length <= n) return null;
  const tr = rows.slice(1).map((r, i) => Math.max(r.h - r.l, Math.abs(r.h - rows[i].c), Math.abs(r.l - rows[i].c)));
  return avg(tr.slice(-n));
}

export function computeForex(pair, values, quote) {
  const rows = [...values].reverse().map((v) => ({ date: v.datetime, o: Number(v.open), h: Number(v.high), l: Number(v.low), c: Number(v.close) })).filter((r) => Number.isFinite(r.c));
  if (rows.length < 40) return null;
  const closes = rows.map((r) => r.c);
  const last = closes[closes.length - 1];
  const pip = pipSize(pair, last);
  const dec = pip >= 0.1 ? 2 : pip >= 0.01 ? 3 : 5;
  const s20 = sma(closes, 20), s50 = sma(closes, 50), s100 = sma(closes, 100), s200 = sma(closes, 200);
  const r14 = rsi(closes);
  const a14 = atr(rows), a14prev = rows.length > 70 ? atr(rows.slice(0, -14)) : null;
  const rets = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const mean = avg(rets);
  const vol = Math.sqrt(avg(rets.map((r) => (r - mean) ** 2))) * Math.sqrt(260) * 100;
  const ch = (n) => (closes.length > n ? pct(last, closes[closes.length - 1 - n]) : null);
  const recent = rows.slice(-20), longer = rows.slice(-50);
  const sup20 = Math.min(...recent.map((r) => r.l)), res20 = Math.max(...recent.map((r) => r.h));
  const sup50 = Math.min(...longer.map((r) => r.l)), res50 = Math.max(...longer.map((r) => r.h));
  const prev = rows[rows.length - 2]; // last completed session
  const P = (prev.h + prev.l + prev.c) / 3;
  const pivots = { pivot: P, r1: 2 * P - prev.l, s1: 2 * P - prev.h, r2: P + (prev.h - prev.l), s2: P - (prev.h - prev.l), r3: prev.h + 2 * (P - prev.l), s3: prev.l - 2 * (prev.h - P) };
  const year = closes.slice(-260);
  const hi52 = num(quote?.fifty_two_week?.high) ?? Math.max(...year), lo52 = num(quote?.fifty_two_week?.low) ?? Math.min(...year);

  // Indicator votes: each one leans bullish (+1), bearish (-1) or neutral (0).
  const votes = [
    { id: 'ma', label: 'Price vs 20-day average', v: s20 ? (last > s20 ? 1 : -1) : 0, detail: s20 ? `Price is ${last > s20 ? 'above' : 'below'} the 20-day average` : 'Not enough data' },
    { id: 'ma2', label: '20-day vs 50-day average', v: s20 && s50 ? (s20 > s50 ? 1 : -1) : 0, detail: s20 && s50 ? `20-day is ${s20 > s50 ? 'above' : 'below'} the 50-day average` : 'Not enough data' },
    { id: 'rsi', label: 'Momentum (RSI 14)', v: r14 == null ? 0 : r14 > 55 ? 1 : r14 < 45 ? -1 : 0, detail: r14 == null ? 'Not enough data' : `RSI ${r14.toFixed(0)}${r14 > 70 ? ', overbought' : r14 < 30 ? ', oversold' : ''}` },
    { id: 'm1', label: '1-month change', v: ch(21) == null ? 0 : ch(21) > 0.4 ? 1 : ch(21) < -0.4 ? -1 : 0, detail: ch(21) == null ? 'Not enough data' : `${ch(21) >= 0 ? '+' : ''}${ch(21).toFixed(2)}% over 21 sessions` },
    { id: 'long', label: 'Long-term trend', v: s100 ? (last > s100 ? 1 : -1) : 0, detail: s100 ? `Price is ${last > s100 ? 'above' : 'below'} the 100-day average` : 'Not enough data' },
  ];
  const net = votes.reduce((s, x) => s + x.v, 0);
  const bias = net >= 3 ? 'Bullish' : net <= -3 ? 'Bearish' : net >= 1 ? 'Leaning bullish' : net <= -1 ? 'Leaning bearish' : 'Neutral';
  const trend = s50 && s100 ? (last > s50 && s50 > s100 ? 'Uptrend' : last < s50 && s50 < s100 ? 'Downtrend' : 'Range-bound') : 'Range-bound';
  const momentum = r14 == null ? 'Neutral' : r14 > 70 ? 'Overbought' : r14 < 30 ? 'Oversold' : 'Neutral';
  const atrPips = a14 ? a14 / pip : null;
  const volRegime = a14 && a14prev ? (a14 > a14prev * 1.25 ? 'Rising' : a14 < a14prev * 0.8 ? 'Falling' : 'Steady') : 'Steady';
  const rangePos = hi52 > lo52 ? Math.round(((last - lo52) / (hi52 - lo52)) * 100) : null;
  const flags = [
    { id: 'trend', label: 'Trend', status: trend === 'Uptrend' ? 'good' : trend === 'Downtrend' ? 'bad' : 'warn', detail: `${trend}${s50 ? ` (price ${last > s50 ? 'above' : 'below'} the 50-day average)` : ''}` },
    { id: 'rsi', label: 'Momentum (RSI 14)', status: momentum === 'Neutral' ? 'good' : 'warn', detail: r14 == null ? 'Not enough data' : `${r14.toFixed(0)}: ${momentum.toLowerCase()}` },
    { id: 'atr', label: 'Daily range (ATR 14)', status: volRegime === 'Rising' ? 'warn' : 'good', detail: atrPips ? `About ${Math.round(atrPips)} pips a day, volatility ${volRegime.toLowerCase()}` : 'Not enough data' },
    { id: 'vol', label: 'Volatility', status: vol < 8 ? 'good' : vol < 14 ? 'warn' : 'bad', detail: `${vol.toFixed(1)}% annualised` },
    { id: 'range', label: '52-week position', status: rangePos == null ? 'warn' : rangePos > 90 || rangePos < 10 ? 'warn' : 'good', detail: rangePos == null ? 'n/a' : `${rangePos}% of the way from the 52-week low to the high` },
  ];
  const d = (n) => Number(n).toFixed(dec);
  const outlook = `${pair} is in a ${trend.toLowerCase()} with a ${bias.toLowerCase()} bias (${net >= 0 ? '+' : ''}${net} of 5 indicator votes). ` +
    `${momentum === 'Neutral' ? 'Momentum is neutral' : `Momentum looks ${momentum.toLowerCase()}`}, and the pair moves about ${atrPips ? Math.round(atrPips) : 'n/a'} pips on an average day. ` +
    `Nearest support sits near ${d(sup20)} (20-day low) and resistance near ${d(res20)} (20-day high). The daily pivot is ${d(P)}. ` +
    'This is an automated, rule-based read of past prices. It is not a trade signal or investment advice.';
  return {
    pair, name: quote?.name || pair, pip, decimals: dec, price: last, open: num(quote?.open), high: num(quote?.high), low: num(quote?.low),
    change1d: num(quote?.percent_change) ?? ch(1), change5d: ch(5), change1m: ch(21), change3m: ch(63),
    high52: hi52, low52: lo52, rangePos, sma20: s20, sma50: s50, sma100: s100, sma200: s200, rsi: r14, atrPips, volRegime, volatility: vol,
    trend, momentum, bias, net, votes, flags, outlook,
    levels: { support20: sup20, resistance20: res20, support50: sup50, resistance50: res50, ...pivots },
    series: rows.slice(-120).map((r) => ({ t: r.date, c: r.c })),
    asOf: rows[rows.length - 1].date,
  };
}

export async function forexAnalysis(pair) {
  pair = String(pair || '').toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{3}\/[A-Z]{3}$/.test(pair)) throw Object.assign(new Error('Choose a currency pair like EUR/USD'), { status: 400 });
  const [series, quote] = await Promise.all([tdSeries(pair, 260), tdQuote(pair).catch(() => null)]);
  const a = computeForex(pair, series.values || [], quote);
  if (!a) throw Object.assign(new Error(`Not enough price history for ${pair}`), { status: 404 });
  return a;
}
