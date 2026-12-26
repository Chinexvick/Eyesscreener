(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var cfg, currency = 'BNB', token = null, mount = null, plan = 'tr_3h';
  var qs = new URLSearchParams(location.search);

  D.config().then(function (c) {
    cfg = c;
    $('#bPlan').innerHTML = c.trendingPlans.map(function (p) { return '<button class="opt' + (p.id === plan ? ' sel' : '') + '" data-p="' + p.id + '" type="button"><b>' + p.label + '</b><small>$' + p.usd + '</small></button>'; }).join('');
    $('#bChain').innerHTML = c.chains.map(function (x) { return '<option value="' + x.key + '">' + fmt.esc(x.name) + '</option>'; }).join('');
    $('#bChain').value = qs.get('chain') || D.chain();
    if (qs.get('address')) { $('#bAddr').value = qs.get('address'); lookup(); }
  });

  D.bindLogoUpload($('#bLogoFile'), $('#bLogo'), $('#bLogoPrev'), $('#bLogoNote'));

  var t;
  function lookup() {
    var a = $('#bAddr').value.trim(), ch = $('#bChain').value, box = $('#bPreview');
    if (!D.isAddr(a)) { box.innerHTML = ''; return; }
    box.innerHTML = '<span class="spin"></span> <span class="muted small">Looking up the contract…</span>';
    D.api('token?chain=' + ch + '&address=' + a).then(function (r) {
      box.innerHTML = '<div class="status-card s-paid"><span class="ico"><svg><use href="#i-check"/></svg></span><div><h3>' + fmt.esc(r.name) + ' (' + fmt.esc(r.symbol) + ') found on ' + fmt.esc(r.chainName) + '</h3><p>' + (r.listed ? 'This token is already listed on Dex Eyes.' : 'Safety score ' + (r.analysis.score != null ? r.analysis.score + '/100' : 'unavailable') + '. Name and symbol will be filled in for you.') + '</p></div></div>';
      if (!$('#bName').value) $('#bName').value = r.name; if (!$('#bSym').value) $('#bSym').value = r.symbol; if (!$('#bLogo').value && r.logo) $('#bLogo').value = r.logo;
    }).catch(function (e) { box.innerHTML = '<p class="note">' + (e.status === 404 ? 'No trading data yet for this address on that chain. A token needs a live trading pair to trend.' : fmt.esc(e.message)) + '</p>'; });
  }
  $('#bAddr').addEventListener('input', function () { clearTimeout(t); t = setTimeout(lookup, 400); });
  $('#bChain').addEventListener('change', lookup);

  $('#boostForm').addEventListener('submit', function (e) {
    e.preventDefault(); var err = $('#bErr'); err.hidden = true;
    if (!D.isAddr($('#bAddr').value.trim())) { err.textContent = 'That does not look like a contract address. Check it matches the chain you picked'; err.hidden = false; return; }
    token = { chain: $('#bChain').value, address: $('#bAddr').value.trim(), name: $('#bName').value, symbol: $('#bSym').value, logoUrl: $('#bLogo').value, website: $('#bWeb').value, twitter: $('#bTw').value, telegram: $('#bTg').value, description: $('#bDesc').value };
    D.requireLogin(function () { $('#bsForm').hidden = true; $('#bsPay').hidden = false; $('#bsPick').hidden = false; $('#bMount').innerHTML = ''; var sv = D.store.get('dex-payer', ''); if (sv) $('#bPayer').value = sv; window.scrollTo({ top: 0, behavior: 'smooth' }); });
  });
  $('#bPlan').addEventListener('click', function (e) { var b = e.target.closest('.opt'); if (!b) return; plan = b.dataset.p; D.$$('#bPlan .opt').forEach(function (x) { x.classList.toggle('sel', x === b); }); });
  $('#bCur').addEventListener('click', function (e) { var b = e.target.closest('.opt'); if (!b) return; currency = b.dataset.c; D.$$('#bCur .opt').forEach(function (x) { x.classList.toggle('sel', x === b); }); });
  $('#bBack').addEventListener('click', function () { $('#bsPay').hidden = true; $('#bsForm').hidden = false; if (mount) mount.stop(); });
  $('#bMk').addEventListener('click', function () {
    var btn = this, err = $('#bErr2'); err.hidden = true; btn.disabled = true; btn.textContent = 'Creating order…';
    var payer = $('#bPayer').value.trim();
    D.api('orders', { body: { kind: 'trending', plan: plan, currency: currency, payer: payer, token: token } }).then(function (r) {
      D.store.set('dex-payer', payer); $('#bsPick').hidden = true;
      mount = window.DexPay.mount($('#bMount'), r.order, {
        onRestart: function () { $('#bMount').innerHTML = ''; $('#bsPick').hidden = false; },
        afterRender: function (o) { var el = document.getElementById('annPanel'); if (el && D.cards && o.meta) D.cards.panel(el, o.meta.chain, o.meta.address); },
        doneHtml: function (o) { return '<a class="btn" href="/?tab=trending">See it in Trending</a><a class="btn ghost" href="' + D.tokenUrl(o.meta.chain, o.meta.address) + '">View your token page</a><div id="annPanel" style="flex:1 0 100%;margin-top:6px"></div>'; }
      });
    }).catch(function (x) { if (x.status === 401) return D.authModal('login'); err.textContent = x.message; err.hidden = false; }).then(function () { btn.disabled = false; btn.textContent = 'Create order'; });
  });
})();
