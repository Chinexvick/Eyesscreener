(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;
  var qs = new URLSearchParams(location.search), chain = qs.get('chain') || 'bsc', address = qs.get('address') || '';
  var body = $('#tkBody'), tf = '24H', ctype = 'candles', t = null, candles = null, vote = null, voteAt = 0;

  function icon(s) { return s === 'good' ? '#i-check' : s === 'warn' ? '#i-alert' : '#i-x'; }
  function setMeta(sel, attr, val) {
    var el = document.head.querySelector(sel);
    if (!el) { el = document.createElement(sel.indexOf('link') === 0 ? 'link' : 'meta'); var m = sel.match(/\[(\w+(?::\w+)?)="([^"]+)"\]/); if (m) el.setAttribute(m[1], m[2]); document.head.appendChild(el); }
    el.setAttribute(attr, val);
  }
  function seo(title, desc, noindex) {
    document.title = title;
    var url = location.origin + '/token?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(/^0x/.test(address || '') ? address.toLowerCase() : (address || ''));
    setMeta('meta[name="description"]', 'content', desc);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', desc);
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', desc);
    setMeta('meta[property="og:url"]', 'content', url);
    setMeta('link[rel="canonical"]', 'href', url);
    setMeta('meta[name="robots"]', 'content', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
  }
  function notFound(msg, status) {
    document.title = 'Token not found | Dex Eyes';
    seo('Token not found | Dex Eyes', 'This token could not be found.', true);
    body.innerHTML = '<div class="card not-found"><div class="empty-state"><div class="big"><svg><use href="#i-search"/></svg></div><h3>' + (status === 404 || !address ? 'Token not found' : 'Could not load this token') + '</h3><p>' + fmt.esc(msg) + '</p><a class="btn" href="/">Back to the screener</a></div></div>';
  }
  if (!D.isAddr(address) || !D.CHAINS[chain]) return notFound('That link does not point to a valid token. Search for it in the box above.');

  function render() {
    var m = t.market || {}, a = t.analysis, col = a.score == null ? 'warn' : a.score >= 75 ? 'good' : a.score >= 50 ? 'warn' : 'bad';
    var bad = a.flags.filter(function (f) { return f.status === 'bad'; }).length, warn = a.flags.filter(function (f) { return f.status === 'warn'; }).length;
    var logo = D.avatar({ symbol: t.symbol, name: t.name, logo: t.logo, logoAlts: t.logoAlts }, 'tk-ic-lg');
    var socials = (t.links.socials || []).map(function (s) { return '<a class="btn ghost sm" href="' + fmt.esc(s.url) + '" target="_blank" rel="noopener nofollow">' + fmt.esc(D.socialName(s.type)) + '</a>'; }).join('');
    var site = t.links.website ? '<a class="btn ghost sm" href="' + fmt.esc(t.links.website) + '" target="_blank" rel="noopener nofollow">Website</a>' : '';
    var seoDesc = t.name + ' (' + t.symbol + ') on ' + t.chainName + ': live price' + (m.priceUsd != null ? ' ' + fmt.price(m.priceUsd) : '') + ', safety score ' + (a.score == null ? 'n/a' : a.score + '/100') + ', buy and sell tax, max buy, max wallet, top holders and whale moves. Free token report by Dex Eyes.';
    seo(t.name + ' (' + t.symbol + ') price, risk and holders | Dex Eyes', seoDesc, false);
    $('#tkCrumb').textContent = t.name;
    var chg = m.change ? m.change.h24 : null;

    body.innerHTML = '<div class="grid" style="gap:14px">' +
      (t.banner ? '<div class="tk-hero-banner' + (/^\/api\/logo\/|-banner\.jpg$/.test(t.banner) ? ' wide' : '') + '"><img src="' + fmt.esc(t.banner) + '" alt="' + fmt.esc(t.name) + ' banner" /></div>' : '') +
      '<div class="card pad"><div class="tk-head">' + logo +
        '<div><h1>' + fmt.esc(t.name) + ' <small>' + fmt.esc(t.symbol) + (m.quote ? ' / ' + fmt.esc(m.quote) : '') + '</small></h1>' +
        '<div class="row" style="margin-top:8px;gap:8px"><span class="pill ' + (a.level === 'unknown' ? 'unknown' : a.level) + '">' + (a.level === 'unknown' ? 'Risk unknown' : ({ low: 'Low', medium: 'Medium', high: 'High' })[a.level] + ' risk') + '</span>' +
        '<span class="chip-s" style="--c:' + (D.CHAINS[chain].color) + '">' + fmt.esc(t.chainName) + '</span>' +
        (t.official ? '<span class="listed-badge"><svg><use href="#i-verified"/></svg>Official</span>' : t.listed ? '<span class="listed-badge"><svg><use href="#i-verified"/></svg>Listed</span>' : '') + '</div></div>' +
        '<div class="tk-price"><b>' + (m.priceUsd != null ? fmt.price(m.priceUsd) : 'No price yet') + '</b><span class="' + ((chg || 0) >= 0 ? 'up' : 'down') + '" style="font-weight:600">' + (chg == null ? '' : fmt.pct(chg) + ' (24h)') + '</span></div></div>' +
        '<div class="vote-bar" id="tkVote"></div>' +
        '<div class="tk-chart" id="tkChart"></div>' +
        '<div class="row between" style="margin-top:12px;gap:10px;flex-wrap:wrap"><div class="seg-inline" id="tkTf"><button data-tf="1H">1H</button><button data-tf="24H" class="active">24H</button><button data-tf="7D">7D</button><button data-tf="30D">30D</button></div>' +
        '<div class="seg-inline" id="tkType"><button data-ct="candles" class="active">Candles</button><button data-ct="line">Line</button></div></div>' +
        '<div class="ath-row" id="tkAth"></div></div>' +

      '<div class="grid g4">' +
        '<div class="card stat"><small>Liquidity</small><b>' + fmt.money(m.liquidityUsd) + '</b></div>' +
        '<div class="card stat"><small>24h volume</small><b>' + fmt.money(m.volume24h) + '</b></div>' +
        '<div class="card stat"><small>Market cap / FDV</small><b>' + fmt.money(m.marketCap) + '</b></div>' +
        '<div class="card stat"><small>Transactions (24h)</small><b>' + fmt.count(m.txns24h) + '</b><span class="delta muted">' + (m.buys24h != null ? m.buys24h + ' buys · ' + m.sells24h + ' sells' : '') + '</span></div></div>' +

      '<div class="split"><div class="card pad"><h2 class="card-title"><svg><use href="#i-shield"/></svg>Risk breakdown<span class="sp" style="color:var(--muted)">' + bad + ' critical · ' + warn + ' warnings</span></h2>' +
        (a.flags.length ? '<ul class="flags">' + a.flags.map(function (f) { return '<li class="c-' + f.status + '"><span class="dot"><svg><use href="' + icon(f.status) + '"/></svg></span><div><b>' + f.label + '</b><small>' + fmt.esc(f.detail) + '</small></div></li>'; }).join('') + '</ul>' : '<p class="muted">' + fmt.esc(a.summary) + '</p>') + '</div>' +
      '<div class="grid" style="gap:14px"><div class="card pad"><div class="report-head" style="gap:16px">' +
        (a.score != null ? '<div class="gauge sm c-' + col + '" style="--p:' + a.score + '"><div><b>' + a.score + '</b></div></div>' : '') +
        '<div class="info" style="min-width:0"><b style="font-size:15px">' + fmt.esc(a.verdict) + '</b><p style="font-size:13px;margin-top:6px">' + fmt.esc(a.summary) + '</p></div></div></div>' +
        '<div class="card pad"><h2 class="card-title"><svg><use href="#i-brain"/></svg>Dex Eyes signal</h2><div class="row" style="gap:14px">' + D.ring(t.signal) +
          '<p class="muted" style="margin:0;font-size:13px;line-height:1.5;flex:1;min-width:180px">' + (t.signal != null ? 'Safety, liquidity depth, trading activity and 24h momentum combine to <b style="color:var(--text)">' + t.signal + '/100</b>.' : 'A signal needs a live trading pair.') + '</p></div></div>' +
        '<div class="card pad"><dl class="kv"><div><dt>Contract</dt><dd class="mono" style="font-size:12px">' + fmt.short(address) + '</dd></div><div><dt>Holders</dt><dd>' + (t.holders && t.holders.count ? t.holders.count.toLocaleString('en-US') : '—') + '</dd></div>' +
        (a.facts && a.facts.ageDays != null ? '<div><dt>Pair age</dt><dd>' + (a.facts.ageDays > 60 ? Math.round(a.facts.ageDays / 30) + ' months' : a.facts.ageDays + ' days') + '</dd></div>' : '') +
        (a.facts && a.facts.top10Pct != null ? '<div><dt>Top 10 holders</dt><dd>' + a.facts.top10Pct + '%</dd></div>' : '') + '</dl>' +
        '<div class="row" style="margin-top:16px"><button class="btn sm" id="tkWatch"></button><button class="btn ghost sm" id="tkCopy">Copy address</button><button class="btn ghost sm" id="tkPnl">Share price card</button>' + (t.listed || t.official ? '<button class="btn ghost sm" id="tkList">Share listing card</button>' : '') +
        '<a class="btn ghost sm" href="/signal-alerts?chain=' + chain + '&address=' + address + '">Create alert</a>' +
        '<a class="btn ghost sm" href="/investigator?q=' + address + '">Full report</a></div>' +
        '<div class="links-row" style="margin-top:12px"><a class="btn ghost sm" href="' + fmt.esc(t.links.explorer) + '" target="_blank" rel="noopener">Explorer <svg><use href="#i-external"/></svg></a>' +
        (t.links.swap ? '<a class="btn ghost sm" href="' + fmt.esc(t.links.swap) + '" target="_blank" rel="noopener">Trade <svg><use href="#i-external"/></svg></a>' : '') +
        (t.links.dexscreener ? '<a class="btn ghost sm" href="' + fmt.esc(t.links.dexscreener) + '" target="_blank" rel="noopener">DexScreener <svg><use href="#i-external"/></svg></a>' : '') + site + socials + '</div></div></div></div>' +
      D.insight.all(t) +
      (t.tagline ? '<div class="card pad" id="tkAbout"><h2 class="card-title"><svg><use href="#i-info"/></svg>About ' + fmt.esc(t.name) + '</h2><p class="muted" style="margin:0;font-size:14px;line-height:1.65;overflow-wrap:anywhere;white-space:pre-line">' + fmt.esc(t.tagline) + '</p></div>' : '') +
      (t.listed ? '' : '<div class="card pad row between" style="gap:14px"><div><b>Is this your token?</b><p class="muted small" style="margin:4px 0 0">Get the Dex Eyes listing badge and a spot in the Listed tab for ' + D.price('listing') + '.</p></div><a class="btn sm" href="/list-token?chain=' + chain + '&address=' + address + '">List this token</a></div>') +
      (t.flagship ? '' : '<div class="card pad row between" style="gap:14px"><div><b>Is this your project?</b><p class="muted small" style="margin:4px 0 0">Add your banner, logo, links and description to this page for a one-time ' + D.price('profile') + '.</p></div><a class="btn sm" href="/claim?chain=' + chain + '&address=' + encodeURIComponent(address) + '">Update this token</a></div>') +
      '<p class="disclaimer">Market data from public DEX feeds, security checks from GoPlus. Automated, not financial advice.</p></div>';

    var wl = $('#tkWatch');
    function paintW() { wl.textContent = D.watch.has(chain, address) ? 'In watchlist' : 'Add to watchlist'; }
    wl.addEventListener('click', function () { var on = D.watch.toggle(chain, address, t.symbol); if (on === 'blocked') return; paintW(); D.toast(on ? t.name + ' added to Watchlist' : t.name + ' removed from Watchlist'); });
    paintW();
    $('#tkCopy').addEventListener('click', function () { D.copy(address); });
    function card(id, kind) {
      var b = $(id); if (!b) return;
      b.addEventListener('click', function () {
        b.disabled = true; var old = b.textContent; b.textContent = 'Preparing…';
        var done = function () { b.disabled = false; b.textContent = old; };
        var run = function (cs) { return D.cards.dialog(kind, Object.assign({}, t, { chain: chain, address: address }), cs); };
        (kind === 'pnl' && !candles && t.market && t.market.pairAddress ? D.api('chart?chain=' + chain + '&pool=' + t.market.pairAddress + '&tf=24H').then(function (c) { return run(c.candles); }, function () { return run(null); }) : run(candles)).then(done, function () { done(); D.toast('Could not create the image'); });
      });
    }
    card('#tkPnl', 'pnl'); card('#tkList', 'listing');
    $('#tkTf').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; D.$$('#tkTf button').forEach(function (x) { x.classList.toggle('active', x === b); }); tf = b.dataset.tf; loadChart(); });
    D.$$('#tkTf button').forEach(function (x) { x.classList.toggle('active', x.dataset.tf === tf); });
    $('#tkType').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; ctype = b.dataset.ct; D.$$('#tkType button').forEach(function (x) { x.classList.toggle('active', x === b); }); drawChart(); });
    paintVote(); loadChart(); loadAth();
  }

  // ----- community vote: one per member, per token, every hour -----
  function setVote(v) { vote = v; voteAt = Date.now() + (v.waitMs || 0); paintVote(); }
  function loadVote() { return D.api('vote?chain=' + chain + '&address=' + encodeURIComponent(address)).then(setVote).catch(function () {}); }
  function left() { var s = Math.ceil((voteAt - Date.now()) / 1000); return s > 0 ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : ''; }
  function paintVote() {
    var el = $('#tkVote'); if (!el) return;
    var v = vote || {}, w = left(), n = function (x) { return x == null ? '—' : x.toLocaleString('en-US'); };
    el.innerHTML = '<button class="btn vote-go" id="voteGo" type="button"' + (w ? ' disabled' : '') + '>' + (w ? 'Vote again in ' + w : '<svg><use href="#i-vote"/></svg>Vote for ' + fmt.esc(String(t.symbol).slice(0, 12))) + '</button>' +
      '<div class="vote-n"><div><small>Votes (24h)</small><b>' + n(v.votes24h) + '</b></div><div><small>All votes</small><b>' + n(v.votesTotal) + '</b></div><div><small>Vote rank</small><b>' + (v.rank ? '<a href="/?tab=votes">#' + v.rank + '</a>' : '—') + '</b></div></div>' +
      '<div class="row"><button class="btn ghost sm" id="voteLink" type="button"><svg><use href="#i-link"/></svg>Copy link</button><button class="btn ghost sm" id="voteShare" type="button"><svg><use href="#i-share"/></svg>Share</button></div>';
    $('#voteGo').addEventListener('click', castVote);
    $('#voteLink').addEventListener('click', function () { D.copy(D.cards.link(chain, address)); });
    $('#voteShare').addEventListener('click', function () { $('#tkPnl').click(); });
  }
  function castVote() {
    D.requireLogin(function () {
      var b = $('#voteGo'); b.disabled = true;
      D.api('vote', { body: { chain: chain, address: address } }).then(function (v) { setVote(v); D.toast('Vote counted. Share the link so others can vote too.'); })
        .catch(function (e) { if (e.status === 401) return D.authModal('login', castVote); D.toast(e.message); return loadVote().then(paintVote); });
    });
  }
  setInterval(function () { var b = $('#voteGo'); if (!b || !voteAt) return; var w = left(); if (w) b.textContent = 'Vote again in ' + w; else { voteAt = 0; paintVote(); } }, 1000);
  D.on('user', loadVote);

  function loadChart() {
    var el = $('#tkChart');
    if (!t.market || !t.market.pairAddress) { el.innerHTML = '<div class="state-box" style="padding:70px 12px">No trading pair found for this token yet</div>'; return; }
    el.innerHTML = '<div class="state-box" style="padding:80px 0"><span class="spin"></span></div>';
    D.api('chart?chain=' + chain + '&pool=' + t.market.pairAddress + '&tf=' + tf).then(function (c) {
      candles = c.candles; drawChart();
    }).catch(function () { el.innerHTML = '<div class="state-box" style="padding:70px 12px">Chart data is unavailable right now. Try again in a minute.</div>'; });
  }

  function drawChart() {
    var el = $('#tkChart'); if (!el || !candles) return;
    var h = window.innerWidth < 760 ? 280 : 360; el.style.height = h + 'px';
    // The backup price source has single prices, not open/high/low/close. Those draw as a line, not as empty candles.
    var real = candles.filter(function (k) { return k.h > k.l; }).length >= Math.max(4, candles.length * 0.2);
    var sw = $('#tkType'); if (sw) sw.hidden = !real;
    if (ctype === 'candles' && real) D.candleChart(el, candles, { height: h });
    else D.lineChart(el, candles.map(function (k) { return { t: k.t, c: k.c }; }), { height: h });
  }
  function ago(ts) { var d = Math.max(1, Math.round((Date.now() - ts) / 86400000)); return d < 60 ? d + ' day' + (d === 1 ? '' : 's') + ' ago' : d < 700 ? Math.round(d / 30) + ' months ago' : (d / 365).toFixed(1) + ' years ago'; }
  function loadAth() {
    var el = $('#tkAth'), px = t && t.market && t.market.priceUsd;
    if (!el || !t.market || !t.market.pairAddress) return;
    D.api('ath?chain=' + chain + '&pool=' + t.market.pairAddress).then(function (r) {
      var a = r.ath; if (!a) { el.innerHTML = ''; return; }
      var hi = Math.max(a.ath.price, px || 0), lo = px ? Math.min(a.atl.price, px) : a.atl.price;
      var fromHi = px ? (px / hi - 1) * 100 : null, fromLo = px ? (px / lo - 1) * 100 : null;
      el.innerHTML = '<div class="ath-box"><small>All-time high</small><b>' + fmt.price(hi) + '</b><span>' + (hi === a.ath.price ? ago(a.ath.t) : 'right now') + (fromHi != null ? ' · now ' + fmt.pct(fromHi) : '') + '</span></div>' +
        '<div class="ath-box"><small>All-time low</small><b>' + fmt.price(lo) + '</b><span>' + (lo === a.atl.price ? ago(a.atl.t) : 'right now') + (fromLo != null ? ' · now ' + fmt.pct(fromLo) : '') + '</span></div>' +
        '<p class="note ath-note">Based on ' + a.days + ' day' + (a.days === 1 ? '' : 's') + ' of trading data for this pool, since ' + new Date(a.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + '.</p>';
    }).catch(function () {});
  }

  function load() {
    D.api('token?chain=' + chain + '&address=' + address).then(function (r) { t = r; render(); loadVote(); })
      .catch(function (e) { notFound(e.message, e.status); });
  }
  window.addEventListener('resize', drawChart);
  load();
  D.every(function () { if (t) D.api('token?chain=' + chain + '&address=' + address).then(function (r) { t = r; render(); }).catch(function () {}); }, 60000);
})();
