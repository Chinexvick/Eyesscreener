/* Downloadable share cards (PNG), drawn on a canvas in the browser. D.cards.pnl(t, candles) and D.cards.listing(t). */
(function () {
  var D = window.DEX, fmt = D.fmt;
  var W = 1200, H = 675, GOLD = '#f6c01b', GREEN = '#3ddc6b', RED = '#ff5a5f';
  var HOST = /^(localhost|127\.)/.test(location.hostname) ? 'eyesscreener.vercel.app' : location.host, ORIGIN = /^(localhost|127\.)/.test(location.hostname) ? 'https://eyesscreener.vercel.app' : location.origin;
  var FONT = 'Inter, "Segoe UI", system-ui, sans-serif';

  function load(src) {
    return new Promise(function (res) { var i = new Image(); i.crossOrigin = 'anonymous'; i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; });
  }
  // Try each logo source through the same-origin relay, then give up and draw a letter badge.
  function logoImage(t) {
    var list = [t.logo].concat(t.logoAlts || []).filter(Boolean);
    return list.reduce(function (p, u) {
      return p.then(function (found) { return found || load(u.charAt(0) === '/' ? u : '/api/img?u=' + encodeURIComponent(u)); });
    }, Promise.resolve(null));
  }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function price(n) { if (n == null) return '—'; if (n >= 1) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 4 }); var s = n.toFixed(14).replace(/0+$/, ''); var z = (s.split('.')[1] || '').match(/^0*/)[0].length; return '$' + n.toFixed(Math.min(14, z + 4)); }
  function pct(n) { return n == null ? '—' : (n >= 0 ? '+' : '') + n.toFixed(Math.abs(n) >= 100 ? 0 : 2) + '%'; }

  function base(brandLine) {
    var cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
    var c = cv.getContext('2d'); c.scale(2, 2);
    var g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#07100a'); g.addColorStop(.55, '#0c1a10'); g.addColorStop(1, '#111b0b'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    var r = c.createRadialGradient(W * .85, H * .1, 10, W * .85, H * .1, 520); r.addColorStop(0, 'rgba(246,192,27,.20)'); r.addColorStop(1, 'rgba(246,192,27,0)'); c.fillStyle = r; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(246,192,27,.55)'; c.lineWidth = 2; rr(c, 14, 14, W - 28, H - 28, 26); c.stroke();
    return { cv: cv, c: c };
  }
  function brand(c, logo, label) {
    if (logo) c.drawImage(logo, 50, 40, 150, 56);
    c.fillStyle = '#9fb0a4'; c.font = '500 18px ' + FONT; c.textAlign = 'right'; c.fillText(label, W - 52, 76); c.textAlign = 'left';
  }
  function badge(c, img, t, x, y, s) {
    c.save(); c.beginPath(); c.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); c.closePath(); c.clip();
    if (img) { c.fillStyle = '#fff'; c.fillRect(x, y, s, s); c.drawImage(img, x, y, s, s); }
    else { c.fillStyle = '#1d2a20'; c.fillRect(x, y, s, s); c.fillStyle = GOLD; c.font = '800 ' + Math.round(s * .42) + 'px ' + FONT; c.textAlign = 'center'; c.fillText((t.symbol || '?').slice(0, 2).toUpperCase(), x + s / 2, y + s * .64); c.textAlign = 'left'; }
    c.restore(); c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2; c.beginPath(); c.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); c.stroke();
  }
  function chip(c, x, y, w, label, value, col) {
    c.fillStyle = 'rgba(255,255,255,.06)'; rr(c, x, y, w, 86, 16); c.fill(); c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#93a398'; c.font = '500 16px ' + FONT; c.fillText(label, x + 20, y + 32);
    c.fillStyle = col || '#f1f5f2'; c.font = '700 26px ' + FONT; c.fillText(value, x + 20, y + 66);
  }
  function spark(c, pts, x, y, w, h, up) {
    if (!pts || pts.length < 2) return;
    var min = Infinity, max = -Infinity; pts.forEach(function (p) { min = Math.min(min, p); max = Math.max(max, p); });
    var span = max - min || 1, col = up ? GREEN : RED;
    function X(i) { return x + (i / (pts.length - 1)) * w; } function Y(v) { return y + h - ((v - min) / span) * h; }
    var g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, up ? 'rgba(61,220,107,.32)' : 'rgba(255,90,95,.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.beginPath(); pts.forEach(function (p, i) { i ? c.lineTo(X(i), Y(p)) : c.moveTo(X(i), Y(p)); }); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.closePath(); c.fillStyle = g; c.fill();
    c.beginPath(); pts.forEach(function (p, i) { i ? c.lineTo(X(i), Y(p)) : c.moveTo(X(i), Y(p)); }); c.strokeStyle = col; c.lineWidth = 4; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = col; c.beginPath(); c.arc(X(pts.length - 1), Y(pts[pts.length - 1]), 7, 0, Math.PI * 2); c.fill();
  }
  function download(b, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  // opt.blob: resolve with { blob, name } instead of downloading, so the caller can preview or share it.
  function save(cv, name, opt) {
    return new Promise(function (res, rej) {
      cv.toBlob(function (b) {
        if (!b) { D.toast('Could not create the image'); return rej(new Error('image')); }
        if (opt && opt.blob) return res({ blob: b, name: name });
        download(b, name); res({ blob: b, name: name });
      }, 'image/png');
    });
  }
  var slug = function (t) { return String(t.symbol || 'token').toLowerCase().replace(/[^a-z0-9]+/g, '-'); };
  function brandLogo() { return load('/assets/brand/dexeyes-logo.jpg'); }

  // ---- 24h PNL card ----
  function pnl(t, candles, opt) {
    var m = t.market || {}, ch = m.change && m.change.h24 != null ? m.change.h24 : t.change24h, up = (ch || 0) >= 0, col = up ? GREEN : RED;
    return Promise.all([logoImage(t), brandLogo()]).then(function (r) {
      var b = base(), c = b.c; brand(c, r[1], HOST + ' · 24h performance');
      badge(c, r[0], t, 60, 130, 96);
      c.fillStyle = '#f1f5f2'; c.font = '800 44px ' + FONT; c.fillText((t.name || t.symbol || '').slice(0, 22), 176, 168);
      c.fillStyle = '#93a398'; c.font = '600 22px ' + FONT; c.fillText((t.symbol || '') + ' · ' + ((D.CHAINS[t.chain] || {}).name || t.chain), 178, 204);
      c.fillStyle = '#93a398'; c.font = '600 20px ' + FONT; c.fillText('LAST 24 HOURS', 62, 290);
      c.fillStyle = col; c.font = '800 128px ' + FONT; c.fillText(pct(ch), 56, 398);
      c.fillStyle = '#cfd9d2'; c.font = '600 28px ' + FONT; c.fillText('Price now  ' + price(m.priceUsd != null ? m.priceUsd : t.priceUsd), 62, 452);
      var pts = (candles || []).map(function (k) { return k.c; });
      if (pts.length > 1) spark(c, pts, 640, 250, 500, 200, up);
      var vol = m.volume24h != null ? m.volume24h : t.volume24h, liq = m.liquidityUsd != null ? m.liquidityUsd : t.liquidityUsd, mc = m.marketCap != null ? m.marketCap : t.marketCap;
      chip(c, 60, 500, 262, 'Volume 24h', fmt.money(vol)); chip(c, 342, 500, 262, 'Liquidity', fmt.money(liq)); chip(c, 624, 500, 262, 'Market cap', fmt.money(mc));
      chip(c, 906, 500, 234, 'Safety score', t.analysis && t.analysis.score != null ? t.analysis.score + '/100' : 'n/a');
      c.fillStyle = '#6d7d71'; c.font = '500 15px ' + FONT; c.fillText(new Date().toUTCString().slice(0, 22) + ' UTC · Live DEX data. Not financial advice.', 62, 634);
      return save(b.cv, 'dexeyes-' + slug(t) + '-24h.png', opt);
    });
  }

  // ---- Listing announcement card ----
  function listing(t, opt) {
    var m = t.market || {};
    return Promise.all([logoImage(t), brandLogo()]).then(function (r) {
      var b = base(), c = b.c, sym = '$' + (t.symbol || '').toUpperCase(), cinfo = D.CHAINS[t.chain] || {}, chain = cinfo.name || t.chain, addr = t.address || '';
      // faint grid texture
      c.strokeStyle = 'rgba(255,255,255,.035)'; c.lineWidth = 1; for (var gx = 60; gx < W; gx += 60) { c.beginPath(); c.moveTo(gx, 20); c.lineTo(gx, H - 20); c.stroke(); } for (var gy = 60; gy < H; gy += 60) { c.beginPath(); c.moveTo(20, gy); c.lineTo(W - 20, gy); c.stroke(); }
      // gold accent bar along the top edge
      var bar = c.createLinearGradient(14, 0, W - 14, 0); bar.addColorStop(0, 'rgba(246,192,27,0)'); bar.addColorStop(.5, GOLD); bar.addColorStop(1, 'rgba(246,192,27,0)'); c.fillStyle = bar; c.fillRect(120, 14, W - 240, 4);
      // logo with glow and rings
      var cx = 985, cy = 245, g = c.createRadialGradient(cx, cy, 20, cx, cy, 300); g.addColorStop(0, 'rgba(246,192,27,.42)'); g.addColorStop(.55, 'rgba(246,192,27,.09)'); g.addColorStop(1, 'rgba(246,192,27,0)'); c.fillStyle = g; c.fillRect(640, 0, 560, 560);
      [190, 158].forEach(function (rad, k) { c.strokeStyle = 'rgba(246,192,27,' + (k ? .5 : .2) + ')'; c.lineWidth = k ? 3 : 2; c.setLineDash(k ? [] : [4, 10]); c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.stroke(); }); c.setLineDash([]);
      badge(c, r[0], t, cx - 125, cy - 125, 250);
      c.strokeStyle = GOLD; c.lineWidth = 6; c.beginPath(); c.arc(cx, cy, 127, 0, Math.PI * 2); c.stroke();
      // verified tick on the logo
      c.fillStyle = GREEN; c.beginPath(); c.arc(cx + 92, cy + 92, 26, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#07100a'; c.lineWidth = 5; c.stroke();
      c.strokeStyle = '#07100a'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx + 81, cy + 92); c.lineTo(cx + 90, cy + 101); c.lineTo(cx + 105, cy + 82); c.stroke(); c.lineCap = 'butt';
      brand(c, r[1], HOST);
      // badge pill sized to its text
      c.font = '800 20px ' + FONT; var label = '★  NOW LISTED ON DEX EYES', pw = c.measureText(label).width + 44;
      c.fillStyle = 'rgba(246,192,27,.16)'; rr(c, 60, 126, pw, 46, 23); c.fill(); c.strokeStyle = 'rgba(246,192,27,.5)'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = GOLD; c.fillText(label, 82, 156);
      // name (shrinks to fit the left column)
      var name = String(t.name || t.symbol || '').replace(/^\$/, ''), size = 84; c.font = '800 ' + size + 'px ' + FONT; while (c.measureText(name).width > 640 && size > 38) { size -= 4; c.font = '800 ' + size + 'px ' + FONT; }
      c.fillStyle = '#f1f5f2'; c.fillText(name, 60, 262);
      c.fillStyle = GOLD; c.font = '800 40px ' + FONT; c.fillText(sym, 60, 316);
      var sw = c.measureText(sym).width; c.font = '700 20px ' + FONT; var cw = c.measureText(chain).width + 46, cxp = 60 + sw + 22;
      c.fillStyle = 'rgba(255,255,255,.08)'; rr(c, cxp, 286, cw, 40, 20); c.fill(); c.fillStyle = cinfo.color || '#9fb0a4'; c.beginPath(); c.arc(cxp + 18, 306, 6, 0, Math.PI * 2); c.fill(); c.fillStyle = '#dfe8e2'; c.fillText(chain, cxp + 30, 313);
      // full contract address, never shortened
      c.font = '500 22px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; var aw = Math.min(c.measureText(addr).width, 760);
      c.fillStyle = 'rgba(255,255,255,.06)'; rr(c, 60, 346, aw + 184, 56, 14); c.fill(); c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1; c.stroke();
      c.fillStyle = GOLD; c.font = '800 14px ' + FONT; c.fillText('CONTRACT', 78, 380);
      c.fillStyle = '#e6eee9'; c.font = '500 22px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; c.fillText(addr, 182, 382, 760);
      var ch = m.change && m.change.h24 != null ? m.change.h24 : t.change24h;
      chip(c, 60, 442, 262, 'Price', price(m.priceUsd != null ? m.priceUsd : t.priceUsd)); chip(c, 342, 442, 262, 'Market cap', fmt.money(m.marketCap != null ? m.marketCap : t.marketCap));
      chip(c, 624, 442, 262, 'Liquidity', fmt.money(m.liquidityUsd != null ? m.liquidityUsd : t.liquidityUsd)); chip(c, 906, 442, 234, '24h change', pct(ch), ch == null ? null : ch >= 0 ? GREEN : RED);
      c.fillStyle = '#6d7d71'; c.font = '500 15px ' + FONT; c.fillText('Verified and tracked on Dex Eyes · Live DEX data. Not financial advice.', 62, 614);
      c.textAlign = 'right'; c.fillStyle = GOLD; c.font = '700 16px ' + FONT; c.fillText('See. Analyse. Invest wisely.', W - 52, 614); c.textAlign = 'left';
      return save(b.cv, 'dexeyes-' + slug(t) + '-listing.png', opt);
    });
  }
  // ---- Trending top 10 ----
  function trending(v, opt) {
    var rows = v.rows, sym = function (t) { return '$' + String(t.symbol || '').replace(/^\$/, '').toUpperCase(); };
    return Promise.all([Promise.all(rows.map(logoImage)), brandLogo()]).then(function (r) {
      var b = base(), c = b.c;
      if (r[1]) c.drawImage(r[1], 46, 36, 186, 62);
      c.font = '800 30px ' + FONT; var pw = c.measureText('TRENDING').width + 56;
      c.fillStyle = GREEN; rr(c, W - 50 - pw, 40, pw, 54, 27); c.fill(); c.fillStyle = '#07100a'; c.textAlign = 'center'; c.fillText('TRENDING', W - 50 - pw / 2, 78);
      var where = v.chain && v.chain !== 'all' && D.CHAINS[v.chain] ? ' on ' + D.CHAINS[v.chain].name : '';
      c.fillStyle = '#f1f5f2'; c.font = '700 24px ' + FONT; c.fillText('Top ' + rows.length + ' tokens' + where, W / 2, 76);
      function cell(t, i, cx, cy, s) {
        badge(c, r[0][i], t, cx - s / 2, cy - s / 2, s);
        var big = s > 120, n = big ? 21 : 16, nx = cx - s * .36, ny = cy - s * .36;
        c.fillStyle = i ? '#f1f5f2' : GOLD; c.beginPath(); c.arc(nx, ny, n, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#0c1a10'; c.lineWidth = 4; c.stroke();
        c.textAlign = 'center'; c.fillStyle = '#07100a'; c.font = '800 ' + (big ? 22 : 17) + 'px ' + FONT; c.fillText(String(i + 1), nx, ny + (big ? 8 : 6));
        var size = big ? 27 : 20, name = sym(t); c.font = '800 ' + size + 'px ' + FONT; while (c.measureText(name).width > (big ? 250 : 144) && size > 12) { size--; c.font = '800 ' + size + 'px ' + FONT; }
        var y = cy + s / 2 + (big ? 36 : 28); c.fillStyle = '#f1f5f2'; c.fillText(name, cx, y);
        // $EYES is pinned first by choice and boosted tokens paid for their place, so the picture says so, like the site does.
        var tag = t.flagship ? 'Pinned' : t.boosted ? 'Ad' : '', ch = t.change24h == null ? '' : pct(t.change24h);
        c.fillStyle = t.change24h == null ? '#93a398' : t.change24h >= 0 ? GREEN : RED; c.font = '700 ' + (big ? 21 : 17) + 'px ' + FONT; c.fillText(ch, cx, y + (big ? 29 : 24));
        if (tag) { c.fillStyle = GOLD; c.font = '700 ' + (big ? 15 : 13) + 'px ' + FONT; c.fillText(tag, cx, y + (big ? 50 : 42)); }
      }
      // First place in the middle, second left, third right, the rest in a row below.
      [[600, 200, 168], [290, 212, 138], [910, 212, 138]].forEach(function (p, i) { if (rows[i]) cell(rows[i], i, p[0], p[1], p[2]); });
      var rest = rows.slice(3), step = 156, x0 = W / 2 - (rest.length - 1) * step / 2;
      rest.forEach(function (t, i) { cell(t, i + 3, x0 + i * step, 448, 96); });
      c.textAlign = 'left'; c.fillStyle = '#93a398'; c.font = '500 16px ' + FONT; c.fillText(new Date().toUTCString().slice(0, 22) + ' UTC · 24h change · Not financial advice', 50, 634);
      c.textAlign = 'right'; c.fillStyle = GOLD; c.font = '700 20px ' + FONT; c.fillText(HOST, W - 50, 634); c.textAlign = 'left';
      return save(b.cv, 'dexeyes-trending.png', opt);
    });
  }
  function trendingText(v) {
    return 'Trending on Dex Eyes right now\n\n' + v.rows.map(function (t, i) { return (i + 1) + '. $' + String(t.symbol || '').replace(/^\$/, '').toUpperCase() + (t.change24h == null ? '' : ' ' + pct(t.change24h)) + (t.flagship ? ' (pinned)' : t.boosted ? ' (ad)' : ''); }).join('\n');
  }
  // Ready-to-post text to go with the image.
  function caption(t) {
    var m = t.market || {}, chain = (D.CHAINS[t.chain] || {}).name || t.chain, sym = '$' + (t.symbol || '').toUpperCase();
    var ch = m.change && m.change.h24 != null ? m.change.h24 : t.change24h;
    return '★ NEW LISTING ON DEX EYES\n\n' + (t.name || sym) + ' (' + sym + ') on ' + chain + ' is now live on Dex Eyes.\n' +
      'Price ' + price(m.priceUsd != null ? m.priceUsd : t.priceUsd) + ' · Market cap ' + fmt.money(m.marketCap != null ? m.marketCap : t.marketCap) + ' · Liquidity ' + fmt.money(m.liquidityUsd != null ? m.liquidityUsd : t.liquidityUsd) + (ch != null ? ' · 24h ' + pct(ch) : '') + '\n\n' +
      'Contract: ' + (t.address || '') + '\nSee the full safety report: ' + link(t.chain, t.address || '') + '\n\n#' + chain.replace(/\s+/g, '') + ' #' + (t.symbol || 'token') + ' #DexEyes';
  }
  // Share through the phone's share sheet when it can send files, otherwise download the image.
  function share(out, text) {
    var file = new File([out.blob], out.name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], text: text || '' }).catch(function (e) { if (e && e.name !== 'AbortError') download(out.blob, out.name); });
    }
    download(out.blob, out.name); return Promise.resolve();
  }
  function link(chain, address) { return ORIGIN + '/t/' + encodeURIComponent(chain) + '/' + encodeURIComponent(address); }
  function priceText(t) {
    var m = t.market || {}, ch = m.change && m.change.h24 != null ? m.change.h24 : t.change24h, sym = '$' + String(t.symbol || '').replace(/^\$/, '').toUpperCase();
    return sym + ' is at ' + price(m.priceUsd != null ? m.priceUsd : t.priceUsd) + (ch != null ? ', ' + pct(ch) + ' in 24 hours' : '') + '.\nMarket cap ' + fmt.money(m.marketCap != null ? m.marketCap : t.marketCap) + '.\nSee the chart and vote on Dex Eyes.';
  }
  // The share window: shows the finished image, sends it straight to an app on phones, and links to each social site.
  function dialog(kind, t, candles) {
    var tr = kind === 'trending', make = tr ? trending(t, { blob: true }) : kind === 'listing' ? listing(t, { blob: true }) : pnl(t, candles, { blob: true });
    return make.then(function (out) {
      var esc = function (v) { return String(v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
      var url = URL.createObjectURL(out.blob), file = new File([out.blob], out.name, { type: 'image/png' }), page = tr ? ORIGIN + '/?tab=trending' : link(t.chain, t.address);
      var full = tr ? trendingText(t) + '\n\n' + page : kind === 'listing' ? caption(t) : priceText(t) + '\n' + page, text = tr ? trendingText(t) : kind === 'listing' ? '$' + String(t.symbol || '').replace(/^\$/, '').toUpperCase() + ' is now listed on Dex Eyes. See the safety report and vote.' : priceText(t);
      var can = false; try { can = Boolean(navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { /* not supported */ }
      var canCopy = Boolean(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write), u = encodeURIComponent(page), x = encodeURIComponent(text);
      var sites = [['X', 'https://x.com/intent/post?text=' + x + '&url=' + u], ['Telegram', 'https://t.me/share/url?url=' + u + '&text=' + x], ['WhatsApp', 'https://wa.me/?text=' + encodeURIComponent(text + '\n' + page)], ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u]];
      var w = document.createElement('div'); w.className = 'sh-wrap'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Share');
      w.innerHTML = '<div class="sh-card"><button class="sh-x" type="button" aria-label="Close"><svg><use href="#i-x"/></svg></button><h2>' + (tr ? 'Share trending image' : kind === 'listing' ? 'Share listing card' : 'Share price card') + '</h2><img class="sh-img" alt="Card image" src="' + url + '" />' +
        (can ? '<button class="btn sh-main" type="button" data-s="send">Share image to an app</button>' : '') +
        '<div class="sh-sites">' + sites.map(function (s) { return '<a class="btn' + (can ? ' ghost' : '') + '" target="_blank" rel="noopener" href="' + esc(s[1]) + '">' + s[0] + '</a>'; }).join('') + '</div>' +
        '<div class="sh-more"><button class="btn ghost" type="button" data-s="dl">Download</button>' + (canCopy ? '<button class="btn ghost" type="button" data-s="img">Copy image</button>' : '') + '<button class="btn ghost" type="button" data-s="text">Copy text</button></div>' +
        '<div class="sh-link"><span>' + esc(page) + '</span><button class="btn" type="button" data-s="link">Copy link</button></div>' +
        '<p class="sh-hint">' + (can ? 'The first button sends the image itself. The site buttons send your text and link.' : 'The site buttons send your text and link. To post the image too, ' + (canCopy ? 'copy' : 'download') + ' it and add it to your post.') + '</p></div>';
      function close() { w.remove(); document.removeEventListener('keydown', key); document.body.style.overflow = ''; URL.revokeObjectURL(url); }
      function key(e) { if (e.key === 'Escape') close(); }
      w.addEventListener('mousedown', function (e) { if (e.target === w) close(); });
      w.addEventListener('click', function (e) {
        if (e.target.closest('.sh-x')) return close();
        var b = e.target.closest('[data-s]'); if (!b) return;
        ({ send: function () { share(out, full); }, dl: function () { download(out.blob, out.name); }, text: function () { D.copy(full); }, link: function () { D.copy(page); },
          img: function () { navigator.clipboard.write([new window.ClipboardItem({ 'image/png': out.blob })]).then(function () { D.toast('Image copied. Paste it into your post.'); }, function () { download(out.blob, out.name); }); } })[b.dataset.s]();
      });
      document.addEventListener('keydown', key); document.body.style.overflow = 'hidden'; document.body.appendChild(w); w.querySelector('.sh-x').focus();
    });
  }
  // "Your listing is live" panel: builds the announcement image right away with Share / Download / Copy text.
  function panel(el, chain, address) {
    el.innerHTML = '<div class="card pad ann"><h3 style="margin:0 0 4px">Your listing announcement is ready</h3><p class="muted small" style="margin:0 0 12px">Share it on X, Telegram or WhatsApp, or download it and post it anywhere.</p><div class="ann-box"><span class="spin"></span></div></div>';
    var box = el.querySelector('.ann-box');
    return D.api('token?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(address)).then(function (t) {
      t.chain = t.chain || chain; t.address = t.address || address;
      return listing(t, { blob: true }).then(function (out) {
        var url = URL.createObjectURL(out.blob);
        box.innerHTML = '<img class="ann-img" alt="Listing announcement" src="' + url + '" /><div class="row" style="gap:10px;margin-top:12px;flex-wrap:wrap"><button class="btn" id="annShare" type="button">Share on socials</button><button class="btn ghost" id="annDl" type="button">Download image</button><button class="btn ghost" id="annCap" type="button">Copy post text</button></div>';
        var text = caption(t);
        box.querySelector('#annShare').addEventListener('click', function () { dialog('listing', t); });
        box.querySelector('#annDl').addEventListener('click', function () { download(out.blob, out.name); });
        box.querySelector('#annCap').addEventListener('click', function () { D.copy(text); });
      });
    }).catch(function () { box.innerHTML = '<p class="muted small" style="margin:0">We could not build the image just now. Open your token page and use <b>Listing card</b>.</p>'; });
  }
  D.cards = { pnl: pnl, trending: trending, listing: listing, caption: caption, share: share, panel: panel, link: link, dialog: dialog };
})();
