(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt, F = window.ProfileForm;
  var currency = 'BNB', token = null, mount = null, claims = [], qs = new URLSearchParams(location.search);
  var STATE = { 'new': ['Ready to edit', 'warn'], pending: ['Being checked', 'warn'], live: ['Live', 'good'], rejected: ['Needs a change', 'bad'], revoked: ['Access removed', 'bad'] };
  function show(id) { ['csForm', 'csPay', 'csEdit'].forEach(function (x) { $('#' + x).hidden = x !== id; }); }
  function same(c, ch, a) { return c.chain === ch && c.address.toLowerCase() === String(a).toLowerCase(); }
  function find(ch, a) { return claims.filter(function (c) { return same(c, ch, a); })[0]; }

  D.config().then(function (c) {
    D.$$('[data-fee]').forEach(function (e) { e.textContent = '$' + c.profileFeeUsd; });
    $('#cChain').innerHTML = c.chains.map(function (x) { return '<option value="' + x.key + '">' + fmt.esc(x.name) + '</option>'; }).join('');
    $('#cChain').value = qs.get('chain') || D.chain(); if (!$('#cChain').value) $('#cChain').selectedIndex = 0;
    if (qs.get('address')) $('#cAddr').value = qs.get('address');
    loadMine().then(function () { var c2 = qs.get('address') && find(qs.get('chain') || 'bsc', qs.get('address')); if (c2) edit(c2); else if (qs.get('address')) lookup(); });
  });

  function loadMine() {
    return D.ready().then(function (u) { return u ? D.api('claims').then(function (r) { claims = r.claims; }) : null; }).catch(function () {}).then(paintMine);
  }
  function paintMine() {
    var el = $('#cMine'); el.hidden = !claims.length; if (!claims.length) return;
    el.innerHTML = '<h2 class="card-title"><svg><use href="#i-verified"/></svg>Your tokens</h2>' + claims.map(function (c) {
      var s = STATE[c.status] || STATE['new'];
      return '<div class="order-row"><div class="grow"><b>' + fmt.esc(c.name) + ' (' + fmt.esc(c.symbol) + ')</b><small>' + fmt.esc((D.CHAINS[c.chain] || {}).name || c.chain) + ' · <span class="mono">' + fmt.short(c.address) + '</span></small></div><span class="chip-s c-' + s[1] + '">' + s[0] + '</span>' + (c.status === 'revoked' ? '' : '<button class="btn sm" type="button" data-edit="' + c.id + '">Edit</button>') + '<a class="btn ghost sm" href="' + D.tokenUrl(c.chain, c.address) + '">View</a></div>';
    }).join('');
  }
  $('#cMine').addEventListener('click', function (e) { var b = e.target.closest('[data-edit]'); if (b) edit(claims.filter(function (c) { return c.id === b.dataset.edit; })[0]); });

  function edit(c) {
    var el = $('#csEdit'), info = { pending: ['', 'Your update is being checked', 'It goes live as soon as we approve it. You can still change it below.'], rejected: ['s-failed', 'Your update needs a change', c.note || 'Please check your details and send it again.'], live: ['s-paid', 'Your profile is live', 'Change anything below and save.'] }[c.status];
    el.innerHTML = '<h2 class="card-title"><svg><use href="#i-edit"/></svg>' + fmt.esc(c.name) + ' (' + fmt.esc(c.symbol) + ')</h2>' +
      (info ? '<div class="status-card ' + info[0] + '" style="margin-bottom:16px"><span class="ico"><svg><use href="#' + (c.status === 'live' ? 'i-check' : c.status === 'pending' ? 'i-clock' : 'i-alert') + '"/></svg></span><div><h3>' + info[1] + '</h3><p>' + fmt.esc(info[2]) + '</p></div></div>' : '') +
      F.html(c.profile, c) + '<p class="form-err" id="peErr" hidden style="margin-top:12px"></p><div class="row" style="margin-top:16px;gap:10px"><button class="btn" id="peSave" type="button">Save and publish</button><a class="btn ghost" href="' + D.tokenUrl(c.chain, c.address) + '">View token page</a></div>';
    F.bind(el, function (data) { return D.api('upload-logo', { body: { image: data } }).then(function (r) { return r.url; }); }, '/api/icon/token/' + c.chain + '/' + encodeURIComponent(c.address));
    $('#peSave').addEventListener('click', function () {
      var b = this, err = $('#peErr'); err.hidden = true; b.disabled = true; b.textContent = 'Saving…';
      D.api('claims/' + c.id, { body: F.read(el) }).then(function (r) {
        claims = claims.map(function (x) { return x.id === c.id ? r.claim : x; }); paintMine(); edit(r.claim);
        D.toast(r.claim.status === 'live' ? 'Saved. Your token page updates within a minute.' : 'Sent. We will check it, then it goes live.'); window.scrollTo({ top: 0, behavior: 'smooth' });
      }).catch(function (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = 'Save and publish'; });
    });
    show('csEdit');
  }

  var t, seq = 0;
  function lookup() {
    var a = $('#cAddr').value.trim(), ch = $('#cChain').value, box = $('#cPreview'), my = ++seq; token = null;
    if (!D.isAddr(a)) { box.innerHTML = ''; return; }
    box.innerHTML = '<span class="spin"></span> <span class="muted small">Looking up the contract…</span>';
    D.api('token?chain=' + ch + '&address=' + a).then(function (r) {
      if (my !== seq) return;
      token = { chain: ch, address: a, name: r.name, symbol: r.symbol };
      box.innerHTML = '<div class="status-card s-paid"><span class="ico"><svg><use href="#i-check"/></svg></span><div><h3>' + fmt.esc(r.name) + ' (' + fmt.esc(r.symbol) + ') found on ' + fmt.esc(r.chainName) + '</h3><p>Check this is your token before you pay.</p></div></div>';
    }).catch(function (e) { if (my === seq) box.innerHTML = '<p class="note">' + (e.status === 404 ? 'We could not find this token on that chain. Check the address and the chain.' : fmt.esc(e.message)) + '</p>'; });
  }
  $('#cAddr').addEventListener('input', function () { clearTimeout(t); token = null; t = setTimeout(lookup, 400); });
  $('#cChain').addEventListener('change', lookup);

  $('#claimForm').addEventListener('submit', function (e) {
    e.preventDefault(); var err = $('#cErr'), a = $('#cAddr').value.trim(), ch = $('#cChain').value; err.hidden = true;
    if (!D.isAddr(a)) { err.textContent = 'That does not look like a contract address. Check it matches the chain you picked'; err.hidden = false; return; }
    if (!token) { err.textContent = 'Wait until we find your token, then continue'; err.hidden = false; return lookup(); }
    D.requireLogin(function () {
      loadMine().then(function () {
        var c = find(ch, a); if (c && c.status !== 'revoked') return edit(c);
        $('#cSym').textContent = token.symbol; $('#csPick').hidden = false; $('#cMount').innerHTML = ''; var sv = D.store.get('dex-payer', ''); if (sv) $('#cPayer').value = sv;
        show('csPay'); window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  });
  $('#cCur').addEventListener('click', function (e) { var b = e.target.closest('.opt'); if (!b) return; currency = b.dataset.c; D.$$('#cCur .opt').forEach(function (x) { x.classList.toggle('sel', x === b); }); });
  $('#cBack').addEventListener('click', function () { if (mount) mount.stop(); show('csForm'); });
  $('#cMk').addEventListener('click', function () {
    var btn = this, err = $('#cErr2'), payer = $('#cPayer').value.trim(); err.hidden = true; btn.disabled = true; btn.textContent = 'Creating order…';
    D.api('orders', { body: { kind: 'profile', currency: currency, payer: payer, token: token } }).then(function (r) {
      D.store.set('dex-payer', payer); $('#csPick').hidden = true;
      mount = window.DexPay.mount($('#cMount'), r.order, {
        onRestart: function () { $('#cMount').innerHTML = ''; $('#csPick').hidden = false; },
        onPaid: function (o) { D.toast('Payment confirmed. Add your details.'); loadMine().then(function () { var c = find(o.meta.chain, o.meta.address); if (c) { edit(c); window.scrollTo({ top: 0, behavior: 'smooth' }); } }); }
      });
    }).catch(function (x) { if (x.status === 401) return D.authModal('login'); err.textContent = x.message; err.hidden = false; }).then(function () { btn.disabled = false; btn.textContent = 'Create order'; });
  });
})();
