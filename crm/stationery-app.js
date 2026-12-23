/* ══════════════════════════════════════════════════════════════════════
   Office stationery (v11.87) — /stationery/
   Every item with its stock and big − / + buttons. Everyone can take (−);
   Manager / Admin / Accounts / Super Admin also add items, add stock (+), edit and delete.
   Low (at / under the minimum) and out-of-stock items are marked; each +/− is in the history.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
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
  function q(v) { return String(Math.round(Number(v || 0) * 100) / 100); }
  function when(s) { if (!s) return ''; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function toast(msg, bad) {
    var t = document.getElementById('st-toast');
    if (!t) { t = el('div', { id: 'st-toast' }); document.body.appendChild(t); }
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.opacity = '1';
    clearTimeout(t._t); t._t = setTimeout(function () { t.style.opacity = '0'; }, 3500);
  }
  function css() {
    if (document.getElementById('st-css')) return;
    var st = document.createElement('style'); st.id = 'st-css';
    st.textContent = [
      '.st-wrap{max-width:1100px;margin:0 auto}',
      '.st-head{display:flex;justify-content:space-between;align-items:flex-start;gap:.8rem;flex-wrap:wrap;margin-bottom:1rem}',
      '.st-head h1{margin:0;font-size:1.5rem;font-weight:700}.st-head p{margin:.25rem 0 0;color:#64748b;font-size:.88rem}',
      '.st-btn{display:inline-flex;align-items:center;gap:.35rem;border-radius:.6rem;padding:.5rem .9rem;font-size:.86rem;font-weight:600;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer}',
      '.st-btn.pri{background:#1e3a8a;border-color:#1e3a8a;color:#fff}.st-btn.red{color:#b91c1c;border-color:#fecaca}.st-btn.sm{padding:.25rem .55rem;font-size:.76rem}',
      '.dark .st-btn{background:#1e293b;color:#e2e8f0;border-color:#334155}.dark .st-btn.pri{background:#2563eb;border-color:#2563eb}',
      '.st-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem;margin-bottom:1rem}@media(max-width:520px){.st-kpi{padding:.5rem .6rem;font-size:.8rem}.st-kpi b{font-size:1.15rem}}',
      '.st-kpi{background:#fff;border:1px solid #e2e8f0;border-left:4px solid var(--c);border-radius:.8rem;padding:.7rem .9rem;cursor:pointer;text-align:left;color:inherit}.st-kpi.on{box-shadow:0 0 0 2px var(--c)}',
      '.st-kpi b{display:block;font-size:1.35rem}.st-kpi span{font-size:.8rem;color:#64748b}.dark .st-kpi{background:#1e293b;border-color:#334155}',
      '.st-bar{display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.8rem}.st-bar input,.st-bar select{border:1px solid #cbd5e1;border-radius:.55rem;padding:.45rem .6rem;font-size:.88rem;background:#fff;color:inherit;min-width:0}',
      '.st-bar input{flex:1 1 220px}.dark .st-bar input,.dark .st-bar select{background:#0f172a;border-color:#334155}',
      '.st-list{display:grid;gap:.55rem}',
      '.st-item{display:grid;grid-template-columns:1fr auto;gap:.6rem;align-items:center;background:#fff;border:1px solid #e2e8f0;border-radius:.8rem;padding:.7rem .9rem}',
      '.dark .st-item{background:#1e293b;border-color:#334155}.st-item.low{border-left:4px solid #d97706}.st-item.out{border-left:4px solid #dc2626}',
      '.st-name{font-weight:700;font-size:.98rem}.st-sub{font-size:.76rem;color:#64748b;margin-top:.15rem}',
      '.st-tag{display:inline-block;border-radius:999px;padding:.05rem .5rem;font-size:.7rem;font-weight:700;margin-left:.35rem;vertical-align:middle}',
      '.st-tag.low{background:#fef3c7;color:#92400e}.st-tag.out{background:#fee2e2;color:#991b1b}.st-tag.cat{background:#e0e7ff;color:#3730a3;margin-left:0;margin-right:.35rem}',
      '.st-qty{display:flex;align-items:center;gap:.4rem}',
      '.st-pm{width:44px;height:44px;border-radius:.7rem;border:0;font-size:1.5rem;font-weight:700;line-height:1;cursor:pointer;color:#fff}',
      '.st-pm.minus{background:#dc2626}.st-pm.plus{background:#15803d}.st-pm:disabled{opacity:.35;cursor:default}',
      '.st-count{min-width:84px;text-align:center}.st-count b{display:block;font-size:1.4rem;line-height:1.1}.st-count small{font-size:.72rem;color:#64748b}',
      '.st-acts{display:flex;gap:.3rem;margin-top:.35rem;flex-wrap:wrap}',
      '.st-hist{margin-top:1.4rem}.st-hist h2{font-size:1.05rem;margin:0 0 .5rem}',
      '.st-t{width:100%;border-collapse:collapse;font-size:.82rem}.st-t th{text-align:left;font-size:.7rem;text-transform:uppercase;color:#64748b;padding:.4rem;border-bottom:1px solid #e2e8f0}',
      '.st-t td{padding:.4rem;border-bottom:1px solid #f1f5f9}.st-in{color:#15803d;font-weight:700}.st-outq{color:#b91c1c;font-weight:700}',
      '.st-modal{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:1rem}',
      '.st-dlg{background:#fff;border-radius:.9rem;padding:1rem;max-width:460px;width:100%;display:grid;gap:.55rem;max-height:92vh;overflow:auto}.dark .st-dlg{background:#1e293b}',
      '.st-dlg label{display:block;font-size:.74rem;font-weight:600;color:#64748b}.st-dlg input,.st-dlg select,.st-dlg textarea{width:100%;border:1px solid #cbd5e1;border-radius:.5rem;padding:.45rem .55rem;font-size:.9rem;background:#fff;color:inherit;box-sizing:border-box}',
      '.dark .st-dlg input,.dark .st-dlg textarea{background:#0f172a;border-color:#334155}.st-g{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}',
      '.st-err{color:#b91c1c;font-size:.82rem;min-height:1rem}',
      '#st-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483600;background:#0f766e;color:#fff;padding:.6rem 1rem;border-radius:.6rem;font:500 .88rem system-ui,sans-serif;transition:opacity .3s;max-width:92vw}#st-toast.bad{background:#b91c1c}',
      '@media (max-width:560px){.st-item{grid-template-columns:1fr}.st-qty{justify-content:space-between}.st-g{grid-template-columns:1fr}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function mountPage(content) {
    css();
    var S = { items: [], cats: [], can: false, filter: '', cat: '', search: '' };
    var kpis = el('div', { class: 'st-kpis', id: 'st-kpis' });
    var list = el('div', { class: 'st-list', id: 'st-list' });
    var hist = el('div', { class: 'st-hist', id: 'st-hist' });
    var search = el('input', { type: 'search', id: 'st-search', placeholder: 'Find an item — pen, A4 paper, toner…' });
    var catSel = el('select', { id: 'st-cat' });
    var addBtn = el('button', { class: 'st-btn pri', type: 'button', id: 'st-add', text: '＋ Add item', style: 'display:none', onclick: function () { itemDialog(null); } });
    content.appendChild(el('div', { class: 'st-wrap' }, [
      el('div', { class: 'st-head' }, [el('div', {}, [el('h1', { text: '🖊 Office stationery' }),
        el('p', { text: 'Stock of pens, paper, files, toner, tea / coffee and other office items. Press − when you take something, + when new stock comes in.' })]), addBtn]),
      kpis, el('div', { class: 'st-bar' }, [search, catSel]), list, hist]));
    var t;
    search.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { S.search = search.value.trim().toLowerCase(); draw(); }, 150); });
    catSel.addEventListener('change', function () { S.cat = catSel.value; draw(); });

    function load() {
      return api('GET', '/stationery').then(function (j) {
        S.items = j.data.items; S.cats = j.data.categories; S.can = j.data.canManage; S.counts = j.data.counts;
        addBtn.style.display = S.can ? '' : 'none';
        clear(catSel).appendChild(el('option', { value: '', text: 'All categories' }));
        S.cats.forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
        catSel.value = S.cat;
        draw(); history();
      }).catch(function (e) { clear(list).appendChild(el('div', { class: 'st-sub', style: 'color:#b91c1c', text: e.message })); });
    }
    function draw() {
      clear(kpis);
      [['', 'All items', '#1e3a8a', S.counts.items], ['low', 'Low — order soon', '#d97706', S.counts.low], ['out', 'Out of stock', '#dc2626', S.counts.out]].forEach(function (k) {
        kpis.appendChild(el('button', { type: 'button', class: 'st-kpi' + (S.filter === k[0] ? ' on' : ''), style: '--c:' + k[2], 'data-st-kpi': k[0] || 'all', onclick: function () { S.filter = S.filter === k[0] ? '' : k[0]; draw(); } },
          [el('b', { text: String(k[3]) }), el('span', { text: k[1] })]));
      });
      clear(list);
      var rows = S.items.filter(function (it) {
        if (S.filter === 'low' && !(it.low && !it.out)) return false;
        if (S.filter === 'out' && !it.out) return false;
        if (S.cat && it.category !== S.cat) return false;
        if (S.search && (it.name + ' ' + (it.category || '') + ' ' + (it.notes || '')).toLowerCase().indexOf(S.search) === -1) return false;
        return true;
      });
      if (!rows.length) { list.appendChild(el('div', { class: 'st-sub', style: 'padding:1.5rem;text-align:center', text: S.items.length ? 'Nothing matches.' : (S.can ? 'No items yet — press ＋ Add item.' : 'No items yet.') })); return; }
      rows.forEach(function (it) {
        var minus = el('button', { class: 'st-pm minus', type: 'button', 'data-st-minus': it.id, title: 'Take — stock −', 'aria-label': 'Take ' + it.name, text: '−', disabled: it.stock <= 0, onclick: function () { qtyDialog(it, -1); } });
        var plus = S.can ? el('button', { class: 'st-pm plus', type: 'button', 'data-st-plus': it.id, title: 'New stock came in — stock +', 'aria-label': 'Add stock of ' + it.name, text: '+', onclick: function () { qtyDialog(it, 1); } }) : null;
        list.appendChild(el('div', { class: 'st-item' + (it.out ? ' out' : it.low ? ' low' : ''), 'data-st-item': it.id }, [
          el('div', {}, [
            el('div', { class: 'st-name' }, [it.category ? el('span', { class: 'st-tag cat', text: it.category }) : null, it.name,
              it.out ? el('span', { class: 'st-tag out', text: 'Out of stock' }) : it.low ? el('span', { class: 'st-tag low', text: 'Low' }) : null]),
            el('div', { class: 'st-sub', text: (it.minStock ? 'Keep at least ' + q(it.minStock) + ' ' + it.unit : 'No minimum set') + (it.lastMoveAt ? ' · last change ' + when(it.lastMoveAt) : '') + (it.notes ? ' · ' + it.notes : '') }),
            S.can ? el('div', { class: 'st-acts' }, [
              el('button', { class: 'st-btn sm', type: 'button', 'data-st-edit': it.id, text: '✎ Edit', onclick: function () { itemDialog(it); } }),
              el('button', { class: 'st-btn sm', type: 'button', 'data-st-hist': it.id, text: '🕘 History', onclick: function () { history(it); } }),
              el('button', { class: 'st-btn sm red', type: 'button', 'data-st-del': it.id, text: '🗑 Delete', onclick: function () {
                if (!confirm('Delete ' + it.name + ' and its history?')) return;
                api('DELETE', '/stationery/' + encodeURIComponent(it.id)).then(function (j) { toast(j.message); load(); }).catch(function (e) { toast(e.message, true); });
              } })]) : el('div', { class: 'st-acts' }, [el('button', { class: 'st-btn sm', type: 'button', 'data-st-hist': it.id, text: '🕘 History', onclick: function () { history(it); } })])
          ]),
          el('div', { class: 'st-qty' }, [minus, el('div', { class: 'st-count', 'data-st-count': it.id }, [el('b', { text: q(it.stock) }), el('small', { text: it.unit })]), plus])
        ]));
      });
    }
    // − / + : how many, and a note (who for / supplier)
    function qtyDialog(it, sign) {
      var bg = el('div', { class: 'st-modal' });
      var n = el('input', { type: 'number', id: 'st-q', min: '1', step: 'any', value: '1', inputmode: 'decimal' });
      var note = el('input', { type: 'text', id: 'st-note', placeholder: sign < 0 ? 'What for / for whom (optional) — e.g. Accounts, courier' : 'Bought from / bill no. (optional)' });
      var err = el('div', { class: 'st-err', id: 'st-q-err' });
      var quick = el('div', { style: 'display:flex;gap:.3rem;flex-wrap:wrap' }, [1, 2, 5, 10, 25, 50, 100].map(function (k) { return el('button', { type: 'button', class: 'st-btn sm', text: String(k), onclick: function () { n.value = k; } }); }));
      var go = el('button', { class: 'st-btn pri', type: 'button', id: 'st-q-save', text: sign < 0 ? '− Take' : '+ Add stock', onclick: function () {
        var v = Number(n.value);
        if (!(v > 0)) { err.textContent = 'Enter how many.'; return; }
        if (sign < 0 && v > it.stock) { err.textContent = 'Only ' + q(it.stock) + ' ' + it.unit + ' left.'; return; }
        go.disabled = true;
        api('POST', '/stationery/' + encodeURIComponent(it.id) + '/adjust', { delta: sign * v, note: note.value }).then(function (j) { toast(j.message); bg.remove(); load(); })
          .catch(function (e) { err.textContent = e.message; go.disabled = false; });
      } });
      bg.appendChild(el('div', { class: 'st-dlg' }, [el('h3', { style: 'margin:0', text: (sign < 0 ? '− Take ' : '+ Add stock — ') + it.name }),
        el('div', { class: 'st-sub', text: 'Now: ' + q(it.stock) + ' ' + it.unit }), el('div', {}, [el('label', { text: 'How many (' + it.unit + ')' }), n]), quick,
        el('div', {}, [el('label', { text: 'Note' }), note]), err,
        el('div', { style: 'display:flex;gap:.5rem;justify-content:flex-end' }, [el('button', { class: 'st-btn', type: 'button', text: 'Cancel', onclick: function () { bg.remove(); } }), go])]));
      bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
      document.body.appendChild(bg); n.select();
    }
    // add / edit an item
    function itemDialog(it) {
      it = it || null;
      var bg = el('div', { class: 'st-modal' });
      var dl = el('datalist', { id: 'st-cats' }, ['Pens & pencils', 'Paper & notebooks', 'Files & folders', 'Printer & toner', 'Desk items', 'Pantry', 'Cleaning'].concat(S.cats).filter(function (c, i, a) { return a.indexOf(c) === i; }).map(function (c) { return el('option', { value: c }); }));
      var f = {
        name: el('input', { id: 'st-f-name', value: it ? it.name : '', placeholder: 'e.g. Blue ball pen' }),
        category: el('input', { id: 'st-f-cat', list: 'st-cats', value: it ? it.category || '' : '', placeholder: 'e.g. Pens & pencils' }),
        unit: el('input', { id: 'st-f-unit', value: it ? it.unit : 'Nos', placeholder: 'Nos / box / ream / pkt' }),
        stock: el('input', { id: 'st-f-stock', type: 'number', min: '0', step: 'any', value: '0' }),
        minStock: el('input', { id: 'st-f-min', type: 'number', min: '0', step: 'any', value: it ? q(it.minStock) : '0' }),
        notes: el('input', { id: 'st-f-notes', value: it ? it.notes || '' : '', placeholder: 'Optional — kept where, brand…' })
      };
      var err = el('div', { class: 'st-err', id: 'st-f-err' });
      var go = el('button', { class: 'st-btn pri', type: 'button', id: 'st-f-save', text: it ? 'Save' : '＋ Add item', onclick: function () {
        if (!f.name.value.trim()) { err.textContent = 'Enter the item name.'; f.name.focus(); return; }
        var body = { name: f.name.value, category: f.category.value, unit: f.unit.value, minStock: f.minStock.value, notes: f.notes.value };
        if (!it) body.stock = f.stock.value;
        go.disabled = true;
        (it ? api('PUT', '/stationery/' + encodeURIComponent(it.id), body) : api('POST', '/stationery', body)).then(function (j) { toast(j.message); bg.remove(); load(); })
          .catch(function (e) { err.textContent = e.message; go.disabled = false; });
      } });
      var row = function (l, x) { return el('div', {}, [el('label', { text: l }), x]); };
      bg.appendChild(el('div', { class: 'st-dlg' }, [el('h3', { style: 'margin:0', text: it ? '✎ Edit ' + it.name : '＋ Add a stationery item' }), dl,
        row('Item name *', f.name), el('div', { class: 'st-g' }, [row('Category', f.category), row('Unit', f.unit)]),
        el('div', { class: 'st-g' }, [it ? null : row('Stock now', f.stock), row('Minimum to keep (alert below)', f.minStock)]),
        row('Notes', f.notes), it ? el('div', { class: 'st-sub', text: 'To change the stock use − / + on the list (so it is kept in the history).' }) : null, err,
        el('div', { style: 'display:flex;gap:.5rem;justify-content:flex-end' }, [el('button', { class: 'st-btn', type: 'button', text: 'Cancel', onclick: function () { bg.remove(); } }), go])]));
      bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
      document.body.appendChild(bg); f.name.focus();
    }
    // history: one item, or the latest for all
    function history(it) {
      clear(hist).appendChild(el('h2', { text: it ? '🕘 History — ' + it.name : '🕘 Latest stock changes' }));
      if (it) { hist.appendChild(el('button', { class: 'st-btn sm', type: 'button', text: 'Show all items', style: 'margin-bottom:.4rem', onclick: function () { history(); } })); hist.scrollIntoView({ behavior: 'smooth' }); }
      api('GET', it ? '/stationery/' + encodeURIComponent(it.id) + '/moves' : '/stationery/moves').then(function (j) {
        var m = j.data.moves.slice(0, it ? 300 : 40);
        if (!m.length) { hist.appendChild(el('div', { class: 'st-sub', text: 'No changes yet.' })); return; }
        hist.appendChild(el('div', { style: 'overflow-x:auto' }, [el('table', { class: 'st-t', id: 'st-hist-table' }, [el('thead', {}, [el('tr', {}, ['When', 'Item', 'Change', 'Left', 'By', 'Note'].map(function (h) { return el('th', { text: h }); }))]),
          el('tbody', {}, m.map(function (x) {
            return el('tr', {}, [el('td', { text: when(x.createdAt) }), el('td', { text: x.itemName || '—' }), el('td', { class: x.qty > 0 ? 'st-in' : 'st-outq', text: (x.qty > 0 ? '+' : '−') + q(Math.abs(x.qty)) + ' ' + (x.unit || '') }),
              el('td', { text: q(x.balance) }), el('td', { text: x.userName || '—' }), el('td', { text: x.note || '' })]);
          }))])]));
      }).catch(function (e) { hist.appendChild(el('div', { class: 'st-sub', text: e.message })); });
    }
    load();
  }

  window.StationeryPage = { mountPage: mountPage };
})();
