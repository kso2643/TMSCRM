/* ══════════════════════════════════════════════════════════════════════
   quote-history.js (v11.91) — Quotations page (TMS and APJ forms).

   For every item row: the prices this item was quoted at to this customer
   before — quotation no. · date · list price − discount = net — in a
   dropdown under the row. Picking one puts its price and discount in the
   row (they stay editable). A row with an empty price takes the latest
   quotation's price by itself. Save is stopped while any item has no price
   (the API refuses it too).

   Uses GET /api/orders/quoted-prices (OrderController::quotedPrices).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  var cache = {};          // 'customerId|CODE' → [] | null (asking)
  var waiting = {};        // key → [callbacks]

  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rs(n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function dmy(d) { var x = new Date(String(d || '').slice(0, 10) + 'T00:00:00'); return isNaN(x) ? '' : x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function app(co) { return document.getElementById('app-' + co); }
  function fieldOf(co, id) { var a = app(co); return a ? a.querySelector('[id="' + id + '"]') : null; }
  function customerOf(co) { var f = fieldOf(co, 'to-customerId'); return f ? String(f.value || '').trim() : ''; }
  function thisNo(co) { var f = fieldOf(co, 'meta-no'); return f ? String(f.value || '').trim() : ''; }

  function css() {
    if (document.getElementById('qh-css')) return;
    var s = document.createElement('style'); s.id = 'qh-css';
    s.textContent = [
      '.qh-line{grid-column:1/-1;grid-row:3;min-width:0;max-width:100%;box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:6px 10px 8px;font:12px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#475569}',
      '.qh-line b{color:#0f172a;font-weight:600}.qh-sel{flex:1 1 220px;width:0;max-width:100%;min-width:140px;border:1px solid #cbd5e1;border-radius:6px;padding:3px 6px;font:12px inherit;background:#fff;color:#0f172a}',
      '.qh-ok{color:#15803d;font-weight:600}.qh-chg{color:#b45309;font-weight:600}.qh-none{color:#64748b}.qh-need{color:#b91c1c;font-weight:600}',
      '.item-row input.qh-miss{border-color:#dc2626!important;box-shadow:0 0 0 2px rgba(220,38,38,.15)!important}',
      '@media (max-width:900px){.qh-line{grid-row:auto}}',
      /* the totals under the items ran off a phone screen */
      '@media (max-width:600px){#app-tms .total-bar{flex-wrap:wrap;gap:8px 12px;justify-content:flex-start}#app-tms .total-bar .value{min-width:0}}',
      '#app-apj .qh-line{color:#94a3b8}#app-apj .qh-line b{color:#e2e8f0}#app-apj .qh-sel{background:#0a1628;color:#e2e8f0;border-color:#334155}'
    ].join('\n');
    document.head.appendChild(s);
  }

  /** Past quotes for one code (callback gets the list, newest first). */
  function lookup(cust, code, cb) {
    var key = cust + '|' + code.toUpperCase();
    if (cache[key]) return cb(cache[key]);
    (waiting[key] = waiting[key] || []).push(cb);
    if (cache[key] === null) return;
    cache[key] = null;
    var q = encodeURIComponent(JSON.stringify([{ key: 'k', itemCode: code }]));
    fetch(API + '/api/orders/quoted-prices?customerId=' + encodeURIComponent(cust) + '&items=' + q, { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.json(); })
      .then(function (j) { return (j && j.data && j.data.prices && j.data.prices.k) || []; }, function () { return []; })
      .then(function (list) { cache[key] = list; var w = waiting[key] || []; delete waiting[key]; w.forEach(function (f) { f(list); }); });
  }

  function inputs(row) {
    var t = row.querySelectorAll('input[type="text"]');
    return { code: t[0], price: row.querySelector('input[placeholder="Price"]'), disc: row.querySelector('input[placeholder="0%"]') };
  }
  function setVal(inp, v) { if (!inp) return; inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); }

  /** Draws the "quoted before" line for one item row. */
  function paintRow(co, row) {
    var f = inputs(row); if (!f.code || !f.price) return;
    var line = row.querySelector('.qh-line');
    if (!line) { line = document.createElement('div'); line.className = 'qh-line'; row.appendChild(line); }
    var cust = customerOf(co), code = String(f.code.value || '').trim();
    var priced = Number(f.price.value) > 0;
    f.price.classList.toggle('qh-miss', !priced && row.__qhTried === true);
    if (!cust) { line.innerHTML = priced ? '' : '<span class="qh-none">Price required.</span>'; return; }
    if (!code) { line.innerHTML = priced ? '' : '<span class="qh-none">Price required — type the product code to see the prices quoted before.</span>'; return; }
    var sig = cust + '|' + code.toUpperCase();
    if (row.__qhSig !== sig) { row.__qhSig = sig; line.innerHTML = '<span class="qh-none">Looking for earlier quotations to this customer…</span>'; }
    lookup(cust, code, function (all) {
      if (row.__qhSig !== sig || !row.isConnected) return;
      var mine = thisNo(co).replace(/-R\d+$/, '');
      var list = all.filter(function (y) { return y.quotationNo.replace(/-R\d+$/, '') !== mine || !mine; });
      if (!list.length) { line.innerHTML = '<span class="qh-none">Not quoted to this customer before.</span>' + (Number(f.price.value) > 0 ? '' : ' <span class="qh-need">Enter the price.</span>'); return; }
      // empty price → the latest quotation's price and discount
      if (!(Number(f.price.value) > 0) && !row.__qhFilled) {
        row.__qhFilled = true; var y0 = list.filter(function (y) { return !y.revised; })[0] || list[0];
        setVal(f.price, y0.listPrice); if (f.disc) setVal(f.disc, y0.discount || '');
        row.__qhPick = y0.quotationNo;
      }
      var cur = -1;
      list.forEach(function (y, i) { if (cur < 0 && Number(y.listPrice) === Number(f.price.value) && Number(y.discount || 0) === Number((f.disc && f.disc.value) || 0) && (row.__qhPick ? y.quotationNo === row.__qhPick : true)) cur = i; });
      if (cur < 0) list.forEach(function (y, i) { if (cur < 0 && Number(y.listPrice) === Number(f.price.value) && Number(y.discount || 0) === Number((f.disc && f.disc.value) || 0)) cur = i; });
      var html = '<b>📄 Quoted before</b><select class="qh-sel" aria-label="Price from an earlier quotation"><option value="">Price from an earlier quotation…</option>' +
        list.map(function (y, i) { return '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + esc(y.quotationNo + ' · ' + dmy(y.date) + ' · ' + rs(y.listPrice) + (y.discount ? ' − ' + y.discount + '% = ' + rs(y.price) : '') + (y.revised ? ' · revised later' : '')) + '</option>'; }).join('') + '</select>';
      if (cur >= 0) html += '<span class="qh-ok">✓ same as ' + esc(list[cur].quotationNo) + '</span>';
      else if (Number(f.price.value) > 0) html += '<span class="qh-chg">new price (last quoted ' + rs(list[0].listPrice) + (list[0].discount ? ' − ' + list[0].discount + '%' : '') + ')</span>';
      else html += '<span class="qh-need">Enter the price.</span>';
      line.innerHTML = html;
      var sel = line.querySelector('select');
      sel.addEventListener('change', function () { var y = list[Number(sel.value)]; if (!y) return; row.__qhPick = y.quotationNo; setVal(f.price, y.listPrice); if (f.disc) setVal(f.disc, y.discount || ''); paintRow(co, row); });
    });
  }
  function paintAll(co) { var a = app(co); if (!a) return; a.querySelectorAll('#items-container .item-row').forEach(function (r) { paintRow(co, r); }); }

  function watch(co) {
    var a = app(co); if (!a) return;
    var box = a.querySelector('#items-container'); if (!box) return;
    var t;
    new MutationObserver(function (ms) {
      if (ms.every(function (m) { return [].every.call(m.addedNodes, function (n) { return n.classList && n.classList.contains('qh-line'); }); })) return;
      clearTimeout(t); t = setTimeout(function () { paintAll(co); }, 60);
    }).observe(box, { childList: true });
    var t2;
    box.addEventListener('input', function (e) {
      var row = e.target.closest && e.target.closest('.item-row'); if (!row) return;
      clearTimeout(t2); t2 = setTimeout(function () { paintRow(co, row); }, e.target === inputs(row).code ? 450 : 50);
    });
    // a customer picked / changed → look again
    var cf = fieldOf(co, 'to-customerId');
    if (cf) { var last = cf.value; setInterval(function () { if (cf.value !== last) { last = cf.value; a.querySelectorAll('.item-row').forEach(function (r) { r.__qhSig = ''; r.__qhFilled = false; }); paintAll(co); } }, 700); }
    paintAll(co);
  }

  /** Save is stopped while an item (with a code or description) has no price. */
  function missing(co) {
    var a = app(co), bad = [];
    if (!a) return bad;
    a.querySelectorAll('#items-container .item-row').forEach(function (row, i) {
      var t = row.querySelectorAll('input[type="text"]'); var f = inputs(row);
      var typed = (t[0] && t[0].value.trim()) || (t[1] && t[1].value.trim());
      if (typed && !(Number(f.price && f.price.value) > 0)) { bad.push((i + 1) + ' (' + (t[0].value.trim() || t[1].value.trim()).slice(0, 30) + ')'); row.__qhTried = true; if (f.price) f.price.classList.add('qh-miss'); }
    });
    return bad;
  }
  function guard(name, co) {
    var orig = window[name]; if (typeof orig !== 'function' || orig.__qh) return;
    var w = function () {
      var bad = missing(co);
      if (bad.length) {
        alert('Enter the price for every item before saving.\n\nMissing for item ' + bad.slice(0, 6).join(', ') + (bad.length > 6 ? ' …' : '') + '.');
        var first = app(co).querySelector('input.qh-miss'); if (first) { first.scrollIntoView({ block: 'center' }); first.focus(); }
        return;
      }
      return orig.apply(this, arguments);
    };
    w.__qh = true; window[name] = w;
  }

  function init() {
    css();
    watch('tms'); watch('apj');
    guard('tms_saveQuotation', 'tms'); guard('apj_saveQuotation', 'apj');
  }
  window.QuoteHistory = { missing: missing, refresh: function () { paintAll('tms'); paintAll('apj'); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 300); }); else setTimeout(init, 300);
})();
