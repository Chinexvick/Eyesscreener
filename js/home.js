(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  function mini(r, kind) {
    return '<tr><td><a class="tok" href="' + D.tokenUrl(r.chain, r.address) + '">' + D.avatar({ symbol: r.symbol, logo: r.logo, logoAlts: r.logoAlts }, 'tok-ic') + '<div class="tok-txt"><b>' + fmt.esc(r.name) + '</b><small>' + fmt.esc(r.symbol) + '</small></div></a></td>' +
      '<td class="r">' + fmt.price(r.priceUsd) + '</td><td class="r ' + (kind === 'new' ? '' : (r.change24h >= 0 ? 'up' : 'down')) + '">' + (kind === 'new' ? fmt.age(r.createdAt) + ' ago' : fmt.pct(r.change24h)) + '</td></tr>';
  }
  function load() {
    var c = D.chain();
    D.api('market').then(function (m) {
      $('#hBnb').textContent = fmt.price(m.bnb.usd); $('#hBnbC').textContent = fmt.pct(m.bnb.change24h) + ' (24h)'; $('#hBnbC').className = 'delta ' + (m.bnb.change24h >= 0 ? 'up' : 'down');
      if (m.global) { $('#hMcap').textContent = fmt.money(m.global.marketCapUsd); $('#hMcapC').textContent = fmt.pct(m.global.change24h) + ' (24h)'; $('#hMcapC').className = 'delta ' + (m.global.change24h >= 0 ? 'up' : 'down'); $('#hVol').textContent = fmt.money(m.global.volumeUsd); }
      else { $('#hMcap').textContent = 'n/a'; $('#hVol').textContent = 'n/a'; }
    }).catch(function () { ['#hMcap', '#hVol', '#hBnb'].forEach(function (s) { $(s).textContent = 'n/a'; }); });
    D.api('tokens?chain=' + c + '&tab=gainers').then(function (r) { $('#hMovers').innerHTML = r.rows.slice(0, 6).map(function (x) { return mini(x); }).join('') || '<tr><td class="muted">No data</td></tr>'; }).catch(function () { $('#hMovers').innerHTML = '<tr><td class="muted">Unavailable right now</td></tr>'; });
    D.api('tokens?chain=' + c + '&tab=new').then(function (r) { $('#hPairs').innerHTML = r.rows.slice(0, 6).map(function (x) { return mini(x, 'new'); }).join('') || '<tr><td class="muted">No data</td></tr>'; }).catch(function () { $('#hPairs').innerHTML = '<tr><td class="muted">Unavailable right now</td></tr>'; });
    D.api('risk-radar?chain=' + c).then(function (r) { $('#hRisk').textContent = r.counts.high; $('#hRiskSub').textContent = 'of ' + r.rows.length + ' scanned on ' + D.CHAINS[c].name; }).catch(function () { $('#hRisk').textContent = 'n/a'; });
    D.api('tokens?chain=' + c + '&tab=listed&all=1').then(function (r) {
      $('#hListed').innerHTML = r.rows.slice(0, 8).map(function (x) {
        return '<a class="card pad" style="display:flex;gap:12px;align-items:center" href="' + D.tokenUrl(x.chain, x.address) + '">' + D.avatar({ symbol: x.symbol, logo: x.logo, logoAlts: x.logoAlts }, 'tok-ic') + '<div class="tok-txt" style="flex:1"><b>' + fmt.esc(x.name) + (x.official ? '<span class="tok-badge">OFFICIAL</span>' : '') + '</b><small>' + fmt.esc(x.symbol) + D.chainTag(x.chain) + '</small></div><div style="text-align:right;font-size:12.5px"><b>' + (x.noPair ? '—' : fmt.price(x.priceUsd)) + '</b><br /><span class="' + ((x.change24h || 0) >= 0 ? 'up' : 'down') + '">' + fmt.pct(x.change24h) + '</span></div></a>';
      }).join('') || '<p class="muted">No listed tokens yet.</p>';
    }).catch(function () { $('#hListed').innerHTML = '<p class="muted">Unavailable right now.</p>'; });
  }
  D.on('chain', load); load(); D.every(load, 60000);
})();
