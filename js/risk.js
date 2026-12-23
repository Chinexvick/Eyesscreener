(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var state = { level: 'all', flags: [], shown: 12, hl: null }, rows = [];
  var colOf = function (r) { return !r.risk ? 'warn' : r.risk.level === 'low' ? 'good' : r.risk.level === 'medium' ? 'warn' : 'bad'; };
  function seeded(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return function () { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }

  function drawRadar() {
    var radar = $('#radar');
    D.$$('.blip', radar).forEach(function (b) { b.remove(); });
    radar.insertAdjacentHTML('beforeend', rows.filter(function (r) { return r.risk && r.risk.score != null; }).slice().sort(function (x, y) { return (y.liquidityUsd || 0) - (x.liquidityUsd || 0); }).slice(0, 40).map(function (r) {
      var rnd = seeded(r.address), ang = rnd() * Math.PI * 2, rad = (0.14 + (100 - r.risk.score) / 100 * 0.78) * 50;
      return '<button class="blip c-' + colOf(r) + '" data-id="' + r.address + '" style="left:' + (50 + Math.cos(ang) * rad).toFixed(1) + '%;top:' + (50 + Math.sin(ang) * rad).toFixed(1) + '%" aria-label="' + fmt.esc(r.symbol) + ' safety ' + r.risk.score + '"></button>';
    }).join(''));
  }
  $('#radar').addEventListener('click', function (e) {
    var b = e.target.closest('.blip'); if (!b) return;
    state.hl = b.dataset.id; state.level = 'all'; state.flags = [];
    D.$$('#rLevel button').forEach(function (x) { x.classList.toggle('active', x.dataset.l === 'all'); });
    D.$$('#rFlags .chip').forEach(function (x) { x.classList.remove('active'); });
    render(true);
  });

  function render(scroll) {
    var list = rows.filter(function (r) {
      if (state.level !== 'all' && (!r.risk || r.risk.level !== state.level)) return false;
      return state.flags.every(function (f) { return (r.tags || []).some(function (t) { return t.id === f; }); });
    });
    if (state.hl) { var i = list.findIndex(function (r) { return r.address === state.hl; }); if (i > 0) list.unshift(list.splice(i, 1)[0]); }
    $('#rCount').textContent = list.length + ' match' + (list.length === 1 ? '' : 'es');
    $('#rMore').parentNode.hidden = list.length <= state.shown;
    $('#rList').innerHTML = list.length ? list.slice(0, state.shown).map(function (r) {
      var w = D.watch.has(r.chain, r.address), score = r.risk && r.risk.score != null ? r.risk.score : null;
      return '<div class="rr-row"' + (state.hl === r.address ? ' style="background:var(--yellow-soft)"' : '') + '>' +
        '<a class="tok" href="' + D.tokenUrl(r.chain, r.address) + '">' + D.avatar({ symbol: r.symbol, logo: r.logo, logoAlts: r.logoAlts }, 'tok-ic') + '<div class="tok-txt"><b>' + fmt.esc(r.name) + '</b><small>' + fmt.esc(r.symbol) + ' · ' + fmt.money(r.liquidityUsd) + ' liquidity</small></div></a>' +
        (score != null ? '<div class="gauge sm c-' + colOf(r) + '" style="--p:' + score + '"><div><b>' + score + '</b></div></div>' : '<span class="pill unknown">n/a</span>') +
        '<div class="tags meterwrap">' + ((r.tags || []).map(function (t) { return '<span class="chip-s c-' + t.status + '">' + fmt.esc(t.tag) + '</span>'; }).join('') || (score != null ? '<span class="chip-s c-good">No issues found</span>' : '<span class="chip-s" style="--c:var(--muted)">Not scanned yet</span>')) + '</div>' +
        '<div class="acts"><a class="act" href="/investigator?q=' + r.address + '" aria-label="Investigate"><svg><use href="#i-brain"/></svg></a>' +
        '<button class="act star' + (w ? ' on' : '') + '" data-star="' + fmt.esc(r.chain + '|' + r.address + '|' + r.symbol) + '" aria-label="Toggle watchlist"><svg><use href="#i-star"/></svg></button></div></div>';
    }).join('') : '<div class="rr-empty">No tokens match these filters.</div>';
    if (scroll) { var el = $('#rList .rr-row'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }

  var seq = 0;
  function load() {
    var my = ++seq;
    $('#rList').innerHTML = '<div class="state-box"><span class="spin"></span><p style="margin-top:10px">Scanning tokens on ' + D.CHAINS[D.chain()].name + '…</p></div>';
    ['#rLow', '#rMed', '#rHigh'].forEach(function (s) { $(s).textContent = '…'; });
    D.api('risk-radar?chain=' + D.chain()).then(function (r) {
      if (my !== seq) return;
      rows = r.rows; $('#rLow').textContent = r.counts.low; $('#rMed').textContent = r.counts.medium; $('#rHigh').textContent = r.counts.high;
      drawRadar(); render();
    }).catch(function (e) { if (my === seq) { $('#rList').innerHTML = D.errorBox(e, true); ['#rLow', '#rMed', '#rHigh'].forEach(function (s) { $(s).textContent = '—'; }); } });
  }
  $('#rLevel').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    D.$$('#rLevel button').forEach(function (x) { x.classList.toggle('active', x === b); });
    state.level = b.dataset.l; state.shown = 12; state.hl = null; render();
  });
  $('#rFlags').addEventListener('click', function (e) {
    var b = e.target.closest('.chip'); if (!b) return;
    b.classList.toggle('active'); state.flags = D.$$('#rFlags .chip.active').map(function (x) { return x.dataset.f; }); state.shown = 12; state.hl = null; render();
  });
  $('#rMore').addEventListener('click', function () { state.shown += 12; render(); });
  D.bindStars($('#rList'));
  $('#rList').addEventListener('click', function (e) { if (e.target.closest('[data-retry]')) load(); });
  D.on('chain', load);
  load();
})();
