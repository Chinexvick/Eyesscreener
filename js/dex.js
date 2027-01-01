/* Dex Eyes shared front-end: API client, accounts, chain selector, search, watchlist, UI helpers. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---------- storage ----------
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- chains ----------
  var CHAINS = {
    bsc: { name: 'BNB Chain', short: 'BSC', color: '#F3BA2F', native: 'BNB' },
    ethereum: { name: 'Ethereum', short: 'ETH', color: '#627EEA', native: 'ETH' },
    base: { name: 'Base', short: 'BASE', color: '#0052FF', native: 'ETH' },
    polygon: { name: 'Polygon', short: 'POL', color: '#8247E5', native: 'POL' },
    arbitrum: { name: 'Arbitrum', short: 'ARB', color: '#28A0F0', native: 'ETH' },
    optimism: { name: 'Optimism', short: 'OP', color: '#FF0420', native: 'ETH' },
    avalanche: { name: 'Avalanche', short: 'AVAX', color: '#E84142', native: 'AVAX' },
    robinhood: { name: 'Robinhood Chain', short: 'HOOD', color: '#CCFF00', native: 'ETH' },
    solana: { name: 'Solana', short: 'SOL', color: '#14F195', native: 'SOL', explorerAddr: '/account/' },
    ton: { name: 'TON', short: 'TON', color: '#0098EA', native: 'TON', explorerAddr: '/' },
    tron: { name: 'Tron', short: 'TRX', color: '#EB0029', native: 'TRX' },
    sui: { name: 'Sui', short: 'SUI', color: '#4DA2FF', native: 'SUI' },
    sonic: { name: 'Sonic', short: 'S', color: '#FE9A4C', native: 'S' },
    berachain: { name: 'Berachain', short: 'BERA', color: '#B8692B', native: 'BERA' },
    hyperevm: { name: 'HyperEVM', short: 'HYPE', color: '#2BB59B', native: 'HYPE' },
    monad: { name: 'Monad', short: 'MON', color: '#836EF9', native: 'MON' },
    linea: { name: 'Linea', short: 'LINEA', color: '#3A9FC4', native: 'ETH' },
    mantle: { name: 'Mantle', short: 'MNT', color: '#4B8F86', native: 'MNT' },
    zksync: { name: 'zkSync Era', short: 'ZK', color: '#4E6CF0', native: 'ETH' },
    scroll: { name: 'Scroll', short: 'SCR', color: '#C98B4B', native: 'ETH' },
    cronos: { name: 'Cronos', short: 'CRO', color: '#3A5BA8', native: 'CRO' },
    unichain: { name: 'Unichain', short: 'UNI', color: '#F50DB4', native: 'ETH' },
    worldchain: { name: 'World Chain', short: 'WLD', color: '#6B7280', native: 'ETH' },
    abstract: { name: 'Abstract', short: 'ABS', color: '#1F9D5A', native: 'ETH' },
    plasma: { name: 'Plasma', short: 'XPL', color: '#2A8C7E', native: 'XPL' },
    pulsechain: { name: 'PulseChain', short: 'PLS', color: '#C32BD8', native: 'PLS' },
    core: { name: 'Core', short: 'CORE', color: '#FF9211', native: 'CORE' },
    assetchain: { name: 'Asset Chain', short: 'RWA', color: '#2F6BFF', native: 'RWA' }
  };
  var ENABLED = ['bsc', 'ethereum', 'solana', 'base', 'robinhood', 'ton', 'polygon', 'arbitrum', 'optimism', 'avalanche', 'tron', 'sui', 'sonic', 'berachain', 'hyperevm', 'monad', 'linea', 'mantle', 'zksync', 'scroll', 'cronos', 'unichain', 'worldchain', 'abstract', 'plasma', 'pulsechain', 'core', 'assetchain'];
  // view = what the header picker shows ('all' or a chain key). chain = a real chain, used by pages that need one.
  var view = store.get('dex-chain', 'all');
  if (view !== 'all' && ENABLED.indexOf(view) < 0) view = 'all';
  var chain = view === 'all' ? store.get('dex-real', 'bsc') : view;
  if (!CHAINS[chain]) chain = 'bsc';

  // ---------- formatting ----------
  var fmt = {
    price: function (p) {
      if (p == null || isNaN(p)) return '—';
      p = Number(p);
      if (p >= 1000) return '$' + p.toLocaleString('en-US', { maximumFractionDigits: 0 });
      if (p >= 1) return '$' + p.toFixed(2);
      if (p === 0) return '$0';
      // Tiny prices use the usual DEX shorthand: $0.0₇481 means seven zeros after the point.
      var z = Math.floor(-Math.log10(p) + 1e-9);
      if (z >= 4) { var SUB = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089'; return '$0.0' + String(z).split('').map(function (d) { return SUB[+d]; }).join('') + (String(Math.round(p * Math.pow(10, z + 4))).slice(0, 4).replace(/0+$/, '') || '0'); }
      var dec = Math.min(12, Math.ceil(-Math.log10(p)) + 3);
      return '$' + p.toFixed(dec).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    },
    money: function (n) {
      if (n == null || isNaN(n)) return '—';
      n = Number(n);
      if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
      if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
      if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
      if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
      return '$' + n.toFixed(0);
    },
    count: function (n) { if (n == null) return '—'; return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n)); },
    pct: function (n) { return n == null || isNaN(n) ? '—' : (n >= 0 ? '+' : '') + Number(n).toFixed(2) + '%'; },
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); },
    short: function (a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : ''; },
    age: function (ms) {
      if (!ms) return '—';
      var m = Math.max(1, Math.round((Date.now() - ms) / 60000));
      if (m < 60) return m + 'm'; if (m < 1440) return Math.round(m / 60) + 'h';
      var d = Math.round(m / 1440); return d < 60 ? d + 'd' : Math.round(d / 30) + 'mo';
    },
    date: function (iso) { try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return ''; } }
  };

  // ---------- api ----------
  function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (opts.body !== undefined) { init.method = opts.method || 'POST'; init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    return fetch('/api/' + path.replace(/^\//, ''), init).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = t ? JSON.parse(t) : {}; } catch (e) {}
        if (!r.ok) { var err = new Error((j && j.error) || 'Request failed (' + r.status + ')'); err.status = r.status; err.code = j && j.code; throw err; }
        return j;
      });
    });
  }
  var config = null;
  function getConfig() { return config ? Promise.resolve(config) : api('config').then(function (c) { config = c; fillPrices(); return c; }); }
  // Prices are set in the admin console. Text shows the usual price first and is corrected as soon as the live ones arrive.
  function low(l) { return Math.min.apply(null, l.map(function (p) { return p.usd; })); }
  function priceOf(k) { return config ? '$' + ({ listing: config.listingFeeUsd, profile: config.profileFeeUsd, pro: low(config.plans), trending: low(config.trendingPlans) })[k] : { listing: '$30' }[k] || '$10'; }
  function price(k) { return '<span data-price="' + k + '">' + priceOf(k) + '</span>'; }
  var cardsJob;
  function loadCards() { return window.DEX.cards ? Promise.resolve(window.DEX.cards) : cardsJob || (cardsJob = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = '/js/cards.js'; s.onload = function () { ok(window.DEX.cards); }; s.onerror = function () { cardsJob = null; no(new Error('Could not load the card maker')); }; document.head.appendChild(s); })); }
  function fillPrices() { $$('[data-price]').forEach(function (e) { e.textContent = priceOf(e.dataset.price); }); }

  // ---------- user ----------
  var user = null, userReady;
  function setUser(u) { user = u; userReady = Promise.resolve(u); renderAccount(); document.dispatchEvent(new CustomEvent('dex:user', { detail: u })); }
  function loadUser() { userReady = api('auth/me').then(function (r) { setUser(r.user); return r.user; }).catch(function () { setUser(null); return null; }); return userReady; }
  function ready() { return userReady || loadUser(); }
  var isPro = function () { return Boolean(user && user.isPro); };

  // ---------- toast / modal ----------
  var toastTimer;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3200);
  }

  function modal(html, opts) {
    closeModal();
    var wrap = document.createElement('div');
    wrap.className = 'modal-wrap'; wrap.id = 'modalWrap';
    wrap.innerHTML = '<div class="modal-card' + (opts && opts.wide ? ' wide' : '') + (opts && opts.cls ? ' ' + opts.cls : '') + '" role="dialog" aria-modal="true">' +
      '<button class="modal-x" aria-label="Close"><svg><use href="#i-x"/></svg></button>' + html + '</div>';
    document.body.appendChild(wrap);
    document.body.classList.add('modal-open');
    wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) closeModal(); });
    $('.modal-x', wrap).addEventListener('click', closeModal);
    return wrap;
  }
  function closeModal() { var w = $('#modalWrap'); if (w) w.remove(); document.body.classList.remove('modal-open'); }

  // ---------- auth modal ----------
  // Shrinks a chosen image to at most 512px and uploads it. Resolves to the stored image path (/api/logo/...).
  function uploadLogo(file) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('Choose an image'));
      if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) return reject(new Error('Choose a PNG, JPG or WebP image'));
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('Could not read that file')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('That file is not a valid image')); };
        img.onload = function () {
          var s = Math.min(1, 512 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
          var cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h);
          api('upload-logo', { body: { image: cv.toDataURL('image/png') } }).then(function (r) { resolve(r.url); }).catch(reject);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  // Wires a file input to a hidden URL field and a preview image.
  function bindLogoUpload(fileEl, urlEl, prevEl, noteEl) {
    if (!fileEl) return;
    fileEl.addEventListener('change', function () {
      var f = fileEl.files && fileEl.files[0]; if (!f) return;
      var old = noteEl.textContent; noteEl.textContent = 'Uploading…';
      uploadLogo(f).then(function (u) { urlEl.value = u; prevEl.src = u; prevEl.hidden = false; noteEl.textContent = 'Logo uploaded.'; })
        .catch(function (e) { noteEl.textContent = e.message || old; });
    });
  }

  // ---------- Google sign-in (One Tap when the site opens, plus a button in the account window) ----------
  var gisLoading = null;
  function loadGoogle() {
    return getConfig().then(function (c) {
      if (!c.googleClientId) return null;
      if (window.google && window.google.accounts) return c;
      return gisLoading || (gisLoading = new Promise(function (res) {
        var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
        s.onload = function () { res(c); }; s.onerror = function () { res(null); }; document.head.appendChild(s);
      }));
    }).catch(function () { return null; });
  }
  var gInited = false, gAfter = null;
  function googleInit(c) {
    if (!c || !window.google || gInited) return !!c;
    gInited = true;
    window.google.accounts.id.initialize({
      client_id: c.googleClientId, auto_select: false, cancel_on_tap_outside: true, itp_support: true,
      callback: function (resp) {
        api('auth/google', { body: { credential: resp.credential } }).then(function (r) {
          setUser(r.user); closeModal(); toast('Welcome, ' + String(r.user.name).split(' ')[0] + '!'); if (gAfter) { var f = gAfter; gAfter = null; f(r.user); }
        }).catch(function (e) { toast(e.message || 'Google sign-in failed'); });
      }
    });
    return true;
  }
  function googleButton(host, after) {
    loadGoogle().then(function (c) {
      if (!c || !googleInit(c) || !host.isConnected) return;
      gAfter = after || null;
      host.innerHTML = '';
      window.google.accounts.id.renderButton(host, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', width: Math.min(340, host.clientWidth || 340) });
    });
  }
  function showAnnouncement(c) {
    var a = c && c.announcement; if (!a || !a.text) return;
    var key = 'dex-ann-' + a.text.length + a.text.charCodeAt(0);
    try { if (sessionStorage.getItem(key)) return; } catch (e) {}
    var host = document.querySelector('main') || document.body;
    var bar = document.createElement('div'); bar.className = 'site-ann';
    bar.innerHTML = '<span>' + fmt.esc(a.text) + '</span>' + (a.link ? '<a href="' + fmt.esc(a.link) + '">Learn more</a>' : '') + '<button type="button" aria-label="Dismiss">×</button>';
    bar.querySelector('button').addEventListener('click', function () { bar.remove(); try { sessionStorage.setItem(key, '1'); } catch (e) {} });
    host.insertBefore(bar, host.firstChild);
  }
  // Signed-out visitors see the sign-up window once per visit (it carries the Google button when Google sign-in is set up).
  function welcomeAuth() {
    if (/^\/(admin|terms|privacy)/.test(location.pathname)) return;
    try { if (sessionStorage.getItem('dex-welcomed')) return; } catch (e) {}
    ready().then(function (u) {
      if (u) return;
      try { sessionStorage.setItem('dex-welcomed', '1'); } catch (e) {}
      authModal('signup');
    });
  }

  var G_LOGO = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  function authModal(mode, after) {
    mode = mode || 'signup';
    var w = modal(
      '<div class="auth-wrap">' +
      '<aside class="auth-side"><div class="auth-side-in"><img src="/assets/brand/dexeyes-mark.png" alt="" width="54" height="54" />' +
      '<h2>See the risk<br>before you buy.</h2><p>Live data and contract checks on BNB Chain, Ethereum, Solana, Base, Robinhood Chain and TON.</p>' +
      '<ul><li><svg><use href="#i-check"/></svg>Risk and signal scores on every token</li><li><svg><use href="#i-check"/></svg>Price, market cap and risk alerts</li><li><svg><use href="#i-check"/></svg>Watchlist and shareable PNL cards</li></ul></div></aside>' +
      '<section class="auth-main"><div class="auth-top"><img class="auth-logo-m" src="/assets/brand/dexeyes-mark.png" alt="" width="44" height="44" />' +
      '<h2 id="auTitle"></h2><p class="muted" id="auSub"></p></div>' +
      '<div class="g-slot" id="gSlot"><button type="button" class="g-btn" id="gFake">' + G_LOGO + '<span>Continue with Google</span></button></div>' +
      '<div class="or-line"><span>or with email</span></div>' +
      '<form id="authForm" autocomplete="on" novalidate>' +
      '<label class="au-field" id="fName"><span>Full name</span><input class="input" name="name" autocomplete="name" placeholder="Your name" /></label>' +
      '<label class="au-field"><span>Email</span><input class="input" type="email" name="email" autocomplete="email" placeholder="you@example.com" required /></label>' +
      '<label class="au-field"><span>Password</span><div class="pw-wrap"><input class="input" type="password" name="password" autocomplete="current-password" placeholder="At least 8 characters, with a number" required /><button type="button" class="pw-eye" id="pwEye" aria-label="Show password">Show</button></div></label>' +
      '<p class="form-err" id="authErr" hidden></p>' +
      '<button class="btn wide-btn" type="submit" id="authGo">Create account</button></form>' +
      '<p class="au-switch" id="auSwitch"></p>' +
      '<p class="muted small au-legal">By continuing you agree this is not financial advice.</p></section></div>', { cls: 'auth' });
    var form = $('#authForm', w), err = $('#authErr', w), go = $('#authGo', w);
    function setMode(m) {
      mode = m; var su = m === 'signup';
      $('#auTitle', w).textContent = su ? 'Create your account' : 'Welcome back';
      $('#auSub', w).textContent = su ? 'Free to start. No card needed.' : 'Sign in to your Dex Eyes account.';
      $('#fName', w).hidden = !su;
      go.textContent = su ? 'Create account' : 'Sign in';
      $('#auSwitch', w).innerHTML = su ? 'Already have an account? <a href="#" data-m="login">Sign in</a>' : 'New to Dex Eyes? <a href="#" data-m="signup">Create an account</a>';
      form.password.autocomplete = su ? 'new-password' : 'current-password';
      err.hidden = true;
    }
    $('#auSwitch', w).addEventListener('click', function (e) { var a = e.target.closest('a[data-m]'); if (a) { e.preventDefault(); setMode(a.dataset.m); } });
    $('#pwEye', w).addEventListener('click', function () { var show = form.password.type === 'password'; form.password.type = show ? 'text' : 'password'; this.textContent = show ? 'Hide' : 'Show'; });
    $('#gFake', w).addEventListener('click', function () { toast('Google sign-in is being set up. Please use your email for now.'); });
    form.addEventListener('submit', function (e) {
      e.preventDefault(); err.hidden = true;
      go.disabled = true; var old = go.textContent; go.textContent = 'Please wait…';
      var body = { email: form.email.value, password: form.password.value };
      if (mode === 'signup') body.name = form.name.value;
      api('auth/' + (mode === 'signup' ? 'signup' : 'login'), { body: body }).then(function (r) {
        setUser(r.user); closeModal(); toast(mode === 'signup' ? 'Welcome to Dex Eyes, ' + r.user.name.split(' ')[0] + '!' : 'Welcome back, ' + r.user.name.split(' ')[0] + '!');
        if (after) after(r.user);
      }).catch(function (x) { err.textContent = x.message; err.hidden = false; go.disabled = false; go.textContent = old; });
    });
    setMode(mode);
    googleButton($('#gSlot', w), after);
    setTimeout(function () { (mode === 'signup' ? form.name : form.email).focus(); }, 60);
  }

  function requireLogin(after) {
    return ready().then(function (u) { if (u) { after && after(u); return u; } authModal('signup', after); return null; });
  }
  // A member's limit for 'alerts' or 'watchlist'; null means unlimited.
  function limit(k) { if (user && user.isPro && user.limits) return user.limits[k]; return config ? config.freeLimits[k] : 10; }
  function needPro(feature) {
    modal('<div class="pro-modal"><div class="pro-crown"><svg><use href="#i-crown"/></svg></div><h2>' + fmt.esc(feature) + ' is a Pro feature</h2>' +
      '<p class="muted">Plans start at ' + price('pro') + ', with more reports, alerts and watchlist room on every step up.</p>' +
      '<div class="row" style="justify-content:center;margin-top:18px"><a class="btn" href="/pro">See Pro plans</a><button class="btn ghost" id="proLater">Not now</button></div></div>');
    $('#proLater').addEventListener('click', closeModal);
  }

  // ---------- account button ----------
  function renderAccount() {
    var label = $('#acctLabel'), menu = $('#acctMenu'), btn = $('#acctBtn');
    if (!btn) return;
    if (!user) { label.textContent = 'Sign in'; btn.classList.remove('on'); menu.innerHTML = ''; return; }
    label.textContent = user.name.split(' ')[0];
    btn.classList.add('on');
    menu.innerHTML =
      '<div class="am-head"><b>' + fmt.esc(user.name) + '</b><small>' + fmt.esc(user.email) + '</small>' +
      (user.isPro ? '<span class="chip-s c-good">Pro until ' + fmt.date(user.proUntil) + '</span>' : '<span class="chip-s" style="--c:var(--muted)">Free plan</span>') + '</div>' +
      '<a href="/account"><svg><use href="#i-user"/></svg>My account</a>' +
      (user.isPro ? '' : '<a href="/pro"><svg><use href="#i-crown"/></svg>Go Pro</a>') +
      '<a href="/list-token"><svg><use href="#i-tag"/></svg>List a token</a><a href="/settings"><svg><use href="#i-settings"/></svg>Settings</a>' +
      (user.isAdmin ? '<a href="/admin"><svg><use href="#i-shield"/></svg>Admin</a>' : '') +
      '<button id="logoutBtn"><svg><use href="#i-logout"/></svg>Sign out</button>';
    $('#logoutBtn').addEventListener('click', function () {
      api('auth/logout', { method: 'POST', body: {} }).then(function () { setUser(null); toast('Signed out'); if (/^\/(account|admin)/.test(location.pathname)) location.href = '/'; });
    });
  }

  // ---------- watchlist ----------
  var isAddr = function (a) { return /^0x[0-9a-fA-F]{40}$/.test(a || '') || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || '') || /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/.test(a || '') || /^0x[0-9a-fA-F]{1,64}::[A-Za-z_]\w*::[A-Za-z_]\w*$/.test(a || ''); };
  var wKey = function (c, a) { return c + ':' + String(a).toLowerCase(); };
  var watch = {
    list: function () { return store.get('dex-watch', []); },
    has: function (c, a) { return watch.list().some(function (w) { return w.k === wKey(c, a); }); },
    toggle: function (c, a, label) {
      var l = watch.list(), k = wKey(c, a), i = l.findIndex(function (w) { return w.k === k; });
      if (i >= 0) l.splice(i, 1);
      else {
        if (limit('watchlist') != null && l.length >= limit('watchlist')) { needPro('A watchlist over ' + limit('watchlist') + ' tokens'); return 'blocked'; }
        l.push({ k: k, chain: c, address: a, label: label || '' });
      }
      store.set('dex-watch', l); syncCounts();
      return i < 0;
    }
  };
  function syncCounts() {
    var n = watch.list().length, el = $('#navWatchCount');
    if (el) { el.textContent = n; el.hidden = n === 0; }
  }

  // ---------- avatars / pills ----------
  function hue(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function avatar(t, cls) {
    cls = cls || 'tok-ic';
    var sym = (t.symbol || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
    var tc = 'hsl(' + hue(t.symbol || t.name || '?') + ' 55% 42%)';
    var srcs = [t.logo].concat(t.logoAlts || []).filter(Boolean);
    if (!srcs.length) return '<span class="' + cls + ' letter" style="--tc:' + tc + '">' + fmt.esc(sym) + '</span>';
    return '<img class="' + cls + '" src="' + fmt.esc(srcs[0]) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-alts="' + fmt.esc(srcs.slice(1).join('|')) + '" data-sym="' + fmt.esc(sym) + '" data-tc="' + tc + '" onerror="DEX.imgFail(this)" onload="DEX.imgOk(this)" />';
  }
  // Popular stocks ship with the site (assets/stocks). Any other symbol goes through our server, which finds the logo once and keeps it.
  var STOCK_LOGOS = ' AAL AAPL ABNB ACN ADBE ADSK AMD AMZN ARM AVGO AXP BA BABA BAC BCS BIDU BKNG CAT COIN CRM CSCO DAL DASH DBX DDOG DE DELL DOCU EA EBAY ERIC ETSY EXPE F FDX FOXA FTNT GE GM GOOG GOOGL GRMN GS GTLB HLT HMC HOOD HPQ HSBC HUBS IBM INFY INTC INTU JPM KO LCID LOGI LYFT MA MAR MCD MDB META MMM MSFT MSTR NET NFLX NKE NOK NVDA OKTA ORCL PANW PEP PINS PLTR PYPL QCOM RACE RBLX RDDT SAP SBUX SHEL SHOP SNAP SNOW SONY SPOT STX T TEAM TGT TM TMUS TRIP TSLA TWLO U UAA UAL UBER UPS V VOD VZ WBD WDC WFC WIT WMT ZM ';
  function stockAvatar(sym, cls) {
    var base = String(sym || '').toUpperCase().split(':')[0].replace(/[^A-Z0-9.\-]/g, '');
    if (!base) return avatar({ symbol: '?' }, cls);
    var live = '/api/icon/stock/' + encodeURIComponent(base), own = STOCK_LOGOS.indexOf(' ' + base + ' ') >= 0;
    return avatar({ symbol: base, logo: own ? '/assets/stocks/' + base + '.svg' : live, logoAlts: own ? [live] : [] }, cls);
  }
  // Forex: two overlapping country flags (or a metal coin) for a pair like EUR/USD.
  var FX_FLAG = { EUR: 'eu', GBP: 'gb', USD: 'us', JPY: 'jp', CHF: 'ch', AUD: 'au', NZD: 'nz', CAD: 'ca', NGN: 'ng', ZAR: 'za', KES: 'ke', GHS: 'gh', CNH: 'cn', CNY: 'cn', INR: 'in', MXN: 'mx', TRY: 'tr', SGD: 'sg', AED: 'ae', HKD: 'hk', SEK: 'se', NOK: 'no', BRL: 'br', PLN: 'pl' };
  function fxPart(code, cls) {
    if (code === 'XAU' || code === 'XAG') return '<span class="' + cls + ' letter coin ' + (code === 'XAU' ? 'gold' : 'silver') + '">' + (code === 'XAU' ? 'Au' : 'Ag') + '</span>';
    var f = FX_FLAG[code];
    return avatar({ symbol: code, logo: f ? '/assets/flags/' + f + '.svg' : null }, cls + ' flag');
  }
  function fxAvatar(pair, cls) {
    var p = String(pair || '').toUpperCase().split('/');
    if (p.length !== 2) return avatar({ symbol: pair }, cls || 'tok-ic');
    return '<span class="fx-pair">' + fxPart(p[0], cls || 'tok-ic') + fxPart(p[1], cls || 'tok-ic') + '</span>';
  }
  // Try the next image source, then fall back to a letter avatar.
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-copy]'); if (b) copy(b.dataset.copy); });
  // Some logos are pure white (or black) on a transparent background and vanish on a matching page. Put a contrasting disc behind those.
  function imgOk(img) {
    if (img.naturalWidth && img.naturalWidth < 8) return imgFail(img);
    if (/\.svg$/.test(img.src)) return;
    try {
      var n = 24, c = document.createElement('canvas'); c.width = c.height = n;
      var x = c.getContext('2d'); x.drawImage(img, 0, 0, n, n);
      var d = x.getImageData(0, 0, n, n).data, solid = 0, white = 0, black = 0;
      for (var i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        solid++; var hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
        if (lo > 215) white++; else if (hi < 60) black++;
      }
      if (!solid) return imgFail(img);
      if (solid > n * n * 0.75) return;
      img.classList.add('see-through'); img.style.padding = (Math.round(img.offsetWidth * 0.13) || 4) + 'px';
      if (white / solid > 0.35) img.style.background = '#17211b';
      else if (black / solid > 0.35) img.style.background = '#fff';
    } catch (e) { /* cannot read the pixels: leave the logo as it is */ }
  }
  function imgFail(img) {
    var alts = (img.getAttribute('data-alts') || '').split('|').filter(Boolean);
    if (alts.length) { img.setAttribute('data-alts', alts.slice(1).join('|')); img.src = alts[0]; return; }
    var sp = document.createElement('span'); sp.className = img.className + ' letter'; sp.style.setProperty('--tc', img.getAttribute('data-tc')); sp.textContent = img.getAttribute('data-sym');
    img.replaceWith(sp);
  }
  function riskPill(r) {
    if (!r) return '<span class="pill unknown">Unknown</span>';
    return '<span class="pill ' + r.level + '">' + ({ low: 'Low', medium: 'Medium', high: 'High', unknown: 'Unknown' }[r.level] || r.level) + '</span>';
  }
  function signalColor(v) { var t = Math.max(0, Math.min(1, (v - 45) / 40)); return 'hsl(' + (45 + t * 97).toFixed(0) + ' 78% 45%)'; }
  function ring(v) {
    if (v == null) return '<span class="muted">—</span>';
    return '<span class="ring" style="--p:' + v + ';--c:' + signalColor(v) + '"><span>' + v + '</span></span>';
  }
  function chainTag(c) { var x = CHAINS[c]; return x ? '<span class="chain-tag" style="--cc:' + x.color + '">' + x.short + '</span>' : ''; }
  function tokenUrl(c, a) { return '/token?chain=' + encodeURIComponent(c) + '&address=' + encodeURIComponent(a); }

  function copy(text) {
    var done = function () { toast('Copied'); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { toast(text); }); else toast(text);
  }


  // ---------- shared renderers ----------
  function loadingRows(n, cols) { var h = ''; for (var i = 0; i < n; i++) { h += '<tr class="skel-row">' + new Array(cols + 1).join('<td><div class="skel"></div></td>') + '</tr>'; } return h; }
  function actsHtml(r) {
    var on = watch.has(r.chain, r.address);
    return '<div class="acts"><button class="act star' + (on ? ' on' : '') + '" data-star="' + fmt.esc(r.chain + '|' + r.address + '|' + (r.symbol || '')) + '" aria-label="Toggle watchlist" aria-pressed="' + on + '"><svg><use href="#i-star"/></svg></button>' +
      '<a class="act" href="/signal-alerts?chain=' + r.chain + '&address=' + r.address + '" aria-label="Create alert"><svg><use href="#i-bell"/></svg></a></div>';
  }
  // Verified seal (green = official, gold = listed) and the paid-boost tag.
  function marks(r) {
    return (r.official ? '<svg class="seal-i" role="img" aria-label="Official token"><title>Official Dex Eyes token</title><use href="#i-verified"/></svg>' : r.listed ? '<svg class="seal-i gold" role="img" aria-label="Listed token"><title>Listed on Dex Eyes</title><use href="#i-verified"/></svg>' : '') +
      (r.boosted && !r.flagship ? '<span class="tok-badge">Boosted</span>' : '');
  }
  // One screener row. opts.rank adds a rank cell.
  function rowHtml(r, rank) {
    return '<tr data-k="' + fmt.esc(r.chain + ':' + r.address.toLowerCase()) + '">' +
      (rank != null ? '<td class="c-rank">' + rank + '</td>' : '') +
      '<td class="c-token"><a class="tok" href="' + tokenUrl(r.chain, r.address) + '">' + avatar({ symbol: r.symbol, name: r.name, logo: r.logo, logoAlts: r.logoAlts }, 'tok-ic') +
      '<div class="tok-txt"><b><span class="nm">' + fmt.esc(r.name) + '</span>' + marks(r) + '</b><small>' + fmt.esc(r.symbol) + chainTag(r.chain) + '</small></div></a></td>' +
      '<td class="c-price">' + (r.noPair ? '<span class="muted">No pair yet</span>' : fmt.price(r.priceUsd)) + '</td>' +
      '<td class="c-chg ' + (r.change24h == null ? '' : r.change24h >= 0 ? 'up' : 'down') + '">' + fmt.pct(r.change24h) + '</td>' +
      '<td class="c-liq">' + fmt.money(r.liquidityUsd) + '</td><td class="c-vol">' + fmt.money(r.volume24h) + '</td><td class="c-mcap">' + fmt.money(r.marketCap) + '</td>' +
      '<td class="c-tx">' + (r.votes24h != null ? '<b>' + r.votes24h.toLocaleString('en-US') + '</b>' : fmt.count(r.txns24h)) + '</td>' +
      '<td class="c-center c-risk">' + riskPill(r.risk) + '</td><td class="c-center c-sig">' + ring(r.signal) + '</td>' +
      '<td class="m-stats"><div>' + (r.votes24h != null ? '<small>Votes (24h)</small><b>' + r.votes24h.toLocaleString('en-US') + '</b>' : '<small>Liquidity</small><b>' + fmt.money(r.liquidityUsd) + '</b>') + '</div><div><small>Volume</small><b>' + fmt.money(r.volume24h) + '</b></div><div><small>Mkt cap</small><b>' + fmt.money(r.marketCap) + '</b></div>' + riskPill(r.risk) + '</td>' +
      '<td class="c-act c-center">' + actsHtml(r) + '</td></tr>';
  }
  // Delegated star clicks inside a container
  function bindStars(root, after) {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-star]'); if (!b) return;
      var p = b.dataset.star.split('|'), on = watch.toggle(p[0], p[1], p[2]);
      if (on === 'blocked') return;
      b.classList.toggle('on', watch.has(p[0], p[1])); b.setAttribute('aria-pressed', watch.has(p[0], p[1]));
      toast(watch.has(p[0], p[1]) ? p[2] + ' added to Watchlist' : p[2] + ' removed from Watchlist');
      if (after) after();
    });
  }

  // SVG line/area chart. points: [{t, c}], opts: {height, up}
  function lineChart(el, pts, opts) {
    opts = opts || {};
    var w = el.clientWidth || 600, h = el.clientHeight || opts.height || 220;
    if (!pts || pts.length < 2) { el.innerHTML = '<div class="state-box" style="padding:60px 12px">No chart data for this range yet</div>'; return; }
    var vals = pts.map(function (p) { return p.c; }), mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var xy = pts.map(function (p, i) { return [(i / (pts.length - 1)) * (w - 8) + 2, h - 16 - ((p.c - mn) / (mx - mn || 1)) * (h - 36)]; });
    var line = xy.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var up = vals[vals.length - 1] >= vals[0], c = up ? 'var(--up)' : 'var(--down)', last = xy[xy.length - 1], id = 'g' + Math.random().toString(36).slice(2, 7);
    var grid = [0.25, 0.5, 0.75].map(function (g) { return '<line x1="0" x2="' + w + '" y1="' + (h * g).toFixed(0) + '" y2="' + (h * g).toFixed(0) + '" stroke="var(--line)" />'; }).join('');
    el.classList.add('cand-chart');
    el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Price chart"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".28"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' + grid +
      '<path d="' + line + ' L' + last[0].toFixed(1) + ' ' + h + ' L2 ' + h + ' Z" fill="url(#' + id + ')" stroke="none"/><path d="' + line + '" fill="none" stroke="' + c + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4" fill="' + c + '" stroke="var(--card)" stroke-width="2"/></svg><div class="chart-tip"></div>';
    var tip = $('.chart-tip', el), svg = $('svg', el);
    svg.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1))));
      tip.textContent = (opts.fmt ? opts.fmt(pts[i].c) : fmt.price(pts[i].c)) + ' · ' + (typeof pts[i].t === 'number' ? new Date(pts[i].t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : pts[i].t);
    });
    svg.addEventListener('mouseleave', function () { tip.textContent = ''; });
  }

  // Candlestick chart: each bar is one period (open, high, low, close), with volume underneath and the range high/low marked.
  // Short price label for chart axes: tiny prices use a subscript for the run of zeros, like $0.0₇547.
  function axisPrice(v) {
    if (v == null || !isFinite(v)) return '';
    if (v >= 0.01) return fmt.price(v);
    var z = Math.floor(-Math.log10(v)), SUB = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';
    if (z < 3) return '$' + v.toFixed(z + 4);
    var digits = String(Math.round(v * Math.pow(10, z + 4))).slice(0, 4);
    return '$0.0' + String(z).split('').map(function (d) { return SUB[+d]; }).join('') + digits;
  }
  function candleChart(el, cs, opts) {
    opts = opts || {};
    var w = el.clientWidth || 600, h = opts.height || 260;
    el.style.height = h + 'px';
    cs = (cs || []).filter(function (k) { return k && k.h != null && k.l != null; });
    if (cs.length < 2) { el.innerHTML = '<div class="state-box" style="padding:60px 12px">No chart data for this range yet</div>'; return; }
    var padR = 74, top = 18, volH = 40, ph = h - volH - 22 - top, pw = w - padR - 4;
    var hi = Math.max.apply(null, cs.map(function (k) { return k.h; })), lo = Math.min.apply(null, cs.map(function (k) { return k.l; })), span = hi - lo || hi * 0.02 || 1;
    var vmax = Math.max.apply(null, cs.map(function (k) { return k.v || 0; })) || 1;
    var y = function (v) { return top + (1 - (v - lo) / span) * ph; };
    var step = pw / cs.length, bw = Math.max(1.5, Math.min(14, step * 0.68));
    var body = '', grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (g) { var v = lo + span * (1 - g), yy = top + g * ph; grid += '<line x1="0" x2="' + pw + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--line)" stroke-dasharray="3 4"/><text x="' + (pw + 6) + '" y="' + (yy + 4).toFixed(1) + '" fill="var(--muted)" font-size="11.5" font-weight="400" font-family="inherit">' + axisPrice(v) + '</text>'; });
    cs.forEach(function (k, i) {
      var x = i * step + step / 2, up = k.c >= k.o, col = up ? 'var(--up)' : 'var(--down)';
      var yo = y(k.o), yc = y(k.c), bt = Math.min(yo, yc), bh = Math.max(1.5, Math.abs(yo - yc));
      body += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + y(k.h).toFixed(1) + '" y2="' + y(k.l).toFixed(1) + '" stroke="' + col + '" stroke-width="1.2"/>' +
        '<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + bt.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '" fill="' + col + '" rx="1"/>';
      if (k.v) body += '<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + (h - 22 - (k.v / vmax) * volH).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + ((k.v / vmax) * volH).toFixed(1) + '" fill="' + col + '" opacity=".28"/>';
    });
    var iHi = cs.findIndex(function (k) { return k.h === hi; }), iLo = cs.findIndex(function (k) { return k.l === lo; });
    var mark = function (i, v, txt) { var x = i * step + step / 2, anchorEnd = x > pw * 0.7; return '<text x="' + (anchorEnd ? x - 4 : x + 4).toFixed(1) + '" y="' + (y(v) + (txt === 'High' ? -4 : 12)).toFixed(1) + '" text-anchor="' + (anchorEnd ? 'end' : 'start') + '" fill="var(--muted)" font-size="11.5" font-weight="400" font-family="inherit">' + txt + ' ' + axisPrice(v) + '</text>'; };
    var last = cs[cs.length - 1], ly = y(last.c);
    body += mark(iHi, hi, 'High') + mark(iLo, lo, 'Low') + '<line x1="0" x2="' + pw + '" y1="' + ly.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="' + (last.c >= last.o ? 'var(--up)' : 'var(--down)') + '" stroke-dasharray="2 3" opacity=".7"/>' +
      '<rect x="' + pw + '" y="' + (ly - 9).toFixed(1) + '" width="' + (padR - 2) + '" height="18" rx="4" fill="' + (last.c >= last.o ? 'var(--up)' : 'var(--down)') + '"/><text x="' + (pw + 5) + '" y="' + (ly + 4).toFixed(1) + '" fill="#fff" font-size="11.5" font-weight="400" font-family="inherit" font-weight="700">' + axisPrice(last.c) + '</text>';
    el.classList.add('cand-chart');
    el.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Candlestick chart">' + grid + body + '</svg><div class="chart-tip"></div>';
    var tip = $('.chart-tip', el), svg = $('svg', el);
    svg.addEventListener('mousemove', function (e) {
      var r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(cs.length - 1, Math.floor(((e.clientX - r.left) / r.width) * w / step))), k = cs[i];
      tip.textContent = new Date(k.t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '  O ' + axisPrice(k.o) + '  H ' + axisPrice(k.h) + '  L ' + axisPrice(k.l) + '  C ' + axisPrice(k.c);
    });
    svg.addEventListener('mouseleave', function () { tip.textContent = ''; });
  }

  function errorBox(e, retry) {
    return '<div class="state-box"><h3>' + (e && e.status === 429 ? 'Slow down a moment' : 'Something went wrong') + '</h3><p>' + fmt.esc((e && e.message) || 'Please try again.') + '</p>' + (retry ? '<button class="btn sm" data-retry>Try again</button>' : '') + '</div>';
  }
  // Re-run fn every ms while the tab is visible
  function every(fn, ms) { setInterval(function () { if (!document.hidden) fn(); }, ms); }

  // ---------- chrome ----------
  function paintTheme() {
    var dark = document.documentElement.dataset.theme === 'dark', u = $('#themeBtn use');
    if (u) u.setAttribute('href', dark ? '#i-moon' : '#i-sun');
    $$('[data-theme-toggle]').forEach(function (b) { b.setAttribute('aria-checked', dark); });
  }
  // Only runs when the visitor picks a theme. Kept in the browser and in a one-year cookie set by our server,
  // because phones clear browser storage for sites that have not been opened for a while.
  function setTheme(t) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('dex-theme2', t); } catch (e) {}
    try { document.cookie = 'dex_theme=' + t + '; Path=/; Max-Age=31536000; SameSite=Lax'; } catch (e) {}
    fetch('/api/theme', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: t }), keepalive: true }).catch(function () {});
    paintTheme();
    document.dispatchEvent(new CustomEvent('dex:theme', { detail: t }));
  }
  function paintChain() {
    var sel = $('#chainSelect'), dot = $('#chainDot');
    if (sel) sel.value = view;
    if (dot) dot.style.background = view === 'all' ? '#0b7d37' : CHAINS[chain].color;
  }
  function setNav(open) { document.body.classList.toggle('nav-open', open); }

  function bindSearch() {
    var input = $('#globalSearch'), pop = $('#searchPop'), timer, seq = 0;
    if (!input) return;
    function hide() { pop.hidden = true; document.body.classList.remove('search-open'); }
    function row(r) {
      return '<a class="sp-row" href="' + tokenUrl(r.chain, r.address) + '">' + avatar(r, 'tok-ic') +
        '<span class="sp-txt"><b>' + fmt.esc(r.name) + '</b><small>' + fmt.esc(r.symbol) + ' · ' + (CHAINS[r.chain] ? CHAINS[r.chain].name : r.chain) + (r.liquidityUsd != null ? ' · ' + fmt.money(r.liquidityUsd) + ' liquidity' : '') + '</small></span>' +
        (r.change24h != null ? '<span class="' + (r.change24h >= 0 ? 'up' : 'down') + '" style="font-weight:600;font-size:13px">' + fmt.pct(r.change24h) + '</span>' : '') + '</a>';
    }
    function adLine() { var a = ads.pick(); return a ? row(a).replace('class="sp-row"', 'class="sp-row sp-ad" rel="sponsored"').replace('</a>', '<span class="ad-tag">Ad</span></a>') : ''; }
    function render(rows, q) {
      pop.innerHTML = adLine() + (rows.length ? rows.map(row).join('') : '<div class="sp-empty">No tokens found for “' + fmt.esc(q) + '”</div>');
      pop.hidden = false;
    }
    // Before anything is typed, show what is trending.
    function suggest() {
      if (input.value.trim().length >= 2) return;
      ads.ready().then(function () { return api('tokens?chain=all&tab=trending'); }).then(function (r) {
        if (input.value.trim().length >= 2 || document.activeElement !== input) return;
        pop.innerHTML = adLine() + '<div class="sp-h">Trending now</div>' + r.rows.slice(0, 6).map(row).join(''); pop.hidden = false;
      }).catch(function () {});
    }
    input.addEventListener('focus', suggest);
    input.addEventListener('input', function () {
      var q = input.value.trim(); clearTimeout(timer);
      if (q.length < 2) { seq++; pop.hidden = true; return suggest(); }
      timer = setTimeout(function () {
        var my = ++seq;
        pop.innerHTML = '<div class="sp-empty">Searching…</div>'; pop.hidden = false;
        api('search?q=' + encodeURIComponent(q)).then(function (r) { if (my === seq) render(r.results, q); }).catch(function () { if (my === seq) { pop.innerHTML = '<div class="sp-empty">Search is unavailable right now</div>'; } });
      }, 300);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { var a = $('.sp-row:not(.sp-ad)', pop); if (a) { location.href = a.getAttribute('href'); } }
      if (e.key === 'Escape') { hide(); input.blur(); }
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('#gSearch')) hide(); });
  }

  function bindChrome() {
    var menu = $('#menuBtn'), close = $('#closeMenu'), scrim = $('#scrim'), more = $('#bnMore');
    if (menu) menu.addEventListener('click', function () { setNav(true); });
    if (close) close.addEventListener('click', function () { setNav(false); });
    if (scrim) scrim.addEventListener('click', function () { setNav(false); });
    if (more) more.addEventListener('click', function (e) { if (window.matchMedia('(max-width: 1024px)').matches) { e.preventDefault(); setNav(true); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setNav(false); closeModal(); var m = $('#acctMenu'); if (m) m.hidden = true; } });

    var tb = $('#themeBtn');
    if (tb) tb.addEventListener('click', function () { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); });
    paintTheme();
    $$('[data-theme-toggle]').forEach(function (b) { b.addEventListener('click', function () { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); }); });
    // Another tab changed it, or the phone brought back an old copy of this page.
    function resync() { var t = window.__dexTheme && window.__dexTheme(); if (t && t !== document.documentElement.dataset.theme) { document.documentElement.dataset.theme = t; paintTheme(); document.dispatchEvent(new CustomEvent('dex:theme', { detail: t })); } }
    window.addEventListener('storage', function (e) { if (e.key === 'dex-theme2') resync(); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) resync(); });

    var sel = $('#chainSelect');
    if (sel) sel.insertAdjacentHTML('beforeend', ENABLED.map(function (k) { return '<option value="' + k + '">' + CHAINS[k].name + '</option>'; }).join(''));
    var sb = $('#searchBtn');
    if (sb) sb.addEventListener('click', function (e) { e.stopPropagation(); document.body.classList.add('search-open'); $('#globalSearch').focus(); });
    if (sel) sel.addEventListener('change', function () { view = sel.value; if (view !== 'all') { chain = view; store.set('dex-real', chain); } store.set('dex-chain', view); paintChain(); document.dispatchEvent(new CustomEvent('dex:chain', { detail: chain })); });
    paintChain();

    var ab = $('#acctBtn'), am = $('#acctMenu');
    if (ab) ab.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!user) return authModal('login');
      am.hidden = !am.hidden; ab.setAttribute('aria-expanded', !am.hidden);
    });
    document.addEventListener('click', function (e) { if (am && !e.target.closest('.acct-wrap')) am.hidden = true; });

    bindSearch();
    syncCounts();
  }

  // ---------- alerts (evaluated against live quotes while a page is open) ----------
  var alerts = {
    rules: function () { return store.get('dex-alerts', []); },
    save: function (r) { store.set('dex-alerts', r); },
    test: function (rule, q) {
      if (!q || q.noPair) return false;
      var v = Number(rule.value);
      switch (rule.cond) {
        case 'priceAbove': return q.priceUsd != null && q.priceUsd > v;
        case 'priceBelow': return q.priceUsd != null && q.priceUsd < v;
        case 'mcapAbove': return q.marketCap != null && q.marketCap > v;
        case 'mcapBelow': return q.marketCap != null && q.marketCap < v;
        case 'changeAbove': return q.change24h != null && q.change24h > v;
        case 'signalAbove': return q.signal != null && q.signal > v;
        case 'liqBelow': return q.liquidityUsd != null && q.liquidityUsd < v;
        case 'riskHigh': return Boolean(q.risk && q.risk.level === 'high');
      }
      return false;
    },
    // Resolves to [{rule, quote, hit}]
    evaluate: function (rules) {
      rules = (rules || alerts.rules()).filter(function (r) { return r.on; });
      if (!rules.length) return Promise.resolve([]);
      var seen = {}, toks = [];
      rules.forEach(function (r) { var k = r.chain + ':' + r.address.toLowerCase(); if (!seen[k]) { seen[k] = 1; toks.push({ chain: r.chain, address: r.address }); } });
      return api('quotes', { body: { tokens: toks } }).then(function (res) {
        var by = {}; res.rows.forEach(function (x) { by[x.chain + ':' + x.address.toLowerCase()] = x; });
        return rules.map(function (r) { var q = by[r.chain + ':' + r.address.toLowerCase()]; return { rule: r, quote: q, hit: alerts.test(r, q) }; });
      });
    }
  };
  var ALERT_TXT = {
    priceAbove: function (v) { return 'price is above ' + fmt.price(v); }, priceBelow: function (v) { return 'price is below ' + fmt.price(v); },
    mcapAbove: function (v) { return 'market cap is above ' + fmt.money(v); }, mcapBelow: function (v) { return 'market cap is below ' + fmt.money(v); },
    changeAbove: function (v) { return '24h change is above ' + v + '%'; }, signalAbove: function (v) { return 'signal is above ' + v; },
    liqBelow: function (v) { return 'liquidity is below ' + fmt.money(v); }, riskHigh: function () { return 'risk is now High'; }
  };
  // Checks every rule on every page, so an alert fires wherever you are on the site. Resolves to the results.
  function checkAlerts() {
    var b = $('#alertBadge');
    if (!alerts.rules().some(function (r) { return r.on; })) { if (b) b.hidden = true; return Promise.resolve([]); }
    return alerts.evaluate().then(function (res) {
      var all = alerts.rules(), feed = store.get('dex-feed', []), changed = false;
      res.forEach(function (x) {
        var rule = all.filter(function (r) { return r.id === x.rule.id; })[0]; if (!rule) return;
        if (x.hit && !rule.fired) {
          rule.fired = Date.now(); changed = true;
          var msg = rule.symbol + ': ' + ALERT_TXT[rule.cond](rule.value), now = 'Now ' + fmt.price(x.quote.priceUsd) + ' (' + fmt.pct(x.quote.change24h) + ' in 24h).';
          feed.unshift({ t: rule.fired, c: 'good', i: '#i-bell', title: msg, d: now });
          toast('Alert: ' + msg);
          try { if (window.Notification && Notification.permission === 'granted') new Notification('Dex Eyes alert', { body: msg + '. ' + now, icon: '/assets/brand/icon-192.png', tag: 'dex-' + rule.id }); } catch (e) {}
        } else if (x.quote && !x.hit && rule.fired) { rule.fired = 0; changed = true; }
        x.rule = rule;
      });
      if (changed) { alerts.save(all); store.set('dex-feed', feed.slice(0, 30)); }
      var n = res.filter(function (x) { return x.hit; }).length;
      if (b) { b.textContent = n; b.hidden = n === 0; }
      return res;
    });
  }
  alerts.check = checkAlerts;
  function watchAlerts() {
    if (document.body.dataset.page === 'alerts') return; // that page runs its own timer
    var go = function () { checkAlerts().catch(function () {}); };
    go(); setInterval(go, 60000);
  }

  // ---------- ads: $EYES plus tokens with a running boost. Every placement says "Ad". ----------
  var ads = (function () {
    var list = [], cfg = { popup: false, lists: false }, loading = null, turn = 0;
    try { turn = Number(sessionStorage.getItem('dex-ad-turn')) || 0; } catch (e) {}
    function load() { return loading || (loading = api('ads').then(function (r) { list = r.ads || []; cfg = r; }).catch(function () { loading = null; })); }
    // Takes turns so each sponsor gets a fair share. Never advertises the token you are already looking at.
    function pick() {
      var here = new URLSearchParams(location.search).get('address'), l = list.filter(function (a) { return !here || a.address.toLowerCase() !== here.toLowerCase(); });
      if (!cfg.lists || !l.length) return null;
      var a = l[turn % l.length]; turn++;
      try { sessionStorage.setItem('dex-ad-turn', turn); } catch (e) {}
      return a;
    }
    function chg(a) { return a.change24h == null ? '' : '<span class="' + (a.change24h >= 0 ? 'up' : 'down') + '">' + fmt.pct(a.change24h) + '</span>'; }
    function card(a) {
      return '<div class="ad-card">' + avatar(a, 'tok-ic') + '<div class="tx"><b><span class="nm">' + fmt.esc(a.name) + '</span><span class="ad-tag">Ad</span></b><small>' + fmt.esc(a.symbol) + ' on ' + fmt.esc((CHAINS[a.chain] || {}).name || a.chain) + (a.priceUsd != null ? ' · ' + fmt.price(a.priceUsd) + ' ' + chg(a) : '') + '</small></div>' +
        '<a class="btn ghost sm" rel="sponsored" href="' + tokenUrl(a.chain, a.address) + '">View token</a></div>';
    }
    function slots() { $$('[data-ad-slot]').forEach(function (el) { var a = pick(); el.innerHTML = a ? card(a) : ''; el.hidden = !a; }); }
    // At most 4 a session, 3 minutes apart, never over a dialog or while someone is paying.
    var MAX = 4, GAP = 180000, FIRST = 12000;
    function pop() {
      var st; try { st = JSON.parse(sessionStorage.getItem('dex-ad-pop2') || '{"n":0,"t":0}'); } catch (e) { return; }
      if (!cfg.popup || st.n >= MAX || Date.now() - st.t < GAP || document.hidden || $('.ad-pop') || $('#modalWrap') || document.body.classList.contains('nav-open') || document.body.classList.contains('search-open')) return;
      if (/^\/(boost|list-token|pro|account|admin|settings)/.test(location.pathname)) return;
      var was = cfg.lists; cfg.lists = true; var a = pick(); cfg.lists = was; if (!a) return;
      var el = document.createElement('aside'); el.className = 'ad-pop'; el.setAttribute('aria-label', 'Advertisement');
      el.innerHTML = '<div class="ad-pop-h"><span class="ad-tag">Ad</span>Trending on Dex Eyes<a href="/boost">Advertise</a><button type="button" aria-label="Close ad"><svg><use href="#i-x"/></svg></button></div>' +
        '<div class="ad-pop-b">' + avatar(a, 'tok-ic') + '<div><span class="nm">' + fmt.esc(a.name) + '</span><small>' + fmt.esc(a.symbol) + ' on ' + fmt.esc((CHAINS[a.chain] || {}).name || a.chain) + '</small></div>' + (a.priceUsd != null ? '<div class="pr">' + fmt.price(a.priceUsd) + chg(a) + '</div>' : '') + '</div>' +
        '<a class="btn" rel="sponsored" href="' + tokenUrl(a.chain, a.address) + '">View ' + fmt.esc(a.symbol) + '</a>';
      document.body.appendChild(el);
      $('button', el).addEventListener('click', function () { el.remove(); });
      try { sessionStorage.setItem('dex-ad-pop2', JSON.stringify({ n: st.n + 1, t: Date.now() })); } catch (e) {}
    }
    function start() { load().then(function () { slots(); setTimeout(pop, FIRST); setInterval(pop, 30000); }); }
    return { ready: load, pick: pick, start: start };
  })();

  function init() {
    bindChrome();
    getConfig().then(function (c) { syncCounts(); showAnnouncement(c); setTimeout(welcomeAuth, 1500); }).catch(function () {});
    ready();
    ads.start();
    watchAlerts();
  }

  function socialName(type) { var k = String(type || '').toLowerCase(); return { twitter: 'X', x: 'X', tiktok: 'TikTok', youtube: 'YouTube', github: 'GitHub' }[k] || k.charAt(0).toUpperCase() + k.slice(1); }
  window.DEX = {
    socialName: socialName,
    $: $, $$: $$, store: store, fmt: fmt, api: api, config: getConfig, price: price, loadCards: loadCards, uploadLogo: uploadLogo, bindLogoUpload: bindLogoUpload, CHAINS: CHAINS, ENABLED: ENABLED, marks: marks, ads: ads,
    chain: function () { return chain; }, view: function () { return view; }, setChain: function (c) { chain = c; view = c; store.set('dex-chain', c); store.set('dex-real', c); paintChain(); },
    user: function () { return user; }, ready: ready, isPro: isPro, limit: limit, loadUser: loadUser, setUser: setUser,
    authModal: authModal, requireLogin: requireLogin, needPro: needPro, modal: modal, closeModal: closeModal, toast: toast,
    isAddr: isAddr, alerts: alerts, watch: watch, avatar: avatar, imgFail: imgFail, imgOk: imgOk, setTheme: setTheme, riskPill: riskPill, ring: ring, chainTag: chainTag, tokenUrl: tokenUrl, copy: copy, signalColor: signalColor,
    loadingRows: loadingRows, rowHtml: rowHtml, actsHtml: actsHtml, bindStars: bindStars, lineChart: lineChart, candleChart: candleChart, stockAvatar: stockAvatar, fxAvatar: fxAvatar, errorBox: errorBox, every: every,
    on: function (ev, fn) { document.addEventListener('dex:' + ev, fn); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
