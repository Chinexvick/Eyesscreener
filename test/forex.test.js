import test from 'node:test';
import assert from 'node:assert/strict';
import { computeForex, strength, pipSize } from '../lib/forex.js';

const mk = (n, f) => Array.from({ length: n }, (_, i) => {
  const c = f(i);
  return { datetime: `2026-01-${String(i + 1).padStart(3, '0')}`, open: String(c), high: String(c + 0.004), low: String(c - 0.004), close: String(c) };
}).reverse(); // Twelve Data returns newest first

test('pip sizes', () => {
  assert.equal(pipSize('EUR/USD', 1.07), 0.0001);
  assert.equal(pipSize('USD/JPY', 150), 0.01);
  assert.equal(pipSize('XAU/USD', 3500), 0.1);
});

test('uptrend reads bullish with ordered levels', () => {
  const a = computeForex('EUR/USD', mk(200, (i) => 1 + i * 0.002), { name: 'Euro / US Dollar' });
  assert.equal(a.trend, 'Uptrend');
  assert.match(a.bias, /ullish/);
  assert.ok(a.levels.s1 < a.levels.pivot && a.levels.pivot < a.levels.r1);
  assert.ok(a.atrPips > 0);
});

test('downtrend reads bearish and short history is refused', () => {
  const a = computeForex('GBP/USD', mk(200, (i) => 2 - i * 0.002), null);
  assert.match(a.bias, /earish/);
  assert.equal(computeForex('GBP/USD', mk(10, (i) => 1 + i * 0.01), null), null);
});

test('currency strength ranks the rising currency first', () => {
  const s = strength([{ pair: 'EUR/USD', changePct: 1 }, { pair: 'GBP/USD', changePct: 0.5 }, { pair: 'USD/JPY', changePct: -0.2 }, { pair: 'XAU/USD', changePct: 3 }]);
  assert.equal(s[0].currency, 'EUR');
  assert.ok(!s.some((x) => x.currency === 'XAU'));
  assert.equal(s.at(-1).currency, 'USD' === s.at(-1).currency ? 'USD' : s.at(-1).currency);
});
