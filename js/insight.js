// Shared panels for the token page and the Investigator: trading rules and whale / holder breakdown.
(function () {
  'use strict';
  var D = window.DEX, fmt = D.fmt, esc = fmt.esc;

  function compact(n) {
    if (n == null || isNaN(n)) return '—';
    var a = Math.abs(n);
    if (a >= 1e12) return (n / 1e12).toFixed(2).replace(/\.?0+$/, '') + 'T';
    if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(2).replace(/\.?0+$/, '') + 'K';
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  function pct(n, d) { return n == null ? '—' : (n < 0.1 && n > 0 ? n.toFixed(3) : n.toFixed(d == null ? 2 : d)).replace(/\.?0+$/, '') + '%'; }
  function taxCell(v) {
    if (v == null) return '<dd>Not readable</dd>';
    var p = v * 100, cls = p > 10 ? 'down' : p > 5 ? 'warn-t' : 'up';
    return '<dd class="' + cls + '">' + pct(p, 1) + '</dd>';
  }
  function limitCell(l, sym) {
    if (!l) return '<dd>No limit found</dd>';
    if (l.unlimited) return '<dd>No effective limit</dd>';
    return '<dd>' + compact(l.tokens) + ' ' + esc(sym) + '<small class="sub">' + pct(l.pctSupply) + ' of supply' + (l.usd != null ? ' · about ' + fmt.money(l.usd) : '') + '</small></dd>';
  }
  function chip(text, bad) { return '<span class="ins-chip ' + (bad ? 'bad' : 'ok') + '">' + esc(text) + '</span>'; }

  function rules(t) {
    var d = t.details; if (!d) return '';
    var tx = d.taxes, lim = d.limits, c = d.controls, sym = t.symbol;
    var round = (tx.buy != null && tx.sell != null) ? (1 - (1 - tx.buy) * (1 - tx.sell)) * 100 : null;
    var chips = [];
    chips.push(chip(c.openSource ? 'Verified source code' : 'Source not verified', !c.openSource));
    chips.push(chip(d.owner.renounced ? 'Ownership renounced' : 'Owner can change settings', !d.owner.renounced));
    chips.push(chip(c.mintable ? 'Can mint new tokens' : 'No mint function', c.mintable));
    chips.push(chip(c.pausable ? 'Owner can pause trading' : 'Trading cannot be paused', c.pausable));
    chips.push(chip(c.blacklist ? 'Wallets can be blacklisted' : 'No blacklist', c.blacklist));
    if (c.whitelist) chips.push(chip('Whitelist active', false));
    chips.push(chip(tx.changeable ? 'Tax can be changed' : 'Tax is fixed', tx.changeable));
    if (tx.perWallet) chips.push(chip('Per-wallet tax', true));
    chips.push(chip(lim.cooldown ? 'Trade cooldown' : 'No trade cooldown', lim.cooldown));
    if (lim.limitsChangeable) chips.push(chip('Limits can be changed', true));
    if (c.hiddenOwner) chips.push(chip('Hidden owner', true));
    if (c.proxy) chips.push(chip('Upgradeable proxy', true));
    if (c.selfDestruct) chips.push(chip('Can self-destruct', true));
    var noteHp = c.honeypot ? '<p class="ins-alert">Honeypot detected. Buying may work but selling is blocked. Do not buy.</p>' : (c.cannotBuy || c.cannotSellAll) ? '<p class="ins-alert">The contract restricts buying or selling everything. Check before you trade.</p>' : '';
    return '<div class="card pad"><h2 class="card-title"><svg><use href="#i-tag"/></svg>Trading rules</h2>' + noteHp +
      '<dl class="kv ins-kv">' +
        '<div><dt>Buy tax</dt>' + taxCell(tx.buy) + '</div>' +
        '<div><dt>Sell tax</dt>' + taxCell(tx.sell) + '</div>' +
        '<div><dt>Transfer tax</dt>' + taxCell(tx.transfer) + '</div>' +
        '<div><dt>Cost of buying then selling</dt><dd>' + (round == null ? 'Not readable' : pct(round, 1)) + '</dd></div>' +
        '<div><dt>Max buy per transaction</dt>' + limitCell(lim.maxBuy, sym) + '</div>' +
        '<div><dt>Max sell per transaction</dt>' + limitCell(lim.maxSell, sym) + '</div>' +
        '<div style="grid-column:1/-1"><dt>Max wallet (most one wallet can hold)</dt>' + limitCell(lim.maxWallet, sym) + '</div>' +
      '</dl>' +
      (lim.readFromContract ? '<p class="muted small" style="margin:10px 0 0">Limits are read directly from the token contract. Some contracts hide limits behind custom code, so double-check on the explorer before large buys.</p>' : '') +
      '<div class="ins-chips">' + chips.join('') + '</div></div>';
  }

  function addr(t, a) { return '<a class="mono" href="' + esc(D.CHAINS[t.chain].explorer) + (D.CHAINS[t.chain].explorerAddr || '/address/') + esc(a) + '" target="_blank" rel="noopener">' + esc(fmt.short(a)) + '</a>'; }

  function whales(t) {
    var d = t.details; if (!d) return '';
    var h = d.holders, rows = h.top || [];
    var body = rows.length ? '<table class="ins-table"><thead><tr><th>#</th><th>Holder</th><th>Type</th><th class="r">Share</th><th class="r">Value</th></tr></thead><tbody>' +
      rows.map(function (x, i) {
        var warn = x.label === 'Wallet' && x.percent >= 5;
        return '<tr><td>' + (i + 1) + '</td><td>' + addr(t, x.address) + '</td><td><span class="ins-tag ' + (x.label === 'Liquidity pool' || x.label === 'Burn address' || x.label === 'Locked' ? 'neutral' : warn ? 'bad' : '') + '">' + esc(x.label) + '</span></td>' +
          '<td class="r"><div class="ins-bar"><i style="width:' + Math.min(100, x.percent * 2).toFixed(1) + '%"></i></div>' + pct(x.percent, 2) + '</td><td class="r">' + (x.usd != null ? fmt.money(x.usd) : '—') + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="muted">Holder data is not available for this token yet.</p>';
    var people = [];
    if (d.owner && d.owner.address) people.push('<div><dt>Owner</dt><dd>' + (d.owner.renounced ? 'Renounced' : addr(t, d.owner.address)) + (d.owner.balancePct != null ? '<small class="sub">holds ' + pct(d.owner.balancePct) + '</small>' : '') + '</dd></div>');
    if (d.deployer) people.push('<div><dt>Deployer</dt><dd>' + addr(t, d.deployer.address) + (d.deployer.balancePct != null ? '<small class="sub">holds ' + pct(d.deployer.balancePct) + '</small>' : '') + '</dd></div>');
    people.push('<div><dt>Holders</dt><dd>' + (h.count ? h.count.toLocaleString('en-US') : '—') + '</dd></div>');
    people.push('<div><dt>Top wallets combined</dt><dd>' + pct(h.topWalletsPct, 1) + '<small class="sub">excluding pools and burns</small></dd></div>');
    var lp = (d.liquidity.holders || []).length ? '<h3 class="ins-h">Liquidity lock</h3><ul class="ins-list">' + d.liquidity.holders.map(function (x) {
      return '<li><span>' + addr(t, x.address) + (x.tag ? ' <span class="ins-tag neutral">' + esc(x.tag) + '</span>' : '') + '</span><span class="' + (x.locked ? 'up' : 'down') + '">' + pct(x.percent, 1) + (x.expired ? ' (lock expired ' + esc(String(x.unlocksAt).slice(0, 10)) + ')' : x.locked ? ' locked' + (x.unlocksAt ? ' until ' + esc(String(x.unlocksAt).slice(0, 10)) : '') : ' unlocked') + '</span></li>';
    }).join('') + '</ul>' : '';
    var wm = d.whaleMoves, moves = '';
    if (wm && wm.available) {
      moves = '<h3 class="ins-h">Recent large transfers</h3>' + (wm.moves.length ? '<ul class="ins-list">' + wm.moves.map(function (m) {
        return '<li><span>' + addr(t, m.from) + ' → ' + addr(t, m.to) + '</span><a href="' + esc(D.CHAINS[t.chain].explorer) + '/tx/' + esc(m.tx) + '" target="_blank" rel="noopener"><b>' + (m.usd != null ? fmt.money(m.usd) : compact(m.tokens) + ' ' + esc(t.symbol)) + '</b>' + (m.pctSupply != null ? ' · ' + pct(m.pctSupply, 2) + ' of supply' : '') + '</a></li>';
      }).join('') + '</ul>' : '<p class="muted small">No large transfers in the last few hours.</p>');
    }
    return '<div class="card pad"><h2 class="card-title"><svg><use href="#i-wallet2"/></svg>Whales &amp; holders</h2>' +
      '<dl class="kv ins-kv">' + people.join('') + '</dl>' + body + lp + moves + '</div>';
  }

  // ---------- deep analysis visuals ----------
  var SVGNS = 'http://www.w3.org/2000/svg';
  function stanceCls(st) { return { Solid: 'good', Reasonable: 'good', Speculative: 'warn', 'High risk': 'bad', Avoid: 'bad' }[st] || 'warn'; }
  function scoreCol(v) { return v == null ? '#7a857d' : v >= 75 ? '#1fa65a' : v >= 50 ? '#f5c000' : '#e5484d'; }

  function radar(rows) {
    var cx = 190, cy = 140, R = 92, n = rows.length, i, out = '<svg class="radar" viewBox="0 0 380 280" role="img" aria-label="Score by category">';
    function pt(k, v) { var a = -Math.PI / 2 + (k * 2 * Math.PI) / n; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; }
    [0.25, 0.5, 0.75, 1].forEach(function (g) { out += '<polygon class="rd-ring" points="' + rows.map(function (_, k) { return pt(k, g).join(','); }).join(' ') + '"/>'; });
    rows.forEach(function (_, k) { var e = pt(k, 1); out += '<line class="rd-axis" x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '"/>'; });
    out += '<polygon class="rd-area" points="' + rows.map(function (r, k) { return pt(k, (r.score || 0) / 100).join(','); }).join(' ') + '"/>';
    rows.forEach(function (r, k) {
      var p = pt(k, (r.score || 0) / 100), l = pt(k, 1.22), anchor = l[0] < cx - 8 ? 'end' : l[0] > cx + 8 ? 'start' : 'middle';
      out += '<circle class="rd-dot" cx="' + p[0] + '" cy="' + p[1] + '" r="4.5" fill="' + scoreCol(r.score) + '"/>' +
        '<text class="rd-lab" x="' + l[0] + '" y="' + (l[1] - 2) + '" text-anchor="' + anchor + '">' + esc(r.label) + '</text>' +
        '<text class="rd-val" x="' + l[0] + '" y="' + (l[1] + 13) + '" text-anchor="' + anchor + '" fill="' + scoreCol(r.score) + '">' + (r.score == null ? 'n/a' : r.score) + '</text>';
    });
    return out + '</svg>';
  }

  function analyst(t) {
    var x = t.deep; if (!x) return '';
    var cls = stanceCls(x.stance), bars = x.radar.map(function (r) {
      return '<div class="cat"><span>' + esc(r.label) + '</span><i><b style="width:' + (r.score || 0) + '%;background:' + scoreCol(r.score) + '"></b></i><em>' + (r.score == null ? 'n/a' : r.score) + '</em></div>';
    }).join('');
    var li = function (arr, ic) { return arr.length ? '<ul class="an-list ' + ic + '">' + arr.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' : '<p class="muted small">Nothing notable.</p>'; };
    var chk = (x.checklist || []).map(function (c) { return '<li class="' + c.status + '">' + esc(c.text) + '</li>'; }).join('');
    return '<div class="card pad an-card"><div class="an-head"><div class="an-grade ' + cls + '"><b>' + (x.grade || '?') + '</b><small>' + (x.overall == null ? '' : x.overall + '/100') + '</small></div>' +
      '<div class="an-title"><h2 class="card-title" style="margin:0"><svg><use href="#i-shield"/></svg>Analyst report</h2><div class="an-stance ' + cls + '">' + esc(x.stance) + '</div><p>' + esc(x.headline) + '</p>' +
      '<small class="muted">Data confidence: <b>' + esc(x.confidence.level) + '</b> (' + x.confidence.pct + '%)' + (x.confidence.missing.length ? ' · missing: ' + esc(x.confidence.missing.join(', ')) : '') + '</small></div></div>' +
      '<div class="an-grid"><div class="an-radar">' + radar(x.radar) + '</div><div class="an-cats">' + bars + '</div></div>' +
      '<div class="an-cols"><div><h3 class="ins-h up">What looks good</h3>' + li(x.strengths, 'ok') + '</div><div><h3 class="ins-h down">What to worry about</h3>' + li(x.concerns, 'no') + '</div></div>' +
      '<h3 class="ins-h">Before you buy</h3><ul class="an-check">' + chk + '</ul></div>';
  }

  // Greedy circle packing: biggest bubble at the centre, the rest placed on the nearest free spot.
  function pack(items, gap) {
    var placed = [];
    items.forEach(function (it, i) {
      if (!i) { it.x = 0; it.y = 0; placed.push(it); return; }
      var best = null;
      for (var d = 0; d < 400 && !best; d += 3) {
        for (var a = 0; a < 360; a += 6) {
          var x = Math.cos(a * Math.PI / 180) * d * 1.25, y = Math.sin(a * Math.PI / 180) * d, ok = true;
          for (var j = 0; j < placed.length; j++) { var dx = x - placed[j].x, dy = y - placed[j].y; if (Math.sqrt(dx * dx + dy * dy) < it.r + placed[j].r + gap) { ok = false; break; } }
          if (ok) { best = { x: x, y: y }; break; }
        }
      }
      it.x = best.x; it.y = best.y; placed.push(it);
    });
    return placed;
  }
  var TYPE = { 'Liquidity pool': 'pool', 'Burn address': 'burn', Owner: 'owner', Deployer: 'owner', Locked: 'lock', Contract: 'contract', Wallet: 'wallet' };

  function holderMap(t) {
    var x = t.deep, d = t.details; if (!x || !d || !x.map.nodes.length) return '';
    var nodes = x.map.nodes.map(function (n) { return { n: n, r: 15 + 118 * Math.sqrt(n.percent / 100), type: TYPE[n.label] || 'wallet' }; }).sort(function (a, b) { return b.r - a.r; });
    var placed = pack(nodes, 4), minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    placed.forEach(function (p) { minX = Math.min(minX, p.x - p.r); maxX = Math.max(maxX, p.x + p.r); minY = Math.min(minY, p.y - p.r); maxY = Math.max(maxY, p.y + p.r); });
    var w = maxX - minX + 24, h = maxY - minY + 24, ex = D.CHAINS[t.chain].explorer;
    var svg = '<svg class="hm" viewBox="' + (minX - 12) + ' ' + (minY - 12) + ' ' + w + ' ' + h + '" role="img" aria-label="Map of the largest holders">' +
      placed.map(function (p) {
        var n = p.n, big = p.r > 30;
        return '<a href="' + esc(ex) + (D.CHAINS[t.chain].explorerAddr || '/address/') + esc(n.address) + '" target="_blank" rel="noopener"><g class="hm-b hm-' + p.type + '"><title>' + esc(n.label) + ' · ' + n.percent + '% · ' + esc(fmt.short(n.address)) + (n.usd != null ? ' · ' + fmt.money(n.usd) : '') + '</title>' +
          '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + p.r.toFixed(1) + '"/>' +
          '<text x="' + p.x.toFixed(1) + '" y="' + (p.y + (big ? -2 : 4)).toFixed(1) + '" class="hm-p" style="font-size:' + Math.max(10, Math.min(20, p.r / 2.6)).toFixed(0) + 'px">' + n.percent + '%</text>' +
          (big ? '<text x="' + p.x.toFixed(1) + '" y="' + (p.y + 14).toFixed(1) + '" class="hm-t">' + esc(n.label === 'Liquidity pool' ? 'Pool' : n.label === 'Burn address' ? 'Burned' : n.label) + '</text>' : '') + '</g></a>';
      }).join('') + '</svg>';
    var c = x.concentration, seg = [
      { k: 'pool', l: 'Liquidity pool', v: c.inPools }, { k: 'burn', l: 'Burned', v: c.burned }, { k: 'lock', l: 'Locked', v: c.lockedOther },
      { k: 'contract', l: 'Contracts', v: c.inContracts }, { k: 'wallet', l: 'Top wallets', v: c.topWallets }, { k: 'rest', l: 'Everyone else', v: c.rest }
    ].filter(function (s) { return s.v > 0.05; });
    var stack = '<div class="hm-stack">' + seg.map(function (s) { return '<i class="hm-' + s.k + '" style="width:' + s.v + '%" title="' + s.l + ' ' + s.v + '%"></i>'; }).join('') + '</div>' +
      '<div class="hm-legend">' + seg.map(function (s) { return '<span><i class="hm-' + s.k + '"></i>' + s.l + ' <b>' + pct(s.v, 1) + '</b></span>'; }).join('') + '</div>';
    var stat = function (l, v, sub) { return '<div class="hm-stat"><small>' + l + '</small><b>' + v + '</b>' + (sub ? '<em>' + sub + '</em>' : '') + '</div>'; };
    var stats = '<div class="hm-stats">' + stat('Largest holder', pct(c.top1)) + stat('Top 3 combined', pct(c.top3)) + stat('Top 10 combined', pct(c.top10)) +
      stat('Wallets to control 51%', x.nakamoto ? x.nakamoto : '10+', 'tracked wallets only') + stat('Owner + deployer', pct(c.insiders)) + stat('Holders', c.holderCount ? c.holderCount.toLocaleString('en-US') : '—') + '</div>';
    var tiers = '<div class="hm-tiers">' + x.tiers.map(function (r) { return '<span class="hm-tier"><b>' + r.count + '</b> ' + esc(r.label) + (r.count ? ' · ' + pct(r.pct, 1) : '') + '</span>'; }).join('') + '</div>';
    var wf = x.whaleFlow, flow = '';
    if (wf) {
      var tot = wf.buyUsd + wf.sellUsd;
      flow = '<h3 class="ins-h">Large-wallet flow (last ~' + Math.max(1, Math.round(wf.blocks * 3 / 3600)) + 'h)</h3>' + (tot > 0 ?
        '<div class="flow"><i class="fb" style="width:' + (wf.buyUsd / tot * 100) + '%"></i><i class="fs" style="width:' + (wf.sellUsd / tot * 100) + '%"></i></div><div class="flow-l"><span class="up">Bought ' + fmt.money(wf.buyUsd) + '</span><span class="down">Sold ' + fmt.money(wf.sellUsd) + '</span></div>' :
        '<p class="muted small">No large buys or sells in this window' + (wf.transferUsd ? ' (' + fmt.money(wf.transferUsd) + ' moved between wallets)' : '') + '.</p>');
    }
    return '<div class="card pad"><h2 class="card-title"><svg><use href="#i-wallet2"/></svg>Holder map</h2>' +
      '<p class="muted small" style="margin:-4px 0 10px">Each bubble is a wallet. Size shows the share of total supply. Tap a bubble to open it on the explorer.</p>' +
      '<div class="hm-wrap">' + svg + '</div>' + stack + stats + tiers + flow + '</div>';
  }

  function cost(t) {
    var x = t.deep; if (!x || !x.impact.length) return '';
    var max = Math.max.apply(null, x.impact.map(function (r) { return r.roundTripLoss; }).concat([1]));
    var rows = x.impact.map(function (r) {
      var cl = r.roundTripLoss > 25 ? 'bad' : r.roundTripLoss > 10 ? 'warn' : 'ok';
      return '<div class="ct-row"><span class="ct-usd">' + fmt.money(r.usd) + '</span><div class="ct-bar"><i class="' + cl + '" style="width:' + Math.max(3, r.roundTripLoss / Math.max(max, 1) * 100) + '%"></i></div><span class="ct-loss ' + cl + '">-' + pct(r.roundTripLoss, 1) + '</span><small class="muted">price impact ' + pct(r.buyImpact, 1) + ' in · ' + pct(r.sellImpact, 1) + ' out · get back ' + fmt.money(r.back) + '</small></div>';
    }).join('');
    return '<div class="card pad"><h2 class="card-title"><svg><use href="#i-bars"/></svg>Cost to trade</h2>' +
      '<p class="muted small" style="margin:-4px 0 10px">Estimated loss from buying and then selling, including tax and price impact. Based on current liquidity' + (x.sensibleBuyUsd ? '; about ' + fmt.money(x.sensibleBuyUsd) + ' moves the price 1%' : '') + '. Estimate only: real pools differ.</p>' + rows + '</div>';
  }


  // ---- Token profile: everything known about the contract ----
  function profile(t) {
    var p = t.profile; if (!p) return '';
    var m = t.market || {}, E = fmt.esc, ex = D.CHAINS[t.chain] || {};
    function row(k, v) { return v == null || v === '' ? '' : '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>'; }
    function addr(a) { return a ? '<a class="mono" style="font-size:12px" target="_blank" rel="noopener" href="' + E(t.links.explorer.replace(/\/token\/.*/, D.CHAINS[t.chain].explorerAddr || '/address/') + a) + '">' + fmt.short(a) + '</a>' : null; }
    function yn(v, good) { return v == null ? null : '<span class="' + ((v === good) ? 'up' : 'down') + '">' + (v ? 'Yes' : 'No') + '</span>'; }
    var big = D.avatar({ symbol: t.symbol, name: t.name, logo: t.logo, logoAlts: t.logoAlts }, 'tk-ic-xl');
    var tags = (p.categories || []).map(function (c) { return '<span class="chip-s" style="--c:#8a8a8a">' + E(c) + '</span>'; }).join('') + (p.verified ? '<span class="listed-badge">VERIFIED PROFILE</span>' : '');
    var links = p.websites.map(function (u) { return '<a class="btn ghost sm" href="' + E(u) + '" target="_blank" rel="noopener nofollow">' + E(u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '')) + '</a>'; }).join('') +
      p.socials.map(function (x) { return '<a class="btn ghost sm" href="' + E(x.url) + '" target="_blank" rel="noopener nofollow">' + E(D.socialName(x.type)) + '</a>'; }).join('') +
      (p.coingeckoId ? '<a class="btn ghost sm" href="https://www.coingecko.com/en/coins/' + E(p.coingeckoId) + '" target="_blank" rel="noopener nofollow">CoinGecko</a>' : '');
    var age = p.createdAt ? fmt.date(new Date(p.createdAt).toISOString()) + ' (' + Math.max(0, Math.floor((Date.now() - p.createdAt) / 864e5)) + ' days ago)' : null;
    var facts = row('Name', E(t.name)) + row('Symbol', E(t.symbol)) + row('Network', E(t.chainName)) +
      row('Contract', '<span class="mono" style="font-size:12px;word-break:break-all">' + E(t.address) + '</span> <button class="btn ghost sm" data-copy="' + E(t.address) + '" type="button">Copy</button>') +
      row('Decimals', p.decimals) + row('Total supply', p.totalSupply != null ? Number(p.totalSupply).toLocaleString('en-US', { maximumFractionDigits: 0 }) : null) +
      row('Price', m.priceUsd != null ? fmt.price(m.priceUsd) : null) + row('Market cap / FDV', m.marketCap != null ? fmt.money(m.marketCap) : null) +
      row('Holders', p.holderCount ? Number(p.holderCount).toLocaleString('en-US') : null) + row('LP holders', p.lpHolderCount) +
      row('First trading pair', age) + row('Deployer', addr(p.deployer) && (addr(p.deployer) + (p.deployerPct != null ? ' · holds ' + Number(p.deployerPct).toFixed(2) + '%' : ''))) +
      row('Owner', p.owner ? (/^0x0{40}$/.test(p.owner) || /dead$/i.test(p.owner) ? 'Renounced' : addr(p.owner)) : null) +
      row('Source code verified', yn(p.flags.openSource, true)) + row('Upgradeable proxy', yn(p.flags.proxy, false)) + row('Can mint more', yn(p.flags.mintable, false)) +
      row('Honeypot', yn(p.flags.honeypot, false)) + row('Data-source score', p.gtScore != null ? Math.round(p.gtScore) + '/100' : null);
    var pools = p.pairs && p.pairs.length ? '<div class="table-wrap" style="margin-top:14px"><table class="wl-table"><thead><tr><th>Pool</th><th>Liquidity</th><th>24h volume</th><th>Price</th><th>Opened</th></tr></thead><tbody>' +
      p.pairs.map(function (x) { return '<tr><td><a href="' + E(x.url || '#') + '" target="_blank" rel="noopener"><b>' + E(t.symbol) + ' / ' + E(x.quote || '?') + '</b></a><small class="muted" style="display:block">' + E(x.dex || '') + (x.version ? ' ' + E(x.version) : '') + '</small></td><td>' + fmt.money(x.liquidityUsd) + '</td><td>' + fmt.money(x.volume24h) + '</td><td>' + (x.priceUsd != null ? fmt.price(x.priceUsd) : '—') + '</td><td>' + (x.createdAt ? fmt.date(new Date(x.createdAt).toISOString()) : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
    return '<div class="card pad tk-profile"><h2 class="card-title"><svg><use href="#i-info"/></svg>Token profile</h2>' +
      '<div class="tp-top">' + big + '<div style="min-width:0;flex:1"><h3 style="margin:0">' + E(t.name) + ' <small class="muted">' + E(t.symbol) + '</small></h3><div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">' + tags + '</div>' +
      (p.description ? '<p style="margin:10px 0 0;font-size:14px;line-height:1.6">' + E(p.description) + '</p>' : '<p class="muted" style="margin:10px 0 0;font-size:13.5px">No project description has been published for this token yet.</p>') +
      (links ? '<div class="links-row" style="margin-top:12px">' + links + '</div>' : '') + '</div></div>' +
      '<dl class="kv tp-kv" style="margin-top:16px">' + facts + '</dl>' + pools + '</div>';
  }

  D.insight = { rules: rules, whales: whales, compact: compact, analyst: analyst, holderMap: holderMap, cost: cost, profile: profile,
    all: function (t) { return profile(t) + analyst(t) + holderMap(t) + '<div class="split">' + rules(t) + cost(t) + '</div>' + whales(t); } };
})();
