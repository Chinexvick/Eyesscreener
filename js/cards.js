/* Downloadable share cards (PNG), drawn on a canvas in the browser. D.cards.pnl(t, candles) and D.cards.listing(t). */
(function () {
  var D = window.DEX, fmt = D.fmt;
  var W = 1200, H = 675, GOLD = '#f6c01b', GREEN = '#3ddc6b', RED = '#ff5a5f';
  var FONT = 'Inter, "Segoe UI", system-ui, sans-serif';

  function load(src) {
    return new Promise(function (res) { var i = new Image(); i.crossOrigin = 'anonymous'; i.onload = function () { res(i); }; i.onerror = function () { res(null); }; i.src = src; });
  }
  // Try each logo source through the same-origin relay, then give up and draw a letter badge.
  function logoImage(t) {
    var list = [t.logo].concat(t.logoAlts || []).filter(Boolean);
    return list.reduce(function (p, u) {
      return p.then(function (found) { return found || load('/api/img?u=' + encodeURIComponent(u)); });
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
  function chip(c, x, y, w, label, value) {
    c.fillStyle = 'rgba(255,255,255,.06)'; rr(c, x, y, w, 86, 16); c.fill(); c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#93a398'; c.font = '500 16px ' + FONT; c.fillText(label, x + 20, y + 32);
    c.fillStyle = '#f1f5f2'; c.font = '700 26px ' + FONT; c.fillText(value, x + 20, y + 66);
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
  function save(cv, name) {
    cv.toBlob(function (b) {
      if (!b) return D.toast('Could not create the image');
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }, 'image/png');
  }
  var slug = function (t) { return String(t.symbol || 'token').toLowerCase().replace(/[^a-z0-9]+/g, '-'); };
  function brandLogo() { return load('/assets/brand/dexeyes-logo.jpg'); }

  // ---- 24h PNL card ----
  function pnl(t, candles) {
    var m = t.market || {}, ch = m.change && m.change.h24 != null ? m.change.h24 : t.change24h, up = (ch || 0) >= 0, col = up ? GREEN : RED;
    return Promise.all([logoImage(t), brandLogo()]).then(function (r) {
      var b = base(), c = b.c; brand(c, r[1], location.host + ' · 24h performance');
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
      save(b.cv, 'dexeyes-' + slug(t) + '-24h.png');
    });
  }

  // ---- Listing announcement card ----
  function listing(t) {
    var m = t.market || {};
    return Promise.all([logoImage(t), brandLogo()]).then(function (r) {
      var b = base(), c = b.c; brand(c, r[1], location.host);
      c.fillStyle = 'rgba(246,192,27,.16)'; rr(c, 60, 130, 300, 46, 23); c.fill(); c.fillStyle = GOLD; c.font = '800 20px ' + FONT; c.fillText('★  NEW LISTING ON DEX EYES', 82, 161);
      badge(c, r[0], t, 60, 210, 170);
      c.fillStyle = '#f1f5f2'; c.font = '800 70px ' + FONT; c.fillText((t.name || t.symbol || '').slice(0, 18), 262, 270);
      c.fillStyle = GOLD; c.font = '700 34px ' + FONT; c.fillText('$' + (t.symbol || '').toUpperCase() + '  ·  ' + ((D.CHAINS[t.chain] || {}).name || t.chain), 264, 320);
      c.fillStyle = '#9fb0a4'; c.font = '500 22px ' + FONT; c.fillText('Contract  ' + fmt.short(t.address || ''), 264, 366);
      var ch = m.change && m.change.h24 != null ? m.change.h24 : t.change24h;
      chip(c, 60, 470, 262, 'Price', price(m.priceUsd != null ? m.priceUsd : t.priceUsd)); chip(c, 342, 470, 262, 'Market cap', fmt.money(m.marketCap != null ? m.marketCap : t.marketCap));
      chip(c, 624, 470, 262, 'Liquidity', fmt.money(m.liquidityUsd != null ? m.liquidityUsd : t.liquidityUsd)); chip(c, 906, 470, 234, '24h', pct(ch));
      c.fillStyle = '#6d7d71'; c.font = '500 15px ' + FONT; c.fillText('Verified and tracked on Dex Eyes · Live DEX data. Not financial advice.', 62, 614);
      save(b.cv, 'dexeyes-' + slug(t) + '-listing.png');
    });
  }
  D.cards = { pnl: pnl, listing: listing };
})();
