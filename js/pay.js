/* Dex Eyes manual-payment UI: shows the wallet + exact amount, takes the transaction hash, polls until verified. */
(function () {
  'use strict';
  var D = window.DEX, $ = D.$, fmt = D.fmt;

  function statusView(o) {
    var map = {
      awaiting_payment: ['', 'Waiting for your payment', 'Send the exact amount, then paste the transaction hash below.', '#i-clock'],
      verifying: ['s-verifying', 'Verifying on BNB Chain…', o.detail || 'Checking your transaction.', '#i-refresh'],
      paid: ['s-paid', 'Payment confirmed', o.detail || 'Payment confirmed.', '#i-check'],
      failed: ['s-failed', 'We could not verify that payment', o.detail || 'Please check the details and try again.', '#i-alert'],
      expired: ['s-expired', 'This order has expired', 'Prices are locked for 60 minutes. Start a new order to continue.', '#i-x']
    };
    var m = map[o.status] || map.awaiting_payment;
    return '<div class="status-card ' + m[0] + '" role="status"><span class="ico">' + (o.status === 'verifying' ? '<span class="spin" style="width:20px;height:20px;border-width:2.5px"></span>' : '<svg><use href="' + m[3] + '"/></svg>') + '</span><div><h3>' + m[1] + '</h3><p>' + fmt.esc(m[2]) + (o.status === 'verifying' && o.confirmations ? ' (' + o.confirmations + '/' + o.requiredConfirmations + ' confirmations)' : '') + '</p></div></div>';
  }

  function mount(el, order, opts) {
    opts = opts || {};
    var timer = null, countdown = null, cur = order, done = false;
    var cur_ = function () { return cur; };

    function what(o) { if (o.kind === 'profile') return 'Token update: ' + (o.meta && (o.meta.symbol || o.meta.name) || ''); if (o.kind === 'trending') return 'Trending boost: ' + (o.meta && (o.meta.symbol || o.meta.name) || '') + ' · ' + ({ tr_3h: '3 hours', tr_6h: '6 hours', tr_12h: '12 hours', tr_24h: '24 hours' }[o.plan] || ''); return o.kind === 'pro' ? 'Dex Eyes ' + (o.plan === 'pro_1m' ? 'Pro · 1 month' : o.plan === 'pro_3m' ? 'Pro · 3 months' : 'Pro · 12 months') : 'Token listing: ' + (o.meta && (o.meta.symbol || o.meta.name) || ''); }

    function draw() {
      var o = cur, active = o.status === 'awaiting_payment' || o.status === 'failed' || o.status === 'verifying';
      el.innerHTML =
        '<div class="stepper"><span class="done"><i><svg style="width:13px;height:13px"><use href="#i-check"/></svg></i>Choose</span><span class="' + (o.status === 'paid' ? 'done' : 'on') + '"><i>' + (o.status === 'paid' ? '<svg style="width:13px;height:13px"><use href="#i-check"/></svg>' : '2') + '</i>Send &amp; verify</span><span class="' + (o.status === 'paid' ? 'on done' : '') + '"><i>' + (o.status === 'paid' ? '<svg style="width:13px;height:13px"><use href="#i-check"/></svg>' : '3') + '</i>Done</span></div>' +
        (o.status === 'paid' ? '' : '<div class="pay-grid"><div class="card pay-box"><h3 style="margin:0 0 4px;font-size:15px">1. Send ' + o.currency + ' on BNB Smart Chain</h3>' +
          '<p class="note" style="margin:0 0 12px">' + fmt.esc(what(o)) + ' · $' + o.usd.toFixed(2) + '</p>' +
          '<div class="amount-big">' + o.expectedAmount + ' <small>' + o.currency + (o.currency === 'USDT' ? ' (BEP-20)' : '') + '</small></div>' +
          '<p class="note" style="margin:6px 0 14px">' + (o.currency === 'BNB' ? 'Locked rate: 1 BNB = $' + o.quoteRate.toFixed(2) + '. ' : o.currency === 'EYES' ? 'Locked rate: $1 = ' + Number(o.quoteRate).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' EYES, set when you created this order. ' : '') + 'We accept payments within $1 of the amount, over or under.</p>' +
          (o.currency === 'EYES' ? '<div class="warn-box" style="margin:0 0 12px">Send only the <b>official $EYES</b> token, contract <span class="mono" style="word-break:break-all">' + fmt.esc(o.tokenContract) + '</span>. Tokens with the same name from another contract are not accepted.</div>' : '') +
          '<div class="small muted" style="margin-bottom:6px">To this address</div>' +
          '<div class="addr-box"><span id="payAddr">' + fmt.esc(o.payTo) + '</span><button type="button" id="copyPay">Copy</button></div>' +
          '<div class="warn-box" style="margin-top:14px"><b>Important:</b> send only on <b>BNB Smart Chain (BEP-20)</b>, from the wallet <span class="mono">' + fmt.short(o.payer) + '</span> you entered. Payments from other wallets or other networks can\'t be matched. This order expires in <b id="cd">—</b>.</div></div>' +
          '<div class="card pay-box"><h3 style="margin:0 0 10px;font-size:15px">2. Paste your transaction hash</h3>' +
          '<form id="txForm" autocomplete="off"><label class="field" style="margin-bottom:10px"><span>Wallet you paid from</span><input class="input mono" id="txPayer" value="' + fmt.esc(o.payer || '') + '" ' + (o.status === 'verifying' ? 'readonly' : '') + ' spellcheck="false" autocomplete="off" /></label><label class="field"><span>Transaction hash</span><input class="input mono" id="txHash" placeholder="0x…" value="' + fmt.esc(o.txHash || '') + '" ' + (o.status === 'verifying' ? 'readonly' : '') + ' spellcheck="false" /></label>' +
          '<p class="form-err" id="txErr" hidden style="margin-top:10px"></p>' +
          '<button class="btn wide-btn" type="submit" id="txGo" style="margin-top:12px"' + (o.status === 'verifying' ? ' disabled' : '') + '>Verify payment</button></form>' +
          '<p class="note" style="margin:12px 0 0">Find the hash in your wallet under the transaction, or on <a href="https://bscscan.com" target="_blank" rel="noopener" style="text-decoration:underline">BscScan</a>. Verification takes a few seconds once the transaction has 3 confirmations.</p></div></div>') +
        '<div style="margin-top:14px" id="statusBox">' + (o.status === 'awaiting_payment' && !o.txHash ? '' : statusView(o)) + '</div>' +
        (o.status === 'paid' ? '<div class="row" style="margin-top:14px;gap:10px">' + (opts.doneHtml ? opts.doneHtml(o) : '') + '</div>' : '') +
        (o.status === 'expired' ? '<div class="row" style="margin-top:14px"><button class="btn" id="payRestart">Start a new order</button></div>' : '');
      bind();
      if (o.status === 'paid' && opts.afterRender) opts.afterRender(o);
    }

    function bind() {
      var cp = $('#copyPay', el); if (cp) cp.addEventListener('click', function () { D.copy(cur.payTo); });
      var f = $('#txForm', el);
      if (f) f.addEventListener('submit', function (e) {
        e.preventDefault(); var err = $('#txErr', el), go = $('#txGo', el); err.hidden = true;
        var h = $('#txHash', el).value.trim(); go.disabled = true; go.textContent = 'Verifying…';
        D.api('orders/' + cur.id + '/tx', { body: { txHash: h, payer: ($('#txPayer', el) || {}).value } }).then(function (r) { update(r.order); }).catch(function (x) { err.textContent = x.message; err.hidden = false; go.disabled = false; go.textContent = 'Verify payment'; });
      });
      var rs = $('#payRestart', el); if (rs) rs.addEventListener('click', function () { if (opts.onRestart) opts.onRestart(); });
      tick();
    }

    function tick() {
      clearInterval(countdown);
      var cd = $('#cd', el); if (!cd) return;
      function t() { var ms = new Date(cur.expiresAt) - Date.now(); if (ms <= 0) { cd.textContent = 'now'; return; } cd.textContent = Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0'); }
      t(); countdown = setInterval(t, 1000);
    }

    function update(o) {
      var prev = cur.status; cur = o; draw();
      if (o.status === 'verifying') poll(); else clearTimeout(timer);
      if (o.status === 'paid' && !done) { done = true; clearTimeout(timer); clearInterval(countdown); D.loadUser(); if (opts.onPaid) opts.onPaid(o); }
    }
    function poll() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        D.api('orders/' + cur.id).then(function (r) { if (r.order.status !== cur.status || r.order.confirmations !== cur.confirmations || r.order.detail !== cur.detail) update(r.order); else poll(); }).catch(function () { poll(); });
      }, 3000);
    }
    draw(); if (cur.status === 'verifying') poll();
    return { stop: function () { clearTimeout(timer); clearInterval(countdown); } };
  }
  window.DexPay = { mount: mount };
})();
