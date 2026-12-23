(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var out = $('#aiOut'), input = $('#aiInput'), busy = false;
  function icon(s) { return s === 'good' ? '#i-check' : s === 'warn' ? '#i-alert' : '#i-x'; }

  function report(r) {
    var t = r.token, a = t.analysis, m = t.market || {}, col = a.score == null ? 'warn' : a.score >= 75 ? 'good' : a.score >= 50 ? 'warn' : 'bad';
    var watchOut = a.flags.filter(function (f) { return f.status !== 'good'; }).sort(function (x, y) { return (x.status === 'bad' ? 0 : 1) - (y.status === 'bad' ? 0 : 1); }).map(function (f) { return f.label + ': ' + f.detail + '.'; });
    if (!watchOut.length && a.flags.length) watchOut.push('Nothing alarming stood out. Keep position sizes sensible and re-check before large trades.');
    var others = (r.others || []).length ? '<div class="card pad"><h2 class="card-title"><svg><use href="#i-search"/></svg>Other matches</h2><div class="row" style="gap:8px;flex-wrap:wrap">' +
      r.others.map(function (o) { return '<button class="chip" data-s="' + fmt.esc(o.address) + '" data-c="' + o.chain + '">' + fmt.esc(o.symbol || fmt.short(o.address)) + ' · ' + fmt.esc((D.CHAINS[o.chain] || {}).short || o.chain) + '</button>'; }).join('') + '</div></div>' : '';
    out.innerHTML = '<div class="grid" style="gap:14px">' +
      '<div class="card pad"><div class="report-head">' +
        (a.score != null ? '<div class="gauge c-' + col + '" style="--p:' + a.score + '"><div><b>' + a.score + '</b><small>Safety score</small></div></div>' : '') +
        '<div class="info"><h2>' + D.avatar({ symbol: t.symbol, logo: t.logo, logoAlts: t.logoAlts }, 'tok-ic') + fmt.esc(t.name) + ' <span class="muted" style="font-size:14px;font-weight:500">' + fmt.esc(t.symbol) + '</span>' + D.chainTag(t.chain) + '<span class="chip-s c-' + col + '">' + fmt.esc(a.verdict) + '</span></h2>' +
        '<p>' + fmt.esc(a.summary) + '</p><span class="addr" id="copyAddr" title="Copy address"><svg><use href="#i-copy"/></svg>' + fmt.short(t.address) + '</span></div></div>' +
        '<div class="row" style="margin-top:16px"><button class="btn sm" id="aiWatch"></button>' +
        '<a class="btn ghost sm" href="/signal-alerts?chain=' + t.chain + '&address=' + t.address + '">Create alert</a>' +
        '<a class="btn ghost sm" href="' + D.tokenUrl(t.chain, t.address) + '">Token page</a>' +
        '<a class="btn ghost sm" href="' + fmt.esc(t.links.explorer) + '" target="_blank" rel="noopener">Explorer <svg><use href="#i-external"/></svg></a></div></div>' +
      (a.flags.length ? '<div class="split"><div class="card pad"><h2 class="card-title"><svg><use href="#i-shield"/></svg>Security checks</h2><ul class="flags">' +
        a.flags.map(function (f) { return '<li class="c-' + f.status + '"><span class="dot"><svg><use href="' + icon(f.status) + '"/></svg></span><div><b>' + f.label + '</b><small>' + fmt.esc(f.detail) + '</small></div></li>'; }).join('') + '</ul></div>' +
      '<div class="grid" style="gap:14px"><div class="card pad"><h2 class="card-title"><svg><use href="#i-chart"/></svg>Key numbers</h2><dl class="kv">' +
        '<div><dt>Price</dt><dd>' + (m.priceUsd != null ? fmt.price(m.priceUsd) : '—') + '</dd></div><div><dt>24h change</dt><dd class="' + ((m.change && m.change.h24 >= 0) ? 'up' : 'down') + '">' + fmt.pct(m.change ? m.change.h24 : null) + '</dd></div>' +
        '<div><dt>Liquidity</dt><dd>' + fmt.money(m.liquidityUsd) + '</dd></div><div><dt>24h volume</dt><dd>' + fmt.money(m.volume24h) + '</dd></div>' +
        '<div><dt>Market cap</dt><dd>' + fmt.money(m.marketCap) + '</dd></div><div><dt>Holders</dt><dd>' + (t.holders && t.holders.count ? t.holders.count.toLocaleString('en-US') : '—') + '</dd></div>' +
        '<div><dt>Dex Eyes signal</dt><dd>' + (t.signal != null ? t.signal + '/100' : '—') + '</dd></div><div><dt>Top 10 holders</dt><dd>' + (a.facts.top10Pct != null ? a.facts.top10Pct + '%' : '—') + '</dd></div></dl></div>' +
      (watchOut.length ? '<div class="card pad"><h2 class="card-title"><svg><use href="#i-alert"/></svg>What to watch out for</h2><ul class="tick-list">' + watchOut.slice(0, 6).map(function (w) { return '<li><svg><use href="#i-alert"/></svg><span>' + fmt.esc(w) + '</span></li>'; }).join('') + '</ul></div>' : '') + '</div></div>' : '') +
      '<div class="split">' + D.insight.rules(t) + D.insight.whales(t) + '</div>' +
      others + '</div>';
    var wb = $('#aiWatch'); function paint() { wb.textContent = D.watch.has(t.chain, t.address) ? 'Remove from watchlist' : 'Add to watchlist'; }
    wb.addEventListener('click', function () { var on = D.watch.toggle(t.chain, t.address, t.symbol); if (on === 'blocked') return; paint(); D.toast(on ? 'Added to Watchlist' : 'Removed from Watchlist'); }); paint();
    $('#copyAddr').addEventListener('click', function () { D.copy(t.address); });
  }

  function run(q, chain) {
    q = (q || '').trim();
    if (q.length < 2 || busy) { if (q.length < 2) D.toast('Enter a token name, symbol or address'); return; }
    busy = true; $('#aiGo').disabled = true;
    out.innerHTML = '<div class="card pad thinking"><div class="state-box" style="padding:26px"><span class="spin"></span><p style="margin-top:12px">Reading the contract, liquidity and holders…</p></div></div>';
    D.api('investigate?q=' + encodeURIComponent(q) + (chain ? '&chain=' + chain : '')).then(function (r) {
      if (!r.found) out.innerHTML = '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-search"/></svg></div><h3>No token found for “' + fmt.esc(q) + '”</h3><p>Check the spelling, or paste the contract address. New tokens with no liquidity may not be indexed yet.</p></div></div>';
      else report(r);
    }).catch(function (e) {
      if (e.code === 'quota') out.innerHTML = '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-crown"/></svg></div><h3>Daily report limit reached</h3><p>' + fmt.esc(e.message) + '</p><a class="btn" href="/pro">Go Pro for unlimited reports</a></div></div>';
      else out.innerHTML = '<div class="card pad">' + D.errorBox(e, false) + '</div>';
    }).then(function () { busy = false; $('#aiGo').disabled = false; });
  }

  $('#aiForm').addEventListener('submit', function (e) { e.preventDefault(); history.replaceState(null, '', '?q=' + encodeURIComponent(input.value.trim())); run(input.value); });
  $('#aiSuggest').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; input.value = b.dataset.s; run(b.dataset.s); });
  out.addEventListener('click', function (e) { var b = e.target.closest('[data-s]'); if (!b) return; input.value = b.dataset.s; run(b.dataset.s, b.dataset.c); });
  D.config().then(function (c) { $('#aiQuota').textContent = 'Free: ' + c.freeLimits.investigatePerDay + ' reports a day with an account (' + c.freeLimits.investigateAnonPerDay + ' without). Pro: unlimited.'; }).catch(function () {});
  var q0 = new URLSearchParams(location.search).get('q');
  if (q0) { input.value = q0; run(q0); }
})();
