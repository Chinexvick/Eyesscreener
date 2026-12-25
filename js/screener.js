(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var qs = new URLSearchParams(location.search);
  var tab = qs.get('tab') || 'listed', rows = [], sort = { k: null, dir: -1 }, loaded = false;
  var TABS = ['listed', 'trending', 'gainers', 'new', 'volume'];
  if (TABS.indexOf(tab) < 0) tab = 'listed';

  var body = $('#tokenBody'), box = $('#stateBox');
  D.bindStars(body);

  function paintTabs() { D.$$('#heroTabs .tab').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); }); }
  function riskScore(r) { return r.risk && r.risk.score != null ? r.risk.score : -1; }

  function filtered() {
    var q = $('#tableSearch').value.trim().toLowerCase();
    var liq = +$('#fLiq').value, vol = +$('#fVol').value, chg = +$('#fChg').value, risk = $('#fRisk').value;
    var out = rows.filter(function (r) {
      if (q && (r.name + ' ' + r.symbol + ' ' + r.address).toLowerCase().indexOf(q) < 0) return false;
      if (liq && (r.liquidityUsd || 0) < liq) return false;
      if (vol && (r.volume24h || 0) < vol) return false;
      if (chg > -1e8 && (r.change24h == null || r.change24h < chg)) return false;
      if (risk === 'low' && (!r.risk || r.risk.level !== 'low')) return false;
      if (risk === 'medium' && (!r.risk || r.risk.level === 'high' || r.risk.level === 'unknown')) return false;
      return true;
    });
    if (sort.k) {
      out = out.slice().sort(function (a, b) {
        var x = sort.k === 'riskScore' ? riskScore(a) : a[sort.k], y = sort.k === 'riskScore' ? riskScore(b) : b[sort.k];
        x = x == null ? -Infinity : x; y = y == null ? -Infinity : y;
        return (x - y) * sort.dir;
      });
    }
    return out;
  }

  function render() {
    D.$$('.tokens th[data-sort]').forEach(function (th) { th.classList.toggle('sorted', th.dataset.sort === sort.k); th.classList.toggle('asc', th.dataset.sort === sort.k && sort.dir === 1); });
    var list = filtered();
    body.innerHTML = list.map(function (r, i) { return D.rowHtml(r, i + 1); }).join('');
    if (!list.length && loaded) {
      box.innerHTML = '<div class="state-box"><h3>' + (rows.length ? 'No tokens match your filters' : 'Nothing to show here yet') + '</h3><p>' +
        (rows.length ? 'Try loosening a filter.' : (tab === 'listed' || tab === 'trending' || tab === 'gainers') ? 'No listed tokens on this chain yet. Pick All chains, or be the first to list one.' : 'No data was returned for this chain right now.') + '</p>' +
        ((tab === 'listed' || tab === 'trending' || tab === 'gainers') && !rows.length ? '<a class="btn" href="/list-token">List your token</a>' : '') + '</div>';
    } else box.innerHTML = '';
    $('#showing').textContent = loaded ? 'Showing ' + list.length + ' of ' + rows.length + ' tokens on ' + (D.view() === 'all' ? 'all chains' : D.CHAINS[D.chain()].name) : '';
  }

  var seq = 0;
  function load(first) {
    var my = ++seq, chain = D.view();
    if (first) { body.innerHTML = D.loadingRows(8, 10); box.innerHTML = ''; loaded = false; }
    return D.api('tokens?chain=' + chain + '&tab=' + tab).then(function (r) {
      if (my !== seq) return;
      rows = r.rows; loaded = true; render();
    }).catch(function (e) {
      if (my !== seq) return;
      if (first || !rows.length) { body.innerHTML = ''; box.innerHTML = D.errorBox(e, true); }
    });
  }

  $('#heroTabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (!b) return;
    tab = b.dataset.tab; history.replaceState(null, '', tab === 'listed' ? '/' : '/?tab=' + tab); sort = { k: null, dir: -1 }; paintTabs(); load(true);
  });
  D.$$('.tokens th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () { sort = sort.k === th.dataset.sort ? { k: sort.k, dir: -sort.dir } : { k: th.dataset.sort, dir: -1 }; render(); });
  });
  ['#tableSearch', '#fLiq', '#fVol', '#fChg', '#fRisk'].forEach(function (s) { $(s).addEventListener('input', render); });
  $('#resetFilters').addEventListener('click', function () { $('#tableSearch').value = ''; ['#fLiq', '#fVol', '#fRisk'].forEach(function (s) { $(s).value = s === '#fRisk' ? '' : '0'; }); $('#fChg').value = '-1e9'; sort = { k: null, dir: -1 }; render(); });
  box.addEventListener('click', function (e) { if (e.target.closest('[data-retry]')) load(true); });
  D.on('chain', function () { load(true); loadRail(); });
  D.every(function () { load(false); }, 30000);

  // ----- right rail -----
  function miniRow(r, i, kind) {
    var link = D.tokenUrl(r.chain, r.address);
    return '<li><span class="n">' + (i + 1) + '</span>' + D.avatar({ symbol: r.symbol, logo: r.logo, logoAlts: r.logoAlts }, 'tok-ic') +
      '<b><a href="' + link + '">' + fmt.esc(r.symbol) + '</a></b>' +
      (kind === 'new' ? '<span class="ago">' + fmt.age(r.createdAt) + '</span>' : '<span class="' + ((r.change24h || 0) >= 0 ? 'up' : 'down') + '">' + fmt.pct(r.change24h) + '</span>') + '</li>';
  }
  function loadRail() {
    var chain = D.view();
    D.api('tokens?chain=' + chain + '&tab=gainers').then(function (r) { $('#gainersList').innerHTML = r.rows.slice(0, 5).map(function (x, i) { return miniRow(x, i); }).join('') || '<li class="muted">No data</li>'; }).catch(function () { $('#gainersList').innerHTML = '<li class="muted">Unavailable</li>'; });
    D.api('tokens?chain=' + chain + '&tab=new').then(function (r) { $('#pairsList').innerHTML = r.rows.slice(0, 5).map(function (x, i) { return miniRow(x, i, 'new'); }).join('') || '<li class="muted">No data</li>'; }).catch(function () { $('#pairsList').innerHTML = '<li class="muted">Unavailable</li>'; });
  }
  function pct(el, v) { el.textContent = fmt.pct(v); el.className = v >= 0 ? 'up' : 'down'; }
  function loadMarket() {
    D.api('market').then(function (m) {
      $('#stBnb').textContent = fmt.price(m.bnb.usd); pct($('#stBnbC'), m.bnb.change24h);
      $('#stEth').textContent = fmt.price(m.eth.usd); pct($('#stEthC'), m.eth.change24h);
      $('#stBtc').textContent = fmt.price(m.btc.usd); pct($('#stBtcC'), m.btc.change24h);
    }).catch(function () { $('#stBnb').textContent = 'n/a'; });
    // BNB / WBNB-USDT pool chart via the same chart endpoint
    D.api('chart?chain=bsc&pool=0x58F876857a02D6762E0101bb5C46A8c1ED44Dc16&tf=24H').then(function (c) {
      D.lineChart($('#chart'), c.candles.map(function (k) { return { t: k.t, c: k.c }; }), { height: 110 });
    }).catch(function () { $('#chart').innerHTML = ''; $('#chartNote').textContent = 'Chart unavailable right now'; });
  }
  D.config().then(function (c) {
    if (c.comingSoon && c.comingSoon.length) {
      $('#comingSoon').hidden = false;
      $('#comingRow').innerHTML = c.comingSoon.map(function (t) { return '<div class="tok">' + D.avatar({ symbol: t.symbol, logo: t.logo, logoAlts: t.logoAlts }, 'tok-ic') + '<div class="tok-txt"><b>' + fmt.esc(t.name) + '</b><small>' + fmt.esc(t.note) + '</small></div></div>'; }).join('');
    }
  }).catch(function () {});

  // Spotlight beside the logo: $EYES is always first, then tokens that paid for a trending boost.
  function loadSpot() {
    var box = $('#heroSpot'); if (!box) return;
    D.api('tokens?chain=all&tab=trending').then(function (r) {
      var list = r.rows.slice(0, 5);
      if (!list.length) return;
      var html = list.map(function (x, i) {
        var up = (x.change24h || 0) >= 0, tag = i === 0 ? 'TRENDING #1' : '#' + (i + 1) + ' TRENDING';
        return '<a class="spot-slide tok' + (x.banner ? ' has-banner' : '') + '" href="' + D.tokenUrl(x.chain, x.address) + '"' + (x.banner ? ' style="background-image:url(' + fmt.esc(x.banner) + ')"' : '') + '>' +
          '<span class="spot-logo">' + D.avatar({ symbol: x.symbol, logo: x.logo, logoAlts: x.logoAlts }, 'tok-ic') + '</span>' +
          '<span class="spot-txt"><i>' + tag + (x.boosted && !x.flagship ? ' · BOOSTED' : '') + '</i><b>$' + fmt.esc(x.symbol) + '</b>' +
          '<em class="' + (up ? 'up' : 'down') + '">' + (x.change24h == null ? '' : fmt.pct(x.change24h)) + '</em></span></a>';
      }).join('');
      box.insertAdjacentHTML('beforeend', html + '<span class="spot-dots">' + Array(list.length + 1).join('<u></u>') + '<u></u></span>');
      var slides = box.querySelectorAll('.spot-slide'), dots = box.querySelectorAll('.spot-dots u'), at = 0, paused = false;
      dots[0].classList.add('on');
      function go(n) { slides[at].classList.remove('on'); dots[at].classList.remove('on'); at = (n + slides.length) % slides.length; slides[at].classList.add('on'); dots[at].classList.add('on'); }
      Array.prototype.forEach.call(dots, function (d, i) { d.addEventListener('click', function () { go(i); }); });
      var sx = null;
      box.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; paused = true; }, { passive: true });
      box.addEventListener('touchend', function (e) { if (sx != null) { var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) go(at + (dx < 0 ? 1 : -1)); } sx = null; paused = false; });
      box.addEventListener('mouseenter', function () { paused = true; }); box.addEventListener('mouseleave', function () { paused = false; });
      setInterval(function () { if (!paused && !document.hidden) go(at + 1); }, 4000);
    }).catch(function () {});
  }
  paintTabs(); load(true); loadRail(); loadMarket(); loadSpot();
  D.every(loadMarket, 120000);
})();
