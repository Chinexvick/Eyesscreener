(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var board = null, pairs = [];
  var FLAG = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CHF: 'Fr', AUD: 'A$', CAD: 'C$', NZD: 'N$', XAU: 'Au', XAG: 'Ag' };
  function dec(p) { return /JPY/.test(p) ? 3 : /^XA/.test(p) ? 2 : 5; }
  function rate(n, p) { return n == null ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: dec(p), maximumFractionDigits: dec(p) }); }
  function sign(n) { return n == null ? '—' : (n >= 0 ? '+' : '') + Number(n).toFixed(2) + '%'; }
  function icon(s) { return s === 'good' ? '#i-check' : s === 'warn' ? '#i-alert' : '#i-x'; }

  function renderStrength(list) {
    var el = $('#fxStrength');
    if (!list || !list.length) { el.innerHTML = '<div class="state-box" style="padding:20px">Strength data is not available right now.</div>'; return; }
    el.innerHTML = list.map(function (c) {
      var up = c.score >= 0, w = Math.max(2, Math.min(50, Math.abs(c.index - 50)));
      return '<div class="fx-bar"><span class="fx-cur"><i>' + (FLAG[c.currency] || '') + '</i>' + c.currency + '</span>' +
        '<span class="fx-track"><span class="fx-fill ' + (up ? 'up' : 'down') + '" style="width:' + w + '%;' + (up ? 'left:50%' : 'right:50%') + '"></span></span>' +
        '<b class="' + (up ? 'up' : 'down') + '">' + sign(c.score) + '</b></div>';
    }).join('');
  }

  function renderBoard(d) {
    board = d;
    $('#fxAsOf').textContent = d.asOf ? 'updated ' + new Date(d.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    $('#fxRows').innerHTML = d.rows.map(function (r) {
      if (r.error) return '<tr><td>' + fmt.esc(r.pair) + '</td><td colspan="5" class="muted">Unavailable right now</td></tr>';
      var span = r.high != null && r.low != null && r.high > r.low ? Math.max(0, Math.min(100, ((r.price - r.low) / (r.high - r.low)) * 100)) : 50;
      var pos = r.rangePos == null ? 50 : r.rangePos;
      return '<tr><td><a class="tok" href="#" data-pair="' + r.pair + '">' + D.fxAvatar(r.pair) + '<div class="tok-n"><b>' + r.pair + '</b><small>' + fmt.esc(r.name || '') + '</small></div></a></td>' +
        '<td><b>' + rate(r.price, r.pair) + '</b></td><td class="' + (r.changePct >= 0 ? 'up' : 'down') + '">' + sign(r.changePct) + '</td>' +
        '<td><div class="fx-range" title="Low ' + rate(r.low, r.pair) + ' · High ' + rate(r.high, r.pair) + '"><i style="left:' + span + '%"></i></div><small class="muted">' + (r.dayPips != null ? r.dayPips + ' pips' : '') + '</small></td>' +
        '<td><div class="fx-range" title="52-week low ' + rate(r.low52, r.pair) + ' · high ' + rate(r.high52, r.pair) + '"><i style="left:' + pos + '%"></i></div><small class="muted">' + pos + '%</small></td>' +
        '<td class="c-center"><button class="btn ghost sm" data-pair="' + r.pair + '" type="button">Analyse</button></td></tr>';
    }).join('');
    renderStrength(d.strength);
    initConverter(d);
  }

  // Converter: derive any pair from USD crosses on the board and the extra list.
  var usdPer = null; // currency -> units per 1 USD
  function initConverter(d) {
    usdPer = { USD: 1 };
    d.rows.forEach(function (r) {
      if (r.error || !/^[A-Z]{3}\/[A-Z]{3}$/.test(r.pair)) return;
      var b = r.pair.slice(0, 3), q = r.pair.slice(4);
      if (b === 'USD') usdPer[q] = r.price; else if (q === 'USD') usdPer[b] = 1 / r.price;
    });
    var cur = Object.keys(usdPer).filter(function (c) { return c !== 'XAU'; }).concat(usdPer.XAU ? ['XAU'] : []);
    if (!$('#fxFrom').options.length) {
      var o = cur.map(function (c) { return '<option>' + c + '</option>'; }).join('');
      $('#fxFrom').innerHTML = o; $('#fxTo').innerHTML = o; $('#fxFrom').value = 'USD'; $('#fxTo').value = usdPer.EUR ? 'EUR' : cur[1];
    }
    convert();
  }
  function convert() {
    if (!usdPer) return;
    var a = parseFloat(String($('#fxAmt').value).replace(/,/g, '')), f = $('#fxFrom').value, t = $('#fxTo').value, el = $('#fxResult');
    if (!isFinite(a) || a < 0 || !usdPer[f] || !usdPer[t]) { el.innerHTML = ''; return; }
    var r = a / usdPer[f] * usdPer[t], unit = (usdPer[t] / usdPer[f]);
    el.innerHTML = '<b>' + Number(r).toLocaleString('en-US', { maximumFractionDigits: t === 'JPY' ? 2 : 4 }) + ' ' + t + '</b><small>1 ' + f + ' = ' + Number(unit).toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' ' + t + '</small>';
  }

  var freeNow = false;
  function gate(u) {
    var g = $('#fxGate');
    if ((u && u.isPro) || freeNow) { g.innerHTML = ''; return true; }
    g.innerHTML = '<div class="card pad" style="margin-top:14px"><div class="empty-state"><div class="big"><svg><use href="#i-crown"/></svg></div><h3>Pair analysis is a Pro feature</h3><p>' + (u ? 'Upgrade from ' + D.price('pro') + ' to unlock trend, levels, pivots and bias for every pair.' : 'Sign in or create an account, then upgrade from $10.') + '</p>' +
      '<div class="row" style="justify-content:center;margin-top:6px">' + (u ? '' : '<button class="btn ghost" id="fxSign">Sign in</button>') + '<a class="btn" href="/pro">See Pro plans</a></div></div></div>';
    var s = $('#fxSign'); if (s) s.addEventListener('click', function () { D.authModal('login'); });
    return false;
  }

  function levelRow(name, v, cls, pair, price, dp) {
    var d = ((v - price) / price) * 100;
    return '<tr class="' + cls + '"><td>' + name + '</td><td><b>' + Number(v).toFixed(dp) + '</b></td><td class="' + (d >= 0 ? 'up' : 'down') + '">' + (d >= 0 ? '+' : '') + d.toFixed(2) + '%</td></tr>';
  }
  function analyse(pair) {
    if (!pair) return;
    $('#fxPair').value = pair;
    var out = $('#fxOut');
    D.ready().then(function (u) {
      if (!gate(u)) { out.innerHTML = ''; $('#fxGate').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      $('#fxGo').disabled = true;
      out.innerHTML = '<div class="card pad"><div class="state-box" style="padding:26px"><span class="spin"></span><p style="margin-top:12px">Analysing ' + fmt.esc(pair) + '…</p></div></div>';
      D.api('forex/analysis?pair=' + encodeURIComponent(pair)).then(function (a) {
        var col = /Bullish|bullish/.test(a.bias) ? 'good' : /Bearish|bearish/.test(a.bias) ? 'bad' : 'warn';
        var L = a.levels, dp = a.decimals;
        var levels = [['R3', L.r3, 'res'], ['R2', L.r2, 'res'], ['R1', L.r1, 'res'], ['Pivot', L.pivot, 'piv'], ['S1', L.s1, 'sup'], ['S2', L.s2, 'sup'], ['S3', L.s3, 'sup']];
        out.innerHTML = '<div class="grid" style="gap:14px"><div class="card pad"><div class="stock-hero"><div><h2 style="margin:0;display:flex;align-items:center;gap:10px">' + D.fxAvatar(a.pair, 'tk-ic-lg') + fmt.esc(a.pair) + ' <span class="muted" style="font-size:14px">' + fmt.esc(a.name) + '</span></h2>' +
          '<div class="stock-price">' + a.price.toFixed(dp) + ' <small class="' + (a.change1d >= 0 ? 'up' : 'down') + '" style="font-size:15px;font-weight:600">' + sign(a.change1d) + '</small></div></div>' +
          '<div class="fx-bias c-' + col + '"><small>Bias</small><b>' + fmt.esc(a.bias) + '</b><span>' + (a.net >= 0 ? '+' : '') + a.net + ' of 5 votes</span></div></div>' +
          '<div class="tk-chart" id="fxChart" style="margin-top:14px"></div><div class="update-note" style="margin-top:6px">Daily closes, last 120 sessions · as of ' + fmt.esc(a.asOf) + '</div></div>' +
          '<div class="grid g4"><div class="card stat"><small>1 month</small><b class="' + (a.change1m >= 0 ? 'up' : 'down') + '">' + sign(a.change1m) + '</b></div><div class="card stat"><small>3 months</small><b class="' + (a.change3m >= 0 ? 'up' : 'down') + '">' + sign(a.change3m) + '</b></div>' +
          '<div class="card stat"><small>Average daily range</small><b>' + (a.atrPips ? Math.round(a.atrPips) + ' pips' : '—') + '</b></div><div class="card stat"><small>RSI (14)</small><b>' + (a.rsi == null ? '—' : a.rsi.toFixed(0)) + '</b></div></div>' +
          '<div class="split"><div class="card pad"><h2 class="card-title"><svg><use href="#i-shield"/></svg>Indicator votes</h2><ul class="flags">' + a.votes.map(function (v) { var c = v.v > 0 ? 'good' : v.v < 0 ? 'bad' : 'warn'; return '<li class="c-' + c + '"><svg><use href="' + (v.v > 0 ? '#i-trend-up' : v.v < 0 ? '#i-trend-down' : '#i-alert') + '"/></svg><div><b>' + fmt.esc(v.label) + '</b><small>' + fmt.esc(v.detail) + '</small></div></li>'; }).join('') + '</ul></div>' +
          '<div class="card pad"><h2 class="card-title"><svg><use href="#i-bars"/></svg>Key levels</h2><table class="fx-levels"><tbody>' + levels.map(function (l) { return levelRow(l[0], l[1], l[2], a.pair, a.price, dp); }).join('') + '</tbody></table>' +
          '<p class="note" style="margin:8px 0 0">20-day range ' + Number(L.support20).toFixed(dp) + ' to ' + Number(L.resistance20).toFixed(dp) + '. 52-week ' + Number(a.low52).toFixed(dp) + ' to ' + Number(a.high52).toFixed(dp) + '.</p></div></div>' +
          '<div class="split"><div class="card pad"><h2 class="card-title"><svg><use href="#i-check"/></svg>Checks</h2><ul class="flags">' + a.flags.map(function (f) { return '<li class="c-' + f.status + '"><svg><use href="' + icon(f.status) + '"/></svg><div><b>' + fmt.esc(f.label) + '</b><small>' + fmt.esc(f.detail) + '</small></div></li>'; }).join('') + '</ul></div>' +
          '<div class="card pad"><h2 class="card-title"><svg><use href="#i-brain"/></svg>Clear read</h2><p style="margin:0;line-height:1.6;font-size:14px">' + fmt.esc(a.outlook) + '</p></div></div></div>';
        D.lineChart($('#fxChart'), a.series.map(function (p) { return { t: p.t, c: p.c }; }), { height: 230, fmt: function (n) { return Number(n).toFixed(dp); } });
        out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }).catch(function (e) {
        out.innerHTML = e.status === 402 ? '' : '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-alert"/></svg></div><h3>Could not analyse that pair</h3><p>' + fmt.esc(e.message || 'Try again in a minute.') + '</p></div></div>';
        if (e.status === 402) { freeNow = false; gate(null); }
      }).then(function () { $('#fxGo').disabled = false; });
    });
  }

  function load() {
    D.api('forex/board').then(function (d) {
      pairs = d.pairs || [];
      $('#fxPair').innerHTML = pairs.map(function (p) { return '<option>' + p + '</option>'; }).join('');
      renderBoard(d);
      var q = new URLSearchParams(location.search).get('p'); if (q) analyse(q.toUpperCase());
    }).catch(function (e) {
      var msg = e.code === 'stocks_unconfigured' || e.code === 'stocks_key_invalid' ? 'Market data is temporarily unavailable.' : (e.message || 'Could not load rates.');
      $('#fxRows').innerHTML = '<tr><td colspan="6"><div class="state-box" style="padding:24px">' + fmt.esc(msg) + ' <button class="btn ghost sm" id="fxRetry" type="button">Retry</button></div></td></tr>';
      $('#fxStrength').innerHTML = '';
      var b = $('#fxRetry'); if (b) b.addEventListener('click', load);
    });
  }
  $('#fxForm').addEventListener('submit', function (e) { e.preventDefault(); analyse($('#fxPair').value); });
  $('#fxRows').addEventListener('click', function (e) { var a = e.target.closest('[data-pair]'); if (a) { e.preventDefault(); analyse(a.dataset.pair); } });
  ['fxAmt', 'fxFrom', 'fxTo'].forEach(function (id) { $('#' + id).addEventListener('input', convert); $('#' + id).addEventListener('change', convert); });
  $('#fxConv').addEventListener('submit', function (e) { e.preventDefault(); });
  D.on('user', function (u) { if ($('#fxOut').innerHTML === '') gate(u); });
  Promise.all([D.ready(), D.config()]).then(function (a) { freeNow = !!(a[1] && a[1].freeStocksForex); gate(a[0]); });
  load();
  D.every(function () { D.api('forex/board').then(renderBoard).catch(function () {}); }, 300000);
})();
