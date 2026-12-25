(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var cfg, plan = null, currency = 'BNB', mount = null;
  function feats(p) {
    var t = p.tier, n = function (v, one) { return v == null ? 'Unlimited ' + one : v + ' ' + one; };
    var list = [n(t.reports, 'Investigator reports a day').replace('Unlimited Investigator reports a day', 'Unlimited Investigator reports'), n(t.alerts, 'signal alerts'), n(t.watchlist, 'watchlist tokens')];
    if (p.id === 'pro_1m') list.push('Everything Free includes', 'Pro badge on your account');
    if (p.id === 'pro_3m') list.push('Everything in Pro', 'Pro Plus badge', 'Save 17% against monthly');
    if (p.id === 'pro_12m') list.push('Everything in Pro Plus', 'Pro Elite badge', 'First access to new tools', 'Best value: 2 months free');
    return list;
  }

  function plans() {
    var base = cfg.plans[0].usd / cfg.plans[0].days;
    $('#planGrid').innerHTML = cfg.plans.map(function (p, i) {
      var save = i ? Math.round((1 - p.usd / (base * p.days)) * 100) : 0, months = Math.round(p.days / 30);
      return '<div class="card price-card' + (i === 1 ? ' best' : '') + '">' + (i === 1 ? '<span class="ribbon">MOST POPULAR</span>' : '') +
        '<h3>' + p.tier.name + ' <small class="muted" style="font-size:13px">· ' + (months >= 12 ? '12 months' : months + (months === 1 ? ' month' : ' months')) + '</small></h3><div class="amt">$' + p.usd + ' <small>one-time</small></div><div class="save">' + (save ? 'Save ' + save + '%' : '&nbsp;') + '</div>' +
        '<ul class="tick-list">' + feats(p).map(function (f) { return '<li><svg><use href="#i-check"/></svg>' + f + '</li>'; }).join('') + '</ul>' +
        '<button class="btn" data-plan="' + p.id + '">Get Pro</button></div>';
    }).join('');
    var j = function (k, suf) { return cfg.plans.map(function (p) { var v = p.tier[k]; return v == null ? 'Unlimited' : v + (suf || ''); }).join(' / '); };
    $('#cmpPi').textContent = j('reports', ' a day'); $('#cmpPa').textContent = j('alerts'); $('#cmpPw').textContent = j('watchlist');
    $('#cmpAi').textContent = cfg.freeLimits.investigatePerDay + ' / day'; $('#cmpAl').textContent = cfg.freeLimits.alerts; $('#cmpWl').textContent = cfg.freeLimits.watchlist + ' tokens';
  }

  function banner() {
    var u = D.user();
    var old = $('#proBanner'); if (old) old.remove();
    if (u && u.isPro) $('#proPlans').insertAdjacentHTML('afterbegin', '<div class="card pad" id="proBanner" style="border-color:var(--gold);margin-bottom:14px"><b>You are a Pro member</b><p class="muted small" style="margin:4px 0 0">Active until ' + fmt.date(u.proUntil) + '. Buying again adds time to the end of your current plan.</p></div>');
  }

  function choose(p) {
    D.requireLogin(function () {
      plan = p; $('#chosenPlan').textContent = 'Dex Eyes Pro · $' + p.usd; $('#proPlans').hidden = true; $('#proPay').hidden = false; $('#proChoose').hidden = false; $('#payMount').innerHTML = ''; $('#ordErr').hidden = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  $('#planGrid').addEventListener('click', function (e) { var b = e.target.closest('[data-plan]'); if (!b) return; choose(cfg.plans.filter(function (p) { return p.id === b.dataset.plan; })[0]); });
  $('#curOpts').addEventListener('click', function (e) { var b = e.target.closest('.opt'); if (!b) return; currency = b.dataset.c; D.$$('#curOpts .opt').forEach(function (x) { x.classList.toggle('sel', x === b); }); });
  $('#backPlans').addEventListener('click', function () { $('#proPay').hidden = true; $('#proPlans').hidden = false; if (mount) mount.stop(); });
  var saved = D.store.get('dex-payer', ''); if (saved) $('#payer').value = saved;

  $('#mkOrder').addEventListener('click', function () {
    var err = $('#ordErr'), btn = this; err.hidden = true;
    var payer = $('#payer').value.trim();
    btn.disabled = true; btn.textContent = 'Creating order…';
    D.api('orders', { body: { kind: 'pro', plan: plan.id, currency: currency, payer: payer } }).then(function (r) {
      D.store.set('dex-payer', payer); $('#proChoose').hidden = true;
      mount = window.DexPay.mount($('#payMount'), r.order, {
        onRestart: function () { $('#payMount').innerHTML = ''; $('#proChoose').hidden = false; },
        doneHtml: function () { return '<a class="btn" href="/stocks">Open Stock Analysis</a><a class="btn ghost" href="/forex">Open Forex</a><a class="btn ghost" href="/investigator">Try unlimited reports</a>'; }
      });
    }).catch(function (x) { if (x.status === 401) return D.authModal('login'); err.textContent = x.message; err.hidden = false; }).then(function () { btn.disabled = false; btn.textContent = 'Continue to payment'; });
  });

  D.config().then(function (c) { cfg = c; plans(); });
  D.on('user', banner);
})();
