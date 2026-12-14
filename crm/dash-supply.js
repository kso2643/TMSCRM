/* v11.76: "Pending supplies" card on the Dashboard — order items not (fully) supplied, oldest first,
   with how many days each has waited. Engineers see their own orders; Admins / Accounts see all. */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  var ID = 'dash-supply';
  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (v == null) return; if (k === 'text') n.textContent = v; else if (k === 'style') n.style.cssText = v; else n.setAttribute(k, v); });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function qty(v) { return (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('en-IN'); }
  function css() {
    if (document.getElementById('dash-supply-css')) return;
    document.head.appendChild(el('style', { id: 'dash-supply-css', text:
      '#dash-supply{margin:0 0 1.25rem;border:1px solid #bae6fd;border-radius:1rem;background:#fff;overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.05)}' +
      '.dark #dash-supply{background:#0f172a;border-color:#075985}' +
      '#dash-supply .dsh{display:flex;align-items:center;gap:.7rem;flex-wrap:wrap;padding:.8rem 1rem;background:#f0f9ff;border-bottom:1px solid #e0f2fe}.dark #dash-supply .dsh{background:rgba(14,165,233,.12);border-color:#075985}' +
      '#dash-supply .dsh b{font-size:.95rem;color:#0c4a6e}.dark #dash-supply .dsh b{color:#bae6fd}#dash-supply .dsh a{margin-left:auto;font-size:.82rem;font-weight:600;color:#0369a1;text-decoration:none}' +
      '#dash-supply .k{display:inline-flex;gap:.3rem;align-items:baseline;font-size:.78rem;color:#475569;padding:.15rem .55rem;border-radius:999px;background:#fff;border:1px solid #e0f2fe}.dark #dash-supply .k{background:#0f172a;color:#cbd5e1}' +
      '#dash-supply .k strong{font-size:.95rem;color:#0f172a}.dark #dash-supply .k strong{color:#f1f5f9}' +
      '#dash-supply table{width:100%;border-collapse:collapse;font-size:.82rem}#dash-supply td,#dash-supply th{padding:.45rem .8rem;border-bottom:1px solid #f1f5f9;text-align:left;vertical-align:top}' +
      '#dash-supply th{font-size:.68rem;text-transform:uppercase;letter-spacing:.04em;color:#64748b;font-weight:600}.dark #dash-supply td,.dark #dash-supply th{border-color:#1e293b;color:#cbd5e1}' +
      '#dash-supply tr.r{cursor:pointer}#dash-supply tr.r:hover td{background:#f8fafc}.dark #dash-supply tr.r:hover td{background:#1e293b}' +
      '#dash-supply .d{display:inline-block;font-weight:700;font-size:.72rem;padding:.05rem .45rem;border-radius:999px}#dash-supply .d.w{background:#fef3c7;color:#92400e}#dash-supply .d.b{background:#fee2e2;color:#b91c1c}' +
      '#dash-supply .p{font-size:.7rem;font-weight:700;color:#0369a1}#dash-supply .sub{color:#94a3b8;font-size:.72rem}#dash-supply .wrap{overflow-x:auto}'
    }));
  }
  function anchor() {
    if (!/^\/dashboard\/?$/.test(location.pathname)) return null;
    var main = document.querySelector('main');
    if (!main) return null;
    var h1 = main.querySelector('h1');
    if (!h1) return null;
    // the page header block (title + subtitle), the card goes right after it
    var head = h1.parentElement;
    while (head && head.parentElement && head.parentElement !== main && head.parentElement.children.length === 1) head = head.parentElement;
    return head && head.parentElement ? head : null;
  }
  var busy = false, last = 0;
  function mount() {
    if (busy || document.getElementById(ID) || !token()) return;
    var a = anchor(); if (!a) return;
    busy = true; css();
    fetch(API + '/api/orders/pending-supply', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.json(); }).then(function (j) {
      busy = false; last = Date.now();
      if (!j || !j.success || document.getElementById(ID)) return;
      var d = j.data, a2 = anchor(); if (!a2) return;
      var box = el('section', { id: ID, 'aria-label': 'Pending supplies' });
      box.appendChild(el('div', { class: 'dsh' }, [el('span', { style: 'font-size:1.1rem', text: '🚚' }), el('b', { text: 'Pending supplies' }),
        el('span', { class: 'k', 'data-ds': 'lines' }, [el('strong', { text: String(d.totalLines) }), 'items']),
        el('span', { class: 'k', 'data-ds': 'orders' }, [el('strong', { text: String(d.orders) }), 'orders']),
        el('span', { class: 'k', 'data-ds': 'partly' }, [el('strong', { text: String(d.partly) }), 'partly supplied']),
        el('span', { class: 'k', 'data-ds': 'oldest' }, [el('strong', { text: String(d.oldestDays) }), 'days oldest']),
        el('a', { href: '/orders/?delivery=open', text: 'Open in Orders →' })]));
      if (!d.lines.length) box.appendChild(el('div', { style: 'padding:.9rem 1rem;color:#16a34a;font-size:.85rem', text: '✓ Everything ordered has been supplied.' }));
      else {
        var tb = el('tbody');
        d.lines.slice(0, 8).forEach(function (l) {
          var tr = el('tr', { class: 'r', 'data-ds-line': l.id, title: 'Open order ' + (l.orderNo || '') }, [
            el('td', {}, [el('b', { text: l.orderNo || '—' }), el('div', { class: 'sub', text: l.customer || '' })]),
            el('td', {}, [el('div', { text: l.productName + (l.itemCode && l.itemCode !== 'MANUAL' ? ' (' + l.itemCode + ')' : '') }), l.engineer ? el('div', { class: 'sub', text: l.engineer }) : null]),
            el('td', { style: 'white-space:nowrap' }, [el('b', { text: qty(l.pending) + ' ' + (l.unit || '') }), el('div', { class: 'sub', text: 'of ' + qty(l.quantity) }), l.partly ? el('span', { class: 'p', text: 'partly supplied' }) : null]),
            el('td', { style: 'white-space:nowrap' }, [el('span', { class: 'd ' + (l.pendingDays > 15 ? 'b' : 'w'), text: 'pending ' + l.pendingDays + ' day' + (l.pendingDays === 1 ? '' : 's') }),
              el('div', { class: 'sub', text: 'ordered ' + new Date(l.orderDate + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) })])]);
          tr.addEventListener('click', function () { location.href = '/orders/?q=' + encodeURIComponent(l.orderNo || ''); });
          tb.appendChild(tr);
        });
        box.appendChild(el('div', { class: 'wrap' }, [el('table', {}, [el('thead', {}, [el('tr', {}, ['Order', 'Item', 'Pending qty', 'Waiting'].map(function (h) { return el('th', { text: h }); }))]), tb])]));
        if (d.totalLines > 8) box.appendChild(el('div', { class: 'sub', style: 'padding:.5rem 1rem', text: '+ ' + (d.totalLines - 8) + ' more — open in Orders' }));
      }
      a2.parentElement.insertBefore(box, a2.nextSibling);
    }).catch(function () { busy = false; });
  }
  var t = null;
  new MutationObserver(function () { if (t) return; t = setTimeout(function () { t = null; if (Date.now() - last > 3000 || !document.getElementById(ID)) mount(); }, 300); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
