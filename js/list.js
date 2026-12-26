(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var cfg, currency = 'BNB', token = null, mount = null;
  var qs = new URLSearchParams(location.search);

  D.config().then(function (c) {
    cfg = c; $('#feeLbl').textContent = '$' + c.listingFeeUsd;
    $('#lChain').innerHTML = c.chains.map(function (x) { return '<option value="' + x.key + '">' + fmt.esc(x.name) + '</option>'; }).join('');
    $('#lChain').value = qs.get('chain') || D.chain();
    if (qs.get('address')) { $('#lAddr').value = qs.get('address'); lookup(); }
  });

  D.bindLogoUpload($('#lLogoFile'), $('#lLogo'), $('#lLogoPrev'), $('#lLogoNote'));

  var t;
  function lookup() {
    var a = $('#lAddr').value.trim(), ch = $('#lChain').value, box = $('#lPreview');
    if (!D.isAddr(a)) { box.innerHTML = ''; return; }
    box.innerHTML = '<span class="spin"></span> <span class="muted small">Looking up the contract…</span>';
    D.api('token?chain=' + ch + '&address=' + a).then(function (r) {
      box.innerHTML = '<div class="status-card s-paid"><span class="ico"><svg><use href="#i-check"/></svg></span><div><h3>' + fmt.esc(r.name) + ' (' + fmt.esc(r.symbol) + ') found on ' + fmt.esc(r.chainName) + '</h3><p>' + (r.listed ? 'This token is already listed on Dex Eyes.' : 'Safety score ' + (r.analysis.score != null ? r.analysis.score + '/100' : 'unavailable') + '. Name and symbol will be filled in for you.') + '</p></div></div>';
      if (!$('#lName').value) $('#lName').value = r.name; if (!$('#lSym').value) $('#lSym').value = r.symbol; if (!$('#lLogo').value && r.logo) $('#lLogo').value = r.logo;
    }).catch(function (e) { box.innerHTML = '<p class="note">' + (e.status === 404 ? 'No trading data yet for this address on that chain. You can still list it if the contract exists.' : fmt.esc(e.message)) + '</p>'; });
  }
  $('#lAddr').addEventListener('input', function () { clearTimeout(t); t = setTimeout(lookup, 400); });
  $('#lChain').addEventListener('change', lookup);

  $('#listForm').addEventListener('submit', function (e) {
    e.preventDefault(); var err = $('#lErr'); err.hidden = true;
    if (!D.isAddr($('#lAddr').value.trim())) { err.textContent = 'That does not look like a contract address. Check it matches the chain you picked'; err.hidden = false; return; }
    token = { chain: $('#lChain').value, address: $('#lAddr').value.trim(), name: $('#lName').value, symbol: $('#lSym').value, logoUrl: $('#lLogo').value, website: $('#lWeb').value, twitter: $('#lTw').value, telegram: $('#lTg').value, description: $('#lDesc').value };
    D.requireLogin(function () { $('#lsForm').hidden = true; $('#lsPay').hidden = false; $('#lsPick').hidden = false; $('#lMount').innerHTML = ''; var sv = D.store.get('dex-payer', ''); if (sv) $('#lPayer').value = sv; window.scrollTo({ top: 0, behavior: 'smooth' }); });
  });
  $('#lCur').addEventListener('click', function (e) { var b = e.target.closest('.opt'); if (!b) return; currency = b.dataset.c; D.$$('#lCur .opt').forEach(function (x) { x.classList.toggle('sel', x === b); }); });
  $('#lBack').addEventListener('click', function () { $('#lsPay').hidden = true; $('#lsForm').hidden = false; if (mount) mount.stop(); });
  $('#lMk').addEventListener('click', function () {
    var btn = this, err = $('#lErr2'); err.hidden = true; btn.disabled = true; btn.textContent = 'Creating order…';
    var payer = $('#lPayer').value.trim();
    D.api('orders', { body: { kind: 'listing', currency: currency, payer: payer, token: token } }).then(function (r) {
      D.store.set('dex-payer', payer); $('#lsPick').hidden = true;
      mount = window.DexPay.mount($('#lMount'), r.order, {
        onRestart: function () { $('#lMount').innerHTML = ''; $('#lsPick').hidden = false; },
        afterRender: function (o) { var el = document.getElementById('annPanel'); if (el && D.cards && o.meta) D.cards.panel(el, o.meta.chain, o.meta.address); },
        doneHtml: function (o) { return '<a class="btn" href="' + D.tokenUrl(o.meta.chain, o.meta.address) + '">View your token page</a><a class="btn ghost" href="/">Open the Listed tab</a><div id="annPanel" style="flex:1 0 100%;margin-top:6px"></div>'; }
      });
    }).catch(function (x) { if (x.status === 401) return D.authModal('login'); err.textContent = x.message; err.hidden = false; }).then(function () { btn.disabled = false; btn.textContent = 'Create order'; });
  });
})();
