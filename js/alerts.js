(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt, A = D.alerts;
  var picked = null, results = [], cfg = null;
  var LABEL = {
    priceAbove: function (v) { return 'price goes above ' + fmt.price(v); }, priceBelow: function (v) { return 'price falls below ' + fmt.price(v); },
    mcapAbove: function (v) { return 'market cap goes above ' + fmt.money(v); }, mcapBelow: function (v) { return 'market cap falls below ' + fmt.money(v); },
    changeAbove: function (v) { return '24h change above ' + v + '%'; }, signalAbove: function (v) { return 'signal above ' + v; },
    liqBelow: function (v) { return 'liquidity falls below ' + fmt.money(v); }, riskHigh: function () { return 'risk becomes High'; }
  };

  function renderRules() {
    var rules = A.rules();
    $('#aCount').textContent = rules.length ? rules.length + ' saved' : '';
    $('#aRules').innerHTML = rules.length ? rules.map(function (r) {
      var res = results.filter(function (x) { return x.rule.id === r.id; })[0], q = res && res.quote;
      return '<div class="rule" data-id="' + r.id + '">' + D.avatar({ symbol: r.symbol, logo: q && q.logo, logoAlts: q && q.logoAlts }, 'tok-ic') +
        '<div class="txt"><b>' + fmt.esc(r.symbol) + '</b>' + D.chainTag(r.chain) + ' ' + LABEL[r.cond](r.value) +
        '<small>' + (res && res.hit ? '<span class="t-good">● Triggered now</span> · ' : '') + (q && !q.noPair ? 'Now ' + fmt.price(q.priceUsd) + ' · ' + fmt.pct(q.change24h) : r.on ? 'Checking…' : 'Paused') + '</small></div>' +
        '<button class="switch" role="switch" aria-checked="' + r.on + '" data-act="toggle" aria-label="Enable alert"></button>' +
        '<button class="act" data-act="del" aria-label="Delete alert"><svg><use href="#i-trash"/></svg></button></div>';
    }).join('') : '<div class="empty-state"><div class="big"><svg><use href="#i-bell"/></svg></div><h3>No alerts yet</h3><p>Create your first alert above and we will flag it when the condition is met.</p></div>';
    $('#aLimit').textContent = cfg ? (D.limit('alerts') == null ? (D.user().tier || 'Pro') + ': unlimited alerts.' : (D.isPro() ? D.user().tier + ': up to ' + D.limit('alerts') + ' alerts.' : 'Free plan: up to ' + cfg.freeLimits.alerts + ' alerts. Go Pro for more.')) : '';
  }

  function check() {
    return A.evaluate().then(function (res) {
      results = res;
      var feed = D.store.get('dex-feed', []), changed = false;
      res.forEach(function (x) {
        var id = x.rule.id;
        if (x.hit && !x.rule.fired) { x.rule.fired = Date.now(); feed.unshift({ t: Date.now(), c: 'good', i: '#i-bell', title: x.rule.symbol + ': ' + LABEL[x.rule.cond](x.rule.value), d: 'Your alert was triggered. Now ' + fmt.price(x.quote.priceUsd) + ' (' + fmt.pct(x.quote.change24h) + ' 24h).' }); changed = true; D.toast('Alert: ' + x.rule.symbol + ' ' + LABEL[x.rule.cond](x.rule.value)); }
        else if (!x.hit && x.rule.fired) { x.rule.fired = 0; changed = true; }
      });
      if (changed) { var all = A.rules(); res.forEach(function (x) { var m = all.filter(function (r) { return r.id === x.rule.id; })[0]; if (m) m.fired = x.rule.fired; }); A.save(all); D.store.set('dex-feed', feed.slice(0, 30)); }
      renderRules(); renderFeed();
      var b = $('#alertBadge'); var n = res.filter(function (x) { return x.hit; }).length; if (b) { b.textContent = n; b.hidden = !n; }
    }).catch(function () { renderRules(); });
  }

  var market = [];
  function ago(t) { var m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; }
  function renderFeed() {
    var own = D.store.get('dex-feed', []).map(function (x) { return { c: x.c, i: x.i, t: x.title, d: x.d, when: ago(x.t) }; });
    $('#aFeed').innerHTML = own.concat(market).map(function (x) {
      return '<li class="c-' + x.c + '"><span class="ic"><svg><use href="' + x.i + '"/></svg></span><div><b>' + fmt.esc(x.t) + '</b><p>' + fmt.esc(x.d) + '</p></div><time>' + fmt.esc(x.when) + '</time></li>';
    }).join('') || '<li class="muted" style="padding:10px 0">Loading signals…</li>';
  }
  function loadMarketFeed() {
    var c = D.chain();
    Promise.all([D.api('tokens?chain=' + c + '&tab=gainers'), D.api('tokens?chain=' + c + '&tab=trending'), D.api('tokens?chain=' + c + '&tab=new')]).then(function (r) {
      var up = r[0].rows[0], trend = r[1].rows, fresh = r[2].rows[0], items = [];
      var best = trend.slice().sort(function (a, b) { return (b.signal || 0) - (a.signal || 0); })[0], risky = trend.filter(function (t) { return t.risk && t.risk.level === 'high'; })[0];
      if (up) items.push({ c: 'good', i: '#i-trend-up', t: up.symbol + ' is up ' + fmt.pct(up.change24h).replace('+', '') + ' in 24h', d: 'Top gainer with ' + fmt.money(up.volume24h) + ' of volume and ' + fmt.money(up.liquidityUsd) + ' liquidity.', when: 'live' });
      if (best) items.push({ c: 'good', i: '#i-brain', t: 'Signal ' + best.signal + ' on ' + best.symbol, d: 'Highest Dex Eyes signal among trending tokens on ' + D.CHAINS[c].name + '.', when: 'live' });
      if (risky) items.push({ c: 'bad', i: '#i-alert', t: 'Risk warning: ' + risky.symbol, d: 'Trending, but the contract checks flag it as high risk: ' + ((risky.tags || []).map(function (t) { return t.tag; }).join(', ') || 'see report') + '.', when: 'live' });
      if (fresh) items.push({ c: 'warn', i: '#i-sparkles', t: fresh.symbol + ' new pair', d: 'Listed ' + fmt.age(fresh.createdAt) + ' ago with ' + fmt.money(fresh.liquidityUsd) + ' liquidity. Early pools are thin and risky.', when: fmt.age(fresh.createdAt) });
      market = items; renderFeed();
    }).catch(function () { market = []; renderFeed(); });
  }

  // token picker
  function resolveToken(q) {
    if (picked && picked.q === q) return Promise.resolve(picked);
    return D.api('search?q=' + encodeURIComponent(q)).then(function (r) { var t = r.results[0]; return t ? { q: q, chain: t.chain, address: t.address, symbol: t.symbol, name: t.name } : null; });
  }
  $('#aForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('#aToken').value.trim(), cond = $('#aCond').value, val = parseFloat($('#aVal').value);
    if (cond !== 'riskHigh' && !isFinite(val)) return D.toast('Enter a value for this alert');
    var rules = A.rules();
    if (cfg && D.limit('alerts') != null && rules.length >= D.limit('alerts')) return D.needPro('More than ' + D.limit('alerts') + ' alerts');
    resolveToken(q).then(function (t) {
      if (!t) return D.toast('We could not find “' + q + '”');
      rules.unshift({ id: Date.now(), chain: t.chain, address: t.address, symbol: t.symbol, cond: cond, value: cond === 'riskHigh' ? 0 : val, on: true });
      A.save(rules); $('#aToken').value = ''; $('#aVal').value = ''; $('#aPicked').textContent = ''; picked = null; D.toast('Alert added for ' + t.symbol); renderRules(); check();
    }).catch(function (x) { D.toast(x.message); });
  });
  $('#aCond').addEventListener('change', function () { $('#aVal').disabled = this.value === 'riskHigh'; });
  $('#aRules').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var id = +b.closest('.rule').dataset.id, rules = A.rules(), i = rules.findIndex(function (r) { return r.id === id; });
    if (i < 0) return;
    if (b.dataset.act === 'toggle') rules[i].on = !rules[i].on; else { rules.splice(i, 1); D.toast('Alert deleted'); }
    A.save(rules); renderRules(); check();
  });

  // prefill from ?chain=&address=
  var qs = new URLSearchParams(location.search);
  if (D.isAddr(qs.get('address') || '')) {
    $('#aToken').value = qs.get('address');
    D.api('token?chain=' + (qs.get('chain') || 'bsc') + '&address=' + qs.get('address')).then(function (t) { picked = { q: t.address, chain: t.chain, address: t.address, symbol: t.symbol, name: t.name }; $('#aToken').value = t.address; $('#aPicked').textContent = t.name + ' (' + t.symbol + ') on ' + t.chainName; }).catch(function () {});
  }
  D.config().then(function (c) { cfg = c; renderRules(); });
  D.on('user', renderRules); D.on('chain', loadMarketFeed);
  renderRules(); renderFeed(); loadMarketFeed(); check();
  D.every(check, 45000); D.every(loadMarketFeed, 120000);
})();
