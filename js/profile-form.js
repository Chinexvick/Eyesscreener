/* The token profile form: banner, logo, links, description. Used by project owners (claim page) and by the admin console. */
(function () {
  'use strict';
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };

  // Banners are cropped to 3:1 from the middle, logos keep their shape. Both are shrunk before they are sent.
  function toData(file, kind) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error('Choose a PNG, JPG or WebP image'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file is not a valid image')); };
      img.onload = function () {
        URL.revokeObjectURL(url);
        var cv = document.createElement('canvas'), c = cv.getContext('2d'), iw = img.width, ih = img.height, out;
        if (kind === 'banner') {
          if (iw < 600 || ih < 200) return reject(new Error('That banner is too small. Use at least 600 by 200 pixels.'));
          cv.width = Math.min(1500, iw); cv.height = Math.round(cv.width / 3);
          var s = Math.max(cv.width / iw, cv.height / ih), w = iw * s, h = ih * s;
          c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
          for (var q = 0.88; q > 0.3; q -= 0.12) { out = cv.toDataURL('image/jpeg', q); if (out.length < 760000) break; }
        } else {
          var k = Math.min(1, 512 / Math.max(iw, ih));
          do { cv.width = Math.max(1, Math.round(iw * k)); cv.height = Math.max(1, Math.round(ih * k)); c.drawImage(img, 0, 0, cv.width, cv.height); out = cv.toDataURL('image/png'); k *= 0.75; } while (out.length > 760000);
        }
        resolve(out);
      };
      img.src = url;
    });
  }

  function html(p, token) {
    function f(id, label, ph, full) { return '<label class="field' + (full ? ' full' : '') + '"><span>' + label + '</span><input class="input" data-p="' + id + '" maxlength="200" placeholder="' + ph + '" value="' + E(p[id]) + '" autocomplete="off" /></label>'; }
    return '<div class="pf"><div class="pf-view"><div class="pf-banner"><img alt="" data-prev="bannerUrl" /><span>Your banner shows here</span></div><div class="pf-id"><span class="pf-logo"><img alt="" data-prev="logoUrl" /><i>' + E(String(token.symbol || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()) + '</i></span><div><b>' + E(token.name || 'Your token') + '</b><small>' + E(token.symbol) + '</small></div></div></div>' +
      '<div class="pf-pics">' + [['bannerUrl', 'Banner', '3 times as wide as it is tall. 1500 by 500 pixels is best.'], ['logoUrl', 'Logo', 'Square works best. PNG, JPG or WebP.']].map(function (x) {
        return '<div class="field"><span>' + x[1] + '</span><div class="row" style="gap:8px"><label class="btn ghost sm pf-up">Upload ' + x[1].toLowerCase() + '<input type="file" class="sr-only" data-file="' + x[0] + '" accept="image/png,image/jpeg,image/webp" /></label><button type="button" class="btn ghost sm" data-rm="' + x[0] + '">Remove</button></div><small class="muted" data-note="' + x[0] + '">' + x[2] + '</small><input type="hidden" data-p="' + x[0] + '" value="' + E(p[x[0]]) + '" /></div>';
      }).join('') + '</div>' +
      '<div class="form-grid">' + f('website', 'Website', 'https://yourproject.com') + f('twitter', 'X (Twitter)', 'https://x.com/… or @name') + f('telegram', 'Telegram', 'https://t.me/… or @name') + f('discord', 'Discord', 'https://discord.gg/…') +
      '<label class="field full"><span>Description</span><textarea class="input pf-desc" data-p="description" maxlength="500" rows="4" placeholder="What is this project about? Up to 500 characters.">' + E(p.description) + '</textarea></label></div></div>';
  }

  // upload(dataUrl) must resolve to the stored address.
  function bind(root, upload, fallbackLogo) {
    var q = function (s) { return root.querySelector(s); };
    function paint(k) {
      var v = q('[data-p="' + k + '"]').value || (k === 'logoUrl' ? fallbackLogo || '' : ''), im = q('[data-prev="' + k + '"]');
      im.hidden = !v; if (v) im.src = v; q('[data-rm="' + k + '"]').hidden = !q('[data-p="' + k + '"]').value;
      im.parentNode.classList.toggle('has', Boolean(v));
    }
    ['bannerUrl', 'logoUrl'].forEach(function (k) {
      paint(k);
      q('[data-prev="' + k + '"]').onerror = function () { this.hidden = true; this.parentNode.classList.remove('has'); };
      q('[data-rm="' + k + '"]').addEventListener('click', function () { q('[data-p="' + k + '"]').value = ''; paint(k); });
      q('[data-file="' + k + '"]').addEventListener('change', function () {
        var el = this, file = el.files && el.files[0], note = q('[data-note="' + k + '"]'); if (!file) return;
        note.textContent = 'Uploading…';
        toData(file, k === 'bannerUrl' ? 'banner' : 'logo').then(upload).then(function (u) { q('[data-p="' + k + '"]').value = u; paint(k); note.textContent = 'Uploaded. Press save to keep it.'; }).catch(function (e) { note.textContent = e.message; }).then(function () { el.value = ''; });
      });
    });
  }
  function read(root) { var o = {}; Array.prototype.forEach.call(root.querySelectorAll('[data-p]'), function (i) { o[i.dataset.p] = i.value.trim(); }); return o; }
  window.ProfileForm = { html: html, bind: bind, read: read, esc: E };
})();
