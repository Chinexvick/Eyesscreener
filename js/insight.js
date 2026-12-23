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

  function addr(t, a) { return '<a class="mono" href="' + esc(D.CHAINS[t.chain].explorer) + '/address/' + esc(a) + '" target="_blank" rel="noopener">' + esc(fmt.short(a)) + '</a>'; }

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
      return '<li><span>' + addr(t, x.address) + (x.tag ? ' <span class="ins-tag neutral">' + esc(x.tag) + '</span>' : '') + '</span><span class="' + (x.locked ? 'up' : 'down') + '">' + pct(x.percent, 1) + (x.locked ? ' locked' : ' unlocked') + (x.unlocksAt ? ' until ' + esc(String(x.unlocksAt).slice(0, 10)) : '') + '</span></li>';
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

  D.insight = { rules: rules, whales: whales, compact: compact };
})();
