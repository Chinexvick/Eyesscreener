(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt, body = $('#adBody');
  function load() {
    D.api('admin/overview').then(function (r) {
      body.innerHTML = '<div class="grid g3 stats3"><div class="card stat"><small>Members</small><b>' + r.stats.users + '</b></div><div class="card stat"><small>Pro members</small><b>' + r.stats.pro + '</b></div><div class="card stat"><small>Verified revenue</small><b>$' + r.stats.revenue.toFixed(2) + '</b></div></div>' +
        '<div class="card pad"><h2 class="card-title">Recent payments</h2>' + (r.orders.map(function (o) { return '<div class="order-row"><div class="grow"><b>' + fmt.esc(o.email) + '</b><small>' + (o.kind === 'pro' ? 'Pro ' + o.plan : 'Listing ' + fmt.esc((o.meta && o.meta.symbol) || '')) + ' · ' + o.expectedAmount + ' ' + o.currency + ' · ' + fmt.date(o.createdAt) + (o.txHash ? ' · <span class="mono">' + fmt.short(o.txHash) + '</span>' : '') + '</small>' + (o.status !== 'paid' && o.detail ? '<small>' + fmt.esc(o.detail) + '</small>' : '') + '</div><span class="chip-s c-' + (o.status === 'paid' ? 'good' : o.status === 'verifying' || o.status === 'awaiting_payment' ? 'warn' : 'bad') + '">' + o.status + '</span></div>'; }).join('') || '<p class="muted">None yet.</p>') + '</div>' +
        '<div class="card pad"><h2 class="card-title">Listings</h2>' + (r.listings.map(function (l) { return '<div class="order-row"><div class="grow"><b>' + fmt.esc(l.name) + ' (' + fmt.esc(l.symbol) + ')</b><small>' + fmt.esc(l.chain) + ' · <span class="mono">' + fmt.short(l.address) + '</span> · ' + fmt.esc(l.status) + '</small></div>' + (l.official ? '<span class="chip-s c-good">official</span>' : '<button class="btn ghost sm" data-l="' + l.id + '" data-s="' + (l.status === 'live' ? 'hidden' : 'live') + '">' + (l.status === 'live' ? 'Hide' : 'Show') + '</button>') + '</div>'; }).join('') || '<p class="muted">No community listings yet.</p>') + '</div>';
    }).catch(function (e) { body.innerHTML = '<div class="card pad"><div class="empty-state"><div class="big"><svg><use href="#i-shield"/></svg></div><h3>' + (e.status === 403 || e.status === 401 ? 'Admins only' : 'Could not load') + '</h3><p>' + fmt.esc(e.message) + '</p></div></div>'; });
  }
  body.addEventListener('click', function (e) { var b = e.target.closest('[data-l]'); if (!b) return; D.api('admin/listings/' + b.dataset.l + '/status', { body: { status: b.dataset.s } }).then(load).catch(function (x) { D.toast(x.message); }); });
  D.ready().then(function (u) { if (!u) D.authModal('login', load); else load(); });
})();
