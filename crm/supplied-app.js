/* supplied-app.js — Orders → 📦 Supplied master (v11.66).
   What we supplied to which customer, and when: items marked supplied on the Orders page plus old
   supplies uploaded from the Excel template (⬇ Template / ⬆ Upload Excel next to the title, by
   bulk-import.js). Item lines, customer-wise and item-wise views; filters; Excel. */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function api(method, path, body) {
    var h = { Authorization: 'Bearer ' + (token() || '') }; if (body) h['Content-Type'] = 'application/json';
    return fetch(API + '/api' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) location.href = '/login/';
        if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed (' + r.status + ')');
        return j;
      });
    });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function money(v) { return v == null || v === '' ? '—' : '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function short(v) { v = Number(v) || 0; var a = Math.abs(v); return a >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + ' L' : '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
  function dmy(s) { var d = new Date(String(s || '').slice(0, 10) + 'T00:00:00'); return isNaN(d) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
  function qty(v) { return Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function toast(m, bad) { var t = el('div', { class: 'sm-toast' + (bad ? ' bad' : ''), text: m }); document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3500); }

  function css() {
    var st = document.createElement('style');
    st.textContent = [
      '.sm-head{display:flex;flex-wrap:wrap;gap:.6rem;align-items:flex-start;justify-content:space-between;margin-bottom:.8rem}.sm-head p{margin:.2rem 0 0;color:#64748b;font-size:.85rem}',
      '.sm-bar{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-bottom:.8rem}.sm-bar input,.sm-bar select{border:1px solid #cbd5e1;border-radius:.5rem;padding:.42rem .6rem;font-size:.85rem;background:#fff;color:inherit}',
      '.dark .sm-bar input,.dark .sm-bar select{background:#0f172a;border-color:#334155}.sm-bar input[type=search]{flex:1 1 180px}',
      '.sm-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.7rem;margin-bottom:.9rem}',
      '.sm-kpi{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;padding:.8rem 1rem}.dark .sm-kpi{background:#1e293b;border-color:#334155}',
      '.sm-kpi span{display:block;font-size:.72rem;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.03em}.sm-kpi b{display:block;font-size:1.4rem;margin-top:.15rem;font-variant-numeric:tabular-nums}.sm-kpi small{color:#64748b;font-size:.76rem}',
      '.sm-tabs{display:flex;gap:.2rem;border-bottom:1px solid #e2e8f0;margin-bottom:.8rem;overflow-x:auto}.sm-tabs button{border:0;background:none;padding:.55rem .9rem;font-weight:600;font-size:.88rem;color:#64748b;border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap}',
      '.sm-tabs button.on{color:#1e3a8a;border-bottom-color:#f08a24}.dark .sm-tabs button.on{color:#93c5fd}',
      '.sm-card{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;overflow:hidden}.dark .sm-card{background:#1e293b;border-color:#334155}',
      '.sm-tw{overflow-x:auto}.sm-t{width:100%;border-collapse:collapse;font-size:.83rem}.sm-t th{text-align:left;font-size:.7rem;text-transform:uppercase;letter-spacing:.03em;color:#64748b;padding:.55rem .6rem;border-bottom:1px solid #e2e8f0;background:#f8fafc;white-space:nowrap}',
      '.dark .sm-t th{background:#0f172a;border-color:#334155}.sm-t td{padding:.5rem .6rem;border-bottom:1px solid #f1f5f9;vertical-align:top}.dark .sm-t td{border-color:#334155}.sm-t .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.sm-t .sub{color:#64748b;font-size:.74rem}.sm-t tr.click{cursor:pointer}.sm-t tr.click:hover td{background:rgba(32,112,192,.06)}.sm-t tfoot td{font-weight:700;border-top:2px solid #e2e8f0}',
      '.sm-b{display:inline-block;padding:.05rem .45rem;border-radius:999px;font-size:.68rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent);white-space:nowrap}',
      '.sm-btn{display:inline-flex;align-items:center;gap:.3rem;border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:.55rem;padding:.42rem .8rem;font-size:.84rem;font-weight:600;cursor:pointer;text-decoration:none}.sm-btn:hover{background:#f1f5f9}',
      '.dark .sm-btn{background:#1e293b;border-color:#334155;color:#e2e8f0}.sm-btn.sm{padding:.15rem .45rem;font-size:.75rem}.sm-btn.red{color:#b91c1c;border-color:#fecaca}',
      '.sm-empty{padding:2rem 1rem;text-align:center;color:#64748b}.sm-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#0f766e;color:#fff;padding:.6rem 1rem;border-radius:.6rem;z-index:99999;font-size:.85rem}.sm-toast.bad{background:#b91c1c}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var f = { from: '', to: '', customer: '', q: '', firm: '', source: '' }, view = 'lines', D = null, root;
  try { var sv = JSON.parse(sessionStorage.getItem('sm-f') || 'null'); if (sv) f = Object.assign(f, sv); view = sessionStorage.getItem('sm-view') || 'lines'; } catch (e) {}
  if (location.hash === '#regular') view = 'regular';   // v11.76: from the "low stock for key customers" alert
  var R = null, keyOnly = false;
  function qs() { return Object.keys(f).filter(function (k) { return f[k]; }).map(function (k) { return k + '=' + encodeURIComponent(f[k]); }).join('&'); }
  function save() { try { sessionStorage.setItem('sm-f', JSON.stringify(f)); sessionStorage.setItem('sm-view', view); } catch (e) {} }

  function mount(content) {
    css();
    root = content;
    content.appendChild(el('div', { class: 'sm-head' }, [
      el('div', {}, [el('h1', { class: 'page-title', text: 'Supplied master' }),
        el('p', { text: 'What we supplied to each customer and when — items supplied on the Orders page, plus old supplies uploaded from the Excel template.' })]),
      el('div', { style: 'display:flex;gap:.4rem;flex-wrap:wrap' }, [
        el('a', { class: 'sm-btn', href: '/orders/', text: '← Orders' }),
        el('button', { class: 'sm-btn', type: 'button', id: 'sm-export', text: '⤓ Excel', onclick: exportXlsx })])
    ]));
    var bar = el('div', { class: 'sm-bar', id: 'sm-bar' });
    function inp(k, attrs) { var x = el('input', Object.assign({ value: f[k] }, attrs)); var t; x.addEventListener(attrs.type === 'search' ? 'input' : 'change', function () { clearTimeout(t); t = setTimeout(function () { f[k] = x.value.trim(); save(); load(); }, attrs.type === 'search' ? 350 : 0); }); return x; }
    function sel(k, opts, label) { var x = el('select', { 'aria-label': label }, opts.map(function (o) { return el('option', { value: o[0], text: o[1] }); })); x.value = f[k]; x.onchange = function () { f[k] = x.value; save(); load(); }; return x; }
    bar.appendChild(inp('customer', { type: 'search', placeholder: 'Customer…', 'data-sm-customer': '1' }));
    bar.appendChild(inp('q', { type: 'search', placeholder: 'Item code, product, brand, invoice / order no…', 'data-sm-q': '1' }));
    bar.appendChild(el('label', { style: 'font-size:.8rem;color:#64748b' }, ['From ', inp('from', { type: 'date', 'data-sm-from': '1' })]));
    bar.appendChild(el('label', { style: 'font-size:.8rem;color:#64748b' }, ['To ', inp('to', { type: 'date', 'data-sm-to': '1' })]));
    bar.appendChild(sel('firm', [['', 'TMS & APJ'], ['TMS', 'TMS'], ['APJ', 'APJ']], 'Company'));
    bar.appendChild(sel('source', [['', 'Orders + uploaded'], ['ORDER', 'From the Orders page'], ['UPLOAD', 'Uploaded (old data)']], 'From'));
    bar.appendChild(el('button', { class: 'sm-btn', type: 'button', text: 'Clear', onclick: function () { f = { from: '', to: '', customer: '', q: '', firm: '', source: '' }; save(); clear(root); mount(root); } }));
    content.appendChild(bar);
    content.appendChild(el('div', { id: 'sm-body' }, [el('div', { class: 'sm-empty', text: 'Loading…' })]));
    load();
  }
  function load() {
    var body = document.getElementById('sm-body');
    body.style.opacity = '.6';
    api('GET', '/supplied?' + qs()).then(function (j) { D = j.data; body.style.opacity = ''; draw(); })
      .catch(function (e) { body.style.opacity = ''; clear(body).appendChild(el('div', { class: 'sm-empty', text: e.message })); });
  }
  function exportXlsx() {
    fetch(API + '/api/supplied/export?' + qs(), { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) { if (!r.ok) throw new Error('Download failed'); return r.blob(); }).then(function (b) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'supplied-master-' + new Date().toISOString().slice(0, 10) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
    }).catch(function (e) { toast(e.message, true); });
  }

  /* v11.76: items supplied to a customer again and again (3+ different months in the last 12),
     key customers (⭐), and the low-stock limit for their regular items (default 50) */
  function regularView(card) {
    clear(card).appendChild(el('div', { class: 'sm-empty', text: 'Finding regular moving items…' }));
    api('GET', '/supplied/regular' + (keyOnly ? '?keyOnly=1' : '')).then(function (j) { R = j.data; drawRegular(card); })
      .catch(function (e) { clear(card).appendChild(el('div', { class: 'sm-empty', text: e.message })); });
  }
  function drawRegular(card) {
    clear(card);
    var c = R.counts, lim = R.lowLimit;
    var only = el('input', { type: 'checkbox', id: 'sm-key-only' }); only.checked = keyOnly; only.onchange = function () { keyOnly = only.checked; regularView(card); };
    var limI = el('input', { type: 'number', min: '0', step: 'any', id: 'sm-low-limit', value: String(lim), style: 'width:5.5rem;border:1px solid #cbd5e1;border-radius:.45rem;padding:.25rem .4rem' });
    card.appendChild(el('div', { style: 'display:flex;gap:.8rem;align-items:center;flex-wrap:wrap;padding:.7rem .9rem;border-bottom:1px solid #e2e8f0' }, [
      el('span', { class: 'sub', id: 'sm-reg-counts', text: c.items + ' regular moving item' + (c.items === 1 ? '' : 's') + ' · ' + c.key + ' for ⭐ key customers · ' + c.keyLow + ' of them low' }),
      el('label', { class: 'sub', style: 'display:flex;gap:.35rem;align-items:center' }, [only, 'Only ⭐ key customers']),
      el('span', { style: 'margin-left:auto;display:flex;gap:.35rem;align-items:center;font-size:.8rem;color:#64748b' }, ['Low-stock alert below ', limI,
        R.canEdit ? el('button', { class: 'sm-btn sm', type: 'button', id: 'sm-low-save', text: 'Save', onclick: function () {
          api('POST', '/supplied/low-limit', { limit: Number(limI.value) }).then(function (j2) { toast(j2.message); regularView(card); }).catch(function (e) { toast(e.message, true); }); } }) : null])]));
    card.appendChild(el('p', { class: 'sub', style: 'margin:.6rem .9rem', text: 'Items supplied to the same customer in 3 or more different months of the last 12 months (Orders page + uploaded old supplies). Mark your key customers with ⭐ — every morning the CRM alerts when a key customer’s regular item has less than ' + lim + ' in stock.' }));
    if (!R.items.length) { card.appendChild(el('div', { class: 'sm-empty', text: keyOnly ? 'No regular items for key customers yet — mark key customers with ⭐ first.' : 'No item has been supplied in 3 different months yet.' })); return; }
    card.appendChild(el('div', { class: 'sm-tw' }, [el('table', { class: 'sm-t', id: 'sm-regular' }, [
      el('thead', {}, [el('tr', {}, ['Customer', 'Item', 'Months', 'Times', 'Qty (12 mo)', 'Per month', 'Last supplied', 'Stock now', ''].map(function (h, i) { return el('th', { class: i >= 2 && i <= 7 ? 'n' : '', text: h }); }))]),
      el('tbody', {}, R.items.map(function (x) {
        var star = el('button', { class: 'sm-btn sm', type: 'button', 'data-sm-key': x.customerId || '', title: x.isKey ? 'Key customer — click to remove' : 'Mark as key customer', style: x.isKey ? 'color:#b45309;border-color:#fcd34d;background:#fffbeb' : '',
          text: x.isKey ? '⭐ Key' : '☆', disabled: R.canEdit && x.customerId ? null : '', onclick: function () {
            api('POST', '/supplied/key-customer', { customerId: x.customerId, isKey: !x.isKey }).then(function (j2) { toast(j2.message); regularView(card); }).catch(function (e) { toast(e.message, true); }); } });
        var stockTxt = x.stock === null ? 'not in stock list' : qty(x.stock);
        return el('tr', { 'data-sm-reg': (x.itemCode || x.productName) + '|' + x.customerName, style: x.isKey && x.low ? 'background:#fef2f2' : '' }, [
          el('td', {}, [el('div', { style: 'display:flex;gap:.4rem;align-items:center' }, [star, el('b', { text: x.customerName })])]),
          el('td', {}, [el('div', { text: x.productName }), el('div', { class: 'sub', text: [x.itemCode, x.brand].filter(Boolean).join(' · ') }), x.onRegularList ? el('span', { class: 'sm-b', style: '--c:#0f766e', text: 'on the regular list' }) : null]),
          el('td', { class: 'n', text: String(x.monthsCount) }), el('td', { class: 'n', text: String(x.times) }),
          el('td', { class: 'n', text: qty(x.qty) + ' ' + (x.unit || '') }), el('td', { class: 'n', text: qty(x.perMonth) }),
          el('td', { class: 'n', text: dmy(x.last) }),
          el('td', { class: 'n' }, [el('b', { style: x.low ? 'color:#b91c1c' : '', text: stockTxt }), x.low ? el('div', { class: 'sm-b', style: '--c:#dc2626', 'data-sm-low': '1', text: 'LOW · below ' + lim }) : null]),
          el('td', {}, [!x.onRegularList && x.customerId && x.itemCode ? el('button', { class: 'sm-btn sm', type: 'button', 'data-sm-addreg': x.itemCode, title: 'Add to this customer’s regular items (restock reminders on the Orders page)', text: '+ Regular list', onclick: function () {
            api('POST', '/regular-items', { customerId: x.customerId, itemCode: x.itemCode, productName: x.productName, brand: x.brand, usualQty: Math.round(x.qty / Math.max(1, x.times) * 100) / 100 })
              .then(function (j2) { toast(j2.message); regularView(card); }).catch(function (e) { toast(e.message, true); }); } }) : null])]);
      }))])]));
  }

  function draw() {
    var body = clear(document.getElementById('sm-body')), T = D.totals;
    function kpi(l, v, s) { return el('div', { class: 'sm-kpi' }, [el('span', { text: l }), el('b', { text: v }), s ? el('small', { text: s }) : null]); }
    body.appendChild(el('div', { class: 'sm-kpis', id: 'sm-kpis' }, [
      kpi('Supplied value', short(T.value), T.lines + ' item lines'),
      kpi('Customers', String(T.customers), ''), kpi('Different items', String(T.items), ''),
      kpi('From', T.fromOrders + ' Orders · ' + T.uploaded + ' uploaded', 'old data: ⬆ Upload Excel next to the title')
    ]));
    var tabs = el('div', { class: 'sm-tabs', role: 'tablist' });
    [['lines', '📋 Item lines'], ['customers', '🏢 Customer-wise'], ['items', '🔩 Item-wise'], ['regular', '🔁 Regular moving items']].forEach(function (t) {
      tabs.appendChild(el('button', { type: 'button', class: view === t[0] ? 'on' : '', 'data-sm-view': t[0], text: t[1], onclick: function () { view = t[0]; save(); draw(); } }));
    });
    body.appendChild(tabs);
    var card = el('div', { class: 'sm-card' });
    body.appendChild(card);
    if (view === 'regular') { regularView(card); return; }
    if (!T.lines) { card.appendChild(el('div', { class: 'sm-empty' }, [el('p', { text: 'Nothing supplied in this selection.' }), el('p', { class: 'sub', text: 'Mark items supplied on the Orders page, or upload your old supplies with ⬇ Template → fill → ⬆ Upload Excel (next to the title).' })])); return; }
    if (view === 'customers') {
      card.appendChild(el('div', { class: 'sm-tw' }, [el('table', { class: 'sm-t', id: 'sm-cust' }, [
        el('thead', {}, [el('tr', {}, ['Customer', 'Items', 'Lines', 'Value', 'Last supplied'].map(function (h, i) { return el('th', { class: i && i < 4 ? 'n' : '', text: h }); }))]),
        el('tbody', {}, D.byCustomer.map(function (c) {
          return el('tr', { class: 'click', 'data-sm-c': c.customerName, title: 'Show what was supplied to ' + c.customerName, onclick: function () { f.customer = c.customerName; view = 'lines'; save(); var x = document.querySelector('[data-sm-customer]'); if (x) x.value = c.customerName; load(); } }, [
            el('td', {}, [el('b', { text: c.customerName })]), el('td', { class: 'n', text: String(c.items) }), el('td', { class: 'n', text: String(c.lines) }),
            el('td', { class: 'n' }, [el('b', { text: money(c.value) })]), el('td', { text: dmy(c.last) })]);
        }))])]));
      return;
    }
    if (view === 'items') {
      card.appendChild(el('div', { class: 'sm-tw' }, [el('table', { class: 'sm-t', id: 'sm-items' }, [
        el('thead', {}, [el('tr', {}, ['Item', 'Brand', 'Qty supplied', 'Customers', 'Value', 'Last supplied'].map(function (h, i) { return el('th', { class: i >= 2 && i <= 4 ? 'n' : '', text: h }); }))]),
        el('tbody', {}, D.byItem.map(function (it) {
          return el('tr', { class: 'click', onclick: function () { f.q = it.itemCode || it.productName; view = 'lines'; save(); var x = document.querySelector('[data-sm-q]'); if (x) x.value = f.q; load(); } }, [
            el('td', {}, [el('b', { text: it.itemCode || '—' }), el('div', { class: 'sub', text: it.productName })]), el('td', { text: it.brand || '—' }),
            el('td', { class: 'n', text: qty(it.quantity) }), el('td', { class: 'n', text: String(it.customers) }), el('td', { class: 'n' }, [el('b', { text: money(it.value) })]), el('td', { text: dmy(it.last) })]);
        }))])]));
      return;
    }
    var tb = el('tbody');
    D.lines.forEach(function (l) {
      tb.appendChild(el('tr', { 'data-sm-line': l.id }, [
        el('td', { style: 'white-space:nowrap' }, [el('b', { text: dmy(l.supplyDate) })]),
        el('td', {}, [el('b', { text: l.customerName }), l.engineerName ? el('div', { class: 'sub', text: l.engineerName }) : null]),
        el('td', {}, [el('b', { text: l.itemCode || '—' }), el('div', { class: 'sub', text: l.productName })]),
        el('td', { text: l.brand || '—' }),
        el('td', { class: 'n', text: qty(l.quantity) + ' ' + (l.unit || '') }),
        el('td', { class: 'n', text: money(l.unitPrice) }),
        el('td', { class: 'n' }, [el('b', { text: money(l.value) })]),
        el('td', {}, [l.invoiceNo ? el('div', { text: 'Inv ' + l.invoiceNo }) : null, l.dcNo ? el('div', { class: 'sub', text: 'DC ' + l.dcNo }) : null, !l.invoiceNo && !l.dcNo ? '—' : null]),
        el('td', {}, [l.orderNo ? el('div', { text: l.orderNo }) : null, l.poNumber ? el('div', { class: 'sub', text: 'PO ' + l.poNumber }) : null, !l.orderNo && !l.poNumber ? '—' : null]),
        el('td', {}, [el('span', { class: 'sm-b', style: '--c:' + (l.firm === 'APJ' ? '#0f766e' : '#1d4ed8'), text: l.firm }), ' ',
          el('span', { class: 'sm-b', style: '--c:' + (l.source === 'ORDER' ? '#7c3aed' : '#b45309'), text: l.source === 'ORDER' ? 'Orders' : 'Uploaded' }),
          l.source === 'UPLOAD' && D.canDelete ? el('button', { class: 'sm-btn sm red', type: 'button', title: 'Remove this uploaded line', 'aria-label': 'Remove', style: 'margin-left:.3rem', text: '✕', onclick: function () {
            if (!confirm('Remove this uploaded line?')) return;
            api('DELETE', '/supplied/' + encodeURIComponent(l.id)).then(function () { toast('Removed'); load(); }).catch(function (e) { toast(e.message, true); });
          } }) : null])
      ]));
    });
    var tot = D.lines.reduce(function (a, l) { return a + (Number(l.value) || 0); }, 0);
    card.appendChild(el('div', { class: 'sm-tw' }, [el('table', { class: 'sm-t', id: 'sm-lines' }, [
      el('thead', {}, [el('tr', {}, ['Supplied', 'Customer', 'Item', 'Brand', 'Qty', 'Rate', 'Value', 'Invoice / DC', 'Order / PO', ''].map(function (h, i) { return el('th', { class: i >= 4 && i <= 6 ? 'n' : '', text: h }); }))]),
      tb, el('tfoot', {}, [el('tr', {}, [el('td', { colspan: '6', text: D.lines.length + ' lines' + (D.more ? ' (first ' + D.lines.length + ' of ' + (D.lines.length + D.more) + ' — narrow the filters or use ⤓ Excel)' : '') }), el('td', { class: 'n', text: money(tot) }), el('td', { colspan: '3' })])])
    ])]));
  }
  window.SuppliedMaster = { mount: mount };
})();
