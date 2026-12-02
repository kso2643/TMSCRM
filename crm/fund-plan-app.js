/* ══════════════════════════════════════════════════════════════════════
   fund-plan-app.js — CEO Desk → "💰 Fund planning" (v11.58)

   One month at a time:
     • Money in hand at the start (bank + cash)
     • Payments to make (vendors, salary, rent, EMI, GST…) and money expected in,
       each with a due date and priority
     • Totals, closing balance, week-wise view and the running balance by date —
       the first day the money falls short is shown in red
     • Accounts / Admin plan the lines → the CEO approves or holds → marked Paid / Received
     • Unpaid lines move to the next month with one tap
     • Suggestions: open vendor bills / customer invoices from Accounts due this month
     • Excel download
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function me() { try { return JSON.parse(localStorage.getItem('crm_user') || 'null') || {}; } catch (e) { return {}; } }
  function api(method, path, body) {
    var opt = { method: method, headers: { Authorization: 'Bearer ' + (token() || '') } };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(API + '/api' + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) location.href = '/login/';
        if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed (' + r.status + ')');
        return j;
      });
    });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function money(v) { var n = Number(v) || 0; return (n < 0 ? '−₹' : '₹') + Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
  function dmy(s) { if (!s) return ''; var d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? s : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }); }
  function monthName(m) { var d = new Date(m + '-01T00:00:00'); return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); }
  function addMonth(m, k) { var d = new Date(m + '-01T00:00:00'); d.setMonth(d.getMonth() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function toast(msg, err) {
    Array.prototype.forEach.call(document.querySelectorAll('.fp-toast'), function (x) { x.remove(); });
    var t = el('div', { class: 'fp-toast' + (err ? ' err' : ''), role: 'status', text: msg });
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3500);
  }
  function css() {
    if (document.getElementById('fp-css')) return;
    var s = el('style', { id: 'fp-css' });
    s.textContent = [
      '.fp-wrap{display:flex;flex-direction:column;gap:12px}',
      '.fp-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px}.dark .fp-card{background:#1e293b;border-color:#334155}',
      '.fp-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.fp-bar h2{margin:0 8px 0 0;font-size:1.1rem}',
      '.fp-btn{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:8px;padding:6px 12px;font-size:.85rem;font-weight:600;cursor:pointer}.fp-btn:disabled{opacity:.5}',
      '.dark .fp-btn{background:#0f172a;color:#e2e8f0;border-color:#475569}',
      '.fp-btn.pri{background:#1e3a8a;border-color:#1e3a8a;color:#fff}.fp-btn.grn{background:#15803d;border-color:#15803d;color:#fff}.fp-btn.red{color:#b91c1c;border-color:#fca5a5}.fp-btn.sm{padding:3px 8px;font-size:.78rem}',
      '.fp-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}',
      '.fp-kpi{border-radius:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0}.dark .fp-kpi{background:#0f172a;border-color:#334155}',
      '.fp-kpi span{display:block;font-size:.72rem;color:#64748b;font-weight:600;text-transform:uppercase;letter-spacing:.03em}.fp-kpi b{font-size:1.2rem}',
      '.fp-kpi.in b{color:#15803d}.fp-kpi.out b{color:#b91c1c}.fp-kpi.bad{background:#fef2f2;border-color:#fecaca}.fp-kpi.bad b{color:#b91c1c}',
      '.fp-warn{background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:10px;padding:10px 12px;font-weight:600}',
      '.fp-ok{background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;border-radius:10px;padding:10px 12px}',
      '.fp-table{width:100%;border-collapse:collapse;font-size:.86rem}.fp-table th{font-size:.72rem;color:#64748b;text-align:left;padding:7px 8px;border-bottom:2px solid #e2e8f0;white-space:nowrap}',
      '.fp-table td{padding:7px 8px;border-bottom:1px solid #f1f5f9;vertical-align:top}.dark .fp-table td{border-color:#334155}.fp-n{text-align:right;white-space:nowrap}',
      '.fp-table tr.done td{opacity:.6}.fp-table tr.hold td{opacity:.5;text-decoration:line-through}.fp-table tr.short td.fp-bal{color:#b91c1c;font-weight:700}',
      '.fp-badge{display:inline-block;border-radius:999px;padding:1px 8px;font-size:.72rem;font-weight:700;background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--c);white-space:nowrap}',
      '.fp-sub{font-size:.75rem;color:#64748b}',
      '.fp-weeks{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}@media (max-width:640px){.fp-weeks{grid-template-columns:repeat(2,1fr)}}',
      '.fp-week{border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;font-size:.82rem}.dark .fp-week{border-color:#334155}',
      '.fp-form{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}@media (max-width:760px){.fp-form{grid-template-columns:1fr 1fr}}',
      '.fp-form label{display:flex;flex-direction:column;gap:3px;font-size:.75rem;color:#64748b;font-weight:600}.fp-form .w2{grid-column:span 2}',
      '.fp-form input,.fp-form select,.fp-bar input{padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:.88rem;background:#fff;color:#0f172a}',
      '.dark .fp-form input,.dark .fp-form select,.dark .fp-bar input{background:#0f172a;color:#e2e8f0;border-color:#475569}',
      '.fp-seg{display:inline-flex;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden}.fp-seg button{border:0;background:transparent;padding:6px 12px;font-weight:600;cursor:pointer;color:inherit}',
      '.fp-seg button.on.out{background:#b91c1c;color:#fff}.fp-seg button.on.in{background:#15803d;color:#fff}',
      '.fp-toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 16px;border-radius:10px;z-index:9999;font-size:.88rem}.fp-toast.err{background:#b91c1c}',
      '.fp-acts{display:flex;gap:4px;flex-wrap:wrap}'
    ].join('');
    document.head.appendChild(s);
  }
  var STATUS = { PLANNED: ['Waiting for CEO', '#b45309'], APPROVED: ['Approved', '#1d4ed8'], DONE: ['Paid', '#15803d'], HOLD: ['On hold', '#64748b'] };
  var PRIO = { HIGH: ['High', '#dc2626'], NORMAL: ['Normal', '#475569'], LOW: ['Low', '#94a3b8'] };

  function mount(host) {
    css();
    var role = me().role, isCeo = role === 'SUPER_ADMIN';
    var st = { month: (function () { var m = (location.hash.match(/^#funds-(\d{4}-\d{2})$/) || [])[1]; return m || today().slice(0, 7); })(), d: null, edit: null, kind: 'OUT', filter: '' };
    var root = el('div', { class: 'fp-wrap', id: 'fp-root' });
    host.appendChild(root);

    function load() {
      clear(root).appendChild(el('div', { class: 'fp-card fp-sub', text: 'Loading…' }));
      return api('GET', '/fund-plan?month=' + st.month).then(function (j) { st.d = j.data; draw(); })
        .catch(function (e) { clear(root).appendChild(el('div', { class: 'fp-card', text: e.message })); });
    }
    function after(p, okMsg) {
      return p.then(function (j) { var keep = st.d; st.d = Object.assign({}, keep, j.data); toast(j.message || okMsg || 'Saved'); draw(); return j; })
        .catch(function (e) { toast(e.message, true); throw e; });
    }
    function go(m) { st.month = m; st.edit = null; try { history.replaceState(null, '', '#funds-' + m); } catch (e) {} load(); }

    function draw() {
      var d = st.d, t = d.totals;
      clear(root);
      // header: month switch, export
      root.appendChild(el('div', { class: 'fp-card' }, [el('div', { class: 'fp-bar' }, [
        el('h2', { text: '💰 Fund planning' }),
        el('button', { class: 'fp-btn', type: 'button', 'data-fp-prev': '1', text: '‹', title: 'Previous month', onclick: function () { go(addMonth(st.month, -1)); } }),
        el('input', { type: 'month', id: 'fp-month', value: st.month, onchange: function (e) { if (e.target.value) go(e.target.value); } }),
        el('button', { class: 'fp-btn', type: 'button', 'data-fp-next': '1', text: '›', title: 'Next month', onclick: function () { go(addMonth(st.month, 1)); } }),
        el('span', { style: 'flex:1' }),
        el('button', { class: 'fp-btn', type: 'button', id: 'fp-export', text: '⬇ Excel', onclick: exportXlsx })]),
        el('p', { class: 'fp-sub', style: 'margin:8px 0 0', text: 'Plan the month\'s payments and the money expected in. ' + (isCeo ? 'You approve or hold each payment; Accounts mark them paid.' : 'Payments you add go to the CEO for approval; mark them paid once done.') })]));

      // opening balance
      var op = el('input', { type: 'number', id: 'fp-opening', step: '0.01', value: d.opening ? String(d.opening) : '', placeholder: '0', style: 'width:11rem' });
      var note = el('input', { id: 'fp-opening-note', value: d.note || '', placeholder: 'e.g. SBI ₹4.2L + ICICI ₹0.6L + cash', style: 'flex:1;min-width:12rem' });
      var pm = d.prevMonth || {};
      root.appendChild(el('div', { class: 'fp-card' }, [el('div', { class: 'fp-bar' }, [
        el('b', { text: 'Money in hand on 1 ' + monthName(st.month) + ' (bank + cash):' }), op, note,
        el('button', { class: 'fp-btn pri', type: 'button', id: 'fp-opening-save', text: 'Save', onclick: function (e) {
          e.target.disabled = true;
          after(api('PUT', '/fund-plan/opening', { month: st.month, opening: op.value || '0', note: note.value })).catch(function () {}).then(function () { e.target.disabled = false; });
        } }),
        pm.hasPlan ? el('button', { class: 'fp-btn sm', type: 'button', id: 'fp-use-prev', title: 'Closing balance of ' + monthName(pm.month), text: 'Use ' + monthName(pm.month) + ' closing: ' + money(pm.closing),
          onclick: function () { op.value = String(pm.closing); op.focus(); } }) : null]),
        pm.unpaid ? el('div', { class: 'fp-sub', style: 'margin-top:6px;color:#b45309', text: '⚠ ' + pm.unpaid + ' line(s) of ' + monthName(pm.month) + ' are not paid / received yet — open that month and press "→ Next month" on them to bring them here.' }) : null]));

      // totals
      var bad = t.closing < 0, lowBad = t.lowest < 0;
      root.appendChild(el('div', { class: 'fp-kpis', id: 'fp-kpis' }, [
        kpi('Opening', money(d.opening), ''),
        kpi('Money expected in', money(t.in), 'in', t.inDone ? money(t.inDone) + ' received' : ''),
        kpi('Payments to make', money(t.out), 'out', [t.outDone ? money(t.outDone) + ' paid' : '', t.outPlanned ? money(t.outPlanned) + ' waiting for CEO' : ''].filter(Boolean).join(' · ')),
        kpi('Closing balance', money(t.closing), bad ? 'bad' : '', 'opening + in − payments', 'fp-closing'),
        kpi('Lowest point', money(t.lowest), lowBad ? 'bad' : '', t.lowestDate ? 'on ' + dmy(t.lowestDate) : '', 'fp-lowest'),
        t.hold ? kpi('On hold', money(t.hold), '', 'not counted') : null]));
      if (t.shortFrom) root.appendChild(el('div', { class: 'fp-warn', id: 'fp-short', text: '⚠ Money falls short from ' + dmy(t.shortFrom) + ' — lowest ' + money(t.lowest) + (t.lowestDate ? ' on ' + dmy(t.lowestDate) : '') + '. Hold or move a payment, or plan money in before that day.' }));
      else if (d.lines.length) root.appendChild(el('div', { class: 'fp-ok', id: 'fp-enough', text: '✓ Enough money for every planned payment this month (lowest ' + money(t.lowest) + ').' }));

      // weeks
      root.appendChild(el('div', { class: 'fp-card' }, [el('b', { text: 'Week by week' }), el('div', { class: 'fp-weeks', style: 'margin-top:8px' }, d.weeks.map(function (w) {
        return el('div', { class: 'fp-week' }, [el('div', { class: 'fp-sub', text: w.from + '–' + w.to + ' ' + monthName(st.month).split(' ')[0] }),
          el('div', { style: 'color:#15803d', text: 'In ' + money(w.in) }), el('div', { style: 'color:#b91c1c', text: 'Out ' + money(w.out) }),
          el('b', { text: 'Net ' + money(w.in - w.out) })]);
      }))]));

      // add / edit form
      root.appendChild(form());

      // lines
      var lines = d.lines.filter(function (l) { return !st.filter || (st.filter === 'WAIT' ? l.status === 'PLANNED' : st.filter === 'OPEN' ? l.status !== 'DONE' && l.status !== 'HOLD' : l.kind === st.filter); });
      var flt = el('select', { id: 'fp-filter', onchange: function (e) { st.filter = e.target.value; draw(); } }, [['', 'All lines'], ['OUT', 'Payments'], ['IN', 'Money in'], ['WAIT', 'Waiting for CEO'], ['OPEN', 'Not paid / received yet']].map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
      flt.value = st.filter;
      var bal = d.opening, tb = el('tbody', {});
      d.lines.forEach(function (l) { if (l.status !== 'HOLD') { bal += l.kind === 'IN' ? l.amount : -l.amount; } l._bal = Math.round(bal * 100) / 100; });
      lines.forEach(function (l) {
        var s = STATUS[l.status] || [l.status, '#475569']; var sLabel = l.kind === 'IN' && l.status === 'DONE' ? 'Received' : l.kind === 'IN' && l.status === 'PLANNED' ? 'Expected' : s[0];
        var acts = el('div', { class: 'fp-acts' });
        function b(txt, cls, attr, fn, title) { var x = el('button', { class: 'fp-btn sm ' + (cls || ''), type: 'button', title: title || null, text: txt }); x.setAttribute(attr, l.id); x.onclick = function () { x.disabled = true; fn().catch(function () {}).then(function () { x.disabled = false; }); }; acts.appendChild(x); }
        function status(v) { return after(api('PATCH', '/fund-plan/' + l.id + '/status', { status: v })); }
        if (isCeo && l.kind === 'OUT' && l.status === 'PLANNED') b('✔ Approve', 'grn', 'data-fp-approve', function () { return status('APPROVED'); });
        if (isCeo && l.status !== 'HOLD' && l.status !== 'DONE') b('⏸ Hold', '', 'data-fp-hold', function () { return status('HOLD'); }, 'Not this month — not counted in the balance');
        if (isCeo && l.status === 'HOLD') b('↺ Un-hold', '', 'data-fp-unhold', function () { return status('PLANNED'); });
        if (l.status !== 'DONE' && l.status !== 'HOLD' && (l.kind === 'IN' || l.status === 'APPROVED' || isCeo)) b(l.kind === 'OUT' ? '✓ Paid' : '✓ Received', '', 'data-fp-done', function () { return status('DONE'); });
        if (l.status === 'DONE' && isCeo) b('↺ Undo', '', 'data-fp-undo', function () { return status(l.kind === 'OUT' ? 'APPROVED' : 'PLANNED'); });
        if (l.status !== 'DONE') b('→ Next month', '', 'data-fp-move', function () { return after(api('POST', '/fund-plan/' + l.id + '/next-month')); }, 'Move to the same day next month');
        if (l.status !== 'DONE' || isCeo) { var eb = el('button', { class: 'fp-btn sm', type: 'button', text: '✎', title: 'Edit', 'data-fp-edit': l.id, onclick: function () { st.edit = l; st.kind = l.kind; draw(); var f = document.getElementById('fp-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }); acts.appendChild(eb); }
        if (isCeo || (l.createdById === d.me && l.status === 'PLANNED')) b('🗑', 'red', 'data-fp-del', function () { if (!confirm('Delete "' + l.title + '"?')) return Promise.resolve(); return after(api('DELETE', '/fund-plan/' + l.id)); }, 'Delete');
        tb.appendChild(el('tr', { class: (l.status === 'DONE' ? 'done ' : '') + (l.status === 'HOLD' ? 'hold ' : '') + (l._bal < 0 && l.status !== 'HOLD' ? 'short' : ''), 'data-fp-line': l.title }, [
          el('td', { style: 'white-space:nowrap' }, [el('b', { text: dmy(l.dueDate) }), l.dueDate < today() && l.status !== 'DONE' && l.status !== 'HOLD' ? el('div', { class: 'fp-sub', style: 'color:#b91c1c', text: 'overdue' }) : null]),
          el('td', {}, [el('div', { text: l.title }), el('div', { class: 'fp-sub', text: [l.party, l.category, l.notes].filter(Boolean).join(' · ') }),
            el('div', { class: 'fp-sub', text: 'by ' + l.createdBy + (l.approvedBy ? ' · approved by ' + l.approvedBy : '') + (l.doneBy ? ' · ' + (l.kind === 'OUT' ? 'paid' : 'received') + ' (' + l.doneBy + ')' : '') })]),
          el('td', {}, [el('span', { class: 'fp-badge', style: '--c:' + PRIO[l.priority][1], text: PRIO[l.priority][0] })]),
          el('td', {}, [el('span', { class: 'fp-badge', 'data-fp-status': l.status, style: '--c:' + s[1], text: sLabel })]),
          el('td', { class: 'fp-n', style: 'color:#15803d', text: l.kind === 'IN' ? money(l.amount) : '' }),
          el('td', { class: 'fp-n', style: 'color:#b91c1c', text: l.kind === 'OUT' ? money(l.amount) : '' }),
          el('td', { class: 'fp-n fp-bal', text: l.status === 'HOLD' ? '—' : money(l._bal) }),
          el('td', {}, [acts])]));
      });
      if (!lines.length) tb.appendChild(el('tr', {}, [el('td', { colspan: '8', class: 'fp-sub', style: 'text-align:center;padding:18px', text: d.lines.length ? 'Nothing for this filter.' : 'Nothing planned for ' + monthName(st.month) + ' yet — add the payments and the money expected in above.' })]));
      root.appendChild(el('div', { class: 'fp-card' }, [el('div', { class: 'fp-bar', style: 'margin-bottom:8px' }, [el('b', { text: 'Plan for ' + monthName(st.month) + ' (by due date)' }), el('span', { style: 'flex:1' }), flt]),
        el('div', { style: 'overflow-x:auto' }, [el('table', { class: 'fp-table', id: 'fp-lines' }, [
          el('thead', {}, [el('tr', {}, ['Due', 'For', 'Priority', 'Status', 'In', 'Payment', 'Balance', ''].map(function (h, k) { return el('th', { class: k >= 4 && k <= 6 ? 'fp-n' : '', text: h }); }))]), tb])])]));

      // suggestions from Accounts
      if (d.suggestions && d.suggestions.length) {
        var sb = el('tbody', {});
        var showN = st.sugAll ? d.suggestions.length : 25;
        d.suggestions.slice(0, showN).forEach(function (x) {
          sb.appendChild(el('tr', {}, [el('td', { style: 'white-space:nowrap' }, [el('b', { text: dmy(x.dueDate) }), x.overdue ? el('div', { class: 'fp-sub', style: 'color:#b91c1c', text: 'overdue' }) : null]),
            el('td', {}, [el('div', { text: x.title }), el('div', { class: 'fp-sub', text: x.kind === 'OUT' ? 'to pay' : 'to receive' })]),
            el('td', { class: 'fp-n', style: 'color:' + (x.kind === 'OUT' ? '#b91c1c' : '#15803d'), text: money(x.amount) }),
            el('td', {}, [el('button', { class: 'fp-btn sm', type: 'button', 'data-fp-suggest': x.srcId, text: '+ Add to plan', onclick: function (e) {
              var due = x.dueDate.slice(0, 7) === st.month ? x.dueDate : (st.month === today().slice(0, 7) ? today() : st.month + '-01');
              e.target.disabled = true;
              after(api('POST', '/fund-plan', { month: st.month, kind: x.kind, title: x.title, party: x.party, category: x.category, amount: x.amount, dueDate: due, priority: x.overdue ? 'HIGH' : 'NORMAL', srcId: x.srcId })).catch(function () { e.target.disabled = false; });
            } })])]));
        });
        root.appendChild(el('div', { class: 'fp-card', id: 'fp-suggest' }, [el('b', { text: '💡 From Accounts — open bills and invoices due by end of ' + monthName(st.month) + ' (' + d.suggestions.length + ')' }),
          el('div', { class: 'fp-sub', text: 'This month\'s first, then older ones still open.' }),
          el('div', { style: 'overflow-x:auto;margin-top:6px' }, [el('table', { class: 'fp-table' }, [sb])]),
          d.suggestions.length > showN ? el('button', { class: 'fp-btn sm', type: 'button', id: 'fp-sug-all', text: 'Show all ' + d.suggestions.length, onclick: function () { st.sugAll = true; draw(); } }) : null]));
      }
    }
    function kpi(label, val, cls, sub, id) { return el('div', { class: 'fp-kpi ' + (cls || ''), id: id || null }, [el('span', { text: label }), el('b', { text: val }), sub ? el('div', { class: 'fp-sub', text: sub }) : null]); }

    function form() {
      var d = st.d, e = st.edit, kind = st.kind;
      var cats = kind === 'OUT' ? d.outCategories : d.inCategories;
      var f = {
        title: el('input', { id: 'fp-f-title', value: e ? e.title : '', placeholder: kind === 'OUT' ? 'e.g. Sandvik bill 4512, December salary' : 'e.g. Kaybee payment for invoice 233' }),
        party: el('input', { id: 'fp-f-party', value: e ? e.party || '' : '', placeholder: kind === 'OUT' ? 'Vendor / paid to' : 'Customer / from' }),
        category: el('select', { id: 'fp-f-cat' }, cats.map(function (c) { return el('option', { value: c, text: c }); })),
        amount: el('input', { id: 'fp-f-amount', type: 'number', min: '0', step: '0.01', inputmode: 'decimal', value: e ? String(e.amount) : '', placeholder: '0' }),
        dueDate: el('input', { id: 'fp-f-due', type: 'date', value: e ? e.dueDate : (st.month === today().slice(0, 7) ? today() : st.month + '-01'), min: st.month + '-01', max: st.month + '-' + String(new Date(+st.month.slice(0, 4), +st.month.slice(5), 0).getDate()).padStart(2, '0') }),
        priority: el('select', { id: 'fp-f-prio' }, [['HIGH', 'High — must pay'], ['NORMAL', 'Normal'], ['LOW', 'Low — can wait']].map(function (o) { return el('option', { value: o[0], text: o[1] }); })),
        notes: el('input', { id: 'fp-f-notes', value: e ? e.notes || '' : '', placeholder: 'optional' })
      };
      f.category.value = e && cats.indexOf(e.category) !== -1 ? e.category : cats[0];
      f.priority.value = e ? e.priority : 'NORMAL';
      var seg = el('div', { class: 'fp-seg' }, [['OUT', '− Payment', 'out'], ['IN', '+ Money in', 'in']].map(function (k) {
        return el('button', { type: 'button', class: k[2] + (kind === k[0] ? ' on' : ''), 'data-fp-kind': k[0], text: k[1], onclick: function () { if (st.kind !== k[0]) { st.kind = k[0]; if (st.edit) st.edit = Object.assign({}, st.edit, { kind: k[0] }); draw(); } } });
      }));
      var save = el('button', { class: 'fp-btn pri', type: 'button', id: 'fp-f-save', text: e ? 'Save changes' : (kind === 'OUT' ? 'Add payment' : 'Add money in') });
      save.onclick = function () {
        var body = { month: st.month, kind: kind };
        Object.keys(f).forEach(function (k) { body[k] = f[k].value.trim(); });
        if (!body.title) { toast('Write what it is for.', true); f.title.focus(); return; }
        if (!(parseFloat(body.amount) > 0)) { toast('Enter the amount.', true); f.amount.focus(); return; }
        save.disabled = true;
        after(e && e.id ? api('PUT', '/fund-plan/' + e.id, body) : api('POST', '/fund-plan', body)).then(function () { st.edit = null; draw(); }).catch(function () { save.disabled = false; });
      };
      return el('div', { class: 'fp-card', id: 'fp-form' }, [
        el('div', { class: 'fp-bar', style: 'margin-bottom:8px' }, [el('b', { text: e && e.id ? 'Edit line' : 'Add to the plan' }), seg]),
        el('div', { class: 'fp-form' }, [
          el('label', { class: 'w2' }, ['For *', f.title]), el('label', {}, [kind === 'OUT' ? 'Pay to' : 'From', f.party]), el('label', {}, ['Category', f.category]),
          el('label', {}, ['Amount ₹ *', f.amount]), el('label', {}, ['Due date *', f.dueDate]), el('label', {}, ['Priority', f.priority]), el('label', {}, ['Notes', f.notes])]),
        el('div', { class: 'fp-bar', style: 'margin-top:10px' }, [save, e ? el('button', { class: 'fp-btn', type: 'button', text: 'Cancel', onclick: function () { st.edit = null; draw(); } }) : null,
          !isCeo && kind === 'OUT' ? el('span', { class: 'fp-sub', text: 'Payments go to the CEO for approval.' }) : null])]);
    }

    function exportXlsx(ev) {
      var b = ev.target; b.disabled = true;
      fetch(API + '/api/fund-plan/export?month=' + st.month, { headers: { Authorization: 'Bearer ' + (token() || '') } })
        .then(function (r) { if (!r.ok) throw new Error('Could not make the Excel file'); return r.blob(); })
        .then(function (bl) {
          if (window.CRMSaveFile) return window.CRMSaveFile(bl, 'fund-plan-' + st.month + '.xlsx');
          var u = URL.createObjectURL(bl), a = el('a', { href: u, download: 'fund-plan-' + st.month + '.xlsx' }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000);
        })
        .catch(function (e) { toast(e.message, true); }).then(function () { b.disabled = false; });
    }
    load();
  }
  window.FundPlan = { mount: mount, roles: ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTS'] };
})();
