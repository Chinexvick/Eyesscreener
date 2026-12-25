(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt, data = {};

  function key(c, a) { return c + ':' + a.toLowerCase(); }
  function render() {
    var list = D.watch.list(), body = $('#wBody');
    $('#wEmpty').hidden = list.length > 0; $('.table-wrap', $('#wCard')).hidden = list.length === 0;
    body.innerHTML = list.map(function (w) {
      var r = data[w.k];
      if (!r) return '<tr><td><div class="tok"><span class="tok-ic letter" style="--tc:#64748b">' + fmt.esc((w.label || '?').slice(0, 2).toUpperCase()) + '</span><div class="tok-txt"><b>' + fmt.esc(w.label || fmt.short(w.address)) + '</b><small>' + fmt.esc(D.CHAINS[w.chain] ? D.CHAINS[w.chain].short : w.chain) + '</small></div></div></td><td colspan="4"><div class="skel"></div></td><td></td><td></td><td class="c-center"><button class="act" data-rm="' + fmt.esc(w.k) + '"><svg><use href="#i-x"/></svg></button></td></tr>';
      return '<tr><td><a class="tok" href="' + D.tokenUrl(r.chain, r.address) + '">' + D.avatar({ symbol: r.symbol, logo: r.logo, logoAlts: r.logoAlts }, 'tok-ic') + '<div class="tok-txt"><b>' + fmt.esc(r.name) + '</b><small>' + fmt.esc(r.symbol) + D.chainTag(r.chain) + '</small></div></a></td>' +
        '<td>' + (r.noPair ? '<span class="muted">No pair</span>' : fmt.price(r.priceUsd)) + '</td><td class="' + ((r.change24h || 0) >= 0 ? 'up' : 'down') + '">' + fmt.pct(r.change24h) + '</td><td>' + fmt.money(r.liquidityUsd) + '</td><td>' + fmt.money(r.volume24h) + '</td>' +
        '<td class="c-center">' + D.riskPill(r.risk) + '</td><td class="c-center">' + D.ring(r.signal) + '</td>' +
        '<td class="c-center"><div class="acts"><a class="act" href="/signal-alerts?chain=' + r.chain + '&address=' + r.address + '" aria-label="Create alert"><svg><use href="#i-bell"/></svg></a><button class="act" data-rm="' + fmt.esc(w.k) + '" aria-label="Remove"><svg><use href="#i-trash"/></svg></button></div></td></tr>';
    }).join('');
    var rs = list.map(function (w) { return data[w.k]; }).filter(Boolean);
    var best = rs.slice().sort(function (a, b) { return (b.change24h || -1e9) - (a.change24h || -1e9); })[0];
    var risky = rs.filter(function (r) { return r.risk && r.risk.level === 'high'; }).length;
    $('#wStats').innerHTML = list.length ? '<div class="card stat"><small>Tokens tracked</small><b>' + list.length + '</b></div>' +
      '<div class="card stat"><small>Best performer (24h)</small><b>' + (best && best.change24h != null ? fmt.esc(best.symbol) : '—') + '</b><span class="delta ' + (best && best.change24h >= 0 ? 'up' : 'down') + '">' + (best ? fmt.pct(best.change24h) : '') + '</span></div>' +
      '<div class="card stat"><small>High-risk tokens</small><b class="' + (risky ? 't-bad' : 't-good') + '">' + risky + '</b></div>' : '';
    var lim = (window.__cfg && window.__cfg.freeLimits.watchlist) || 10;
    $('#wLimit').textContent = D.limit('watchlist') == null ? (D.user().tier || 'Pro') + ': unlimited watchlist.' : D.isPro() ? D.user().tier + ': up to ' + D.limit('watchlist') + ' tokens.' : 'Free plan: up to ' + lim + ' tokens. Go Pro for more.';
  }
  function load() {
    var list = D.watch.list();
    if (!list.length) return render();
    D.api('quotes', { body: { tokens: list.map(function (w) { return { chain: w.chain, address: w.address }; }) } }).then(function (r) {
      r.rows.forEach(function (x) { data[key(x.chain, x.address)] = x; }); render();
    }).catch(function (e) { D.toast('Could not refresh live data: ' + e.message); });
  }
  $('#wBody').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (!b) return; var l = D.watch.list().filter(function (w) { return w.k !== b.dataset.rm; }); D.store.set('dex-watch', l); render(); D.toast('Removed from Watchlist'); });
  $('#wForm').addEventListener('submit', function (e) {
    e.preventDefault(); var q = $('#wAdd').value.trim(); if (q.length < 2) return;
    D.api('search?q=' + encodeURIComponent(q)).then(function (r) {
      var t = r.results[0]; if (!t) return D.toast('No token found for “' + q + '”');
      if (D.watch.has(t.chain, t.address)) return D.toast(t.symbol + ' is already in your watchlist');
      if (D.watch.toggle(t.chain, t.address, t.symbol) === 'blocked') return;
      $('#wAdd').value = ''; D.toast(t.name + ' added'); render(); load();
    }).catch(function (x) { D.toast(x.message); });
  });
  D.config().then(function (c) { window.__cfg = c; render(); });
  D.on('user', render);
  render(); load(); D.every(load, 45000);
})();
