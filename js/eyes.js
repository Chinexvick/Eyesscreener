(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt, ADDR = '0xcbb6afd32a53485681104f97cf52d2b0d28ef92f';
  $('#eyPage').href = D.tokenUrl('bsc', ADDR);
  $('#eyCopy').addEventListener('click', function () { D.copy(ADDR); });
  function load() {
    D.api('token?chain=bsc&address=' + ADDR).then(function (t) {
      var m = t.market || {};
      $('#eyPrice').textContent = m.priceUsd != null ? fmt.price(m.priceUsd) : 'No pair'; var c = m.change && m.change.h24;
      $('#eyChg').textContent = c == null ? '' : fmt.pct(c) + ' (24h)'; $('#eyChg').className = 'delta ' + (c >= 0 ? 'up' : 'down');
      $('#eyLiq').textContent = fmt.money(m.liquidityUsd); $('#eyVol').textContent = fmt.money(m.volume24h); $('#eyMcap').textContent = fmt.money(m.marketCap);
      $('#eySafe').textContent = t.analysis.score != null ? t.analysis.score + '/100' : 'n/a'; $('#eyHold').textContent = t.holders && t.holders.count ? t.holders.count.toLocaleString('en-US') : '—';
      $('#eyTrade').href = t.links.swap;
    }).catch(function () { $('#eyPrice').textContent = 'n/a'; });
  }
  D.api('tokens?chain=bsc&tab=listed&all=1').then(function (r) {
    var others = r.rows.filter(function (x) { return x.address.toLowerCase() !== ADDR; });
    $('#eyList').innerHTML = others.map(function (x) { return '<a class="tok" href="' + D.tokenUrl(x.chain, x.address) + '" style="padding:6px 0">' + D.avatar({ symbol: x.symbol, logo: x.logo, logoAlts: x.logoAlts }, 'tok-ic') + '<div class="tok-txt"><b>' + fmt.esc(x.name) + '</b><small>' + fmt.esc(x.symbol) + D.chainTag(x.chain) + '</small></div></a>'; }).join('') || '<p class="muted">More official tokens are joining soon.</p>';
  }).catch(function () {});
  load(); D.every(load, 60000);
})();
