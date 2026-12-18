/* ══════════════════════════════════════════════════════════════════════
   Get the price from suppliers — one panel used on the Price requests page and the CEO Desk.

   1. Ask suppliers
      - "Same suppliers for all items": pick one or more suppliers → one message each, with all items.
      - "Suppliers item by item": e.g. the drills to the Zecha dealer, the end mills to another brand's
        dealer; several suppliers can be picked for one item to compare. One message per supplier with
        only that supplier's items (tool-wise), each with its own editable text and note.
   2. Supplier prices, grouped by item: type each supplier's price / discount / lead time and our
      customer price (margin shown); the best
      net price is marked; the Super Admin / Admin presses "Choose" on the supplier to buy from
      (the others are told, and it shows here for everyone).
   API: /api/price-requests/batch/:bid/supplier, /api/price-requests/supplier/:qid(/choose) (SupplierQuoteController).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';

  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function me() { try { return JSON.parse(localStorage.getItem('crm_user') || 'null') || {}; } catch (e) { return {}; } }
  function api(method, path, body) {
    var h = { Authorization: 'Bearer ' + (token() || '') };
    if (body) h['Content-Type'] = 'application/json';
    return fetch(API + '/api' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed'); return j; });
    });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k === 'value') n.value = v; else if (k === 'checked') n.checked = !!v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function money(v) { return v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function num(v) { v = String(v == null ? '' : v).replace(/[,₹%\s]/g, ''); return v === '' || isNaN(v) ? null : Number(v); }
  function when(s) { if (!s) return ''; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function itemLabel(it) { return (it.itemCode ? it.itemCode + ' — ' : '') + (it.productName || '') + (it.brand ? ' (' + it.brand + ')' : ''); }
  function toast(msg, bad) {
    var t = document.getElementById('sp-toast');
    if (!t) { t = el('div', { id: 'sp-toast' }); document.body.appendChild(t); }
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.opacity = '1';
    clearTimeout(t._t); t._t = setTimeout(function () { t.style.opacity = '0'; }, 3500);
  }

  function css() {
    if (document.getElementById('sp-css')) return;
    var st = document.createElement('style'); st.id = 'sp-css';
    st.textContent = [
      '.sp{display:grid;gap:.9rem;font-size:.86rem}',
      '.sp h4{margin:0;font-size:.95rem;font-weight:700}',
      '.sp-meta{font-size:.75rem;color:#64748b}',
      '.sp-in{border:1px solid #cbd5e1;border-radius:.5rem;padding:.4rem .55rem;font:inherit;font-size:.85rem;background:#fff;color:#0f172a;min-width:0}',
      '.dark .sp-in{background:#0f172a;border-color:#334155;color:#f1f5f9}',
      'textarea.sp-in{width:100%;resize:vertical}',
      '.sp-btn{display:inline-flex;align-items:center;gap:.3rem;border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:.5rem;padding:.38rem .7rem;font-size:.8rem;font-weight:600;cursor:pointer;text-decoration:none;white-space:nowrap}',
      '.sp-btn.pri{background:#1e3a8a;border-color:#1e3a8a;color:#fff}.sp-btn.grn{background:#0f766e;border-color:#0f766e;color:#fff}.sp-btn.red{color:#b91c1c}',
      '.sp-btn[disabled]{opacity:.5;cursor:default}.dark .sp-btn{background:#1e293b;border-color:#334155;color:#e2e8f0}',
      '.sp-box{border:1px solid #e2e8f0;border-radius:.7rem;padding:.75rem;background:#fff}.dark .sp-box{background:#0f172a;border-color:#334155}',
      '.sp-mode{display:flex;gap:.4rem;flex-wrap:wrap}.sp-mode label{display:flex;gap:.35rem;align-items:center;border:1px solid #cbd5e1;border-radius:9999px;padding:.3rem .75rem;cursor:pointer}',
      '.sp-mode label.on{border-color:#1e3a8a;background:#eef2ff;color:#1e3a8a;font-weight:600}.dark .sp-mode label.on{background:#1e293b;color:#c7d2fe}',
      '.sp-pick{display:flex;flex-wrap:wrap;gap:.3rem;align-items:center}',
      '.sp-chip{display:inline-flex;gap:.25rem;align-items:center;background:#eef2ff;color:#1e3a8a;border-radius:9999px;padding:.15rem .55rem;font-size:.78rem;font-weight:600}',
      '.sp-chip button{border:0;background:none;color:inherit;cursor:pointer;padding:0 .1rem;font-size:.9rem}',
      '.sp-tbl{width:100%;border-collapse:collapse}.sp-tbl th{font-size:.7rem;text-transform:uppercase;letter-spacing:.04em;color:#64748b;text-align:left;padding:.4rem .45rem;border-bottom:1px solid #e2e8f0}',
      '.sp-tbl td{padding:.4rem .45rem;border-bottom:1px solid #f1f5f9;vertical-align:middle}.sp-tbl tr.sp-item td{background:#f8fafc;font-weight:600;border-top:1px solid #e2e8f0}',
      '.dark .sp-tbl tr.sp-item td{background:#1e293b}.sp-tbl tr.sp-chosen td{background:#ecfdf5}.dark .sp-tbl tr.sp-chosen td{background:#064e3b55}',
      '.sp-scroll{overflow-x:auto}.sp-r{text-align:right}',
      '.sp-badge{display:inline-block;border-radius:9999px;padding:.08rem .5rem;font-size:.7rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 14%,#fff)}',
      '.sp-msgs{display:grid;gap:.6rem}',
      '.sp-mtbl{border-collapse:collapse;width:100%;min-width:640px}.sp-mtbl th,main .sp-mtbl thead th,#app-shell-root .sp-mtbl thead th{background:#1e3a8a!important;color:#fff!important;font-size:.74rem!important;text-transform:none;letter-spacing:0;text-align:left;padding:.35rem .45rem;border:1px solid #1e3a8a;white-space:nowrap}',
      '.sp-mtbl td{border:1px solid #cbd5e1;padding:.3rem .45rem;font-size:.8rem;vertical-align:middle}.sp-mtbl tbody tr:nth-child(even) td{background:#f8fafc}.dark .sp-mtbl td{border-color:#334155}.dark .sp-mtbl tbody tr:nth-child(even) td{background:#1e293b}',
      '.sp-mtbl td.sp-blank{min-width:5rem;background:repeating-linear-gradient(135deg,transparent 0 6px,rgba(148,163,184,.12) 6px 7px)}.sp-mtbl td:last-child,.sp-mtbl th:last-child,#app-shell-root .sp-mtbl thead th:last-child,main .sp-mtbl thead th:last-child{border:0;background:none!important}',
      '.sp-seg{display:inline-flex;border:1px solid #cbd5e1;border-radius:.5rem;overflow:hidden}.sp-seg button{border:0;background:#fff;padding:.25rem .6rem;font-size:.75rem;font-weight:600;cursor:pointer;color:#334155}',
      '.sp-seg button.on{background:#1e3a8a;color:#fff}.dark .sp-seg button{background:#1e293b;color:#e2e8f0}.dark .sp-seg button.on{background:#3b82f6}',
      '.sp-best{color:#15803d;font-weight:700}',
      '.sp-acts{min-width:11rem}.sp-acts>*{margin:.12rem 0}',
      '#sp-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483600;background:#0f172a;color:#fff;padding:.6rem 1rem;border-radius:.6rem;font:500 .85rem system-ui,sans-serif;transition:opacity .3s;opacity:0;pointer-events:none}',
      '#sp-toast.bad{background:#7f1d1d}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /** A small "pick suppliers" control: a list + "Other…" name, shown as removable chips. */
  function picker(vendors, chosen, onChange, label) {
    var box = el('div', { class: 'sp-pick', 'data-sp-picker': '1' });
    var sel = el('select', { class: 'sp-in', 'aria-label': label || 'Add supplier', 'data-sp-add': '1' });
    function opts() {
      sel.innerHTML = '';
      sel.appendChild(el('option', { value: '', text: chosen.length ? '+ Add another supplier…' : 'Choose supplier…' }));
      vendors.forEach(function (v) { if (!chosen.some(function (c) { return c.vendorId === v.id; })) sel.appendChild(el('option', { value: v.id, text: v.name + (v.brands ? ' · ' + v.brands : '') })); });
      sel.appendChild(el('option', { value: '__other', text: 'Other (type the name)…' }));
    }
    var other = el('input', { class: 'sp-in', placeholder: 'Supplier name, then Enter', style: 'display:none;width:12rem', 'data-sp-other': '1' });
    function draw() {
      Array.prototype.slice.call(box.querySelectorAll('.sp-chip')).forEach(function (c) { c.remove(); });
      chosen.forEach(function (c, i) {
        box.insertBefore(el('span', { class: 'sp-chip', 'data-sp-chip': c.vendorName }, [c.vendorName,
          el('button', { type: 'button', 'aria-label': 'Remove ' + c.vendorName, text: '×', onclick: function () { chosen.splice(i, 1); draw(); onChange(); } })]), sel);
      });
      opts();
    }
    sel.addEventListener('change', function () {
      if (sel.value === '__other') { other.style.display = ''; other.focus(); return; }
      var v = vendors.filter(function (x) { return x.id === sel.value; })[0];
      if (v) { chosen.push({ vendorId: v.id, vendorName: v.name }); draw(); onChange(); }
    });
    function addOther() {
      var n = other.value.trim(); if (!n) return;
      if (!chosen.some(function (c) { return c.vendorName.toLowerCase() === n.toLowerCase(); })) chosen.push({ vendorId: null, vendorName: n });
      other.value = ''; other.style.display = 'none'; draw(); onChange();
    }
    other.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addOther(); } });
    other.addEventListener('blur', addOther);
    box.appendChild(sel); box.appendChild(other);
    draw();
    return box;
  }

  /** One supplier's ready message — v11.78: shown as a table (item code, description, brand, qty + blank
   *  price / discount / delivery columns for the supplier). Copy puts a real table on the clipboard
   *  (paste into Outlook / Gmail), WhatsApp gets the same rows as text, Excel downloads the table.
   *  "Plain text" switches back to the old editable text. */
  function messageCard(r, requestNo) {
    var tbl = r.table || null;
    var ta = el('textarea', { class: 'sp-in', rows: 9, 'data-sp-msg': r.vendor.name, 'aria-label': 'Message to ' + r.vendor.name }, [r.message]);
    var note = el('textarea', { class: 'sp-in', rows: 2, 'data-sp-note': r.vendor.name, placeholder: 'Note for ' + r.vendor.name + ' (optional) — e.g. urgent, need test certificate…' });
    var phone = String(r.vendor.phone || '').replace(/\D/g, ''); if (phone.length === 10) phone = '91' + phone;
    var mode = tbl ? 'table' : 'text';
    var intro = tbl ? el('textarea', { class: 'sp-in', rows: 4, 'data-sp-intro': r.vendor.name, 'aria-label': 'Opening lines' }, [tbl.intro]) : null;
    var closing = tbl ? el('input', { class: 'sp-in', 'data-sp-closing': r.vendor.name, value: tbl.closing || 'Thank you.', 'aria-label': 'Closing line', style: 'width:100%' }) : null;
    var rows = tbl ? tbl.rows.map(function (x) { return { itemCode: x.itemCode, productName: x.productName, brand: x.brand, qty: x.quantity == null ? '' : String(x.quantity), unit: x.unit || 'Nos' }; }) : [];
    var COLS = ['S.No', 'Item code', 'Description', 'Brand', 'Qty', 'Unit', 'Your price (₹)', 'Discount %', 'Delivery'];
    var body = el('tbody');
    function drawRows() {
      body.innerHTML = '';
      rows.forEach(function (x, i) {
        var q = el('input', { class: 'sp-in', 'data-sp-qty': i, value: x.qty, style: 'width:4.5rem', 'aria-label': 'Qty for ' + (x.itemCode || x.productName) });
        q.addEventListener('input', function () { x.qty = q.value; links(); });
        body.appendChild(el('tr', { 'data-sp-row': i }, [el('td', { text: String(i + 1) }), el('td', { style: 'font-weight:600', text: x.itemCode || '—' }), el('td', { text: x.productName }), el('td', { text: x.brand || '' }),
          el('td', {}, [q]), el('td', { text: x.unit }), el('td', { class: 'sp-blank' }), el('td', { class: 'sp-blank' }), el('td', { class: 'sp-blank' }),
          el('td', {}, [rows.length > 1 ? el('button', { type: 'button', class: 'sp-btn red', 'data-sp-rm': i, title: 'Leave this item out', text: '×', style: 'padding:.1rem .45rem', onclick: function () { rows.splice(i, 1); drawRows(); links(); } }) : null])]));
      });
      count.textContent = rows.length + ' item' + (rows.length === 1 ? '' : 's') + ' · you can edit the text';
    }
    function noteTxt() { return note.value.trim(); }
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function fmtQ(x) { var n = String(x.qty || '').trim(); return n ? n + ' ' + x.unit : ''; }
    /** plain text (WhatsApp, mail fallback) */
    function text() {
      if (mode === 'text') {
        var t = ta.value.replace(/\s+$/, ''), n = noteTxt();
        if (!n) return t;
        var m = /\n\s*Thank you\.?\s*$/i.exec(t);
        return m ? t.slice(0, m.index) + '\n\nNote: ' + n + t.slice(m.index) : t + '\n\nNote: ' + n;
      }
      var out = [intro.value.replace(/\s+$/, ''), '', 'S.No | Item code | Description | Brand | Qty'];
      rows.forEach(function (x, i) { out.push((i + 1) + ' | ' + (x.itemCode || '-') + ' | ' + x.productName + ' | ' + (x.brand || '-') + ' | ' + (fmtQ(x) || '-')); });
      out.push('', 'Please give your price, discount % and delivery for each item.');
      if (noteTxt()) out.push('', 'Note: ' + noteTxt());
      if (closing.value.trim()) out.push('', closing.value.trim());
      return out.join('\n');
    }
    /** the message as HTML with a bordered table — what Outlook / Gmail paste as a real table */
    function html() {
      var td = 'border:1px solid #94a3b8;padding:6px 8px;font-size:13px;vertical-align:top';
      var th = td + ';background:#1e3a8a;color:#ffffff;font-weight:bold;text-align:left';
      var h = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111">' + esc(intro.value.replace(/\s+$/, '')).replace(/\n/g, '<br>') + '<br><br>' +
        '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #94a3b8"><thead><tr>' + COLS.map(function (c) { return '<th style="' + th + '">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>';
      rows.forEach(function (x, i) {
        h += '<tr' + (i % 2 ? ' style="background:#f1f5f9"' : '') + '><td style="' + td + ';text-align:center">' + (i + 1) + '</td><td style="' + td + ';font-weight:bold">' + esc(x.itemCode || '—') + '</td><td style="' + td + '">' + esc(x.productName) +
          '</td><td style="' + td + '">' + esc(x.brand) + '</td><td style="' + td + ';text-align:right">' + esc(String(x.qty || '').trim()) + '</td><td style="' + td + '">' + esc(x.unit) + '</td><td style="' + td + ';min-width:80px"></td><td style="' + td + ';min-width:60px"></td><td style="' + td + ';min-width:80px"></td></tr>';
      });
      h += '</tbody></table><br>';
      if (noteTxt()) h += '<b>Note:</b> ' + esc(noteTxt()) + '<br><br>';
      if (closing.value.trim()) h += esc(closing.value.trim());
      return h + '</div>';
    }
    function copyRich(cb) {
      var t = text();
      if (mode === 'table' && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        var hx = html();
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([hx], { type: 'text/html' }), 'text/plain': new Blob([t], { type: 'text/plain' }) })]).then(function () { cb(true); }, function () { cb(legacyCopy(hx)); });
      } else if (mode === 'table') cb(legacyCopy(html()));
      else { try { navigator.clipboard.writeText(t).then(function () { cb(true); }, function () { ta.select(); cb(document.execCommand('copy')); }); } catch (e) { ta.select(); cb(document.execCommand('copy')); } }
    }
    function legacyCopy(hx) {   // select a hidden copy of the table and copy it — still pastes as a table
      var box = el('div', { contenteditable: 'true', style: 'position:fixed;left:-9999px;top:0' }); box.innerHTML = hx; document.body.appendChild(box);
      var rg = document.createRange(); rg.selectNodeContents(box); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(rg);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      sel.removeAllRanges(); box.remove(); return ok;
    }
    var wa = el('a', { class: 'sp-btn grn', target: '_blank', rel: 'noopener', 'data-sp-wa': r.vendor.name, text: 'WhatsApp' + (phone ? '' : ' (choose contact)') });
    var subject = 'Price request' + (requestNo ? ' ' + requestNo : '') + (r.customer ? ' — ' + r.customer : '');
    var mail = el('a', { class: 'sp-btn', 'data-sp-mail': r.vendor.name, text: '✉ E-mail' });
    mail.addEventListener('click', function () {
      if (mode !== 'table') return;
      copyRich(function (ok) { toast(ok ? 'Mail opened. For the table: in the mail press Ctrl+A, then Ctrl+V — the table is copied' : 'Mail opened with the message as text'); });
    });
    function links() {
      var t = text();
      wa.href = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(t);
      mail.href = 'mailto:' + (r.vendor.email || '') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(t);
    }
    var count = el('span', { class: 'sp-meta' });
    var tableWrap = tbl ? el('div', { 'data-sp-table': r.vendor.name }, [
      el('div', { class: 'sp-meta', style: 'margin:.1rem 0 .2rem', text: 'Opening' }), intro,
      el('div', { class: 'sp-scroll', style: 'margin:.5rem 0' }, [el('table', { class: 'sp-mtbl', 'data-sp-mtbl': r.vendor.name }, [el('thead', {}, [el('tr', {}, COLS.concat(['']).map(function (c) { return el('th', { text: c }); }))]), body])]),
      el('div', { class: 'sp-meta', style: 'margin:.1rem 0 .2rem', text: 'Closing' }), closing]) : null;
    var textWrap = el('div', { 'data-sp-textview': r.vendor.name }, [ta]);
    var modeBtns = tbl ? el('div', { class: 'sp-seg', role: 'group', 'aria-label': 'Message layout' }, [['table', '▦ Table'], ['text', '✎ Plain text']].map(function (m) {
      return el('button', { type: 'button', 'data-sp-mode': m[0], class: mode === m[0] ? 'on' : '', text: m[1], onclick: function () { setMode(m[0]); } });
    })) : null;
    function setMode(m) {
      mode = m;
      if (tableWrap) tableWrap.style.display = m === 'table' ? '' : 'none';
      textWrap.style.display = m === 'text' ? '' : 'none';
      if (modeBtns) Array.prototype.forEach.call(modeBtns.children, function (b) { b.classList.toggle('on', b.getAttribute('data-sp-mode') === m); });
      copyBtn.textContent = m === 'table' ? '⧉ Copy as table' : '⧉ Copy';
      xls.style.display = m === 'table' ? '' : 'none';
      links();
    }
    var copyBtn = el('button', { class: 'sp-btn', type: 'button', 'data-sp-copy': r.vendor.name, text: '⧉ Copy', onclick: function () {
      copyRich(function (ok) { toast(ok ? (mode === 'table' ? 'Table copied — paste it into the mail (Ctrl+V)' : 'Message for ' + r.vendor.name + ' copied') : 'Could not copy — select the text and copy it', !ok); });
    } });
    var xls = el('button', { class: 'sp-btn', type: 'button', 'data-sp-xls': r.vendor.name, text: '⬇ Excel', title: 'Download the table to attach to the mail', onclick: function () {
      var doc = '<html><head><meta charset="utf-8"></head><body>' + html() + '</body></html>';
      var u = URL.createObjectURL(new Blob(['\ufeff' + doc], { type: 'application/vnd.ms-excel' })), a = document.createElement('a');
      a.href = u; a.download = ('Price request ' + (requestNo || '') + ' ' + r.vendor.name).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.xls';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    } });
    ta.addEventListener('input', links); note.addEventListener('input', links);
    if (intro) { intro.addEventListener('input', links); closing.addEventListener('input', links); }
    var card = el('div', { class: 'sp-box', 'data-sp-card': r.vendor.name }, [
      el('div', { style: 'display:flex;justify-content:space-between;gap:.5rem;align-items:center;margin-bottom:.35rem;flex-wrap:wrap' }, [
        el('h4', { text: '✉ ' + r.vendor.name }), el('div', { style: 'display:flex;gap:.5rem;align-items:center;flex-wrap:wrap' }, [modeBtns, count])]),
      tableWrap, textWrap, el('div', { class: 'sp-meta', style: 'margin:.35rem 0 .2rem', text: 'Note' }), note,
      el('div', { style: 'display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.45rem' }, [copyBtn, wa, mail, xls])
    ]);
    if (tbl) drawRows(); else count.textContent = r.count + ' item' + (r.count === 1 ? '' : 's') + ' · you can edit the text';
    setMode(mode);
    return card;
  }

  /**
   * render(host, batchId, opts) — opts: { requestNo, onQuotes(quotes, items), extraActions(q) → node, onChange() }
   * Returns { reload }.
   */
  function render(host, bid, opts) {
    css(); opts = opts || {};
    var role = me().role, canDecide = role === 'SUPER_ADMIN' || role === 'ADMIN';
    var d = null, mode = 'whole', whole = [], perItem = {}, picked = {};
    host.innerHTML = '';
    var root = el('div', { class: 'sp', 'data-sp': bid });
    host.appendChild(root);
    root.appendChild(el('p', { class: 'sp-meta', text: 'Loading…' }));
    function load() {
      return api('GET', '/price-requests/batch/' + encodeURIComponent(bid) + '/supplier').then(function (j) { d = j.data; draw(); })
        .catch(function (e) { root.innerHTML = ''; root.appendChild(el('p', { class: 'sp-meta', style: 'color:#b91c1c', text: e.message })); });
    }
    function draw() {
      root.innerHTML = '';
      d.items.forEach(function (it) { if (!(it.id in picked)) picked[it.id] = true; if (!perItem[it.id]) perItem[it.id] = []; });
      var requestNo = opts.requestNo || (d.items[0] && d.items[0].requestNo) || '';
      // ── 1. ask suppliers
      var ask = el('div', { class: 'sp-box', 'data-sp-ask': '1' });
      ask.appendChild(el('h4', { text: 'Ask suppliers for prices' }));
      var modes = el('div', { class: 'sp-mode', style: 'margin:.5rem 0' });
      [['whole', 'Same supplier(s) for all items'], ['item', 'Choose supplier item by item (different brands / tools)']].forEach(function (m) {
        var r = el('input', { type: 'radio', name: 'sp-mode-' + bid, value: m[0], checked: mode === m[0], 'data-sp-mode': m[0] });
        r.addEventListener('change', function () { mode = m[0]; draw(); });
        modes.appendChild(el('label', { class: mode === m[0] ? 'on' : '' }, [r, m[1]]));
      });
      ask.appendChild(modes);
      var body = el('div', {});
      if (mode === 'whole') {
        body.appendChild(el('div', { class: 'sp-meta', style: 'margin-bottom:.25rem', text: 'Suppliers — each gets one message with the ticked items' }));
        body.appendChild(picker(d.vendors, whole, function () {}, 'Supplier for all items'));
        body.appendChild(el('div', { style: 'display:flex;flex-wrap:wrap;gap:.3rem .9rem;margin-top:.5rem' }, d.items.map(function (it) {
          var cb = el('input', { type: 'checkbox', checked: picked[it.id], 'data-sp-item': it.id });
          cb.addEventListener('change', function () { picked[it.id] = cb.checked; });
          return el('label', { style: 'display:flex;gap:.3rem;align-items:center' }, [cb, (it.itemCode || it.productName) + (it.quantity != null ? ' × ' + Number(it.quantity) : '')]);
        })));
      } else {
        body.appendChild(el('div', { class: 'sp-meta', style: 'margin-bottom:.25rem', text: 'Pick the supplier(s) for each item — you can pick more than one to compare. Each supplier gets one message with only its items.' }));
        var tb = el('tbody');
        d.items.forEach(function (it) {
          tb.appendChild(el('tr', { 'data-sp-row': it.id }, [
            el('td', {}, [el('b', { text: it.itemCode || it.productName }), el('div', { class: 'sp-meta', text: (it.itemCode ? it.productName + ' · ' : '') + (it.brand || '') + (it.quantity != null ? ' · Qty ' + Number(it.quantity) : '') })]),
            el('td', { style: 'min-width:16rem' }, [picker(d.vendors, perItem[it.id], function () {}, 'Supplier for ' + (it.itemCode || it.productName))])
          ]));
        });
        body.appendChild(el('div', { class: 'sp-scroll' }, [el('table', { class: 'sp-tbl' }, [el('thead', {}, [el('tr', {}, [el('th', { text: 'Item' }), el('th', { text: 'Supplier(s)' })])]), tb])]));
      }
      ask.appendChild(body);
      var msgs = el('div', { class: 'sp-msgs', style: 'margin-top:.6rem', 'data-sp-msgs': '1' });
      var go = el('button', { class: 'sp-btn pri', type: 'button', 'data-sp-go': '1', style: 'margin-top:.6rem', text: 'Create supplier requests' });
      go.addEventListener('click', function () {
        // supplier → items
        var groups = {};
        function add(v, itemId) { var k = (v.vendorId || '') + '|' + v.vendorName.toLowerCase(); (groups[k] = groups[k] || { v: v, ids: [] }).ids.push(itemId); }
        if (mode === 'whole') {
          var ids = d.items.filter(function (it) { return picked[it.id]; }).map(function (it) { return it.id; });
          if (!whole.length) { toast('Choose at least one supplier.', true); return; }
          if (!ids.length) { toast('Tick the items to ask about.', true); return; }
          whole.forEach(function (v) { ids.forEach(function (i) { add(v, i); }); });
        } else {
          d.items.forEach(function (it) { perItem[it.id].forEach(function (v) { add(v, it.id); }); });
          if (!Object.keys(groups).length) { toast('Pick a supplier for at least one item.', true); return; }
        }
        go.disabled = true; msgs.innerHTML = '';
        var list = Object.keys(groups).map(function (k) { return groups[k]; });
        (function next(i) {
          if (i >= list.length) { go.disabled = false; toast(list.length + ' supplier request' + (list.length === 1 ? '' : 's') + ' ready — send each message'); return; }
          var g = list[i];
          api('POST', '/price-requests/batch/' + encodeURIComponent(bid) + '/supplier', g.v.vendorId ? { vendorId: g.v.vendorId, itemIds: g.ids } : { vendorName: g.v.vendorName, itemIds: g.ids })
            .then(function (j) {
              d.quotes = j.data.quotes; drawQuotes();
              msgs.appendChild(messageCard({ vendor: j.data.vendor, message: j.data.message, table: j.data.table, customer: j.data.customer, count: g.ids.length }, requestNo));
            }).catch(function (e) { toast(g.v.vendorName + ': ' + e.message, true); })
            .then(function () { next(i + 1); });
        })(0);
      });
      ask.appendChild(go); ask.appendChild(msgs);
      root.appendChild(ask);
      // vendor price lists
      var hits = d.items.filter(function (it) { return d.priceList[String(it.itemCode || '').toUpperCase()]; });
      if (hits.length) root.appendChild(el('div', { class: 'sp-box' }, [el('h4', { text: 'On vendor price lists' })].concat(hits.map(function (it) {
        return el('div', { class: 'sp-meta', style: 'margin-top:.25rem' }, [el('b', { text: it.itemCode + ': ' }), d.priceList[String(it.itemCode).toUpperCase()].slice(0, 4).map(function (p) {
          return p.vendorName + ' ' + money(p.netPrice != null ? p.netPrice : p.price) + (p.leadTime ? ' (' + p.leadTime + ')' : '') + (p.stockQty != null ? ' · stock ' + Number(p.stockQty) : '');
        }).join(' · ')]);
      }))));
      // ── 2. prices, grouped by item
      qBox = el('div', { class: 'sp-box', 'data-sp-quotes': '1' });
      root.appendChild(qBox);
      drawQuotes();
    }
    var qBox = null;
    function drawQuotes() {
      if (!qBox) return;
      qBox.innerHTML = '';
      qBox.appendChild(el('h4', { text: 'Supplier prices — ' + (canDecide ? 'press “Choose” on the supplier to buy from' : 'the supplier chosen to buy from is marked ✔') }));
      if (opts.onQuotes) try { opts.onQuotes(d.quotes, d.items); } catch (e) {}
      if (!d.quotes.length) { qBox.appendChild(el('p', { class: 'sp-meta', style: 'margin-top:.4rem', text: 'No supplier asked yet.' })); return; }
      var tb = el('tbody');
      d.items.forEach(function (it) {
        var qs = d.quotes.filter(function (q) { return q.requestId === it.id; });
        if (!qs.length) return;
        var best = null; qs.forEach(function (q) { if (q.netPrice != null && (best == null || q.netPrice < best)) best = q.netPrice; });
        var chosen = qs.filter(function (q) { return q.chosen; })[0];
        tb.appendChild(el('tr', { class: 'sp-item', 'data-sp-qitem': it.id }, [el('td', { colspan: '10' }, [
          itemLabel(it) + (it.quantity != null ? ' · Qty ' + Number(it.quantity) : ''),
          chosen ? el('span', { class: 'sp-badge', style: '--c:#15803d;margin-left:.5rem', text: '✔ Buy from ' + chosen.vendorName + (chosen.chosenByName ? ' — chosen by ' + chosen.chosenByName : '') }) : el('span', { class: 'sp-meta', style: 'margin-left:.5rem;font-weight:400', text: qs.length + ' supplier' + (qs.length === 1 ? '' : 's') + ' asked' })
        ])]));
        qs.forEach(function (q) {
          var pr = el('input', { class: 'sp-in', type: 'number', step: 'any', min: '0', placeholder: 'Price ₹', value: q.price != null ? q.price : '', style: 'width:6rem', 'data-q-price': q.id });
          var di = el('input', { class: 'sp-in', type: 'number', step: 'any', min: '0', max: '100', placeholder: 'Disc %', value: q.discount != null ? q.discount : '', style: 'width:4.3rem' });
          var lt = el('input', { class: 'sp-in', placeholder: 'Lead time', value: q.leadTime || '', style: 'width:5.5rem' });
          var no = el('input', { class: 'sp-in', placeholder: 'Note', value: q.note || '', style: 'width:6.5rem' });
          // our price to the customer for this offer (the supplier price is our cost) → margin
          var cu = el('input', { class: 'sp-in', type: 'number', step: 'any', min: '0', placeholder: 'Customer ₹', value: q.customerPrice != null ? q.customerPrice : '', style: 'width:6.3rem', 'data-q-cust': q.id, 'aria-label': 'Customer price from ' + q.vendorName });
          var mg = el('div', { class: 'sp-meta', 'data-q-margin': q.id, style: 'white-space:nowrap' });
          var net = el('span', { class: q.netPrice != null && q.netPrice === best && qs.length > 1 ? 'sp-best' : '', text: q.netPrice != null ? money(q.netPrice) + (q.netPrice === best && qs.length > 1 ? ' ★' : '') : '—' });
          function calc() {
            var p = num(pr.value), x = num(di.value) || 0, n = p != null ? Math.round(p * (100 - x)) / 100 : null, c = num(cu.value);
            net.textContent = n != null ? money(n) : '—';
            if (n != null && c != null && c > 0) { var m = c - n, pc = Math.round(m / c * 1000) / 10; mg.textContent = 'margin ' + money(m) + ' · ' + pc + '%'; mg.style.color = m < 0 ? '#b91c1c' : pc < 10 ? '#b45309' : '#15803d'; }
            else mg.textContent = '';
          }
          pr.addEventListener('input', calc); di.addEventListener('input', calc); cu.addEventListener('input', calc); calc();
          var st = q.status === 'RECEIVED' ? ['Received', '#16a34a'] : q.status === 'NO_QUOTE' ? ['No quote', '#64748b'] : ['Asked', '#d97706'];
          var decide = canDecide ? el('button', { class: 'sp-btn ' + (q.chosen ? 'grn' : ''), type: 'button', 'data-q-choose': q.id, title: q.chosen ? 'Clear the choice' : 'Buy this item from ' + q.vendorName, text: q.chosen ? '✔ Chosen' : 'Choose',
            onclick: function () {
              var body = { chosen: !q.chosen };
              if (!q.chosen) { var n = prompt('Buy ' + (it.itemCode || it.productName) + ' from ' + q.vendorName + '?\nNote for the admins (optional):', ''); if (n === null) return; body.note = n; }
              api('PATCH', '/price-requests/supplier/' + encodeURIComponent(q.id) + '/choose', body)
                .then(function (j) { toast(j.message); d.quotes = j.data.quotes; drawQuotes(); if (opts.onChange) opts.onChange(); }).catch(function (e) { toast(e.message, true); });
            } }) : (q.chosen ? el('span', { class: 'sp-badge', style: '--c:#15803d', text: '✔ Chosen' }) : null);
          tb.appendChild(el('tr', { class: q.chosen ? 'sp-chosen' : '', 'data-quote': q.id }, [
            el('td', { style: 'min-width:8.5rem' }, [el('b', { text: q.vendorName }), el('div', { class: 'sp-meta', text: 'asked ' + when(q.askedAt) + (q.chosen && q.chosenNote ? ' · “' + q.chosenNote + '”' : '') })]),
            el('td', {}, [el('span', { class: 'sp-badge', style: '--c:' + st[1], text: st[0] })]),
            el('td', {}, [pr]), el('td', {}, [di]), el('td', { class: 'sp-r', style: 'white-space:nowrap' }, [net]), el('td', {}, [cu, mg]), el('td', {}, [lt]), el('td', {}, [no]),
            el('td', { class: 'sp-acts' }, [
              el('button', { class: 'sp-btn grn', type: 'button', 'data-q-save': q.id, text: 'Save', onclick: function () {
                api('PUT', '/price-requests/supplier/' + encodeURIComponent(q.id), { price: pr.value, discount: di.value, customerPrice: cu.value, leadTime: lt.value, note: no.value })
                  .then(function (j) { toast(j.message); d.quotes = j.data.quotes; drawQuotes(); }).catch(function (e) { toast(e.message, true); });
              } }), ' ',
              el('button', { class: 'sp-btn', type: 'button', title: 'Supplier did not quote', text: '✕ No quote', onclick: function () {
                api('PUT', '/price-requests/supplier/' + encodeURIComponent(q.id), { status: 'NO_QUOTE', note: no.value }).then(function (j) { d.quotes = j.data.quotes; drawQuotes(); }).catch(function (e) { toast(e.message, true); });
              } }), ' ',
              opts.extraActions ? opts.extraActions(q) : null, ' ',
              el('button', { class: 'sp-btn red', type: 'button', title: 'Remove', text: '🗑', onclick: function () {
                if (!confirm('Remove ' + q.vendorName + ' for this item?')) return;
                api('DELETE', '/price-requests/supplier/' + encodeURIComponent(q.id)).then(function (j) { d.quotes = j.data.quotes; drawQuotes(); }).catch(function (e) { toast(e.message, true); });
              } })
            ]),
            el('td', {}, [decide])
          ]));
        });
      });
      qBox.appendChild(el('div', { class: 'sp-scroll', style: 'margin-top:.5rem' }, [el('table', { class: 'sp-tbl' }, [
        el('thead', {}, [el('tr', {}, ['Supplier', 'Status', 'Supplier price', 'Disc %', 'Net (cost)', 'Customer price', 'Lead time', 'Note', '', 'Buy from'].map(function (h, i) { return el('th', { class: i === 4 ? 'sp-r' : null, text: h }); }))]), tb])]));
    }
    load();
    return { reload: load };
  }

  window.SupplierPanel = { render: render };
})();
