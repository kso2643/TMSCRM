/* quote-dash-app.js — Quotations → 📊 Dashboard (v11.66).
   Quotations brand-wise, customer-wise, engineer-wise, value-wise and date-wise, with filters for
   all of them (tap a bar to filter by it). Engineers see their own quotations. */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  var COL = { navy: '#173f60', blue: '#2070c0', orange: '#f08a24', teal: '#0f766e', grey: '#94a3b8' };
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function api(path) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) location.href = '/login/';
        if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed (' + r.status + ')');
        return j;
      });
    });
  }
  function el(tag, attrs, kids) {
    var n = /^(svg|rect|text|g|line)$/.test(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') n.setAttribute('class', v); else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function short(v) { v = Number(v) || 0; var a = Math.abs(v); return a >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + ' L' : '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
  function money(v) { return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
  function dmy(s) { var d = new Date(String(s || '').slice(0, 10) + 'T00:00:00'); return isNaN(d) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
  function iso(d) { d = new Date(d); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function monthLabel(p) { var d = new Date(p + (p.length === 7 ? '-01' : '') + 'T00:00:00'); return p.length === 7 ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }

  function css() {
    var st = document.createElement('style');
    st.textContent = [
      '.qd-head{display:flex;flex-wrap:wrap;gap:.6rem;align-items:flex-start;justify-content:space-between;margin-bottom:.8rem}.qd-head p{margin:.2rem 0 0;color:#64748b;font-size:.85rem}',
      '.qd-bar{display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;margin-bottom:.5rem}.qd-bar input,.qd-bar select{border:1px solid #cbd5e1;border-radius:.5rem;padding:.4rem .55rem;font-size:.84rem;background:#fff;color:inherit;max-width:100%}',
      '.dark .qd-bar input,.dark .qd-bar select{background:#0f172a;border-color:#334155}.qd-bar label{font-size:.78rem;color:#64748b;display:inline-flex;gap:.3rem;align-items:center}',
      '.qd-pre{display:flex;gap:.3rem;flex-wrap:wrap;margin-bottom:.8rem}.qd-pre button,.qd-chip{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:.22rem .7rem;font-size:.78rem;font-weight:600;color:#334155;cursor:pointer}',
      '.qd-pre button.on{background:#173f60;color:#fff;border-color:#173f60}.dark .qd-pre button,.dark .qd-chip{background:#1e293b;border-color:#334155;color:#cbd5e1}',
      '.qd-chips{display:flex;gap:.35rem;flex-wrap:wrap;margin:-.3rem 0 .8rem}.qd-chip{background:#fff3e6;border-color:#f08a24;color:#9a3412}',
      '.qd-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin-bottom:1rem}',
      '.qd-kpi{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;padding:.75rem .95rem;border-left:4px solid var(--c,#2070c0)}.dark .qd-kpi{background:#1e293b;border-color:#334155;border-left-color:var(--c,#2070c0)}',
      '.qd-kpi span{display:block;font-size:.7rem;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.03em}.qd-kpi b{display:block;font-size:1.35rem;margin-top:.1rem;font-variant-numeric:tabular-nums}.qd-kpi small{color:#64748b;font-size:.74rem}',
      '.qd-grid{display:grid;grid-template-columns:1fr;gap:1rem}@media(min-width:1000px){.qd-grid{grid-template-columns:1fr 1fr}.qd-wide{grid-column:1/-1}}',
      '.qd-card{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;padding:.9rem 1rem;min-width:0}.dark .qd-card{background:#1e293b;border-color:#334155}',
      '.qd-card h2{font-size:.98rem;font-weight:700;margin:0 0 .6rem;display:flex;justify-content:space-between;gap:.5rem;align-items:baseline}.qd-card h2 small{font-weight:500;color:#64748b;font-size:.75rem}',
      '.qd-rows{display:flex;flex-direction:column;gap:.35rem;max-height:420px;overflow:auto}',
      '.qd-row{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) auto;gap:.6rem;align-items:center;font-size:.82rem;cursor:pointer;border-radius:.4rem;padding:.15rem .25rem}',
      '.qd-row:hover{background:rgba(32,112,192,.07)}.qd-row .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.qd-row .nm small{display:block;font-weight:400;color:#64748b;font-size:.72rem}',
      '.qd-track{height:12px;background:#f1f5f9;border-radius:999px;overflow:hidden}.dark .qd-track{background:#0f172a}.qd-track i{display:block;height:100%;border-radius:999px;background:var(--c)}',
      '.qd-row .v{text-align:right;font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}.qd-row .v small{display:block;font-weight:400;color:#64748b;font-size:.72rem}',
      '.qd-svg{width:100%;height:230px;display:block}.qd-svg text{font:11px Inter,system-ui,sans-serif;fill:#64748b}.dark .qd-svg text{fill:#94a3b8}.qd-svg rect.b{cursor:pointer}.qd-svg rect.b:hover{opacity:.8}',
      '.qd-tw{overflow-x:auto}.qd-t{width:100%;border-collapse:collapse;font-size:.82rem}.qd-t th{text-align:left;font-size:.7rem;text-transform:uppercase;letter-spacing:.03em;color:#64748b;padding:.45rem;border-bottom:1px solid #e2e8f0;white-space:nowrap}',
      '.qd-t td{padding:.45rem;border-bottom:1px solid #f1f5f9;vertical-align:top}.dark .qd-t th,.dark .qd-t td{border-color:#334155}.qd-t .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.qd-t .sub{color:#64748b;font-size:.73rem}',
      '.qd-b{display:inline-block;padding:.03rem .45rem;border-radius:999px;font-size:.68rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent);margin:0 .2rem .15rem 0}',
      '.qd-btn{display:inline-flex;align-items:center;gap:.3rem;border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:.55rem;padding:.4rem .8rem;font-size:.84rem;font-weight:600;cursor:pointer;text-decoration:none}.qd-btn.sm{padding:.12rem .45rem;font-size:.74rem}',
      '.dark .qd-btn{background:#1e293b;border-color:#334155;color:#e2e8f0}.qd-empty{padding:2rem;text-align:center;color:#64748b}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var F = { from: '', to: '', company: '', brand: '', customerId: '', customerName: '', userId: '', userName: '', min: '', max: '', status: '' }, preset = '12m', D = null, root;
  try { var s = JSON.parse(sessionStorage.getItem('qd-f') || 'null'); if (s) { F = Object.assign(F, s.F); preset = s.preset; } } catch (e) {}
  function setPreset(p) {
    preset = p; var now = new Date(), t = iso(now);
    if (p === 'month') { F.from = iso(new Date(now.getFullYear(), now.getMonth(), 1)); F.to = t; }
    else if (p === '3m') { F.from = iso(new Date(now.getFullYear(), now.getMonth() - 2, 1)); F.to = t; }
    else if (p === 'fy') { var y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; F.from = y + '-04-01'; F.to = t; }
    else if (p === '12m') { F.from = iso(new Date(now.getFullYear(), now.getMonth() - 11, 1)); F.to = t; }
    else if (p === 'all') { F.from = '2015-01-01'; F.to = t; }
  }
  if (!F.from) setPreset(preset || '12m');
  function save() { try { sessionStorage.setItem('qd-f', JSON.stringify({ F: F, preset: preset })); } catch (e) {} }
  function qs() { return ['from', 'to', 'company', 'brand', 'customerId', 'userId', 'min', 'max', 'status'].filter(function (k) { return F[k]; }).map(function (k) { return k + '=' + encodeURIComponent(F[k]); }).join('&'); }

  function mount(content) {
    css(); root = content;
    content.appendChild(el('div', { class: 'qd-head' }, [
      el('div', {}, [el('h1', { class: 'page-title', text: 'Quotation dashboard' }), el('p', { text: 'Brand-wise, customer-wise, engineer-wise, value-wise and date-wise — tap any bar to filter by it.' })]),
      el('a', { class: 'qd-btn', href: '/quotations/', text: '← Quotations' })]));
    content.appendChild(el('div', { id: 'qd-filters' }));
    content.appendChild(el('div', { id: 'qd-body' }, [el('div', { class: 'qd-empty', text: 'Loading…' })]));
    load();
  }
  function filters() {
    var box = clear(document.getElementById('qd-filters'));
    var pre = el('div', { class: 'qd-pre', role: 'group', 'aria-label': 'Period' });
    [['month', 'This month'], ['3m', 'Last 3 months'], ['fy', 'This financial year'], ['12m', 'Last 12 months'], ['all', 'All time']].forEach(function (p) {
      pre.appendChild(el('button', { type: 'button', class: preset === p[0] ? 'on' : '', 'data-qd-preset': p[0], text: p[1], onclick: function () { setPreset(p[0]); save(); load(); } }));
    });
    var bar = el('div', { class: 'qd-bar' });
    function date(k, l) { var x = el('input', { type: 'date', value: F[k], 'data-qd': k }); x.onchange = function () { F[k] = x.value; preset = ''; save(); load(); }; return el('label', {}, [l, x]); }
    function sel(k, opts, label, extra) { var x = el('select', { 'aria-label': label, 'data-qd': k }, opts.map(function (o) { return el('option', { value: o[0], text: o[1] }); })); x.value = F[k]; x.onchange = function () { F[k] = x.value; if (extra) extra(x); save(); load(); }; return x; }
    bar.appendChild(date('from', 'From')); bar.appendChild(date('to', 'To'));
    bar.appendChild(sel('company', [['', 'TMS & APJ'], ['TMS', 'TMS'], ['APJ', 'APJ']], 'Company'));
    bar.appendChild(sel('brand', [['', 'All brands']].concat((D.brands || []).map(function (b) { return [b, b]; })), 'Brand'));
    var custs = (D.byCustomer || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (F.customerId && !custs.some(function (c) { return c.customerId === F.customerId; })) custs.unshift({ customerId: F.customerId, name: F.customerName || 'Selected customer' });
    bar.appendChild(sel('customerId', [['', 'All customers']].concat(custs.filter(function (c) { return c.customerId; }).map(function (c) { return [c.customerId, c.name]; })), 'Customer', function (x) { F.customerName = x.options[x.selectedIndex].text; }));
    if (D.seesAll) bar.appendChild(sel('userId', [['', 'All engineers']].concat((D.engineers || []).map(function (u) { return [u.id, u.name]; })), 'Engineer', function (x) { F.userName = x.options[x.selectedIndex].text; }));
    function num(k, ph) { var x = el('input', { type: 'number', min: '0', step: '1000', placeholder: ph, value: F[k], style: 'width:110px', 'data-qd': k }); var t; x.oninput = function () { clearTimeout(t); t = setTimeout(function () { F[k] = x.value; save(); load(); }, 500); }; return x; }
    bar.appendChild(el('label', {}, ['Value ₹', num('min', 'min'), '–', num('max', 'max')]));
    bar.appendChild(el('button', { class: 'qd-btn', type: 'button', text: 'Clear', onclick: function () { F = { from: '', to: '', company: '', brand: '', customerId: '', customerName: '', userId: '', userName: '', min: '', max: '', status: '' }; setPreset('12m'); save(); load(); } }));
    box.appendChild(pre); box.appendChild(bar);
    var chips = el('div', { class: 'qd-chips', id: 'qd-chips' });
    [['brand', 'Brand: ' + F.brand], ['customerId', 'Customer: ' + F.customerName], ['userId', 'Engineer: ' + F.userName], ['company', F.company], ['min', 'From ' + money(F.min)], ['max', 'Up to ' + money(F.max)]].forEach(function (c) {
      if (F[c[0]]) chips.appendChild(el('button', { type: 'button', class: 'qd-chip', title: 'Remove this filter', text: c[1] + ' ✕', onclick: function () { F[c[0]] = ''; save(); load(); } }));
    });
    box.appendChild(chips);
  }
  function load() {
    var body = document.getElementById('qd-body'); body.style.opacity = '.6';
    api('/quotations/dashboard?' + qs()).then(function (j) { D = j.data; F.from = D.from; F.to = D.to; body.style.opacity = ''; filters(); draw(); })
      .catch(function (e) { body.style.opacity = ''; clear(body).appendChild(el('div', { class: 'qd-empty', text: e.message })); });
  }
  function bars(list, label, sub, val, color, onPick, attr) {
    var max = Math.max.apply(null, list.map(val).concat([1]));
    var box = el('div', { class: 'qd-rows' });
    if (!list.length) box.appendChild(el('div', { class: 'qd-empty', text: 'Nothing here.' }));
    list.forEach(function (x) {
      box.appendChild(el('div', { class: 'qd-row', role: 'button', tabindex: '0', [attr]: label(x), title: 'Show only ' + label(x), onclick: function () { onPick(x); }, onkeydown: function (e) { if (e.key === 'Enter') onPick(x); } }, [
        el('div', { class: 'nm' }, [label(x), el('small', { text: sub(x) })]),
        el('div', { class: 'qd-track' }, [el('i', { style: 'width:' + Math.max(1.5, val(x) / max * 100).toFixed(1) + '%;--c:' + color })]),
        el('div', { class: 'v' }, [short(val(x))])]));
    });
    return box;
  }
  function timeChart(list) {
    var W = 720, H = 230, L = 52, B = 26, T = 12, n = Math.max(list.length, 1), bw = (W - L - 8) / n;
    var max = Math.max.apply(null, list.map(function (x) { return x.value; }).concat([1]));
    var svg = el('svg', { class: 'qd-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Quotation value by ' + (D.daily ? 'day' : 'month'), preserveAspectRatio: 'none' });
    for (var g = 0; g <= 4; g++) {
      var y = T + (H - T - B) * (1 - g / 4);
      svg.appendChild(el('line', { x1: L, x2: W, y1: y, y2: y, stroke: '#e2e8f0', 'stroke-width': '1' }));
      svg.appendChild(el('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', text: short(max * g / 4).replace('₹', '') }));
    }
    var every = Math.ceil(n / 12);
    list.forEach(function (x, i) {
      var h = (H - T - B) * x.value / max, xx = L + i * bw + bw * 0.15;
      var r = el('rect', { class: 'b', x: xx, y: H - B - h, width: Math.max(2, bw * 0.7), height: Math.max(0, h), rx: 3, fill: COL.blue, 'data-qd-period': x.period });
      r.appendChild(el('title', { text: monthLabel(x.period) + ': ' + money(x.value) + ' · ' + x.count + ' quotation' + (x.count === 1 ? '' : 's') }));
      r.addEventListener('click', function () {
        if (x.period.length === 7) { var a = new Date(x.period + '-01T00:00:00'); F.from = iso(a); F.to = iso(new Date(a.getFullYear(), a.getMonth() + 1, 0)); }
        else { F.from = F.to = x.period; }
        preset = ''; save(); load();
      });
      svg.appendChild(r);
      if (i % every === 0) svg.appendChild(el('text', { x: xx + bw * 0.35, y: H - 8, 'text-anchor': 'middle', text: monthLabel(x.period) }));
    });
    return svg;
  }
  function draw() {
    var body = clear(document.getElementById('qd-body')), T = D.totals;
    function kpi(l, v, s, c) { return el('div', { class: 'qd-kpi', style: '--c:' + c }, [el('span', { text: l }), el('b', { text: v }), s ? el('small', { text: s }) : null]); }
    body.appendChild(el('div', { class: 'qd-kpis', id: 'qd-kpis' }, [
      kpi('Quotations', String(T.count), dmy(D.from) + ' – ' + dmy(D.to), COL.navy),
      kpi('Total value', short(T.value), Object.keys(T.company || {}).map(function (k) { return k + ' ' + short(T.company[k]); }).join(' · '), COL.blue),
      kpi('Average value', short(T.avg), 'per quotation', COL.orange),
      kpi('Customers', String(T.customers), T.engineers + ' engineer' + (T.engineers === 1 ? '' : 's'), COL.teal),
      kpi('Brands', String(T.brands), Object.keys(T.status || {}).map(function (k) { return T.status[k] + ' ' + k.toLowerCase(); }).join(' · '), COL.grey)
    ]));
    if (!T.count) { body.appendChild(el('div', { class: 'qd-card qd-empty', text: 'No quotations for these filters.' })); return; }
    var grid = el('div', { class: 'qd-grid' });
    grid.appendChild(el('div', { class: 'qd-card qd-wide', id: 'qd-time' }, [el('h2', {}, ['📅 Date-wise', el('small', { text: (D.daily ? 'by day' : 'by month') + ' · tap a bar to see that ' + (D.daily ? 'day' : 'month') })]), timeChart(D.byTime)]));
    grid.appendChild(el('div', { class: 'qd-card', id: 'qd-brand' }, [el('h2', {}, ['🏷 Brand-wise', el('small', { text: 'value of the brand\'s items' })]),
      bars(D.byBrand, function (x) { return x.brand; }, function (x) { return x.quotations + ' quotation' + (x.quotations === 1 ? '' : 's') + ' · ' + x.lines + ' lines'; }, function (x) { return x.value; }, COL.orange,
        function (x) { if (x.brand === 'No brand') return; F.brand = x.brand; save(); load(); }, 'data-qd-brand')]));
    grid.appendChild(el('div', { class: 'qd-card', id: 'qd-cust' }, [el('h2', {}, ['🏢 Customer-wise', el('small', { text: D.byCustomer.length + ' customers' })]),
      bars(D.byCustomer, function (x) { return x.name; }, function (x) { return x.count + ' quotation' + (x.count === 1 ? '' : 's') + ' · last ' + dmy(x.last); }, function (x) { return x.value; }, COL.blue,
        function (x) { if (!x.customerId) return; F.customerId = x.customerId; F.customerName = x.name; save(); load(); }, 'data-qd-cust')]));
    grid.appendChild(el('div', { class: 'qd-card', id: 'qd-eng' }, [el('h2', {}, ['👷 Engineer-wise', el('small', { text: D.seesAll ? 'tap to see one engineer' : 'your quotations' })]),
      bars(D.byEngineer, function (x) { return x.name; }, function (x) { return x.count + ' quotation' + (x.count === 1 ? '' : 's') + ' · ' + x.customers + ' customer' + (x.customers === 1 ? '' : 's'); }, function (x) { return x.value; }, COL.navy,
        function (x) { if (!D.seesAll) return; F.userId = x.userId; F.userName = x.name; save(); load(); }, 'data-qd-eng')]));
    var bands = [[0, 50000], [50000, 100000], [100000, 500000], [500000, 1000000], [1000000, '']];
    grid.appendChild(el('div', { class: 'qd-card', id: 'qd-value' }, [el('h2', {}, ['💰 Value-wise', el('small', { text: 'how many quotations of each size' })]),
      bars(D.byValue.map(function (x, i) { x.i = i; return x; }), function (x) { return x.label; }, function (x) { return x.count + ' quotation' + (x.count === 1 ? '' : 's'); }, function (x) { return x.value; }, COL.teal,
        function (x) { F.min = String(bands[x.i][0] || ''); F.max = bands[x.i][1] === '' ? '' : String(bands[x.i][1] - 1); save(); load(); }, 'data-qd-band')]));
    // the quotations themselves
    var tb = el('tbody');
    D.quotations.forEach(function (q) {
      tb.appendChild(el('tr', {}, [
        el('td', { style: 'white-space:nowrap' }, [el('b', { text: q.no || '—' }), el('div', { class: 'sub', text: dmy(q.date) })]),
        el('td', { text: q.customer }), el('td', { text: q.engineer }),
        el('td', {}, (q.brands.length ? q.brands : ['—']).map(function (b) { return el('span', { class: 'qd-b', style: '--c:' + COL.orange, text: b }); })),
        el('td', { class: 'n' }, [el('b', { text: money(q.value) })]),
        el('td', {}, [el('span', { class: 'qd-b', style: '--c:' + (q.company === 'APJ' ? '#0f766e' : '#1d4ed8'), text: q.company }), el('div', { class: 'sub', text: (q.follow || q.status || '').toLowerCase() })]),
        el('td', {}, [window.PdfView ? el('button', { class: 'qd-btn sm', type: 'button', 'data-qd-preview': q.id, text: '👁 Preview', onclick: function () {
          PdfView.show(API + '/api/quotations/' + encodeURIComponent(q.id) + '/pdf?inline=1', { title: 'Quotation ' + (q.no || ''), fileName: String(q.no || 'quotation').replace(/[\\/]+/g, '-') + '.pdf' });
        } }) : null])
      ]));
    });
    grid.appendChild(el('div', { class: 'qd-card qd-wide', id: 'qd-list' }, [el('h2', {}, ['📄 Quotations', el('small', { text: D.quotations.length < T.count ? 'latest ' + D.quotations.length + ' of ' + T.count : T.count + ' quotations' })]),
      el('div', { class: 'qd-tw' }, [el('table', { class: 'qd-t' }, [el('thead', {}, [el('tr', {}, ['Quotation', 'Customer', 'Engineer', 'Brands', 'Value', 'Company', ''].map(function (h, i) { return el('th', { class: i === 4 ? 'n' : '', text: h }); }))]), tb])])]));
    body.appendChild(grid);
  }
  window.QuoteDash = { mount: mount };
})();
