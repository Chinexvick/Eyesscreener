(function () {
  'use strict';
  var D = window.DEX, $ = D.$;
  function count(k) { var v = D.store.get(k, k === 'dex-academy' ? {} : []); return Array.isArray(v) ? v.length : Object.keys(v).filter(function (x) { return v[x]; }).length; }
  function paint() {
    $('#sWatch').textContent = count('dex-watch') + ' saved token(s)'; $('#sAlerts').textContent = count('dex-alerts') + ' alert(s)'; $('#sAcad').textContent = count('dex-academy') + ' lesson(s) complete';
    D.$$('#sTheme button').forEach(function (b) { b.classList.toggle('active', b.dataset.t === document.documentElement.dataset.theme); });
  }
  $('#sTheme').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; document.documentElement.dataset.theme = b.dataset.t; try { localStorage.setItem('dex-theme', b.dataset.t); } catch (x) {} paint(); });
  D.$$('[data-clear]').forEach(function (b) { b.addEventListener('click', function () { try { localStorage.removeItem(b.dataset.clear); } catch (e) {} paint(); D.toast('Cleared'); }); });
  var sel = $('#sChain'); sel.innerHTML = Object.keys(D.CHAINS).map(function (k) { return '<option value="' + k + '">' + D.CHAINS[k].name + '</option>'; }).join(''); sel.value = D.chain();
  sel.addEventListener('change', function () { D.setChain(sel.value); D.toast('Default chain saved'); });
  paint();
})();
