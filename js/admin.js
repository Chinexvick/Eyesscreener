(function () {
  'use strict';
  // Standalone: this page shares nothing with the platform's scripts or sign-in.
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var fmt = { esc: E, short: function (a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : ''; }, date: function (s) { return new Date(s).toLocaleDateString(); } };
  var CH = { bsc: 'BNB Chain', ethereum: 'Ethereum', base: 'Base', polygon: 'Polygon', arbitrum: 'Arbitrum', optimism: 'Optimism', avalanche: 'Avalanche', solana: 'Solana' };
  var D = {
    $$: function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); },
    CHAINS: Object.keys(CH).reduce(function (o, k) { o[k] = { name: CH[k] }; return o; }, {}),
    toast: function (m) { var t = document.createElement('div'); t.className = 'ad-toast'; t.textContent = m; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3500); },
    api: function (path, opts) {
      var o = { method: opts && opts.body !== undefined ? 'POST' : 'GET', credentials: 'same-origin', headers: { accept: 'application/json' } };
      if (opts && opts.body !== undefined) { o.headers['content-type'] = 'application/json'; o.body = JSON.stringify(opts.body); }
      return fetch('/api/' + path, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; } return j; }); });
    }
  };
  var body = $('#adBody');
  var TABS = [['overview', 'Overview'], ['orders', 'Payments'], ['flags', 'Flagged'], ['users', 'Members'], ['wallets', 'Wallets'], ['listings', 'Listings'], ['audit', 'Activity log']];
  var tab = 'overview', filt = { status: 'all', q: '', flagged: '' };
  function usd(n) { return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dt(s) { return s ? new Date(s).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'; }
  function chip(s) { var c = s === 'paid' || s === 'live' ? 'good' : s === 'verifying' || s === 'awaiting_payment' ? 'warn' : 'bad'; return '<span class="chip-s c-' + c + '">' + E(String(s).replace('_', ' ')) + '</span>'; }
  function tx(h) { return h ? '<a class="mono" target="_blank" rel="noopener" href="https://bscscan.com/tx/' + E(h) + '">' + fmt.short(h) + '</a>' : '—'; }
  function wal(a) { return a ? '<a class="mono" target="_blank" rel="noopener" href="https://bscscan.com/address/' + E(a) + '">' + fmt.short(a) + '</a>' : '—'; }
  function toast(m) { D.toast(m); }
  function ask(msg, def) { var v = window.prompt(msg, def || ''); return v == null ? null : v.trim(); }
  function fail(e) { toast(e.message || 'Something went wrong'); }

  // ---------- sign in / first-time setup ----------
  function authView(note) {
    body.innerHTML = '<div class="card pad" style="max-width:460px;margin:0 auto"><div class="seg-inline" id="adMode"><button data-m="in" class="active">Sign in</button><button data-m="setup">First-time setup</button></div>' +
      (note ? '<p class="note" style="margin:12px 0 0">' + E(note) + '</p>' : '') +
      '<form id="adForm" autocomplete="on" style="margin-top:14px"><div class="form-grid">' +
      '<label class="field full"><span>Admin email</span><input class="input" id="adEmail" type="email" autocomplete="username" required /></label>' +
      '<label class="field full" id="rowKey" hidden><span>Setup key</span><input class="input mono" id="adKey" type="password" autocomplete="off" spellcheck="false" /></label>' +
      '<label class="field full"><span id="pwLabel">Password</span><input class="input" id="adPass" type="password" autocomplete="current-password" required /></label>' +
      '<label class="field full" id="rowPass2" hidden><span>Repeat password</span><input class="input" id="adPass2" type="password" autocomplete="new-password" /></label></div>' +
      '<p class="note" id="adHelp" style="margin:10px 0 0"></p><p class="form-err" id="adErr" hidden style="margin-top:10px"></p>' +
      '<button class="btn wide-btn" id="adGo" type="submit" style="margin-top:14px">Sign in</button></form></div>';
    var mode = 'in';
    function paint() {
      $('#rowKey').hidden = $('#rowPass2').hidden = mode === 'in';
      $('#pwLabel').textContent = mode === 'in' ? 'Password' : 'Create a password';
      $('#adPass').autocomplete = mode === 'in' ? 'current-password' : 'new-password';
      $('#adGo').textContent = mode === 'in' ? 'Sign in' : 'Create admin access';
      $('#adHelp').textContent = mode === 'in' ? '' : 'Use the admin email and the private setup key you were given. Choose a password of at least 10 characters with a letter and a number. This only works once, for the approved admin email.';
      D.$$('#adMode button').forEach(function (b) { b.classList.toggle('active', b.dataset.m === mode); });
    }
    $('#adMode').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { mode = b.dataset.m; paint(); } });
    $('#adForm').addEventListener('submit', function (e) {
      e.preventDefault(); var err = $('#adErr'); err.hidden = true;
      var email = $('#adEmail').value.trim(), pass = $('#adPass').value;
      if (mode === 'setup' && pass !== $('#adPass2').value) { err.textContent = 'The two passwords do not match.'; err.hidden = false; return; }
      var go = $('#adGo'); go.disabled = true;
      var req = mode === 'in' ? D.api('admin/login', { body: { email: email, password: pass } }) : D.api('admin/setup', { body: { email: email, key: $('#adKey').value, password: pass } });
      req.then(start).catch(function (x) { err.textContent = x.message; err.hidden = false; go.disabled = false; });
    });
    paint();
  }

  // ---------- console ----------
  function shell() {
    body.innerHTML = '<div class="seg-inline" id="adTabs" style="margin-bottom:14px;flex-wrap:wrap">' + TABS.map(function (t) { return '<button data-t="' + t[0] + '"' + (t[0] === tab ? ' class="active"' : '') + '>' + t[1] + '<span class="nav-count" data-badge="' + t[0] + '" hidden></span></button>'; }).join('') + '</div><div id="adView"></div>';
    $('#adTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.t; D.$$('#adTabs button').forEach(function (x) { x.classList.toggle('active', x === b); }); view(); } });
  }
  function view() {
    var v = $('#adView'); v.innerHTML = '<div class="card pad"><div class="state-box" style="padding:30px"><span class="spin"></span></div></div>';
    ({ overview: vOverview, orders: vOrders, flags: vFlags, users: vUsers, wallets: vWallets, listings: vListings, audit: vAudit })[tab](v);
  }
  function setBadge(k, n) { var b = $('[data-badge="' + k + '"]'); if (b) { b.textContent = n; b.hidden = !n; } }

  function vOverview(v) {
    D.api('admin/overview').then(function (r) {
      var s = r.stats, max = Math.max.apply(null, r.series.map(function (d) { return d.usd; }).concat([1]));
      setBadge('flags', s.open_flags);
      var bars = r.series.map(function (d, i) { var h = Math.round((d.usd / max) * 100); return '<div class="ad-col" title="' + d.day + ': ' + usd(d.usd) + ' · ' + d.orders + ' orders · ' + d.signups + ' sign-ups"><i style="height:' + Math.max(h, d.usd ? 4 : 1) + '%"></i><small>' + d.day.slice(8) + '</small></div>'; }).join('');
      v.innerHTML = '<div class="grid g4"><div class="card stat"><small>Revenue (all time)</small><b>' + usd(s.revenue) + '</b></div><div class="card stat"><small>Last 30 days</small><b>' + usd(s.revenue_30d) + '</b></div><div class="card stat"><small>Last 24 hours</small><b>' + usd(s.revenue_24h) + '</b></div><div class="card stat"><small>Paid orders</small><b>' + s.paid_orders + '</b></div>' +
        '<div class="card stat"><small>Members</small><b>' + s.users + '</b><span class="delta muted">+' + s.new_users_7d + ' this week</span></div><div class="card stat"><small>Pro members</small><b>' + s.pro + '</b><span class="delta muted">' + s.expiring + ' expire within 7 days</span></div>' +
        '<div class="card stat"><small>Waiting for payment</small><b>' + s.awaiting + '</b><span class="delta muted">' + s.verifying + ' verifying now</span></div><div class="card stat"><small>Flagged, needs review</small><b class="' + (s.open_flags ? 'down' : '') + '">' + s.open_flags + '</b><span class="delta muted">' + s.failed + ' failed orders</span></div></div>' +
        '<div class="split" style="margin-top:14px"><div class="card pad"><h2 class="card-title">Revenue, last 14 days</h2><div class="ad-bars">' + bars + '</div></div>' +
        '<div class="card pad"><h2 class="card-title">What is selling</h2>' + (r.plans.map(function (p) { return '<div class="order-row"><div class="grow"><b>' + E(p.plan) + '</b><small>' + p.n + ' orders</small></div><b>' + usd(p.usd) + '</b></div>'; }).join('') || '<p class="muted">No paid orders yet.</p>') +
        '<h3 style="margin:14px 0 4px;font-size:13px" class="muted">By currency</h3>' + (r.currency.map(function (c) { return '<div class="order-row"><div class="grow"><b>' + E(c.currency) + '</b><small>' + c.n + ' orders</small></div><b>' + usd(c.usd) + '</b></div>'; }).join('') || '') + '</div></div>' +
        '<div class="row" style="margin-top:14px;gap:10px"><button class="btn ghost" id="adSweep" type="button">Re-check all pending payments now</button><a class="btn ghost" href="/api/admin/orders.csv">Download all orders (CSV)</a></div>';
      $('#adSweep').addEventListener('click', function () { D.api('admin/sweep', { body: {} }).then(function (x) { toast('Checked ' + x.checked + ' pending, ' + x.paid + ' newly paid, ' + x.expired + ' expired'); view(); }).catch(fail); });
    }).catch(loadErr);
  }

  function orderCard(o) {
    var who = o.kind === 'pro' ? 'Pro · ' + E(o.plan) : 'Listing · ' + E((o.meta && o.meta.symbol) || '') + ' (' + E((o.meta && o.meta.chain) || '') + ')';
    var acts = o.status === 'paid' ? '' :
      (o.txHash ? '<button class="btn ghost sm" data-a="recheck" data-id="' + o.id + '">Re-check on chain</button>' : '') +
      '<button class="btn ghost sm" data-a="approve" data-id="' + o.id + '">Approve manually</button>' + (o.status === 'failed' || o.status === 'expired' ? '' : '<button class="btn ghost sm" data-a="reject" data-id="' + o.id + '">Reject</button>');
    return '<div class="card pad ad-order"><div class="row between" style="gap:10px;flex-wrap:wrap"><div style="min-width:0"><b>' + E(o.email) + '</b> <small class="muted">' + who + '</small></div>' + chip(o.status) + '</div>' +
      '<dl class="kv tp-kv" style="margin:10px 0 0"><div><dt>Amount</dt><dd>' + E(o.expectedAmount) + ' ' + E(o.currency) + ' (' + usd(o.usd) + ')</dd></div><div><dt>Received</dt><dd>' + (o.paidUsd != null ? usd(o.paidUsd) : '—') + '</dd></div>' +
      '<div><dt>Paid from wallet</dt><dd>' + wal(o.payer) + (o.walletPaid > 1 ? ' <small class="muted">· ' + o.walletPaid + ' payments from this wallet</small>' : '') + '</dd></div><div><dt>Transaction</dt><dd>' + tx(o.txHash) + '</dd></div>' +
      '<div><dt>Created</dt><dd>' + dt(o.createdAt) + '</dd></div><div><dt>Verified</dt><dd>' + dt(o.verifiedAt) + '</dd></div></dl>' +
      (o.detail ? '<p class="note" style="margin:8px 0 0">' + E(o.detail) + '</p>' : '') +
      (o.flags ? '<p class="note down" style="margin:6px 0 0">⚑ ' + o.flags + ' open flag' + (o.flags > 1 ? 's' : '') + ' on this order</p>' : '') +
      (acts ? '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">' + acts + '</div>' : '') + '</div>';
  }
  function vOrders(v) {
    v.innerHTML = '<div class="card pad"><form class="row" id="fOrders" style="gap:10px;flex-wrap:wrap"><label class="field" style="flex:1;min-width:200px"><span class="sr" hidden>Search</span><input class="input" id="oq" placeholder="Search email, wallet, transaction hash, token…" value="' + E(filt.q) + '" /></label>' +
      '<select class="input" id="os" style="width:auto">' + ['all', 'paid', 'verifying', 'awaiting_payment', 'failed', 'expired'].map(function (s) { return '<option value="' + s + '"' + (s === filt.status ? ' selected' : '') + '>' + (s === 'all' ? 'All statuses' : s.replace('_', ' ')) + '</option>'; }).join('') + '</select>' +
      '<label class="row" style="gap:6px;font-size:13px"><input type="checkbox" id="of"' + (filt.flagged ? ' checked' : '') + ' />Flagged only</label><button class="btn" type="submit">Search</button><a class="btn ghost" id="oCsv" href="#">CSV</a></form></div><div id="oList" class="grid" style="gap:12px;margin-top:12px"></div>';
    function load() {
      var qs = 'status=' + encodeURIComponent(filt.status) + '&q=' + encodeURIComponent(filt.q) + (filt.flagged ? '&flagged=1' : '') + (filt.wallet ? '&wallet=' + encodeURIComponent(filt.wallet) : '');
      $('#oCsv').href = '/api/admin/orders.csv?' + qs;
      D.api('admin/orders?' + qs).then(function (r) {
        $('#oList').innerHTML = (filt.wallet ? '<div class="note">Showing wallet ' + E(filt.wallet) + ' · <a href="#" id="clrW">clear</a></div>' : '') + (r.orders.map(orderCard).join('') || '<div class="card pad"><p class="muted" style="margin:0">No orders match.</p></div>') + '<p class="note">' + r.total + ' order' + (r.total === 1 ? '' : 's') + ' · showing latest ' + r.orders.length + '</p>';
        var c = $('#clrW'); if (c) c.addEventListener('click', function (e) { e.preventDefault(); filt.wallet = ''; load(); });
      }).catch(loadErr);
    }
    $('#fOrders').addEventListener('submit', function (e) { e.preventDefault(); filt.q = $('#oq').value.trim(); filt.status = $('#os').value; filt.flagged = $('#of').checked ? '1' : ''; load(); });
    $('#oList').addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return; var id = b.dataset.id, a = b.dataset.a;
      if (a === 'recheck') { b.disabled = true; D.api('admin/orders/' + id + '/recheck', { body: {} }).then(function (r) { toast('Status: ' + r.order.status + (r.order.detail ? ' · ' + r.order.detail : '')); load(); }).catch(function (x) { fail(x); b.disabled = false; }); }
      if (a === 'approve') { var n = ask('Approve this order as paid by hand. This grants the purchase. Why? (required)'); if (n) D.api('admin/orders/' + id + '/approve', { body: { note: n } }).then(function () { toast('Approved'); load(); }).catch(fail); }
      if (a === 'reject') { var m = ask('Reject this order. Reason (shown to the member):'); if (m != null) D.api('admin/orders/' + id + '/reject', { body: { note: m } }).then(function () { toast('Rejected'); load(); }).catch(fail); }
    });
    load();
  }

  var KIND = { tx_reuse: 'Transaction hash reused', wrong_sender: 'Paid from a different wallet', wrong_recipient: 'Not sent to our wallet', amount_low: 'Amount too low', pre_order: 'Paid before the order existed', reverted: 'Transaction reverted', failed: 'Failed check' };
  function vFlags(v) {
    D.api('admin/flags').then(function (r) {
      setBadge('flags', r.flags.length);
      v.innerHTML = '<p class="note" style="margin:0 0 10px">Every attempt that looks wrong is logged here: reused transaction hashes, payments from another wallet, wrong recipient or too little sent. Review, then mark as resolved.</p>' +
        (r.flags.map(function (f) { return '<div class="card pad" style="margin-bottom:12px"><div class="row between" style="gap:10px;flex-wrap:wrap"><b>' + E(KIND[f.kind] || f.kind) + '</b><small class="muted">' + dt(f.createdAt) + '</small></div>' +
          '<dl class="kv tp-kv" style="margin:8px 0 0"><div><dt>Account</dt><dd>' + E(f.email || '—') + '</dd></div><div><dt>Wallet entered</dt><dd>' + wal(f.wallet) + '</dd></div><div><dt>Transaction</dt><dd>' + tx(f.txHash) + '</dd></div>' + (f.otherEmail ? '<div><dt>Already used by</dt><dd>' + E(f.otherEmail) + '</dd></div>' : '') + '</dl>' +
          '<p class="note" style="margin:8px 0 0">' + E(f.detail || '') + '</p><div class="row" style="margin-top:10px;gap:8px"><button class="btn ghost sm" data-f="' + f.id + '">Mark resolved</button>' + (f.wallet ? '<button class="btn ghost sm" data-w="' + E(f.wallet) + '">This wallet\'s orders</button>' : '') + '</div></div>'; }).join('') || '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-check"/></svg></div><h3>Nothing flagged</h3><p>No suspicious payment attempts need review.</p></div></div>');
    }).catch(loadErr);
    v.onclick = function (e) {
      var b = e.target.closest('[data-f]'), w = e.target.closest('[data-w]');
      if (b) { var n = ask('Note (optional):', 'Reviewed'); if (n != null) D.api('admin/flags/' + b.dataset.f + '/resolve', { body: { note: n } }).then(function () { toast('Resolved'); view(); }).catch(fail); }
      if (w) { filt = { status: 'all', q: '', flagged: '', wallet: w.dataset.w }; goTab('orders'); }
    };
  }
  function goTab(t) { tab = t; D.$$('#adTabs button').forEach(function (x) { x.classList.toggle('active', x.dataset.t === t); }); view(); }

  function vUsers(v) {
    v.innerHTML = '<div class="card pad"><form class="row" id="fUsers" style="gap:10px;flex-wrap:wrap"><label class="field" style="flex:1;min-width:200px"><span class="sr" hidden>Search</span><input class="input" id="uq" placeholder="Search name or email…" /></label><select class="input" id="uf" style="width:auto"><option value="">All members</option><option value="pro">Pro only</option><option value="banned">Suspended</option></select><button class="btn" type="submit">Search</button></form></div><div id="uList" class="grid" style="gap:12px;margin-top:12px"></div>';
    function load() {
      D.api('admin/users?q=' + encodeURIComponent($('#uq').value.trim()) + '&filter=' + $('#uf').value).then(function (r) {
        $('#uList').innerHTML = r.users.map(function (u) {
          return '<div class="card pad"><div class="row between" style="gap:10px;flex-wrap:wrap"><div style="min-width:0"><b>' + E(u.name) + '</b> <small class="muted">' + E(u.email) + '</small></div><div class="row" style="gap:6px">' + (u.isAdmin ? '<span class="chip-s c-good">admin</span>' : '') + (u.banned ? '<span class="chip-s c-bad">suspended</span>' : '') + (u.isPro ? '<span class="chip-s c-good">Pro until ' + new Date(u.proUntil).toLocaleDateString() + '</span>' : '<span class="chip-s c-warn">Free</span>') + '</div></div>' +
            '<p class="note" style="margin:6px 0 0">Joined ' + dt(u.createdAt) + ' · ' + u.paidOrders + ' paid order' + (u.paidOrders === 1 ? '' : 's') + ' · ' + usd(u.spent) + (u.wallets.length ? ' · wallets: ' + u.wallets.map(function (w) { return '<a class="mono" href="#" data-wal="' + E(w) + '">' + fmt.short(w) + '</a>'; }).join(', ') : '') + '</p>' +
            (u.isAdmin ? '' : '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" data-u="' + u.id + '" data-a="grant">Grant Pro days</button>' + (u.isPro ? '<button class="btn ghost sm" data-u="' + u.id + '" data-a="revoke">Revoke Pro</button>' : '') + '<button class="btn ghost sm" data-u="' + u.id + '" data-a="' + (u.banned ? 'restore' : 'suspend') + '">' + (u.banned ? 'Restore account' : 'Suspend account') + '</button></div>') + '</div>';
        }).join('') || '<div class="card pad"><p class="muted" style="margin:0">No members found.</p></div>';
      }).catch(loadErr);
    }
    $('#fUsers').addEventListener('submit', function (e) { e.preventDefault(); load(); });
    $('#uList').addEventListener('click', function (e) {
      var w = e.target.closest('[data-wal]'); if (w) { e.preventDefault(); filt = { status: 'all', q: '', flagged: '', wallet: w.dataset.wal }; return goTab('orders'); }
      var b = e.target.closest('[data-u]'); if (!b) return; var id = b.dataset.u, a = b.dataset.a;
      if (a === 'grant') { var d = ask('How many days of Pro to add? (1 to 3650)', '30'); if (d) { var n = ask('Reason (for the activity log):', 'Complimentary'); D.api('admin/users/' + id + '/pro', { body: { action: 'grant', days: d, note: n } }).then(function () { toast('Pro added'); load(); }).catch(fail); } }
      if (a === 'revoke') { var r = ask('Revoke Pro now. Reason:'); if (r) D.api('admin/users/' + id + '/pro', { body: { action: 'revoke', note: r } }).then(function () { toast('Pro revoked'); load(); }).catch(fail); }
      if (a === 'suspend' || a === 'restore') { var q = ask((a === 'suspend' ? 'Suspend' : 'Restore') + ' this account. Reason:'); if (q != null) D.api('admin/users/' + id + '/suspend', { body: { banned: a === 'suspend', note: q } }).then(function () { toast('Done'); load(); }).catch(fail); }
    });
    load();
  }

  function vWallets(v) {
    D.api('admin/wallets').then(function (r) {
      v.innerHTML = '<p class="note" style="margin:0 0 10px">One wallet can pay many times (renewals), each with its own transaction hash. A hash can only ever be used once.</p><div class="card" style="padding-bottom:6px"><div class="table-wrap" style="padding:6px"><table class="wl-table"><thead><tr><th>Wallet</th><th>Orders</th><th>Paid</th><th>Total</th><th>Hashes</th><th>Accounts</th><th>Last</th><th>Flags</th></tr></thead><tbody>' +
        (r.wallets.map(function (w) { return '<tr><td><a class="mono" href="#" data-wal="' + E(w.wallet) + '">' + fmt.short(w.wallet) + '</a></td><td>' + w.orders + '</td><td>' + w.paid + '</td><td>' + usd(w.usd) + '</td><td>' + w.hashes + '</td><td class="' + (w.accounts > 1 ? 'down' : '') + '">' + w.accounts + '</td><td>' + dt(w.last_at) + '</td><td class="' + (w.flags ? 'down' : '') + '">' + (w.flags || '') + '</td></tr>'; }).join('') || '<tr><td colspan="8" class="muted">No payments yet.</td></tr>') + '</tbody></table></div></div>';
    }).catch(loadErr);
    v.onclick = function (e) { var w = e.target.closest('[data-wal]'); if (w) { e.preventDefault(); filt = { status: 'all', q: '', flagged: '', wallet: w.dataset.wal }; goTab('orders'); } };
  }

  function vListings(v) {
    D.api('admin/listings').then(function (r) {
      v.innerHTML = '<div class="card pad"><h2 class="card-title">Add a listing (free)</h2><form id="fList" class="form-grid"><label class="field"><span>Chain</span><select class="input" id="lc">' + Object.keys(D.CHAINS).map(function (k) { return '<option value="' + k + '">' + E(D.CHAINS[k].name) + '</option>'; }).join('') + '</select></label><label class="field"><span>Contract address</span><input class="input mono" id="la" required /></label><label class="field"><span>Name</span><input class="input" id="ln" required maxlength="40" /></label><label class="field"><span>Symbol</span><input class="input" id="ls" required maxlength="12" /></label><label class="field"><span>Logo URL</span><input class="input" id="ll" placeholder="https://…" /></label><label class="field"><span>Website</span><input class="input" id="lw" placeholder="https://…" /></label><label class="field full"><span>Description</span><input class="input" id="ld" maxlength="300" /></label></form><p class="form-err" id="lErr" hidden></p><button class="btn" id="lAdd" type="button" style="margin-top:10px">Add listing</button></div>' +
        '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Community listings</h2>' + (r.listings.map(function (l) { return '<div class="order-row"><div class="grow"><b>' + E(l.name) + ' (' + E(l.symbol) + ')</b><small>' + E(l.chain) + ' · <span class="mono">' + fmt.short(l.address) + '</span> · ' + E(l.email || 'admin') + ' · ' + dt(l.created_at) + '</small></div>' + chip(l.status) + '<a class="btn ghost sm" href="/token?chain=' + E(l.chain) + '&address=' + E(l.address) + '">Open</a><button class="btn ghost sm" data-l="' + l.id + '" data-s="' + (l.status === 'live' ? 'hidden' : 'live') + '">' + (l.status === 'live' ? 'Hide' : 'Show') + '</button><button class="btn ghost sm" data-d="' + l.id + '">Delete</button></div>'; }).join('') || '<p class="muted">No community listings yet.</p>') + '</div>';
      $('#lAdd').addEventListener('click', function () {
        var err = $('#lErr'); err.hidden = true;
        D.api('admin/listings', { body: { chain: $('#lc').value, address: $('#la').value.trim(), name: $('#ln').value, symbol: $('#ls').value, logoUrl: $('#ll').value, website: $('#lw').value, description: $('#ld').value } }).then(function () { toast('Listed'); view(); }).catch(function (x) { err.textContent = x.message; err.hidden = false; });
      });
    }).catch(loadErr);
    v.onclick = function (e) {
      var b = e.target.closest('[data-l]'), d = e.target.closest('[data-d]');
      if (b) D.api('admin/listings/' + b.dataset.l + '/status', { body: { status: b.dataset.s } }).then(view).catch(fail);
      if (d && window.confirm('Delete this listing permanently?')) D.api('admin/listings/' + d.dataset.d + '/delete', { body: {} }).then(view).catch(fail);
    };
  }

  function vAudit(v) {
    D.api('admin/audit').then(function (r) {
      v.innerHTML = '<div class="card" style="padding-bottom:6px"><div class="table-wrap" style="padding:6px"><table class="wl-table"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead><tbody>' +
        (r.log.map(function (a) { return '<tr><td>' + dt(a.created_at) + '</td><td>' + E(a.admin_email) + '</td><td>' + E(a.action) + '</td><td class="mono" style="font-size:12px">' + E(a.target || '') + '</td><td>' + E(a.detail || '') + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="muted">Nothing yet.</td></tr>') + '</tbody></table></div></div>';
    }).catch(loadErr);
  }

  function loadErr(e) {
    if (e.status === 401) return authView();
    var v = $('#adView') || body; v.innerHTML = '<div class="card pad"><div class="empty-state"><h3>Could not load</h3><p>' + E(e.message) + '</p></div></div>';
  }

  function start() {
    D.api('admin/me').then(function (r) {
      if (!r.admin) { $('#adLogout').hidden = true; $('#adWho').textContent = ''; return authView(); }
      $('#adWho').textContent = r.admin.email; $('#adLogout').hidden = false;
      shell(); view();
      D.api('admin/flags').then(function (f) { setBadge('flags', f.flags.length); }).catch(function () {});
    }).catch(loadErr);
  }
  $('#adLogout').addEventListener('click', function () { D.api('admin/logout', { body: {} }).then(function () { location.reload(); }); });
  $('#adTheme').addEventListener('click', function () { var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('dex-theme', t); } catch (e) {} });
  start();
})();
