/* ══════════════════════════════════════════════════════════════════════
   Auto PO (v11.79) — Vendors → 🧾 Auto PO.

   "What to buy" list that becomes vendor purchase orders:
     • found by itself — customers' regular items that are low (key customers' regular
       moving items under the low-stock limit, regular items short of what the customer
       usually takes). Checked when the page opens, by "Check low stock now", and every morning.
     • ＋ Add item by hand · ⤒ Upload the Excel template (check, then add)
     • every line: qty, price, vendor, TMS / APJ, note can be changed; ✎ more; × delete
     • tick lines → Raise PO: one PO per vendor (Vendors → Purchase orders), then
       ✉ Send e-mail (PDF attached, items as a table) or Open in mail app, 📄 PDF, ✎ Edit PO.
   AutoPO.mount(host)
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.AutoPO) return;
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function api(method, path, body, raw) {
    var opt = { method: method, headers: { Authorization: 'Bearer ' + (token() || '') } };
    if (raw) opt.body = raw;
    else if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(API + '/api' + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) location.href = '/login/';
        if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed (' + r.status + ')');
        return j;
      });
    });
  }
  function download(path, name) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || 'Download failed'); });
      return r.blob().then(function (b) {
        var u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      });
    });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function money(v) { return v == null || v === '' ? '—' : '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function qty(v) { return v == null ? '' : String(Math.round(Number(v) * 100) / 100); }
  function when(s) { if (!s) return ''; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function toast(msg, bad) {
    var t = document.getElementById('ap-toast');
    if (!t) { t = el('div', { id: 'ap-toast' }); document.body.appendChild(t); }
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.opacity = '1';
    clearTimeout(t._t); t._t = setTimeout(function () { t.style.opacity = '0'; }, 4000);
  }
  function css() {
    if (document.getElementById('ap-css')) return;
    var st = document.createElement('style'); st.id = 'ap-css';
    st.textContent = [
      '.ap-bar{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;margin:.6rem 0}',
      '.ap-tabs{display:flex;gap:.3rem;flex-wrap:wrap;margin:.4rem 0 .7rem}.ap-tabs button{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:.3rem .8rem;font-size:.8rem;font-weight:600;cursor:pointer;color:#334155}',
      '.ap-tabs button.on{background:#1e3a8a;border-color:#1e3a8a;color:#fff}.dark .ap-tabs button{background:#0f172a;color:#e2e8f0;border-color:#334155}.dark .ap-tabs button.on{background:#2563eb}',
      '.ap-t{width:100%;border-collapse:collapse;font-size:.82rem}.ap-t th{text-align:left;font-size:.7rem;text-transform:uppercase;color:#64748b;padding:.45rem .4rem;border-bottom:1px solid #e2e8f0;white-space:nowrap}',
      '.ap-t td{padding:.4rem;border-bottom:1px solid #f1f5f9;vertical-align:top}.dark .ap-t td,.dark .ap-t th{border-color:#334155}.ap-t tr.on td{background:#eff6ff}.dark .ap-t tr.on td{background:#1e3a8a33}',
      '.ap-t input,.ap-t select{border:1px solid #cbd5e1;border-radius:.4rem;padding:.28rem .4rem;font-size:.8rem;background:#fff;color:inherit;min-width:0}.dark .ap-t input,.dark .ap-t select{background:#0f172a;border-color:#334155}',
      '.ap-sub{font-size:.74rem;color:#64748b}.ap-src{display:inline-block;border-radius:999px;padding:.05rem .45rem;font-size:.68rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 13%,#fff)}',
      '.ap-sel{position:sticky;bottom:0;z-index:5;display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;background:#1e3a8a;color:#fff;border-radius:.7rem;padding:.6rem .8rem;margin-top:.7rem;box-shadow:0 8px 24px rgba(15,23,42,.25)}',
      '.ap-sel input,.ap-sel select{border:0;border-radius:.4rem;padding:.3rem .45rem;font-size:.8rem;color:#0f172a}.ap-sel label{font-size:.75rem;display:flex;gap:.3rem;align-items:center}',
      '.ap-po{border:1px solid #bbf7d0;background:#f0fdf4;border-radius:.7rem;padding:.7rem;margin:.5rem 0}.dark .ap-po{background:#052e1640;border-color:#166534}',
      '.ap-modal{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:1rem}',
      '.ap-dlg{background:#fff;border-radius:.9rem;padding:1rem;max-width:640px;width:100%;max-height:92vh;overflow:auto;display:grid;gap:.55rem}.dark .ap-dlg{background:#1e293b}',
      '.ap-dlg label{display:block;font-size:.72rem;font-weight:600;color:#64748b}.ap-dlg input,.ap-dlg select,.ap-dlg textarea{width:100%;border:1px solid #cbd5e1;border-radius:.45rem;padding:.4rem .5rem;font-size:.85rem;background:#fff;color:inherit}',
      '.dark .ap-dlg input,.dark .ap-dlg select,.dark .ap-dlg textarea{background:#0f172a;border-color:#334155}.ap-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.5rem}',
      '.ap-sug{border:1px solid #cbd5e1;border-radius:.45rem;margin-top:.2rem;max-height:180px;overflow:auto;background:#fff}.dark .ap-sug{background:#0f172a}.ap-sug button{display:block;width:100%;text-align:left;border:0;background:none;padding:.35rem .5rem;font-size:.8rem;cursor:pointer;color:inherit}.ap-sug button:hover{background:#eff6ff}',
      '.ap-err{color:#b91c1c;font-size:.8rem;min-height:1rem}',
      '#ap-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483600;background:#0f766e;color:#fff;padding:.6rem 1rem;border-radius:.6rem;font:500 .85rem system-ui,sans-serif;transition:opacity .3s;max-width:90vw}#ap-toast.bad{background:#b91c1c}'
    ].join('\n');
    document.head.appendChild(st);
  }
  var SRC = { AUTO: ['🤖 Auto · low stock', '#7c3aed'], MANUAL: ['✍ Added by hand', '#0f766e'], UPLOAD: ['⤒ From Excel', '#1d4ed8'] };

  function mount(host) {
    css();
    var S = { status: 'OPEN', lines: [], vendors: [], picked: {}, counts: {}, made: [] };
    var card = el('div', { class: 'vd-card', id: 'ap-root' });
    host.appendChild(card);
    var info = el('div', { class: 'ap-sub', id: 'ap-info' });
    var fileIn = el('input', { type: 'file', accept: '.xlsx,.csv', style: 'display:none', id: 'ap-file' });
    var tabs = el('div', { class: 'ap-tabs' });
    var list = el('div', { id: 'ap-list' });
    var made = el('div', { id: 'ap-made' });
    card.appendChild(el('div', { style: 'display:flex;justify-content:space-between;gap:.6rem;flex-wrap:wrap;align-items:flex-start' }, [
      el('div', {}, [el('h2', { style: 'margin:0;font-size:1.1rem', text: '🧾 Auto PO — items to order' }),
        el('p', { class: 'ap-sub', style: 'margin:.2rem 0 0;max-width:760px', text: 'Customers’ regular items that run low are added here by themselves. Add more by hand or from Excel, change qty / price / vendor, then tick and Raise PO — one purchase order per vendor, ready to e-mail.' })]),
      el('div', { class: 'ap-bar', style: 'margin:0' }, [
        el('button', { class: 'vd-btn', type: 'button', id: 'ap-scan', text: '🔄 Check low stock now', onclick: scan }),
        el('button', { class: 'vd-btn pri', type: 'button', id: 'ap-add', text: '＋ Add item', onclick: function () { lineDialog(null); } }),
        el('button', { class: 'vd-btn', type: 'button', id: 'ap-template', text: '⬇ Template', onclick: function () { download('/auto-po/template', 'auto-po-template.xlsx').catch(function (e) { toast(e.message, true); }); } }),
        el('button', { class: 'vd-btn', type: 'button', id: 'ap-upload', text: '⤒ Upload Excel', onclick: function () { fileIn.value = ''; fileIn.click(); } }), fileIn])]));
    card.appendChild(info); card.appendChild(made); card.appendChild(tabs); card.appendChild(list);
    fileIn.addEventListener('change', function () { if (fileIn.files[0]) uploadDialog(fileIn.files[0]); });

    function load(scanFlag) {
      clear(list).appendChild(el('div', { class: 'vd-empty', text: 'Loading…' }));
      return api('GET', '/auto-po?status=' + S.status + (scanFlag === false ? '&scan=0' : '')).then(function (j) {
        var d = j.data;
        S.lines = d.lines; S.vendors = d.vendors; S.counts = d.counts || {}; S.driver = d.driver;
        Object.keys(S.picked).forEach(function (id) { if (!S.lines.some(function (l) { return l.id === id && l.status === 'OPEN'; })) delete S.picked[id]; });
        info.textContent = 'Low stock last checked ' + (d.lastScan ? when(d.lastScan) : '—') + (d.added ? ' · ' + d.added + ' new item' + (d.added === 1 ? '' : 's') + ' found just now' : '') + ' · checked again every 3 hours and every morning (alert at 9:30).';
        draw();
      }).catch(function (e) { clear(list).appendChild(el('div', { class: 'vd-empty', style: 'color:#b91c1c', text: e.message })); });
    }
    function scan() {
      var b = document.getElementById('ap-scan'); b.disabled = true;
      api('POST', '/auto-po/scan').then(function (j) { toast(j.message); S.status = 'OPEN'; return load(false); }).catch(function (e) { toast(e.message, true); }).then(function () { b.disabled = false; });
    }
    function save(l, patch, after) {
      return api('PUT', '/auto-po/' + encodeURIComponent(l.id), patch).then(function (j) { Object.assign(l, j.data.line); if (after) after(); })
        .catch(function (e) { toast(e.message, true); load(false); });
    }
    function vendorSelect(l) {
      var s = el('select', { 'data-ap-vendor': l.id, style: 'max-width:13rem' }, [el('option', { value: '', text: l.vendorName && !l.vendorId ? l.vendorName + ' (typed)' : '— choose vendor —' })]
        .concat(S.vendors.map(function (v) { return el('option', { value: v.id, text: v.name }); })));
      s.value = l.vendorId || '';
      s.onchange = function () { save(l, { vendorId: s.value, vendorName: s.value ? '' : (l.vendorName || '') }, draw); };
      return s;
    }
    function draw() {
      clear(tabs);
      [['OPEN', 'To order'], ['RAISED', 'PO raised'], ['DISMISSED', 'Deleted (auto)']].forEach(function (t) {
        tabs.appendChild(el('button', { type: 'button', 'data-ap-tab': t[0], class: S.status === t[0] ? 'on' : '', text: t[1] + ' (' + (S.counts[t[0]] || 0) + ')', onclick: function () { S.status = t[0]; load(false); } }));
      });
      clear(list);
      if (!S.lines.length) {
        list.appendChild(el('div', { class: 'vd-empty', text: S.status === 'OPEN' ? 'Nothing to order right now. Low regular items show up here by themselves — or add items by hand / from Excel.' : 'Nothing here.' }));
        return;
      }
      var open = S.status === 'OPEN';
      var all = open ? el('input', { type: 'checkbox', id: 'ap-all', title: 'Tick all' }) : null;
      if (all) { all.checked = S.lines.every(function (l) { return S.picked[l.id]; }); all.onchange = function () { S.lines.forEach(function (l) { if (all.checked) S.picked[l.id] = true; else delete S.picked[l.id]; }); draw(); }; }
      var heads = open ? [all, 'Item', 'Customer / why', 'Stock now', 'Qty', 'Unit price', 'Vendor', 'TMS / APJ', ''] : ['Item', 'Customer / why', 'Qty', 'Unit price', 'Vendor', S.status === 'RAISED' ? 'Purchase order' : 'Deleted', ''];
      var tb = el('tbody', {}, S.lines.map(function (l) {
        var src = SRC[l.source] || [l.source, '#64748b'];
        var item = el('td', { style: 'min-width:14rem' }, [el('b', { text: l.itemCode || '' }), l.itemCode ? ' ' : '', el('span', { text: l.description || '' }),
          el('div', { class: 'ap-sub' }, [l.brand ? l.brand + ' · ' : '', el('span', { class: 'ap-src', style: '--c:' + src[1], text: src[0] })]), l.note ? el('div', { class: 'ap-sub', text: '📝 ' + l.note }) : null]);
        var who = el('td', { style: 'max-width:16rem' }, [el('div', { text: l.customerName || '—' }), l.reason ? el('div', { class: 'ap-sub', text: l.reason }) : null]);
        if (!open) {
          return el('tr', { 'data-ap-line': l.id }, [item, who, el('td', { text: qty(l.quantity) + ' ' + (l.unit || '') }), el('td', { text: money(l.unitPrice) }), el('td', { text: l.vendorName || '—' }),
            el('td', {}, l.status === 'RAISED' ? [el('a', { href: '#/po/' + encodeURIComponent(l.poId), style: 'font-weight:700', text: l.poNumber || 'PO' }), el('div', { class: 'ap-sub', text: when(l.raisedAt) + (l.poStatus ? ' · ' + l.poStatus.toLowerCase() : '') })] : [el('span', { class: 'ap-sub', text: when(l.updatedAt) })]),
            el('td', {}, l.status === 'DISMISSED' ? [el('button', { class: 'vd-btn sm', type: 'button', 'data-ap-restore': l.id, text: '↩ Put back', onclick: function () { api('POST', '/auto-po/' + encodeURIComponent(l.id) + '/restore').then(function (j) { toast(j.message); load(false); }).catch(function (e) { toast(e.message, true); }); } })] : [])]);
        }
        var cb = el('input', { type: 'checkbox', 'data-ap-pick': l.id }); cb.checked = !!S.picked[l.id];
        cb.onchange = function () { if (cb.checked) S.picked[l.id] = true; else delete S.picked[l.id]; draw(); };
        var q = el('input', { type: 'number', min: '0', step: 'any', 'data-ap-qty': l.id, value: qty(l.quantity), style: 'width:5.5rem' });
        q.onchange = function () { save(l, { quantity: q.value }); };
        var pr = el('input', { type: 'number', min: '0', step: 'any', 'data-ap-price': l.id, value: l.unitPrice == null ? '' : l.unitPrice, placeholder: '—', style: 'width:6.5rem' });
        pr.onchange = function () { save(l, { unitPrice: pr.value }); };
        var co = el('select', { 'data-ap-co': l.id }, ['TMS', 'APJ'].map(function (c) { return el('option', { value: c, text: c }); })); co.value = l.company || 'TMS';
        co.onchange = function () { save(l, { company: co.value }); };
        return el('tr', { 'data-ap-line': l.id, class: S.picked[l.id] ? 'on' : '' }, [el('td', {}, [cb]), item, who,
          el('td', { style: l.stockNow != null && l.stockNow <= 0 ? 'color:#b91c1c;font-weight:700' : '', text: l.stockNow == null ? '—' : qty(l.stockNow) }),
          el('td', { style: 'white-space:nowrap' }, [q, ' ', el('span', { class: 'ap-sub', text: l.unit || '' })]), el('td', {}, [pr]), el('td', {}, [vendorSelect(l)]), el('td', {}, [co]),
          el('td', { style: 'white-space:nowrap' }, [el('button', { class: 'vd-btn sm', type: 'button', 'data-ap-edit': l.id, title: 'Edit', text: '✎', onclick: function () { lineDialog(l); } }), ' ',
            el('button', { class: 'vd-btn sm red', type: 'button', 'data-ap-del': l.id, title: 'Delete', text: '×', onclick: function () {
              if (!confirm('Delete ' + (l.itemCode || l.description) + (l.customerName ? ' for ' + l.customerName : '') + '?' + (l.source === 'AUTO' ? '\n(It will not be suggested again for 30 days.)' : ''))) return;
              api('DELETE', '/auto-po/' + encodeURIComponent(l.id)).then(function (j) { toast(j.message); delete S.picked[l.id]; load(false); }).catch(function (e) { toast(e.message, true); });
            } })])]);
      }));
      list.appendChild(el('div', { style: 'overflow-x:auto' }, [el('table', { class: 'ap-t', id: 'ap-table' }, [el('thead', {}, [el('tr', {}, heads.map(function (h) { return el('th', {}, [h]); }))]), tb])]));
      if (open) list.appendChild(selBar());
    }
    function selBar() {
      var ids = Object.keys(S.picked), lines = S.lines.filter(function (l) { return S.picked[l.id]; });
      var vend = {}; lines.forEach(function (l) { vend[(l.vendorId || l.vendorName || '?') + '|' + l.company] = 1; });
      var total = lines.reduce(function (a, l) { return a + (l.unitPrice || 0) * (l.quantity || 0); }, 0);
      var gst = el('input', { type: 'number', id: 'ap-gst', min: '0', max: '40', step: 'any', value: '18', style: 'width:4rem' });
      var req = el('input', { type: 'date', id: 'ap-req' });
      var raise = el('button', { class: 'vd-btn grn', type: 'button', id: 'ap-raise', text: '🧾 Raise PO (' + ids.length + ' item' + (ids.length === 1 ? '' : 's') + ' → ' + Object.keys(vend).length + ' PO' + (Object.keys(vend).length === 1 ? '' : 's') + ')', disabled: !ids.length,
        onclick: function () {
          var noV = lines.filter(function (l) { return !l.vendorId && !l.vendorName; });
          if (noV.length) { toast('Choose the vendor for ' + noV.map(function (l) { return l.itemCode || l.description; }).slice(0, 4).join(', '), true); return; }
          raise.disabled = true;
          api('POST', '/auto-po/raise', { ids: ids, gstPercent: gst.value, requiredBy: req.value || null }).then(function (j) {
            toast(j.message); S.picked = {}; S.made = j.data.pos; S.driver = j.data.driver; drawMade(); load(false);
          }).catch(function (e) { toast(e.message, true); raise.disabled = false; });
        } });
      var del = el('button', { class: 'vd-btn sm', type: 'button', id: 'ap-del-sel', style: 'color:#b91c1c', text: '× Delete ticked', disabled: !ids.length, onclick: function () {
        if (!confirm('Delete the ' + ids.length + ' ticked item(s)?')) return;
        api('POST', '/auto-po/delete', { ids: ids }).then(function (j) { toast(j.message); S.picked = {}; load(false); }).catch(function (e) { toast(e.message, true); });
      } });
      return el('div', { class: 'ap-sel', id: 'ap-selbar' }, [el('b', { text: ids.length ? ids.length + ' ticked' + (total ? ' · ' + money(total) : '') : 'Tick the items to order' }),
        el('label', {}, ['GST %', gst]), el('label', {}, ['Required by', req]), raise, del]);
    }
    // ── the POs just raised: PDF, e-mail, edit ──
    function drawMade() {
      clear(made);
      if (!S.made.length) return;
      made.appendChild(el('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, [el('b', { text: '✓ Purchase orders raised — send them to the vendors' }),
        el('button', { class: 'vd-btn sm', type: 'button', text: 'Hide', onclick: function () { S.made = []; drawMade(); } })]));
      S.made.forEach(function (p) {
        made.appendChild(el('div', { class: 'ap-po', 'data-ap-po': p.poNumber }, [
          el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;align-items:baseline' }, [el('b', { style: 'font-size:1rem', text: p.poNumber }), el('span', { text: p.vendorName }),
            el('span', { class: 'ap-sub', text: p.items + ' item' + (p.items === 1 ? '' : 's') + ' · ' + money(p.totalAmount) + ' · ' + p.company }), p.sent ? el('span', { style: 'color:#15803d;font-weight:700', text: '✉ sent to ' + p.sent }) : null]),
          el('div', { class: 'ap-bar', style: 'margin:.45rem 0 0' }, [
            el('button', { class: 'vd-btn sm pri', type: 'button', 'data-ap-mail': p.id, text: '✉ Send e-mail', onclick: function () { mailDialog(p); } }),
            el('button', { class: 'vd-btn sm', type: 'button', 'data-ap-mailapp': p.id, text: 'Open in mail app', onclick: function () { mailApp(p); } }),
            el('button', { class: 'vd-btn sm', type: 'button', 'data-ap-pdf': p.id, text: '📄 PDF', onclick: function () { download('/purchase-orders/' + encodeURIComponent(p.id) + '/pdf', p.poNumber.replace(/[^\w-]+/g, '-') + '.pdf').catch(function (e) { toast(e.message, true); }); } }),
            el('a', { class: 'vd-btn sm', href: '#/po/' + encodeURIComponent(p.id), text: '✎ Edit PO' })])]));
      });
    }
    function mailText(p) {
      return 'Dear Sir / Madam,\n\nPlease find attached our purchase order ' + p.poNumber + '. Kindly confirm the order and the delivery date.\n\n' +
        (p.lines || []).map(function (l, i) { return (i + 1) + '. ' + (l.itemCode ? l.itemCode + ' — ' : '') + (l.description || '') + (l.brand ? ' (' + l.brand + ')' : '') + ' — ' + qty(l.quantity) + ' ' + (l.unit || 'Nos') + (l.unitPrice != null ? ' @ ' + money(l.unitPrice) : ''); }).join('\n') +
        '\n\nThank you.';
    }
    function mailDialog(p) {
      var v = S.vendors.filter(function (x) { return x.name === p.vendorName; })[0] || {};
      var to = el('input', { id: 'ap-m-to', value: p.vendorEmail || v.email || '', placeholder: 'vendor@example.com' });
      var cc = el('input', { id: 'ap-m-cc', placeholder: 'optional' });
      var sub = el('input', { id: 'ap-m-sub', value: 'Purchase order ' + p.poNumber });
      var txt = el('textarea', { id: 'ap-m-text', rows: '9' }, [mailText(p)]);
      var err = el('div', { class: 'ap-err', id: 'ap-m-err' });
      var bg = el('div', { class: 'ap-modal' });
      var send = el('button', { class: 'vd-btn pri', type: 'button', id: 'ap-m-send', text: '✉ Send with the PDF', onclick: function () {
        if (!to.value.trim()) { err.textContent = 'Enter the vendor’s e-mail.'; return; }
        send.disabled = true; err.textContent = '';
        api('POST', '/purchase-orders/' + encodeURIComponent(p.id) + '/mail', { to: to.value, cc: cc.value, subject: sub.value, text: txt.value }).then(function (j) {
          toast(j.message); p.sent = (j.data.to || []).join(', '); bg.remove(); drawMade();
        }).catch(function (e) { err.textContent = e.message; send.disabled = false; });
      } });
      bg.appendChild(el('div', { class: 'ap-dlg' }, [el('h3', { style: 'margin:0', text: '✉ E-mail ' + p.poNumber + ' to ' + p.vendorName }),
        el('div', {}, [el('label', { text: 'To' }), to]), el('div', {}, [el('label', { text: 'CC' }), cc]), el('div', {}, [el('label', { text: 'Subject' }), sub]),
        el('div', {}, [el('label', { text: 'Message (the items also go as a table, and the PO PDF is attached)' }), txt]), err,
        el('div', { style: 'display:flex;gap:.5rem;justify-content:flex-end;flex-wrap:wrap' }, [el('button', { class: 'vd-btn', type: 'button', text: 'Open in mail app instead', onclick: function () { bg.remove(); mailApp(p); } }),
          el('button', { class: 'vd-btn', type: 'button', text: 'Cancel', onclick: function () { bg.remove(); } }), send])]));
      bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
      document.body.appendChild(bg);
    }
    function mailApp(p) {
      var v = S.vendors.filter(function (x) { return x.name === p.vendorName; })[0] || {};
      download('/purchase-orders/' + encodeURIComponent(p.id) + '/pdf', p.poNumber.replace(/[^\w-]+/g, '-') + '.pdf').then(function () {
        location.href = 'mailto:' + (p.vendorEmail || v.email || '') + '?subject=' + encodeURIComponent('Purchase order ' + p.poNumber) + '&body=' + encodeURIComponent(mailText(p));
        toast('PDF downloaded — attach it to the mail');
      }).catch(function (e) { toast(e.message, true); });
    }
    // ── add / edit a line ──
    function lineDialog(l) {
      l = l || {};
      var f = {
        itemCode: el('input', { id: 'ap-f-code', value: l.itemCode || '', placeholder: 'Type to search products', autocomplete: 'off' }),
        description: el('input', { id: 'ap-f-desc', value: l.description || '' }), brand: el('input', { id: 'ap-f-brand', value: l.brand || '' }),
        quantity: el('input', { id: 'ap-f-qty', type: 'number', min: '0', step: 'any', value: qty(l.quantity) }), unit: el('input', { id: 'ap-f-unit', value: l.unit || 'Nos' }),
        unitPrice: el('input', { id: 'ap-f-price', type: 'number', min: '0', step: 'any', value: l.unitPrice == null ? '' : l.unitPrice }),
        discount: el('input', { id: 'ap-f-disc', type: 'number', min: '0', max: '100', step: 'any', value: l.discount == null ? '' : l.discount }),
        vendorId: el('select', { id: 'ap-f-vendor' }, [el('option', { value: '', text: '— leave blank: filled from price list / last PO —' })].concat(S.vendors.map(function (v) { return el('option', { value: v.id, text: v.name }); }))),
        company: el('select', { id: 'ap-f-co' }, ['TMS', 'APJ'].map(function (c) { return el('option', { value: c, text: c }); })),
        customer: el('input', { id: 'ap-f-cust', value: l.customerName || '', placeholder: 'Optional — type to search', autocomplete: 'off' }),
        note: el('input', { id: 'ap-f-note', value: l.note || '' })
      };
      f.vendorId.value = l.vendorId || ''; f.company.value = l.company || 'TMS';
      var custId = l.customerId || '';
      var pSug = el('div', { class: 'ap-sug', style: 'display:none' }), cSug = el('div', { class: 'ap-sug', style: 'display:none' });
      var t1, t2;
      f.itemCode.addEventListener('input', function () {
        clearTimeout(t1); var q = f.itemCode.value.trim(); if (q.length < 2) { pSug.style.display = 'none'; return; }
        t1 = setTimeout(function () {
          api('GET', '/products/search?limit=8&q=' + encodeURIComponent(q)).then(function (r) {
            var items = (r.data && (r.data.results || r.data.items || r.data.products)) || []; if (!Array.isArray(items)) items = [];
            clear(pSug); pSug.style.display = items.length ? '' : 'none';
            items.forEach(function (p) { pSug.appendChild(el('button', { type: 'button', text: (p.itemCode || '') + ' — ' + (p.productName || p.name || '') + (p.brand ? ' · ' + p.brand : ''), onclick: function () {
              f.itemCode.value = p.itemCode || ''; f.description.value = p.productName || p.name || ''; if (p.brand) f.brand.value = p.brand; if (p.unit) f.unit.value = p.unit; pSug.style.display = 'none';
            } })); });
          }).catch(function () {});
        }, 250);
      });
      f.customer.addEventListener('input', function () {
        custId = ''; clearTimeout(t2); var q = f.customer.value.trim(); if (q.length < 2) { cSug.style.display = 'none'; return; }
        t2 = setTimeout(function () {
          api('GET', '/customers?limit=8&search=' + encodeURIComponent(q)).then(function (r) {
            var items = (r.data && r.data.items) || [];
            clear(cSug); cSug.style.display = items.length ? '' : 'none';
            items.forEach(function (c) { cSug.appendChild(el('button', { type: 'button', text: c.companyName, onclick: function () { f.customer.value = c.companyName; custId = c.id; cSug.style.display = 'none'; } })); });
          }).catch(function () {});
        }, 250);
      });
      var err = el('div', { class: 'ap-err', id: 'ap-f-err' });
      var bg = el('div', { class: 'ap-modal' });
      var go = el('button', { class: 'vd-btn pri', type: 'button', id: 'ap-f-save', text: l.id ? 'Save' : '＋ Add to the list', onclick: function () {
        if (!f.itemCode.value.trim() && !f.description.value.trim()) { err.textContent = 'Enter the item code or description.'; return; }
        if (!(Number(f.quantity.value) > 0)) { err.textContent = 'Enter the quantity to order.'; f.quantity.focus(); return; }
        var body = { itemCode: f.itemCode.value, description: f.description.value, brand: f.brand.value, quantity: f.quantity.value, unit: f.unit.value, unitPrice: f.unitPrice.value,
          discount: f.discount.value, vendorId: f.vendorId.value, vendorName: f.vendorId.value ? '' : (l.vendorId ? '' : (l.vendorName || '')), company: f.company.value,
          customerId: custId, customerName: custId ? '' : f.customer.value, note: f.note.value };
        go.disabled = true;
        (l.id ? api('PUT', '/auto-po/' + encodeURIComponent(l.id), body) : api('POST', '/auto-po', body)).then(function (j) { toast(j.message); bg.remove(); S.status = 'OPEN'; load(false); })
          .catch(function (e) { err.textContent = e.message; go.disabled = false; });
      } });
      var row = function (lab, node, extra) { return el('div', {}, [el('label', { text: lab }), node, extra || null]); };
      bg.appendChild(el('div', { class: 'ap-dlg' }, [el('h3', { style: 'margin:0', text: l.id ? '✎ Edit item' : '＋ Add an item to order' }),
        el('div', { class: 'ap-g' }, [row('Item code', f.itemCode, pSug), row('Brand', f.brand)]), row('Description', f.description),
        el('div', { class: 'ap-g' }, [row('Qty *', f.quantity), row('Unit', f.unit), row('Unit price (₹)', f.unitPrice), row('Discount %', f.discount)]),
        el('div', { class: 'ap-g' }, [row('Vendor', f.vendorId), row('TMS / APJ', f.company)]), row('For customer', f.customer, cSug), row('Note', f.note), err,
        el('div', { style: 'display:flex;gap:.5rem;justify-content:flex-end' }, [el('button', { class: 'vd-btn', type: 'button', text: 'Cancel', onclick: function () { bg.remove(); } }), go])]));
      bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
      document.body.appendChild(bg); f.itemCode.focus();
    }
    // ── Excel upload: check, then add ──
    function uploadDialog(file) {
      var fd = new FormData(); fd.append('file', file); fd.append('mode', 'check');
      toast('Reading ' + file.name + '…');
      api('POST', '/auto-po/upload', null, fd).then(function (j) {
        var d = j.data, bg = el('div', { class: 'ap-modal' });
        var tb = el('tbody', {}, d.rows.map(function (r) {
          return el('tr', { 'data-ap-up': r.row, style: r.problems.length ? 'background:#fef2f2' : '' }, [el('td', { text: String(r.row) }), el('td', {}, [el('b', { text: r.itemCode }), ' ' + r.description]),
            el('td', { text: qty(r.quantity) + ' ' + r.unit }), el('td', { text: r.unitPrice == null ? '—' : money(r.unitPrice) }),
            el('td', { text: (r.vendorName || '— (filled in)') + (r.vendorNew ? ' (new name)' : '') }), el('td', { text: r.customerName || '' }), el('td', { text: r.company }),
            el('td', { style: 'color:#b91c1c', text: r.problems.join(', ') || '✓' })]);
        }));
        var add = el('button', { class: 'vd-btn pri', type: 'button', id: 'ap-up-save', text: '＋ Add ' + d.ok + ' item' + (d.ok === 1 ? '' : 's'), disabled: !d.ok, onclick: function () {
          add.disabled = true;
          var f2 = new FormData(); f2.append('file', file); f2.append('mode', 'save');
          api('POST', '/auto-po/upload', null, f2).then(function (x) { toast(x.message); bg.remove(); S.status = 'OPEN'; load(false); }).catch(function (e) { toast(e.message, true); add.disabled = false; });
        } });
        bg.appendChild(el('div', { class: 'ap-dlg', style: 'max-width:980px' }, [el('h3', { style: 'margin:0', text: '⤒ ' + file.name }),
          el('div', { class: 'ap-sub', text: d.ok + ' row' + (d.ok === 1 ? '' : 's') + ' ready' + (d.bad ? ' · ' + d.bad + ' with problems (skipped)' : '') }),
          el('div', { style: 'overflow:auto;max-height:55vh' }, [el('table', { class: 'ap-t', id: 'ap-up-table' }, [el('thead', {}, [el('tr', {}, ['Row', 'Item', 'Qty', 'Price', 'Vendor', 'Customer', 'Co.', 'Check'].map(function (h) { return el('th', { text: h }); }))]), tb])]),
          el('div', { style: 'display:flex;gap:.5rem;justify-content:flex-end' }, [el('button', { class: 'vd-btn', type: 'button', text: 'Cancel', onclick: function () { bg.remove(); } }), add])]));
        document.body.appendChild(bg);
      }).catch(function (e) { toast(e.message, true); });
    }
    load();
  }

  window.AutoPO = { mount: mount };
})();
