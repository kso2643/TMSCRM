/* ══════════════════════════════════════════════════════════════════════
   customer-contacts.js — more than one contact person per customer (v11.58).
   Customers page (Add / Edit form) and the customer detail page.

   The form has one "Contact person / Phone / Designation". Under it this adds
   "More contact persons": any number of rows — name, mobile, designation,
   e-mail — with "+ Add contact person" and ✕ to remove one.
   The rows go to the API with the form's own Save (the form's request gets a
   "contacts" list added), so nothing extra has to be pressed.
   The detail page shows every contact with tap-to-call / WhatsApp / mail.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__custContacts || !/^\/customers\/(detail\/?)?$/.test(location.pathname)) return;
  window.__custContacts = true;
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function get(path) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) { return r.json(); });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function css() {
    if (document.getElementById('cc-css')) return;
    var s = el('style', { id: 'cc-css' });
    s.textContent = '#cc-box{border:1px dashed #94a3b8;border-radius:10px;padding:10px 12px;background:rgba(241,245,249,.6)}.dark #cc-box{background:rgba(30,41,59,.5);border-color:#475569}' +
      '#cc-box .cc-row{display:grid;grid-template-columns:1.3fr 1fr 1fr 1.2fr auto;gap:6px;margin-top:6px;align-items:center}' +
      '#cc-box .cc-row input{width:100%;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;background:#fff;color:#0f172a}.dark #cc-box .cc-row input{background:#0f172a;color:#e2e8f0;border-color:#475569}' +
      '#cc-box .cc-x{border:1px solid #fecaca;background:#fff;color:#b91c1c;border-radius:8px;padding:6px 10px;cursor:pointer}' +
      '#cc-box .cc-add{margin-top:8px;border:1px solid #93c5fd;background:#eff6ff;color:#1d4ed8;border-radius:8px;padding:6px 12px;font-weight:600;cursor:pointer}' +
      '#cc-box .cc-head{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:baseline}' +
      '@media (max-width:640px){#cc-box .cc-row{grid-template-columns:1fr 1fr;padding-bottom:8px;border-bottom:1px solid #e2e8f0}#cc-box .cc-row .cc-x{grid-column:span 2}}' +
      '#cc-card{margin:12px 0}#cc-card table{width:100%;border-collapse:collapse;font-size:14px}#cc-card th,#cc-card td{padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:left}#cc-card th{font-size:12px;color:#64748b;font-weight:600}' +
      '#cc-card a{color:#1d4ed8;text-decoration:none;margin-right:10px;white-space:nowrap}';
    document.head.appendChild(s);
  }

  /* ── the form's own Save gets the contacts added to its request (axios → XMLHttpRequest) ── */
  var editor = null;   // { rows(): [...] } while the form is open
  var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__ccM = String(m || '').toUpperCase(); this.__ccU = String(u || ''); return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    try {
      if (editor && document.body.contains(editor.box) && typeof body === 'string' &&
          ((this.__ccM === 'POST' && /\/customers\/?(\?|$)/.test(this.__ccU)) || (this.__ccM === 'PUT' && /\/customers\/[^/?]+\/?(\?|$)/.test(this.__ccU)))) {
        var j = JSON.parse(body);
        if (j && typeof j === 'object' && j.companyName !== undefined) { j.contacts = editor.rows(); body = JSON.stringify(j); }
      }
    } catch (e) {}
    return XS.call(this, body);
  };
  var FO = window.fetch;   // in case the form is ever moved to fetch
  if (FO) window.fetch = function (u, o) {
    try {
      var m = String((o && o.method) || 'GET').toUpperCase(), url = String(u && u.url || u);
      if (editor && document.body.contains(editor.box) && o && typeof o.body === 'string' &&
          ((m === 'POST' && /\/api\/customers\/?(\?|$)/.test(url)) || (m === 'PUT' && /\/api\/customers\/[^/?]+\/?(\?|$)/.test(url)))) {
        var j = JSON.parse(o.body);
        if (j && j.companyName !== undefined) { j.contacts = editor.rows(); o = Object.assign({}, o, { body: JSON.stringify(j) }); }
      }
    } catch (e) {}
    return FO.call(this, u, o);
  };

  function labelInput(form, text) {
    var lab = Array.prototype.filter.call(form.querySelectorAll('label'), function (l) { return l.textContent.trim() === text; })[0];
    if (!lab) return null;
    return lab.parentNode.querySelector('input, select, textarea');
  }

  function attachForm(form) {
    var email = labelInput(form, 'Email'), comp = labelInput(form, 'Company name *');
    if (!email || !comp || form.querySelector('#cc-box')) return;
    css();
    var wrapEmail = email.closest('div');
    var grid = wrapEmail.parentNode;
    var list = [];
    var box = el('div', { id: 'cc-box', class: 'sm:col-span-2' });
    var rowsBox = el('div', { id: 'cc-rows' });
    var hint = el('span', { style: 'font-size:12px;color:#64748b', text: 'Purchase, accounts, plant head… name and mobile are needed; saved with "Save".' });
    function draw() {
      rowsBox.innerHTML = '';
      list.forEach(function (c, i) {
        function inp(k, ph, type) {
          var x = el('input', { type: type || 'text', placeholder: ph, value: c[k] || '', 'data-cc': k, 'data-cc-row': String(i), autocomplete: 'off' });
          x.addEventListener('input', function () { c[k] = x.value; });
          return x;
        }
        rowsBox.appendChild(el('div', { class: 'cc-row', 'data-cc-i': String(i) }, [
          inp('name', 'Name *'), inp('phone', 'Mobile *', 'tel'), inp('designation', 'Designation'), inp('email', 'E-mail (optional)', 'email'),
          el('button', { type: 'button', class: 'cc-x', title: 'Remove this contact', text: '✕', 'data-cc-del': String(i), onclick: function () { list.splice(i, 1); draw(); } })]));
      });
      if (!list.length) rowsBox.appendChild(el('div', { style: 'font-size:13px;color:#64748b;margin-top:4px', text: 'No other contact persons yet.' }));
    }
    box.appendChild(el('div', { class: 'cc-head' }, [el('span', { class: 'label', style: 'margin:0;font-weight:600', text: 'More contact persons' }), hint]));
    box.appendChild(rowsBox);
    box.appendChild(el('button', { type: 'button', class: 'cc-add', id: 'cc-add', text: '+ Add contact person', onclick: function () {
      list.push({ name: '', phone: '', designation: '', email: '' }); draw();
      var r = rowsBox.querySelectorAll('[data-cc=name]'); if (r.length) r[r.length - 1].focus();
    } }));
    grid.insertBefore(box, wrapEmail.nextSibling);
    draw();
    editor = { box: box, rows: function () {
      return list.map(function (c) { return { name: (c.name || '').trim(), phone: (c.phone || '').trim(), designation: (c.designation || '').trim(), email: (c.email || '').trim() }; })
        .filter(function (c) { return c.name || c.phone || c.designation || c.email; });
    } };
    // Edit: load the customer's saved contacts (the company name is unique)
    var name = (comp.value || '').trim();
    if (name) {
      box.setAttribute('data-cc-loading', '1');
      get('/customers?limit=50&search=' + encodeURIComponent(name)).then(function (j) {
        var items = (j && j.data && (j.data.items || j.data.customers || j.data)) || [];
        if (!Array.isArray(items)) items = [];
        var c = items.filter(function (x) { return (x.companyName || '').trim().toLowerCase() === name.toLowerCase(); })[0];
        if (c && Array.isArray(c.contacts) && !list.length) { list = c.contacts.map(function (x) { return Object.assign({}, x); }); draw(); }
      }).catch(function () {}).then(function () { box.removeAttribute('data-cc-loading'); });
    }
  }

  /* ── detail page: every contact person, tap to call / WhatsApp / mail ── */
  function detailCard() {
    var id = new URLSearchParams(location.search).get('id');
    if (!id || document.getElementById('cc-card')) return;
    var back = Array.prototype.filter.call(document.querySelectorAll('a, button'), function (b) { return /Back to list/.test(b.textContent); })[0];
    var h1 = document.querySelector('main h1, h1.page-title') || Array.prototype.filter.call(document.querySelectorAll('h1'), function (h) { return !h.closest('header'); })[0];
    if (!back || !h1) return;
    css();
    var card = el('div', { id: 'cc-card', class: 'card p-4' }, [el('div', { style: 'font-weight:600;margin-bottom:6px', text: 'Contact persons' }), el('div', { id: 'cc-card-body', style: 'font-size:13px;color:#64748b', text: 'Loading…' })]);
    var host = back.closest('.card') || h1.closest('.card') || h1.parentNode.parentNode;   // under the customer's main card
    host.parentNode.insertBefore(card, host.nextSibling);
    get('/customers/' + encodeURIComponent(id)).then(function (j) {
      var c = j && j.data && j.data.customer; var body = document.getElementById('cc-card-body');
      if (!c || !body) return;
      var all = [{ name: c.contactPerson, phone: c.contactNumber, designation: c.designation, email: c.email, main: true }].concat(c.contacts || []).filter(function (x) { return x.name || x.phone; });
      body.innerHTML = ''; body.style.color = '';
      if (!all.length) { body.textContent = 'No contact persons.'; return; }
      function digits(p) { var d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; }
      body.appendChild(el('div', { style: 'overflow-x:auto' }, [el('table', { id: 'cc-table' }, [
        el('thead', {}, [el('tr', {}, ['Name', 'Designation', 'Mobile', 'E-mail', ''].map(function (h) { return el('th', { text: h }); }))]),
        el('tbody', {}, all.map(function (x) {
          return el('tr', { 'data-cc-name': x.name || '' }, [
            el('td', {}, [el('b', { text: x.name || '—' }), x.main ? el('span', { style: 'font-size:11px;color:#64748b;margin-left:6px', text: '(main)' }) : null]),
            el('td', { text: x.designation || '—' }), el('td', { text: x.phone || '—' }), el('td', { text: x.email || '—' }),
            el('td', {}, [x.phone ? el('a', { href: 'tel:' + String(x.phone).replace(/[^\d+]/g, ''), text: '📞 Call' }) : null,
              x.phone ? el('a', { href: 'https://wa.me/' + digits(x.phone), target: '_blank', rel: 'noopener', text: '💬 WhatsApp' }) : null,
              x.email ? el('a', { href: 'mailto:' + x.email, text: '✉ Mail' }) : null])]);
        }))])]));
    }).catch(function () {});
  }

  new MutationObserver(function () {
    clearTimeout(attachForm._t);
    attachForm._t = setTimeout(function () {
      if (/detail/.test(location.pathname)) { detailCard(); return; }
      // the Add / Edit customer dialog: the block holding both "Company name *" and "Email"
      Array.prototype.forEach.call(document.querySelectorAll('label'), function (l) {
        if (l.textContent.trim() !== 'Company name *') return;
        var f = l.parentNode;
        while (f && f !== document.body && !labelInput(f, 'Email')) f = f.parentNode;
        if (f && f !== document.body) attachForm(f);
      });
      if (editor && !document.body.contains(editor.box)) editor = null;
    }, 150);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
