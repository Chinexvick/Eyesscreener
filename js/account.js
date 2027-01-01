(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt, body = $('#acBody');
  var STATUS = { awaiting_payment: ['Awaiting payment', 'warn'], verifying: ['Verifying', 'warn'], paid: ['Paid', 'good'], failed: ['Failed', 'bad'], expired: ['Expired', 'bad'] };

  function orderLabel(o) { if (o.kind === 'profile') return 'Token update: ' + fmt.esc((o.meta && (o.meta.symbol || o.meta.name)) || ''); if (o.kind === 'trending') return 'Trending boost: ' + fmt.esc((o.meta && (o.meta.symbol || o.meta.name)) || '') + ' · ' + ({ tr_3h: '3 hours', tr_6h: '6 hours', tr_12h: '12 hours', tr_24h: '24 hours' }[o.plan] || ''); return o.kind === 'pro' ? 'Dex Eyes Pro' + (o.plan === 'pro_1m' ? ' · 1 month' : o.plan === 'pro_3m' ? ' · 3 months' : ' · 12 months') : 'Token listing: ' + fmt.esc((o.meta && (o.meta.symbol || o.meta.name)) || ''); }

  function render(u, orders) {
    var open = orders.filter(function (o) { return o.status === 'awaiting_payment' || o.status === 'verifying' || o.status === 'failed'; });
    body.innerHTML = '<div class="grid g3 stats3">' +
      '<div class="card stat"><small>Plan</small><b>' + (u.isPro ? 'Pro' : 'Free') + '</b><span class="delta ' + (u.isPro ? 'up' : 'muted') + '">' + (u.isPro ? 'Active until ' + fmt.date(u.proUntil) : 'Upgrade from ' + D.price('pro')) + '</span></div>' +
      '<div class="card stat"><small>Account</small><b style="font-size:17px;overflow-wrap:anywhere">' + fmt.esc(u.name) + '</b><span class="delta muted">' + fmt.esc(u.email) + '</span></div>' +
      '<div class="card stat"><small>Member since</small><b style="font-size:17px">' + fmt.date(u.createdAt) + '</b><span class="delta muted">&nbsp;</span></div></div>' +
      (u.isPro ? '' : '<div class="card pad row between" style="gap:14px"><div><b>Go Pro</b><p class="muted small" style="margin:4px 0 0">Stocks, unlimited reports and alerts, from ' + D.price('pro') + '.</p></div><a class="btn sm" href="/pro">See plans</a></div>') +
      '<div class="card pad"><h2 class="card-title"><svg><use href="#i-wallet2"/></svg>Payments</h2>' +
      (orders.length ? orders.map(function (o) {
        var s = STATUS[o.status] || [o.status, 'warn'];
        return '<div class="order-row"><div class="grow"><b>' + orderLabel(o) + '</b><small>' + fmt.date(o.createdAt) + ' · ' + o.expectedAmount + ' ' + o.currency + ' ($' + o.usd.toFixed(2) + ')' + (o.txHash ? ' · <span class="mono">' + fmt.short(o.txHash) + '</span>' : '') + '</small></div>' +
          '<span class="chip-s c-' + s[1] + '">' + s[0] + '</span>' + (o.kind === 'profile' && o.status === 'paid' ? '<a class="btn sm" href="/claim?chain=' + encodeURIComponent(o.meta.chain) + '&address=' + encodeURIComponent(o.meta.address) + '">Edit token</a>' : '') + ((o.status === 'awaiting_payment' || o.status === 'verifying' || o.status === 'failed') && new Date(o.expiresAt) > new Date() ? '<button class="btn ghost sm" data-resume="' + o.id + '">Continue</button>' : '') + '</div>';
      }).join('') : '<p class="muted" style="margin:0">No payments yet.</p>') + '</div>' +
      '<div class="card pad"><h2 class="card-title"><svg><use href="#i-settings"/></svg>Change password</h2><form id="pwForm" class="form-grid" autocomplete="off">' +
      '<label class="field"><span>Current password</span><input class="input" type="password" name="cur" autocomplete="current-password" required /></label>' +
      '<label class="field"><span>New password</span><input class="input" type="password" name="next" autocomplete="new-password" placeholder="8+ characters with a number" required /></label>' +
      '<p class="form-err full" id="pwErr" hidden></p><div class="full"><button class="btn sm" type="submit">Update password</button></div></form></div>';
    $('#pwForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target, err = $('#pwErr'); err.hidden = true;
      D.api('auth/password', { body: { current: f.cur.value, next: f.next.value } }).then(function () { f.reset(); D.toast('Password updated'); }).catch(function (x) { err.textContent = x.message; err.hidden = false; });
    });
    D.$$('[data-resume]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        D.api('orders/' + b.dataset.resume).then(function (r) {
          var w = D.modal('<h2 style="margin:0 0 12px;font-size:18px">Complete your payment</h2><div id="resMount"></div>', { wide: true });
          window.DexPay.mount($('#resMount', w), r.order, { onPaid: function () { setTimeout(load, 800); } });
        }).catch(function (x) { D.toast(x.message); });
      });
    });
  }

  function load() {
    D.ready().then(function (u) {
      if (!u) { body.innerHTML = '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-user"/></svg></div><h3>Sign in to see your account</h3><p>Create a free account to manage Pro and token listings.</p><button class="btn" id="acSign">Sign in or create account</button></div></div>'; $('#acSign').addEventListener('click', function () { D.authModal('login', load); }); return; }
      D.api('orders').then(function (r) { render(u, r.orders); }).catch(function (e) { body.innerHTML = '<div class="card pad">' + D.errorBox(e, false) + '</div>'; });
    });
  }
  load();
})();
