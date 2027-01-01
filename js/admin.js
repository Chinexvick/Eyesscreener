(function () {
  'use strict';
  // Standalone: this page shares nothing with the platform's scripts or sign-in.
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var fmt = { esc: E, short: function (a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : ''; }, date: function (s) { return new Date(s).toLocaleDateString(); } };
  var CH = { bsc: 'BNB Chain', ethereum: 'Ethereum', base: 'Base', polygon: 'Polygon', arbitrum: 'Arbitrum', optimism: 'Optimism', avalanche: 'Avalanche', robinhood: 'Robinhood Chain', solana: 'Solana', ton: 'TON', tron: 'Tron', sui: 'Sui', sonic: 'Sonic', berachain: 'Berachain', hyperevm: 'HyperEVM', monad: 'Monad', linea: 'Linea', mantle: 'Mantle', zksync: 'zkSync Era', scroll: 'Scroll', cronos: 'Cronos', unichain: 'Unichain', worldchain: 'World Chain', abstract: 'Abstract', plasma: 'Plasma', pulsechain: 'PulseChain', core: 'Core', assetchain: 'Asset Chain' };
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
  // Announcement cards reuse the public card generator; it is loaded only when first needed.
  function money(n) { if (n == null) return '—'; return n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + Number(n).toFixed(2); }
  function cards() {
    if (window.DEX && window.DEX.cards) return Promise.resolve(window.DEX.cards);
    D.fmt = { money: money, short: fmt.short }; D.copy = function (t) { return navigator.clipboard.writeText(t).then(function () { D.toast('Copied'); }); };
    window.DEX = D;
    return new Promise(function (res, rej) { var sc = document.createElement('script'); sc.src = '/js/cards.js'; sc.onload = function () { res(D.cards); }; sc.onerror = function () { rej(new Error('Could not load the card maker')); }; document.head.appendChild(sc); });
  }
  function listingToken(l) { return D.api('token?chain=' + encodeURIComponent(l.chain) + '&address=' + encodeURIComponent(l.address)); }
  var TABS = [['overview', 'Overview'], ['orders', 'Payments'], ['flags', 'Flagged'], ['users', 'Members'], ['wallets', 'Wallets'], ['trending', 'Trending'], ['listings', 'Listings'], ['claims', 'Token updates'], ['pricing', 'Prices and wallet'], ['site', 'Site'], ['audit', 'Activity log']];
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
  // One sign-in. Step 1 email, then (first time only) setup key and create password, otherwise password.
  function authView(note) {
    var email = '', ticket = '';
    body.innerHTML = '<div class="au-wrap"><div class="au-card"><img class="au-logo" src="/assets/brand/dexeyes-mark.png" alt="" width="64" height="64" /><div id="auHead"></div><div id="auBody"></div><p class="au-foot">Restricted area. Every attempt is logged.</p></div></div>';
    function head(t, sub) { $('#auHead').innerHTML = '<h1 class="au-h">' + E(t) + '</h1><p class="au-sub">' + E(sub) + '</p>' + (note ? '<p class="au-note">' + E(note) + '</p>' : ''); note = ''; }
    function form(html, btn, submit, back) {
      $('#auBody').innerHTML = '<form id="auForm" autocomplete="on">' + html + '<p class="au-err" id="auErr" hidden></p><button class="au-btn" id="auGo" type="submit">' + E(btn) + '</button>' + (back ? '<button class="au-link" id="auBack" type="button">Use a different email</button>' : '') + '</form>';
      var f = $('#auForm'), first = f.querySelector('input'); if (first) first.focus();
      if (back) $('#auBack').addEventListener('click', stepEmail);
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var err = $('#auErr'), go = $('#auGo'); err.hidden = true; go.disabled = true; var old = go.textContent; go.textContent = 'Please wait…';
        Promise.resolve().then(submit).catch(function (x) { err.textContent = x.message; err.hidden = false; go.disabled = false; go.textContent = old; });
      });
    }
    function stepEmail() {
      head('Admin sign in', 'Enter your admin email to continue.');
      form('<label class="au-f"><span>Email</span><input id="auEmail" type="email" autocomplete="username" placeholder="you@example.com" required value="' + E(email) + '" /></label>', 'Continue', function () {
        email = $('#auEmail').value.trim().toLowerCase();
        return D.api('admin/start', { body: { email: email } }).then(function (r) { r.step === 'key' ? stepKey() : stepPassword(); });
      });
    }
    function stepKey() {
      head('First-time setup', 'This is the first time this email is used. Enter the private setup key you were given.');
      form('<div class="au-who">' + E(email) + '</div><label class="au-f"><span>Setup key</span><input id="auKey" type="password" autocomplete="off" spellcheck="false" required /></label>', 'Next', function () {
        return D.api('admin/key', { body: { email: email, key: $('#auKey').value } }).then(function (r) { ticket = r.ticket; stepCreate(); });
      }, true);
    }
    function stepCreate() {
      head('Create your password', 'Key accepted. Choose a password you will use from now on.');
      form('<div class="au-who">' + E(email) + '</div><label class="au-f"><span>New password</span><input id="auP1" type="password" autocomplete="new-password" minlength="10" required /><small>At least 10 characters, with a letter and a number.</small></label>' +
        '<label class="au-f"><span>Repeat password</span><input id="auP2" type="password" autocomplete="new-password" required /></label>', 'Save and sign in', function () {
        var p1 = $('#auP1').value, p2 = $('#auP2').value;
        if (p1 !== p2) throw new Error('The two passwords do not match.');
        return D.api('admin/setup', { body: { email: email, ticket: ticket, password: p1, password2: p2 } }).then(start);
      });
    }
    function stepPassword() {
      head('Welcome back', 'Enter your password to open the console.');
      form('<div class="au-who">' + E(email) + '</div><label class="au-f"><span>Password</span><input id="auPw" type="password" autocomplete="current-password" required /></label>', 'Sign in', function () {
        return D.api('admin/login', { body: { email: email, password: $('#auPw').value } }).then(start);
      }, true);
    }
    stepEmail();
  }

  // ---------- console ----------
  function shell() {
    body.innerHTML = '<div class="seg-inline" id="adTabs" style="margin-bottom:14px;flex-wrap:wrap">' + TABS.map(function (t) { return '<button data-t="' + t[0] + '"' + (t[0] === tab ? ' class="active"' : '') + '>' + t[1] + '<span class="nav-count" data-badge="' + t[0] + '" hidden></span></button>'; }).join('') + '</div><div id="adView"></div>';
    $('#adTabs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { tab = b.dataset.t; D.$$('#adTabs button').forEach(function (x) { x.classList.toggle('active', x === b); }); view(); } });
  }
  function view() {
    var v = $('#adView'); v.onclick = null; v.innerHTML = '<div class="card pad"><div class="state-box" style="padding:30px"><span class="spin"></span></div></div>';
    ({ overview: vOverview, orders: vOrders, flags: vFlags, users: vUsers, wallets: vWallets, listings: vListings, claims: vClaims, trending: vTrending, pricing: vPricing, site: vSite, audit: vAudit })[tab](v);
  }
  function setBadge(k, n) { var b = $('[data-badge="' + k + '"]'); if (b) { b.textContent = n; b.hidden = !n; } }

  function vOverview(v) {
    D.api('admin/overview').then(function (r) {
      var s = r.stats, max = Math.max.apply(null, r.series.map(function (d) { return d.usd; }).concat([1]));
      setBadge('flags', s.open_flags); setBadge('claims', s.pending_updates); setBadge('listings', s.new_listings);
      var bars = r.series.map(function (d, i) { var h = Math.round((d.usd / max) * 100); return '<div class="ad-col" title="' + d.day + ': ' + usd(d.usd) + ' · ' + d.orders + ' orders · ' + d.signups + ' sign-ups"><i style="height:' + Math.max(h, d.usd ? 4 : 1) + '%"></i><small>' + d.day.slice(8) + '</small></div>'; }).join('');
      v.innerHTML = (r.walletAlert ? '<div class="card pad" style="border:2px solid #e5484d;background:#fff1f1;margin-bottom:14px"><b style="color:#b42318">Payment wallet changed</b><p class="muted" style="margin:6px 0 0">' + E(r.walletAlert.detail) + '. If you did not do this, open Prices and wallet, put your own address back, and change your admin password.</p></div>' : '') + '<div class="grid g4"><div class="card stat"><small>Revenue (all time)</small><b>' + usd(s.revenue) + '</b></div><div class="card stat"><small>Last 30 days</small><b>' + usd(s.revenue_30d) + '</b></div><div class="card stat"><small>Last 24 hours</small><b>' + usd(s.revenue_24h) + '</b></div><div class="card stat"><small>Paid orders</small><b>' + s.paid_orders + '</b></div>' +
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
    var who = o.kind === 'trending' ? 'Trending · ' + E((o.meta && o.meta.symbol) || '') + ' (' + E(o.plan) + ')' : o.kind === 'pro' ? 'Pro · ' + E(o.plan) : (o.kind === 'profile' ? 'Token update · ' : 'Listing · ') + E((o.meta && o.meta.symbol) || '') + ' (' + E((o.meta && o.meta.chain) || '') + ')';
    var acts = o.status === 'paid' ? '' :
      (o.txHash ? '<button class="btn ghost sm" data-a="recheck" data-id="' + o.id + '">Re-check on chain</button>' : '') +
      '<button class="btn ghost sm" data-a="approve" data-id="' + o.id + '">Approve manually</button>' + (o.status === 'failed' || o.status === 'expired' ? '' : '<button class="btn ghost sm" data-a="reject" data-id="' + o.id + '">Reject</button>');
    return '<div class="card pad ad-order"><div class="row between" style="gap:10px;flex-wrap:wrap"><div style="min-width:0"><b>' + E(o.email) + '</b> <small class="muted">' + who + '</small></div>' + chip(o.status) + '</div>' +
      '<dl class="kv tp-kv" style="margin:10px 0 0"><div><dt>Amount</dt><dd>' + E(o.expectedAmount) + ' ' + E(o.currency) + ' (' + usd(o.usd) + ')</dd></div><div><dt>Received</dt><dd>' + (o.paidUsd != null ? usd(o.paidUsd) : '—') + '</dd></div>' +
      '<div><dt>Paid from wallet</dt><dd>' + wal(o.payer) + (o.walletPaid > 1 ? ' <small class="muted">· ' + o.walletPaid + ' payments from this wallet</small>' : '') + '</dd></div><div><dt>Transaction</dt><dd>' + tx(o.txHash) + '</dd></div>' +
      '<div><dt>Created</dt><dd>' + dt(o.createdAt) + '</dd></div><div><dt>Verified</dt><dd>' + dt(o.verifiedAt) + '</dd></div></dl>' +
      (o.detail ? '<p class="note" style="margin:8px 0 0">' + E(o.detail) + '</p>' : '') +
      (o.flags ? '<p class="note down" style="margin:6px 0 0"> ' + o.flags + ' open flag' + (o.flags > 1 ? 's' : '') + ' on this order</p>' : '') +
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

  function uploadLogo(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error('Choose a PNG, JPG or WebP image'));
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('That file is not a valid image')); };
        img.onload = function () {
          var s = Math.min(1, 512 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
          var cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h);
          D.api('admin/upload-logo', { body: { image: cv.toDataURL('image/png') } }).then(function (r) { resolve(r.url); }).catch(reject);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // ---------- Trending: give a token trending time, or stop it ----------
  function vTrending(v) {
    v.innerHTML = '<div class="card pad"><h2 class="card-title">Active trending</h2><p class="muted small" style="margin-top:0">$EYES is always first. Boosts people paid for show here too. Stop any of them with one click.</p><div id="boostList"><span class="spin"></span></div></div>' +
      '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Put a token on Trending</h2><p class="muted small" style="margin-top:0">Search by name, symbol or contract address, then choose how long it should trend. It is free, no payment needed.</p>' +
      '<form class="row" id="fTrSearch" style="gap:10px"><input class="input" id="trq" style="flex:1" placeholder="Token name, symbol or contract address" /><button class="btn" type="submit">Search</button></form><div id="trRes" style="margin-top:12px"></div></div>';
    function load() {
      D.api('admin/boosts').then(function (x) {
        $('#boostList').innerHTML = x.boosts.length ? x.boosts.map(function (b) { return '<div class="order-row"><div class="grow"><b>' + E(b.name) + ' (' + E(b.symbol) + ')</b><small>' + E(b.chain) + ' · <span class="mono">' + fmt.short(b.address) + '</span> · ends ' + dt(b.ends_at) + ' · ' + (b.usd > 0 ? usd(b.usd) + ' paid' : 'given free') + '</small></div><button class="btn ghost sm" data-be="' + b.id + '">Stop trending</button></div>'; }).join('') : '<p class="muted small" style="margin:0">Nothing boosted right now.</p>';
      }).catch(loadErr);
    }
    load();
    $('#fTrSearch').addEventListener('submit', function (e) {
      e.preventDefault(); var q = $('#trq').value.trim(); if (q.length < 2) return;
      $('#trRes').innerHTML = '<span class="spin"></span>';
      D.api('search?q=' + encodeURIComponent(q)).then(function (r) {
        $('#trRes').innerHTML = r.results.slice(0, 8).map(function (t, i) {
          return '<div class="order-row" data-i="' + i + '"><div class="grow"><b>' + E(t.name) + ' (' + E(t.symbol) + ')</b><small>' + E(t.chain) + ' · <span class="mono">' + fmt.short(t.address) + '</span></small></div>' +
            '<select class="input" style="width:auto" data-h><option value="3">3 hours</option><option value="6">6 hours</option><option value="12">12 hours</option><option value="24" selected>24 hours</option><option value="72">3 days</option><option value="168">7 days</option></select>' +
            '<button class="btn sm" data-give="' + i + '">Give trending</button></div>';
        }).join('') || '<p class="muted small">No token found.</p>';
        window.__trRes = r.results;
      }).catch(function (x) { $('#trRes').innerHTML = '<p class="form-err">' + E(x.message) + '</p>'; });
    });
    v.addEventListener('click', function (e) {
      var s = e.target.closest('[data-be]');
      if (s) { s.disabled = true; return D.api('admin/boosts/' + s.dataset.be + '/end', { body: {} }).then(function () { toast('Trending stopped'); load(); }).catch(function (x) { toast(x.message); s.disabled = false; }); }
      var g = e.target.closest('[data-give]'); if (!g) return;
      var t = window.__trRes[Number(g.dataset.give)], hrs = g.parentNode.querySelector('[data-h]').value; g.disabled = true;
      D.api('admin/boosts', { body: { chain: t.chain, address: t.address, hours: hrs } }).then(function () { toast(t.symbol + ' is now trending'); load(); }).catch(function (x) { toast(x.message); }).then(function () { g.disabled = false; });
    });
  }

  // ---------- Site: banner message and plan rules ----------
  function vSite(v) {
    D.api('admin/settings').then(function (r) {
      var s = r.settings;
      v.innerHTML = '<div class="card pad"><h2 class="card-title">Site-wide message</h2><p class="muted small" style="margin-top:0">A bar at the top of every page, for news, launches or maintenance. Visitors can close it.</p>' +
        '<label class="field full"><span>Message</span><input class="input" id="stText" maxlength="200" value="' + E(s.announcement.text) + '" placeholder="e.g. Trending boosts are now live" /></label>' +
        '<label class="field full" style="margin-top:8px"><span>Link (optional)</span><input class="input" id="stLink" value="' + E(s.announcement.link) + '" placeholder="/boost or https://…" /></label>' +
        '<label class="row" style="gap:8px;margin-top:10px"><input type="checkbox" id="stOn"' + (s.announcement.on ? ' checked' : '') + ' /> Show the message</label></div>' +
        '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Stocks and Forex</h2><p class="muted small" style="margin-top:0">Free for everyone, or Pro members only. Switch this when your launch month ends.</p>' +
        '<label class="row" style="gap:8px"><input type="radio" name="stFree" value="1"' + (s.stocksForexFree ? ' checked' : '') + ' /> Free for everyone</label>' +
        '<label class="row" style="gap:8px;margin-top:6px"><input type="radio" name="stFree" value="0"' + (s.stocksForexFree ? '' : ' checked') + ' /> Pro members only</label></div>' +
        '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Ads</h2><p class="muted small" style="margin-top:0">$EYES and every token with a running boost take turns. Every ad is labelled "Ad".</p>' +
        '<label class="row" style="gap:8px"><input type="checkbox" id="adPop"' + (s.ads.popup ? ' checked' : '') + ' /> Pop-up card while people browse</label>' +
        '<label class="row" style="gap:8px;margin-top:6px"><input type="checkbox" id="adLst"' + (s.ads.lists ? ' checked' : '') + ' /> Inside token lists, search and pages</label></div>' +
        '<button class="btn" id="stSave" type="button" style="margin-top:14px">Save changes</button>' +
        '<div class="card pad" style="margin-top:22px"><h2 class="card-title">Telegram announcements</h2><div id="tgBox"><span class="spin"></span></div></div>' +
        '<div class="card pad" style="margin-top:22px"><h2 class="card-title">Home banners</h2><p class="muted small" style="margin-top:0">Five slides at the top of the screener. Wide pictures work best (3 to 1, for example 1500 by 500). While no slot is switched on, visitors see the Dex Eyes banner. Free slots show trending tokens.</p><div id="bnList"></div><button class="btn" id="bnSave" type="button" style="margin-top:14px">Save banners</button></div>';
      bannerEditor(s.banners);
      D.api('admin/telegram').then(function (t) {
        $('#tgBox').innerHTML = t.connected ? '<p class="small" style="margin:0 0 12px">Connected. Every new listing is posted to <b>' + E(t.channel) + '</b>.</p><button class="btn ghost sm" type="button" id="tgTest">Send a test message</button>'
          : '<p class="small" style="margin:0">Not connected yet. Make a bot with @BotFather, add it to <b>' + E(t.channel) + '</b> as an admin, then save its token in Vercel as <span class="mono">TELEGRAM_BOT_TOKEN</span>. New listings are posted by themselves after that. Keep the token private.</p>';
        var b = $('#tgTest'); if (b) b.addEventListener('click', function () { b.disabled = true; D.api('admin/telegram/test', { body: {} }).then(function () { toast('Sent. Check the channel.'); }).catch(fail).then(function () { b.disabled = false; }); });
      }).catch(function (x) { $('#tgBox').textContent = x.message; });
      $('#stSave').addEventListener('click', function () {
        var btn = this; btn.disabled = true;
        D.api('admin/settings', { body: { ads: { popup: $('#adPop').checked, lists: $('#adLst').checked }, announcementOn: $('#stOn').checked, announcementText: $('#stText').value, announcementLink: $('#stLink').value, stocksForexFree: document.querySelector('input[name=stFree]:checked').value === '1' } })
          .then(function () { toast('Saved. Live within about 15 seconds.'); }).catch(function (x) { toast(x.message); }).then(function () { btn.disabled = false; });
      });
    }).catch(loadErr);
  }

  function bannerFile(file) {
    return new Promise(function (ok, no) {
      if (!file || !/^image\/(png|jpe?g|webp)$/i.test(file.type)) return no(new Error('Choose a PNG, JPG or WebP image'));
      var img = new Image(), u = URL.createObjectURL(file);
      img.onerror = function () { no(new Error('That file is not a valid image')); };
      img.onload = function () {
        // Fill a 1500 x 500 frame from the centre, then compress until it fits the upload limit.
        var W = 1500, H = 500, k = Math.max(W / img.width, H / img.height), c = document.createElement('canvas'); c.width = W; c.height = H;
        c.getContext('2d').drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k); URL.revokeObjectURL(u);
        var q = 0.9, d = c.toDataURL('image/jpeg', q); while (d.length > 780000 && q > 0.4) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
        D.api('admin/upload-logo', { body: { image: d } }).then(function (r) { ok(r.url); }).catch(no);
      };
      img.src = u;
    });
  }
  function bannerEditor(list) {
    var b = []; for (var i = 0; i < 5; i++) b.push(Object.assign({ image: '', link: '', title: '', on: false, ad: false }, list[i] || {}));
    var box = $('#bnList');
    function read() { D.$$('.bn-slot', box).forEach(function (el, i) { ['link', 'title'].forEach(function (k) { b[i][k] = $('[data-f=' + k + ']', el).value.trim(); }); ['on', 'ad'].forEach(function (k) { b[i][k] = $('[data-f=' + k + ']', el).checked; }); }); }
    function draw() {
      box.innerHTML = b.map(function (x, i) {
        return '<div class="bn-slot" data-i="' + i + '"><div class="bn-prev">' + (x.image ? '<img src="' + E(x.image) + '" alt="Banner ' + (i + 1) + '" />' : 'Slot ' + (i + 1) + ' is empty') + '</div><div class="bn-f">' +
          '<div class="row"><b>Banner ' + (i + 1) + '</b><label class="btn ghost sm">' + (x.image ? 'Change picture' : 'Upload picture') + '<input type="file" accept="image/png,image/jpeg,image/webp" data-up hidden /></label>' + (x.image ? '<button type="button" class="btn ghost sm" data-clear>Remove</button>' : '') + (i ? '<button type="button" class="btn ghost sm" data-up1>Move up</button>' : '') + '</div>' +
          '<input class="input" data-f="title" maxlength="80" placeholder="Text on the banner (optional)" aria-label="Banner text" value="' + E(x.title) + '" /><input class="input" data-f="link" placeholder="Link: /boost or https://…" aria-label="Banner link" value="' + E(x.link) + '" />' +
          '<div class="row"><label class="row" style="gap:8px"><input type="checkbox" data-f="on"' + (x.on ? ' checked' : '') + ' /> Show</label><label class="row" style="gap:8px"><input type="checkbox" data-f="ad"' + (x.ad ? ' checked' : '') + ' /> Label as Ad</label><span class="muted small" data-note></span></div></div></div>';
      }).join('');
    }
    draw();
    box.addEventListener('change', function (e) {
      if (!e.target.matches('[data-up]')) return;
      var el = e.target.closest('.bn-slot'), i = +el.dataset.i; $('[data-note]', el).textContent = 'Uploading…';
      bannerFile(e.target.files[0]).then(function (u) { read(); b[i].image = u; b[i].on = true; draw(); toast('Uploaded. Press Save banners to publish.'); }).catch(function (x) { $('[data-note]', el).textContent = x.message; });
    });
    box.addEventListener('click', function (e) {
      var el = e.target.closest('.bn-slot'); if (!el) return; var i = +el.dataset.i;
      if (e.target.closest('[data-clear]')) { read(); b[i] = { image: '', link: '', title: '', on: false, ad: false }; draw(); }
      if (e.target.closest('[data-up1]')) { read(); var t = b[i]; b[i] = b[i - 1]; b[i - 1] = t; draw(); }
    });
    $('#bnSave').addEventListener('click', function () {
      read(); var btn = this, bad = b.findIndex(function (x) { return x.on && !x.image; }); if (bad >= 0) return toast('Banner ' + (bad + 1) + ' needs a picture first');
      btn.disabled = true;
      D.api('admin/settings', { body: { banners: b } }).then(function () { toast('Banners saved. Live within about a minute.'); }).catch(function (x) { toast(x.message); }).then(function () { btn.disabled = false; });
    });
  }

  function badgeBtn(id, green) { return '<button type="button" class="btn ghost sm bd" data-g="' + id + '" title="Press to change the badge"><i class="' + (green ? 'g' : '') + '"></i>' + (green ? 'Green badge' : 'Gold badge') + '</button>'; }
  function vListings(v) {
    D.api('admin/listings').then(function (r) {
      window.__listings = r.listings.concat((r.official || []).map(function (o, i) { return Object.assign({ id: 'off' + i }, o); }));
      v.innerHTML = '<div class="card pad"><h2 class="card-title">Add a listing (free)</h2><form id="fList" class="form-grid"><label class="field"><span>Chain</span><select class="input" id="lc">' + Object.keys(D.CHAINS).map(function (k) { return '<option value="' + k + '">' + E(D.CHAINS[k].name) + '</option>'; }).join('') + '</select></label><label class="field"><span>Contract address</span><input class="input mono" id="la" required /></label><label class="field"><span>Name</span><input class="input" id="ln" required maxlength="40" /></label><label class="field"><span>Symbol</span><input class="input" id="ls" required maxlength="20" /></label><div class="field"><span>Logo</span><div class="logo-up"><img id="llPrev" alt="" hidden /><label class="btn ghost sm" for="llFile">Upload image</label><input type="file" id="llFile" accept="image/png,image/jpeg,image/webp" hidden /><small class="muted" id="llNote">PNG, JPG or WebP</small></div><input type="hidden" id="ll" /></div><label class="field"><span>Website</span><input class="input" id="lw" placeholder="https://…" /></label><label class="field"><span>Telegram</span><input class="input" id="ltg" maxlength="200" placeholder="https://t.me/… or @name" /></label><label class="field"><span>X (Twitter)</span><input class="input" id="ltw" maxlength="200" placeholder="https://x.com/… or @name" /></label><label class="field full"><span>Description</span><input class="input" id="ld" maxlength="300" /></label><div class="field full"><span>Banner (optional)</span><div class="ls-ban" id="lbPrev">1500 by 500 works best</div><div class="row" style="gap:10px"><label class="btn ghost sm" for="lbFile">Upload banner</label><button class="btn ghost sm" type="button" id="lbClear" hidden>Remove</button><input type="file" id="lbFile" accept="image/png,image/jpeg,image/webp" hidden /><small class="muted" id="lbNote">PNG, JPG or WebP. It shows at the top of the token page.</small></div><input type="hidden" id="lb" /></div></form><p class="form-err" id="lErr" hidden></p><button class="btn" id="lAdd" type="button" style="margin-top:10px">Add listing</button></div>' +
        '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Official listed tokens</h2>' + (r.official || []).map(function (o, i) { return '<div class="order-row"><div class="grow"><b>' + E(o.name) + ' (' + E(o.symbol) + ')</b><small>' + E(o.chain) + ' · <span class="mono">' + fmt.short(o.address) + '</span></small></div>' + badgeBtn('off' + i, o.green) + '<button class="btn sm" data-e="off' + i + '">Edit</button><button class="btn ghost sm" data-c="off' + i + '">Share image</button><button class="btn ghost sm" data-t="off' + i + '">Copy post text</button></div>'; }).join('') + '</div>' +
        '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Community listings</h2>' + (r.listings.map(function (l) { return '<div class="order-row"><div class="grow"><b>' + E(l.name) + ' (' + E(l.symbol) + ')</b><small>' + E(l.chain) + ' · <span class="mono">' + fmt.short(l.address) + '</span> · ' + E(l.email || 'admin') + ' · ' + dt(l.created_at) + '</small></div>' + chip(l.status) + '<a class="btn ghost sm" href="/token?chain=' + E(l.chain) + '&address=' + E(l.address) + '">Open</a>' + badgeBtn(l.id, l.green) + '<button class="btn sm" data-e="' + l.id + '">Edit</button><button class="btn ghost sm" data-c="' + l.id + '">Share image</button><button class="btn ghost sm" data-t="' + l.id + '">Copy post text</button><button class="btn ghost sm" data-l="' + l.id + '" data-s="' + (l.status === 'live' ? 'hidden' : 'live') + '">' + (l.status === 'live' ? 'Hide' : 'Show') + '</button><button class="btn ghost sm" data-d="' + l.id + '">Delete</button></div>'; }).join('') || '<p class="muted">No community listings yet.</p>') + '</div>';
      $('#llFile').addEventListener('change', function () {
        var f = this.files && this.files[0]; if (!f) return; $('#llNote').textContent = 'Uploading…';
        uploadLogo(f).then(function (u) { $('#ll').value = u; $('#llPrev').src = u; $('#llPrev').hidden = false; $('#llNote').textContent = 'Logo uploaded.'; }).catch(function (e) { $('#llNote').textContent = e.message; });
      });
      function setBan(u) { $('#lb').value = u; $('#lbPrev').innerHTML = u ? '<img alt="Banner" src="' + E(u) + '" />' : '1500 by 500 works best'; $('#lbClear').hidden = !u; }
      $('#lbFile').addEventListener('change', function () { var f = this.files && this.files[0]; this.value = ''; if (!f) return; $('#lbNote').textContent = 'Uploading…'; bannerFile(f).then(function (u) { setBan(u); $('#lbNote').textContent = 'Banner uploaded.'; }).catch(function (e) { $('#lbNote').textContent = e.message; }); });
      $('#lbClear').addEventListener('click', function () { setBan(''); $('#lbNote').textContent = 'Banner removed.'; });
      if (!$('[data-badge="listings"]').hidden) D.api('admin/listings/seen', { body: {} }).then(function () { setBadge('listings', 0); document.title = TITLE; }).catch(function () {});
      $('#lAdd').addEventListener('click', function () {
        var err = $('#lErr'); err.hidden = true;
        D.api('admin/listings', { body: { chain: $('#lc').value, address: $('#la').value.trim(), name: $('#ln').value, symbol: $('#ls').value, logoUrl: $('#ll').value, website: $('#lw').value, telegram: $('#ltg').value, twitter: $('#ltw').value, description: $('#ld').value, bannerUrl: $('#lb').value } }).then(function () { toast('Listed'); view(); }).catch(function (x) { err.textContent = x.message; err.hidden = false; });
      });
    }).catch(loadErr);
    v.onclick = function (e) {
      var b = e.target.closest('[data-l]'), d = e.target.closest('[data-d]'), cd = e.target.closest('[data-c]'), tx2 = e.target.closest('[data-t]');
      var ed = e.target.closest('[data-e]'), gb = e.target.closest('[data-g]');
      var pick = function (id) { return (window.__listings || []).filter(function (x) { return String(x.id) === String(id); })[0]; };
      if (gb) { var gl = pick(gb.dataset.g); gb.disabled = true; return D.api('admin/badge', { body: { chain: gl.chain, address: gl.address, green: !gl.green } }).then(function () { toast(gl.symbol + (gl.green ? ' now has the gold badge' : ' now has the green badge')); view(); }).catch(function (x) { fail(x); gb.disabled = false; }); }
      if (ed) { var el = pick(ed.dataset.e); return el && editToken(v, el.chain, el.address); }
      if (cd || tx2) {
        var btn = cd || tx2, l = pick(btn.dataset.c || btn.dataset.t); if (!l) return; btn.disabled = true;
        Promise.all([cards(), listingToken(l)]).then(function (r) { var t = r[1]; t.chain = t.chain || l.chain; t.address = t.address || l.address; return cd ? r[0].dialog('listing', t) : D.copy(r[0].caption(t)); }).catch(fail).then(function () { btn.disabled = false; });
        return;
      }
      if (b) D.api('admin/listings/' + b.dataset.l + '/status', { body: { status: b.dataset.s } }).then(view).catch(fail);
      if (d && window.confirm('Delete this listing permanently?')) D.api('admin/listings/' + d.dataset.d + '/delete', { body: {} }).then(view).catch(fail);
    };
  }

  // ---------- edit a token's details, and check updates sent by project owners ----------
  function uploadData(data) { return D.api('admin/upload-logo', { body: { image: data } }).then(function (r) { return r.url; }); }
  function editToken(v, chain, address) {
    v.innerHTML = '<div class="card pad"><span class="spin"></span></div>'; v.onclick = null;
    D.api('admin/profile?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(address)).then(function (r) {
      v.innerHTML = '<div class="card pad"><h2 class="card-title">Edit ' + E(r.symbol || fmt.short(address)) + '</h2><p class="muted small" style="margin-top:0">' + E((CH[chain] || chain)) + ' · <span class="mono" style="word-break:break-all">' + E(address) + '</span></p>' +
        (r.canRename ? '<div class="form-grid" style="margin-bottom:16px"><label class="field"><span>Name</span><input class="input" id="teName" maxlength="40" value="' + E(r.name) + '" /></label><label class="field"><span>Symbol</span><input class="input" id="teSym" maxlength="20" value="' + E(r.symbol) + '" /></label></div>' : '') +
        '<div id="teForm">' + window.ProfileForm.html(r.profile, r) + '</div><p class="form-err" id="teErr" hidden style="margin-top:12px"></p><div class="row" style="gap:10px;margin-top:16px"><button class="btn" id="teSave" type="button">Save changes</button><button class="btn ghost" id="teBack" type="button">Back</button></div></div>';
      window.scrollTo(0, 0); window.ProfileForm.bind($('#teForm'), uploadData, '/api/icon/token/' + chain + '/' + encodeURIComponent(address));
      $('#teBack').addEventListener('click', view);
      $('#teSave').addEventListener('click', function () {
        var b = this, err = $('#teErr'), d = window.ProfileForm.read($('#teForm')); err.hidden = true; b.disabled = true; d.chain = chain; d.address = address;
        if (r.canRename) { d.name = $('#teName').value; d.symbol = $('#teSym').value; }
        D.api('admin/profile', { body: d }).then(function () { toast('Saved. The token page updates within a minute.'); view(); }).catch(function (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; });
      });
    }).catch(loadErr);
  }
  var CLAIM = { 'new': 'paid, nothing sent yet', pending: 'waiting for you', live: 'live', rejected: 'sent back', revoked: 'access removed' };
  function vClaims(v) {
    v.innerHTML = '<div class="card pad"><h2 class="card-title">Edit any token</h2><p class="muted small" style="margin-top:0">Search by name, symbol or contract address.</p><form class="row" id="fTe" style="gap:10px"><input class="input" id="teq" style="flex:1" placeholder="Token name, symbol or contract address" /><button class="btn" type="submit">Search</button></form><div id="teRes" style="margin-top:12px"></div></div><div id="clList" style="margin-top:14px"><span class="spin"></span></div>';
    var found = [], list = [];
    $('#fTe').addEventListener('submit', function (e) {
      e.preventDefault(); var q = $('#teq').value.trim(); if (q.length < 2) return; $('#teRes').innerHTML = '<span class="spin"></span>';
      D.api('search?q=' + encodeURIComponent(q)).then(function (r) { found = r.results.slice(0, 8); $('#teRes').innerHTML = found.map(function (t, i) { return '<div class="order-row"><div class="grow"><b>' + E(t.name) + ' (' + E(t.symbol) + ')</b><small>' + E(CH[t.chain] || t.chain) + ' · <span class="mono">' + fmt.short(t.address) + '</span></small></div><button class="btn sm" type="button" data-te="' + i + '">Edit</button></div>'; }).join('') || '<p class="muted small">No token found.</p>'; }).catch(function (x) { $('#teRes').innerHTML = '<p class="form-err">' + E(x.message) + '</p>'; });
    });
    D.api('admin/claims').then(function (r) {
      list = r.claims; setBadge('claims', list.filter(function (c) { return c.status === 'pending'; }).length);
      var L = [['website', 'Website'], ['twitter', 'X'], ['telegram', 'Telegram'], ['discord', 'Discord'], ['description', 'Description']];
      $('#clList').innerHTML = '<div class="card pad"><h2 class="card-title">Updates from project owners</h2><p class="muted small" style="margin:0">Each owner paid the update fee. Updates paid from the wallet that created the token go live by themselves. Open every link before you approve the others. The update fee changes the token page only, so choose "Approve and list" if the token should also show on the Listed tab.</p></div>' + (list.map(function (c) {
        var p = c.profile, was = c.current;
        return '<div class="card pad" style="margin-top:12px"><div class="row between" style="gap:10px;flex-wrap:wrap"><div><b>' + E(c.name) + ' (' + E(c.symbol) + ')</b> <small class="muted">' + E(CH[c.chain] || c.chain) + ' · <span class="mono">' + fmt.short(c.address) + '</span> · ' + E(c.email || '') + '</small></div><span class="chip-s c-' + (c.status === 'live' ? 'good' : c.status === 'pending' || c.status === 'new' ? 'warn' : 'bad') + '">' + CLAIM[c.status] + '</span></div>' + (c.status === 'live' && !c.listed ? '<p class="small" style="margin:8px 0 0"><b>Page updated, but not on the Listed tab.</b></p>' : '') +
          (c.verified ? '<p class="small" style="margin:8px 0 0">Paid from the wallet that created or owns the contract.</p>' : c.status === 'pending' ? '<p class="small" style="margin:8px 0 0"><b>Not proven to be the owner.</b> Paid from ' + (c.payer ? wal(c.payer) : 'an unconfirmed wallet') + '.</p>' : '') +
          (c.status === 'pending' ? '<div class="cl-pics">' + (p.bannerUrl ? '<img alt="Banner" src="' + E(p.bannerUrl) + '" />' : '') + (p.logoUrl ? '<img class="lg" alt="Logo" src="' + E(p.logoUrl) + '" />' : '') + '</div><dl class="kv tp-kv" style="margin:10px 0 0">' + L.map(function (f) {
            var a = p[f[0]], b = was[f[0]], url = f[0] !== 'description' && a; return a || b ? '<div><dt>' + f[1] + '</dt><dd style="word-break:break-word">' + (url ? '<a href="' + E(a) + '" target="_blank" rel="noopener noreferrer">' + E(a) + '</a>' : E(a || 'Removed')) + (b && b !== a ? '<small class="muted" style="display:block">Now: ' + E(b) + '</small>' : '') + '</dd></div>' : ''; }).join('') + '</dl>' : '') +
          '<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">' + (c.status === 'pending' ? (c.listed ? '<button class="btn sm" type="button" data-cl="approve" data-id="' + c.id + '">Approve</button>' : '<button class="btn sm" type="button" data-cl="both" data-id="' + c.id + '">Approve and list</button><button class="btn ghost sm" type="button" data-cl="approve" data-id="' + c.id + '">Approve update only</button>') + '<button class="btn ghost sm" type="button" data-cl="reject" data-id="' + c.id + '">Send back</button>' : '') + (c.status === 'live' && !c.listed ? '<button class="btn sm" type="button" data-cl="list" data-id="' + c.id + '">Put on Listed tab</button>' : '') + '<a class="btn ghost sm" target="_blank" rel="noopener" href="/token?chain=' + E(c.chain) + '&address=' + E(encodeURIComponent(c.address)) + '">Token page</a>' + (c.status === 'revoked' ? '' : '<button class="btn ghost sm" type="button" data-cl="revoke" data-id="' + c.id + '">Remove access</button>') + '</div></div>';
      }).join('') || '<div class="card pad" style="margin-top:12px"><p class="muted" style="margin:0">No project owner has sent an update yet.</p></div>');
    }).catch(loadErr);
    v.onclick = function (e) {
      var te = e.target.closest('[data-te]'), b = e.target.closest('[data-cl]');
      if (te) { var t = found[Number(te.dataset.te)]; return editToken(v, t.chain, t.address); }
      if (!b) return;
      var c = list.filter(function (x) { return x.id === b.dataset.id; })[0], act = b.dataset.cl, note = '';
      if (act === 'reject' && !(note = ask('What should the owner fix? They will see this message.'))) return;
      if (act === 'revoke' && !window.confirm('Stop this person from editing ' + c.symbol + '? What is live now stays until you edit it.')) return;
      b.disabled = true;
      var go = function (a) { return D.api('admin/claims/' + c.id + '/' + a, { body: { version: c.version, note: note } }); };
      (act === 'both' ? go('approve').then(function () { return go('list'); }) : go(act)).then(function () { toast(act === 'both' || act === 'list' ? c.symbol + ' is now on the Listed tab' : 'Done'); view(); }).catch(function (x) { fail(x); view(); });
    };
  }

  // ---------- prices and the payment wallet ----------
  var PRICES = [['Listings', [['listing', 'List a token'], ['profile', 'Token update (banner, logo, links)']]], ['Trending boost', [['tr_3h', '3 hours'], ['tr_6h', '6 hours'], ['tr_12h', '12 hours'], ['tr_24h', '24 hours']]], ['Pro plans', [['pro_1m', 'Pro, 1 month'], ['pro_3m', 'Pro Plus, 3 months'], ['pro_12m', 'Pro Elite, 12 months']]]];
  function vPricing(v) {
    D.api('admin/pricing').then(function (r) {
      v.innerHTML = '<div class="card pad"><h2 class="card-title">Prices</h2><p class="muted small" style="margin-top:0">In US dollars. New prices show on the site within a minute. Orders already open keep the price they started with.</p>' + PRICES.map(function (g) {
        return '<h3 class="pr-h">' + g[0] + '</h3><div class="pr-grid">' + g[1].map(function (p) { return '<label class="field"><span>' + p[1] + '</span><span class="pr-in"><i>$</i><input class="input" type="number" inputmode="decimal" min="' + r.min + '" max="100000" step="0.01" data-p="' + p[0] + '" value="' + r.prices[p[0]] + '" /></span></label>'; }).join('') + '</div>';
      }).join('') + '<p class="form-err" id="prErr" hidden></p><div class="row" style="gap:10px;margin-top:16px"><button class="btn" id="prSave" type="button">Save prices</button><button class="btn ghost" id="prReset" type="button">Fill in the original prices</button></div></div>' +
        '<div class="card pad" style="margin-top:14px"><h2 class="card-title">Payment wallet</h2><p class="muted small" style="margin-top:0">Every payment goes here (BNB, USDT and $EYES on BNB Chain).</p><p class="mono pr-now">' + E(r.wallet) + '</p>' +
        '<form id="wlForm" class="form-grid" autocomplete="off"><label class="field full"><span>New wallet address</span><input class="input mono" id="wl1" spellcheck="false" autocapitalize="off" placeholder="0x…" required /></label><label class="field full"><span>New wallet address again</span><input class="input mono" id="wl2" spellcheck="false" autocapitalize="off" placeholder="0x…" required /></label><label class="field full"><span>Your admin password</span><input class="input" id="wlPw" type="password" autocomplete="current-password" required /></label></form>' +
        '<p class="small" style="margin:12px 0 0"><b>Use a wallet you control yourself, not an exchange deposit address.</b> Payments sent to a wrong address cannot be recovered. Orders already open still pay to the old wallet, so keep access to it.</p>' +
        '<p class="form-err" id="wlErr" hidden></p><button class="btn" id="wlSave" type="button" style="margin-top:14px">Change wallet</button></div>';
      $('#prReset').addEventListener('click', function () { D.$$('[data-p]', v).forEach(function (i) { i.value = r.defaults[i.dataset.p]; }); toast('Press Save prices to use them'); });
      $('#prSave').addEventListener('click', function () {
        var b = this, err = $('#prErr'), p = {}; err.hidden = true; D.$$('[data-p]', v).forEach(function (i) { p[i.dataset.p] = i.value; }); b.disabled = true;
        D.api('admin/pricing', { body: { prices: p } }).then(function () { toast('Prices saved'); view(); }).catch(function (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; });
      });
      function change() {
        var b = $('#wlSave'), err = $('#wlErr'), a = $('#wl1').value.trim(); err.hidden = true;
        if (!window.confirm('All new payments will go to:\n\n' + a + '\n\nIs every character correct?')) return;
        b.disabled = true;
        D.api('admin/wallet', { body: { wallet: a, wallet2: $('#wl2').value.trim(), password: $('#wlPw').value } }).then(function () { toast('Payment wallet changed'); view(); }).catch(function (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; });
      }
      $('#wlSave').addEventListener('click', change); $('#wlForm').addEventListener('submit', function (e) { e.preventDefault(); change(); });
    }).catch(loadErr);
  }

  // New listings pop up while the console is open, and count on the tab and in the page title until Listings is opened.
  var TITLE = document.title, seen = null, timer = null;
  function watch() {
    function poll() {
      if (!$('#adTabs')) return;
      D.api('admin/notices').then(function (n) {
        setBadge('flags', n.flags); setBadge('claims', n.claims); setBadge('listings', n.listings.length);
        document.title = (n.listings.length ? '(' + n.listings.length + ') ' : '') + TITLE;
        var fresh = seen ? n.listings.filter(function (l) { return !seen[l.id]; }) : []; seen = seen || {}; n.listings.forEach(function (l) { seen[l.id] = 1; });
        if (fresh.length) toast('New listing: ' + fresh.map(function (l) { return l.symbol; }).join(', '));
      }).catch(function (e) { if (e.status === 401) { clearInterval(timer); timer = null; } });
    }
    poll(); if (!timer) timer = setInterval(poll, 45000);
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
      watch();
    }).catch(loadErr);
  }
  $('#adLogout').addEventListener('click', function () { D.api('admin/logout', { body: {} }).then(function () { location.reload(); }); });
  $('#adTheme').addEventListener('click', function () { var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { document.cookie = 'dex_theme=' + t + '; Path=/; Max-Age=31536000; SameSite=Lax'; localStorage.setItem('dex-theme2', t); } catch (e) {} });
  start();
})();
