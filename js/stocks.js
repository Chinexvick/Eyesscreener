(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  function icon(s) { return s === 'good' ? '#i-check' : s === 'warn' ? '#i-alert' : '#i-x'; }
  var money = function (n) { return n == null ? '—' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

  var freeNow = false;
  function gate() {
    Promise.all([D.ready(), D.config()]).then(function (a) { freeNow = !!(a[1] && a[1].freeStocksForex); return a[0]; }).then(function (u) {
      var g = $('#stGate'), app = $('#stApp');
      if ((u && u.isPro) || freeNow) { g.innerHTML = ''; app.hidden = false; init(); return; }
      app.hidden = true;
      g.innerHTML = '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-crown"/></svg></div><h3>Stock analysis is a Pro feature</h3><p>' + (u ? 'Upgrade from ' + D.price('pro') + ' to unlock stock analysis and the Stock Radar.' : 'Create a free account, then upgrade from $10 to unlock stock analysis.') + '</p>' +
        '<div class="row" style="justify-content:center;margin-top:6px">' + (u ? '' : '<button class="btn ghost" id="stSign">Sign in</button>') + '<a class="btn" href="/pro">See Pro plans</a></div></div></div>';
      var s = $('#stSign'); if (s) s.addEventListener('click', function () { D.authModal('login'); });
    });
  }
  var inited = false;
  function init() {
    if (inited) return; inited = true;
    ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL'].forEach(function (s) { $('#stSuggest').insertAdjacentHTML('beforeend', '<button type="button" class="chip" data-s="' + s + '">' + s + '</button>'); });
    loadRadar(); var q = new URLSearchParams(location.search).get('s'); if (q) { $('#stInput').value = q; analyse(q); }
  }
  function unavailable(e) {
    var keyBad = e.code === 'stocks_key_invalid' || e.code === 'stocks_unconfigured';
    return '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-alert"/></svg></div><h3>' + (keyBad ? 'Stock data is temporarily unavailable' : 'Could not analyse that stock') + '</h3><p>' + fmt.esc(keyBad ? 'The market-data connection is being set up. Please try again soon.' : e.message) + '</p></div></div>';
  }
  function analyse(sym) {
    sym = (sym || '').trim().toUpperCase(); if (!sym) return;
    var out = $('#stOut'); $('#stGo').disabled = true;
    out.innerHTML = '<div class="card pad"><div class="state-box" style="padding:26px"><span class="spin"></span><p style="margin-top:12px">Analysing ' + fmt.esc(sym) + '…</p></div></div>';
    D.api('stocks/analysis?symbol=' + encodeURIComponent(sym)).then(function (a) {
      var col = a.risk.level === 'low' ? 'good' : a.risk.level === 'medium' ? 'warn' : 'bad';
      out.innerHTML = '<div class="grid" style="gap:14px"><div class="card pad"><div class="stock-hero"><div><h2 style="margin:0;display:flex;align-items:center;gap:10px">' + D.stockAvatar(a.symbol, 'tk-ic-lg') + fmt.esc(a.name) + ' <span class="muted" style="font-size:14px">' + fmt.esc(a.symbol) + (a.exchange ? ' · ' + fmt.esc(a.exchange) : '') + '</span></h2>' +
        '<div class="stock-price">' + money(a.price) + ' <small class="' + (a.change1d >= 0 ? 'up' : 'down') + '" style="font-size:15px;font-weight:600">' + fmt.pct(a.change1d) + '</small></div></div>' +
        '<div class="gauge sm c-' + col + '" style="--p:' + a.risk.score + '"><div><b>' + a.risk.score + '</b></div></div></div>' +
        '<div class="tk-chart" id="stChart" style="margin-top:14px"></div><div class="update-note" style="margin-top:6px">Daily closes, last 120 sessions · as of ' + fmt.esc(a.asOf) + '</div></div>' +
        '<div class="grid g4"><div class="card stat"><small>1 month</small><b class="' + (a.change1m >= 0 ? 'up' : 'down') + '">' + fmt.pct(a.change1m) + '</b></div><div class="card stat"><small>3 months</small><b class="' + (a.change3m >= 0 ? 'up' : 'down') + '">' + fmt.pct(a.change3m) + '</b></div>' +
        '<div class="card stat"><small>52-week range</small><b style="font-size:17px">' + money(a.low52) + ' – ' + money(a.high52) + '</b></div><div class="card stat"><small>Volatility (annual)</small><b>' + a.volatility.toFixed(0) + '%</b></div></div>' +
        '<div class="split"><div class="card pad"><h2 class="card-title"><svg><use href="#i-shield"/></svg>Checks</h2><ul class="flags">' + a.flags.map(function (f) { return '<li class="c-' + f.status + '"><span class="dot"><svg><use href="' + icon(f.status) + '"/></svg></span><div><b>' + f.label + '</b><small>' + fmt.esc(f.detail) + '</small></div></li>'; }).join('') + '</ul></div>' +
        '<div class="card pad"><h2 class="card-title"><svg><use href="#i-brain"/></svg>Clear read</h2><p style="margin:0;line-height:1.6;font-size:14px">' + fmt.esc(a.outlook) + '</p></div></div></div>';
      D.lineChart($('#stChart'), a.series.map(function (p) { return { t: p.t, c: p.c }; }), { height: 230, fmt: money });
    }).catch(function (e) { out.innerHTML = e.status === 402 ? '' : unavailable(e); if (e.status === 402) gate(); }).then(function () { $('#stGo').disabled = false; });
  }
  function loadRadar() {
    var tb = $('#stRadar'); tb.innerHTML = '<tr><td colspan="7"><div class="state-box" style="padding:20px"><span class="spin"></span></div></td></tr>';
    D.api('stocks/radar').then(function (r) {
      tb.innerHTML = r.rows.map(function (s) {
        if (s.error) return '<tr><td>' + fmt.esc(s.symbol) + '</td><td colspan="6" class="muted">Unavailable</td></tr>';
        return '<tr><td><a class="tok" href="/stocks?s=' + s.symbol + '" data-sym="' + s.symbol + '">' + D.stockAvatar(s.symbol) + '<div class="tok-txt"><b>' + fmt.esc(s.name) + '</b><small>' + s.symbol + '</small></div></a></td><td>' + money(s.price) + '</td><td class="' + (s.change1d >= 0 ? 'up' : 'down') + '">' + fmt.pct(s.change1d) + '</td><td class="' + (s.change1m >= 0 ? 'up' : 'down') + '">' + fmt.pct(s.change1m) + '</td><td>' + s.volatility.toFixed(0) + '%</td><td>' + s.trend + '</td><td class="c-center"><span class="pill ' + s.risk.level + '">' + s.risk.score + '</span></td></tr>';
      }).join('');
    }).catch(function (e) { tb.innerHTML = '<tr><td colspan="7">' + (e.status === 402 ? '' : unavailable(e)) + '</td></tr>'; });
  }
  $('#stForm').addEventListener('submit', function (e) { e.preventDefault(); analyse($('#stInput').value); });
  $('#stSuggest').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) { $('#stInput').value = b.dataset.s; analyse(b.dataset.s); } });
  $('#stRadar').addEventListener('click', function (e) { var a = e.target.closest('[data-sym]'); if (a) { e.preventDefault(); $('#stInput').value = a.dataset.sym; analyse(a.dataset.sym); window.scrollTo({ top: 0, behavior: 'smooth' }); } });
  D.on('user', gate); gate();
})();
