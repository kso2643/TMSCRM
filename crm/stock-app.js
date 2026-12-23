/* ══════════════════════════════════════════════════════════════════════
   Stock — where every item is held, brand-wise.

   Columns: Hand stock (with us) · Local stock · one column per state that
   holds stock · Total · On order (open orders not yet supplied) · Free.
   Upload    Excel / CSV from the template; you pick the brand and the place
             (Hand stock / Local stock / Other state stock + which state).
             The uploaded quantity replaces the old one at that place only.
   Orders    marking an order line supplied takes it out of stock (Hand
             first, then Local, then state stock); undoing puts it back.
   Reminders items at / below their minimum or out of stock are flagged
             here and sent to admins as alerts (Alerts & reminders).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  var LOC_LABEL = { HAND: 'Hand stock', LOCAL: 'Local stock', STATE: 'Other state stock' };
  var REASON = { IMPORT: 'Upload', ADJUST: 'Adjusted', OPENING: 'Opening', ORDER_SUPPLIED: 'Order supplied', ORDER_RESTORED: 'Order undone', INWARD: 'Inward from supplier', INWARD_REVERSED: 'Inward deleted' };

  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function me() { try { return JSON.parse(localStorage.getItem('crm_user') || 'null') || {}; } catch (e) { return {}; } }
  var canEdit = ['SUPER_ADMIN', 'ADMIN'].indexOf(me().role) !== -1;
  function api(method, path, body, isForm) {
    var h = { Authorization: 'Bearer ' + (token() || '') };
    if (!isForm) h['Content-Type'] = 'application/json';
    return fetch(API + '/api' + path, { method: method, headers: h, body: isForm ? body : (body ? JSON.stringify(body) : undefined) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) location.href = '/login/';
        if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed (' + r.status + ')');
        return j;
      });
    });
  }
  /* A download must really be the file: Excel / zip start with "PK", PDF with "%PDF".
     If something was printed in front of it, cut it off; if the server sent an
     error page instead, show that message rather than saving a broken file. */
  function checkFile(b, name) {
    var sig = /\.(xlsx|zip)$/i.test(name || '') ? [80, 75, 3, 4] : /\.pdf$/i.test(name || '') ? [37, 80, 68, 70] : null;
    if (!sig || !b || !b.arrayBuffer) return Promise.resolve(b);
    return b.arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf), lim = Math.min(u.length - 4, 1 << 20);
      for (var i = 0; i <= lim; i++) {
        if (u[i] === sig[0] && u[i + 1] === sig[1] && u[i + 2] === sig[2] && u[i + 3] === sig[3]) return i === 0 ? b : new Blob([u.subarray(i)], { type: b.type });
      }
      var t = new TextDecoder().decode(u.subarray(0, 4000)), m = '';
      try { m = JSON.parse(t).message || ''; } catch (e) { m = t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200); }
      throw new Error('The server sent an error instead of the file' + (m ? ': ' + m : '.'));
    });
  }
  function download(path, name) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) {
      if (!r.ok) throw new Error('Download failed');
      return r.blob().then(function (b) { return checkFile(b, name); }).then(function (b) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      });
    });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function qty(v) { v = Number(v) || 0; return (Math.round(v * 100) / 100).toLocaleString('en-IN'); }
  function money(v) { return '₹' + (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }); }
  function when(s) { var d = new Date(String(s || '').replace(' ', 'T')); return isNaN(d) ? '' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function toast(msg, kind) {
    document.querySelectorAll('.st-toast').forEach(function (o) { o.remove(); });
    var t = el('div', { class: 'st-toast ' + (kind || 'ok'), role: 'status', text: msg });
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('in'); });
    setTimeout(function () { t.classList.remove('in'); }, 4200);
    setTimeout(function () { t.remove(); }, 4600);
  }

  function injectCss() {
    if (document.getElementById('st-css')) return;
    var st = document.createElement('style');
    st.id = 'st-css';
    st.textContent = [
      '.st-wrap{max-width:1500px;margin:0 auto}',
      '.st-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:.75rem;margin-bottom:1rem}',
      '.st-head h1{font-size:1.35rem;font-weight:700;margin:0}.st-head p{margin:.15rem 0 0;color:#64748b;font-size:.85rem}',
      '.st-actions{display:flex;gap:.5rem;flex-wrap:wrap}',
      '.st-btn{display:inline-flex;align-items:center;gap:.4rem;border-radius:.55rem;padding:.5rem .9rem;font-size:.85rem;font-weight:600;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer;white-space:nowrap}',
      '.st-btn:hover{background:#f1f5f9}.st-btn:disabled{opacity:.55;cursor:default}.st-btn.sm{padding:.25rem .55rem;font-size:.75rem}',
      '.st-btn.pri{background:#1e3a8a;border-color:#1e3a8a;color:#fff}.st-btn.pri:hover{background:#1e40af}',
      '.dark .st-btn{background:#1e293b;border-color:#334155;color:#e2e8f0}.dark .st-btn.pri{background:#2563eb;border-color:#2563eb}',
      '.st-remind{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .9rem;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:.75rem;padding:.65rem .9rem;margin-bottom:1rem;font-size:.86rem}',
      '.dark .st-remind{background:#431407;border-color:#7c2d12;color:#fed7aa}',
      '.st-remind b{font-weight:700}.st-remind button{background:none;border:0;color:inherit;text-decoration:underline;font-weight:600;cursor:pointer;font-size:.84rem}',
      '.st-check{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .9rem;background:#f0fdfa;border:1px solid #99f6e4;color:#115e59;border-radius:.75rem;padding:.65rem .9rem;margin-bottom:.75rem;font-size:.86rem}',
      '.st-check input{border:1px solid #99f6e4;border-radius:.45rem;padding:.3rem .55rem;font-size:.82rem;min-width:220px;background:#fff;color:inherit}',
      '.st-check.done{background:#f0fdf4;border-color:#bbf7d0;color:#166534}.dark .st-check{background:#042f2e;border-color:#115e59;color:#99f6e4}',
      '.st-vtabs{display:flex;align-items:center;gap:.25rem;border-bottom:1px solid #e2e8f0;margin-bottom:.75rem}.dark .st-vtabs{border-color:#334155}',
      /* v11.73: waiting for confirmation / duplicates / descriptions */
      '.st-pendbox{margin-bottom:.9rem;border:1px solid #fcd34d !important}.st-pendbox>summary{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;padding:.75rem 1rem;background:#fffbeb;cursor:pointer;list-style:none;border-radius:.75rem .75rem 0 0}',
      '.dark .st-pendbox>summary{background:rgba(245,158,11,.12)}.st-pcount{display:inline-flex;align-items:center;justify-content:center;min-width:1.7rem;height:1.7rem;border-radius:999px;background:#f59e0b;color:#fff;font-weight:800;font-size:.8rem;padding:0 .4rem}',
      '.st-ptabs{display:flex;gap:.25rem;padding:0 .75rem;border-bottom:1px solid #e2e8f0}.st-pend td{vertical-align:top}.st-pend input,.st-pend textarea{border:1px solid #cbd5e1;border-radius:.45rem;padding:.3rem .45rem;font:inherit;font-size:.82rem;background:#fff;color:#0f172a}',
      '.dark .st-pend input,.dark .st-pend textarea{background:#0f172a;color:#e2e8f0;border-color:#475569}.st-pacts{display:flex;flex-direction:column;gap:.3rem;align-items:stretch;min-width:9.5rem}',
      '.st-src{display:inline-block;font-size:.7rem;font-weight:700;padding:.1rem .45rem;border-radius:999px;color:var(--c);background:color-mix(in srgb,var(--c) 12%,transparent);border:1px solid color-mix(in srgb,var(--c) 30%,transparent)}',
      '.st-desc-counts{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.6rem}',
      '.st-pick{width:16px;height:16px;cursor:pointer;accent-color:#1e3a8a;flex:none}.st-picked>td{background:#eff6ff !important}.dark .st-picked>td{background:rgba(59,130,246,.15) !important}',
      '.st-pickbar{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;padding:.6rem .9rem;border-bottom:1px solid #bfdbfe;background:#eff6ff;color:#1e3a8a;position:sticky;top:0;z-index:5}.dark .st-pickbar{background:rgba(59,130,246,.15);color:#bfdbfe}',
      '.st-keylow{margin-bottom:.9rem;border:1px solid #fca5a5 !important}.st-keylow>summary{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;padding:.7rem 1rem;background:#fef2f2;cursor:pointer;list-style:none;color:#7f1d1d}',
      '.dark .st-keylow>summary{background:rgba(239,68,68,.12);color:#fecaca}.st-keylow-tag{display:inline-block;margin-top:.2rem;font-size:.68rem;font-weight:700;color:#b91c1c;background:#fee2e2;border-radius:999px;padding:.05rem .45rem}',
      '.st-dupnote{font-size:.75rem;color:#b45309;margin-top:.25rem;font-weight:600}.st-desc{font-size:.74rem;color:#475569;margin-top:.15rem;white-space:pre-line}.dark .st-desc{color:#94a3b8}',
      '.st-dupbox{margin-bottom:.9rem;border:1px solid #fca5a5 !important}.st-dupbox>summary{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;padding:.65rem 1rem;background:#fef2f2;cursor:pointer;list-style:none;color:#991b1b}',
      '.dark .st-dupbox>summary{background:rgba(239,68,68,.12);color:#fca5a5}.st-descgrp{margin-bottom:.8rem}.st-descgrp-h{display:flex;gap:.6rem;align-items:center;padding:.6rem .9rem;border-bottom:1px solid #e2e8f0}',
      '.st-vtab{padding:.55rem 1rem;font-size:.88rem;font-weight:600;color:#64748b;background:none;border:none;border-bottom:2px solid transparent;cursor:pointer}',
      '.st-vtab.on{color:#1e3a8a;border-bottom-color:#1e3a8a}.dark .st-vtab.on{color:#93c5fd;border-bottom-color:#93c5fd}',
      '.st-brand-row{cursor:pointer}.st-brand-row td{vertical-align:middle}.st-brand-row.open td{background:#f8fafc}.dark .st-brand-row.open td{background:#0f172a}',
      '.st-caret{display:inline-block;width:1rem;color:#64748b}.st-brands td.l .sub{white-space:normal;max-width:320px}',
      '.st-brand-items>td{padding:.25rem .5rem .75rem 1.6rem!important;background:#f8fafc}.dark .st-brand-items>td{background:#0f172a}',
      '.st-sub{background:#fff;border:1px solid #e2e8f0;border-radius:.5rem}.dark .st-sub{background:#1e293b;border-color:#334155}.st-sub th{position:static}',
      '.st-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.65rem;margin-bottom:1rem}',
      '.st-tile{background:#fff;border:1px solid #e2e8f0;border-radius:.75rem;padding:.65rem .8rem}.dark .st-tile{background:#1e293b;border-color:#334155}',
      '.st-tile b{display:block;font-size:1.2rem}.st-tile span{font-size:.74rem;color:#64748b}',
      '.st-tile.warn b{color:#c2410c}.st-tile.bad b{color:#b91c1c}',
      '.st-filters{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin-bottom:.75rem}',
      '.st-filters input,.st-filters select,.st-f input,.st-f select,.st-f textarea{border:1px solid #cbd5e1;border-radius:.5rem;padding:.42rem .6rem;font-size:.85rem;background:#fff;color:inherit}',
      '.dark .st-filters input,.dark .st-filters select,.dark .st-f input,.dark .st-f select,.dark .st-f textarea{background:#0f172a;border-color:#334155}',
      '.st-filters input[type=search]{min-width:220px;flex:1 1 220px}',
      '.st-card{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;overflow:hidden}.dark .st-card{background:#1e293b;border-color:#334155}',
      '.st-tw{overflow-x:auto}',
      '.st-table{width:100%;border-collapse:collapse;font-size:.84rem}',
      '.st-table th{text-align:right;font-size:.68rem;text-transform:uppercase;letter-spacing:.02em;color:#64748b;padding:.5rem .45rem;border-bottom:1px solid #e2e8f0;white-space:nowrap;background:#f8fafc;position:sticky;top:0}',
      '.dark .st-table th{background:#0f172a;border-color:#334155}',
      '.st-table th.l,.st-table td.l{text-align:left}',
      '.st-btn.ico{width:1.9rem;justify-content:center;padding:.2rem 0!important;font-size:.85rem}',
      '.st-table td{padding:.5rem .45rem;border-bottom:1px solid #f1f5f9;text-align:right;vertical-align:top;white-space:nowrap}.dark .st-table td{border-color:#1e293b}',
      '.st-table td.l{white-space:normal;min-width:90px}.st-table .sub{color:#64748b;font-size:.74rem}',
      '.st-table th.grp{text-align:center;border-bottom:0;padding-bottom:0}',
      '.st-table th.loc{color:#0e7490}.st-table td.loc{background:#f0fdfa55}.dark .st-table td.loc{background:#134e4a22}',
      '.st-table td.zero{color:#cbd5e1}.st-table td.neg{color:#b91c1c;font-weight:700}',
      '.st-table td.tot{font-weight:700}.st-table tr:hover td{background:#f8fafc}.dark .st-table tr:hover td{background:#0f172a}',
      '.st-badge{display:inline-block;padding:.08rem .5rem;border-radius:999px;font-size:.72rem;font-weight:700}',
      '.st-badge.OK{background:#dcfce7;color:#166534}.st-badge.LOW{background:#ffedd5;color:#9a3412}.st-badge.OUT{background:#fee2e2;color:#991b1b}',
      '.st-brand{display:inline-block;padding:.05rem .45rem;border-radius:.35rem;background:#eef2ff;color:#3730a3;font-size:.74rem;font-weight:600}',
      '.st-brand.none{background:#f1f5f9;color:#94a3b8}',
      '.st-rowacts{display:flex;gap:.25rem;justify-content:flex-end}.st-rowacts .st-btn.sm{padding:.2rem .45rem}',
      // keep the item column in view while the place columns scroll sideways
      '.st-table th.item,.st-table td.item{position:sticky;left:0;z-index:2;background:#fff;box-shadow:1px 0 0 #e2e8f0;min-width:170px;max-width:240px}',
      '.st-table th.item{z-index:3;background:#f8fafc}.dark .st-table td.item{background:#1e293b;box-shadow:1px 0 0 #334155}.dark .st-table th.item{background:#0f172a}',
      '.st-table tr:hover td.item{background:#f8fafc}.dark .st-table tr:hover td.item{background:#0f172a}',
      '.st-empty{padding:2.5rem;text-align:center;color:#64748b}',
      '.st-back{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.st-dlg{background:#fff;border-radius:.9rem;width:100%;max-width:560px;max-height:92vh;overflow:auto;padding:1.1rem;box-shadow:0 25px 50px rgba(0,0,0,.25)}.dark .st-dlg{background:#1e293b}',
      '.st-dlg.wide{max-width:820px}.st-dlg h2{font-size:1.05rem;font-weight:700;margin:0 0 .25rem}.st-dlg .hint{font-size:.8rem;color:#64748b;margin:0 0 .8rem}',
      '.st-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.7rem}',
      '.st-f label{display:block;font-size:.74rem;font-weight:600;color:#475569;margin-bottom:.25rem}.dark .st-f label{color:#94a3b8}',
      '.st-f label i{color:#dc2626;font-style:normal}.st-f input,.st-f select,.st-f textarea{width:100%}.st-f.wide{grid-column:1/-1}',
      '.st-dlg-foot{display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem}',
      '.st-err{background:#fef2f2;color:#991b1b;border-radius:.5rem;padding:.5rem .7rem;font-size:.82rem;margin-top:.6rem}',
      '.st-ok{background:#f0fdf4;color:#166534;border-radius:.5rem;padding:.5rem .7rem;font-size:.82rem;margin-top:.6rem}',
      '.st-mv td,.st-mv th{text-align:left!important}.st-mv td.q{font-weight:700}.st-mv td.q.minus{color:#b91c1c}.st-mv td.q.plus{color:#15803d}',
      '.st-toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,12px);opacity:0;z-index:2147483600;background:#0f766e;color:#fff;padding:.65rem 1rem;border-radius:.6rem;font-size:.85rem;box-shadow:0 10px 25px rgba(0,0,0,.2);transition:opacity .25s,transform .25s;max-width:calc(100vw - 32px)}',
      '.st-toast.in{opacity:1;transform:translate(-50%,0)}.st-toast.err{background:#b91c1c}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var ROOT, meta = null, items = [], alerts = null, stats = null, check = null;
  var canCheck = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'].indexOf(me().role) !== -1;
  var f = { search: '', brand: '', loc: '', status: '', inStock: false };
  var view = 'items', brands = null, openBrands = {}, brandItems = {}, brandSearch = '';
  var pend = null, pendTab = 'PENDING', dups = [], cat = null, catQ = '', catBrand = '', catMissing = false;   // v11.73
  var keyReg = null, keyLowByCode = {};   // v11.78: key customers' regular items (from Supplied master)
  var picked = {};   // v11.79: stock id → item, ticked in the list
  try { var sv = (new URLSearchParams(location.search)).get('view') || localStorage.getItem('crm_stock_view'); if (sv === 'brands' || sv === 'office') view = sv; } catch (e) {}

  function field(label, input, req, wide) {
    return el('div', { class: 'st-f' + (wide ? ' wide' : '') }, [el('label', {}, [label, req ? el('i', { text: ' *' }) : null]), input]);
  }
  function dialog(title, hint, body, foot, wide) {
    var back = el('div', { class: 'st-back', 'data-st-dialog': '' });
    var box = el('div', { class: 'st-dlg' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' }, [
      el('h2', { text: title }), hint ? el('p', { class: 'hint', text: hint }) : null, body, foot ? el('div', { class: 'st-dlg-foot' }, foot) : null]);
    back.appendChild(box);
    function close() { back.remove(); document.removeEventListener('keydown', esc); }
    function esc(e) { if (e.key === 'Escape') close(); }
    back.addEventListener('mousedown', function (e) { if (e.target === back) close(); });
    document.addEventListener('keydown', esc);
    document.body.appendChild(back);
    return { close: close, box: box };
  }
  /** Location picker: place (Hand / Local / Other state) + state when needed. */
  /** Place picker: Hand stock / Local stock + city / Other state + state. withAuto adds "Use sheet names". */
  function locPicker(initType, initState, withAuto) {
    var opts = (withAuto ? [el('option', { value: 'AUTO', text: 'Use sheet names (one sheet per place)' })] : [])
      .concat(Object.keys(LOC_LABEL).map(function (k) { return el('option', { value: k, text: LOC_LABEL[k] }); }));
    var type = el('select', { 'data-loc-type': '' }, opts);
    type.value = initType || (withAuto ? 'AUTO' : 'HAND');
    var state = el('select', { 'data-loc-state': '' }, [el('option', { value: '', text: 'Choose state…' })].concat(((meta && meta.states) || []).map(function (s) { return el('option', { value: s, text: s }); })));
    var cities = (meta && meta.localCities) || ['Mumbai', 'Hyderabad', 'Bangalore'];
    var city = el('select', { 'data-loc-city': '' }, cities.map(function (c) { return el('option', { value: c, text: c }); }).concat([el('option', { value: '__other', text: 'Other city…' })]));
    var cityOther = el('input', { 'data-loc-city-other': '', placeholder: 'City / branch name', style: 'margin-top:.35rem' });
    if (initType === 'STATE' && initState) state.value = initState;
    if (initType === 'LOCAL' && initState) { if (cities.indexOf(initState) === -1) { city.value = '__other'; cityOther.value = initState; } else city.value = initState; }
    var stateF = field('State', state, true), cityF = field('City', el('div', {}, [city, cityOther]), true);
    function sync() {
      stateF.style.display = type.value === 'STATE' ? '' : 'none';
      cityF.style.display = type.value === 'LOCAL' ? '' : 'none';
      cityOther.style.display = city.value === '__other' ? '' : 'none';
    }
    type.addEventListener('change', sync); city.addEventListener('change', sync); sync();
    return { nodes: [field('Where is this stock?', type, true), stateF, cityF], get: function () {
      var t = type.value;
      return { locType: t, state: t === 'STATE' ? state.value : t === 'LOCAL' ? (city.value === '__other' ? cityOther.value.trim() : city.value) : '' };
    } };
  }
  function placeLabel(l) { return l.locType === 'STATE' ? (l.state || 'the state') : l.locType === 'LOCAL' ? 'Local – ' + (l.state || '?') : LOC_LABEL[l.locType]; }
  function qtyAt(it, l) {
    if (l.locType === 'HAND') return it.handStock;
    if (l.locType === 'LOCAL') return (it.localByCity || {})[l.state] || 0;
    return (it.stateStock || {})[l.state] || 0;
  }

  // ── upload ───────────────────────────────────────────────────────────
  function uploadDialog() {
    var brands = (meta && meta.suggestedBrands) || [];
    var brand = el('input', { list: 'st-brands', id: 'st-up-brand', placeholder: 'e.g. YG-1, Sandvik, local brand…' });
    var dl = el('datalist', { id: 'st-brands' }, brands.map(function (b) { return el('option', { value: b }); }));
    var loc = locPicker('AUTO', '', true);
    var file = el('input', { type: 'file', id: 'st-up-file', accept: '.xlsx,.csv' });
    var msg = el('div');
    var go = el('button', { class: 'st-btn pri', id: 'st-up-go', text: 'Upload' });
    var d = dialog('Upload stock', 'Multi-page Excel: every sheet is read and the sheet name says where its stock is (Hand stock, Local - Mumbai, Karnataka…). Or pick one place for the whole file. The quantity replaces the old quantity at that place only.',
      el('div', {}, [
        el('div', { class: 'st-grid' }, [field('Brand (for rows with no Brand column)', el('div', {}, [brand, dl]))].concat(loc.nodes).concat([field('Excel / CSV file', file, true, true)])),
        el('p', { class: 'hint', style: 'margin-top:.6rem' }, ['Use the ', el('a', { href: '#', style: 'text-decoration:underline', text: 'stock template', onclick: function (e) { e.preventDefault(); download('/products/stock/template', 'stock-upload-template.xlsx').catch(function (er) { toast(er.message, 'err'); }); } }), ' — one sheet per place: Hand stock, Local - Mumbai, Local - Hyderabad, Local - Bangalore, a state… Add or rename sheets as you need. Any other Excel works too (supplier stock list, Tally export…): only a product code column and a description are needed — quantity, price and brand are picked up when present, other columns are kept as the item’s details, and a single-sheet file goes to the place you pick (Hand stock if none).']),
        msg
      ]),
      [el('button', { class: 'st-btn', text: 'Close', onclick: function () { d.close(); } }), go]);
    go.onclick = function () {
      clear(msg);
      var l = loc.get();
      if (l.locType === 'STATE' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Choose which state the stock is in.' }));
      if (l.locType === 'LOCAL' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the city for the local stock.' }));
      if (!file.files[0]) return msg.appendChild(el('div', { class: 'st-err', text: 'Choose the Excel or CSV file.' }));
      var fd = new FormData(); fd.append('file', file.files[0]); fd.append('locType', l.locType); fd.append('state', l.state); fd.append('brand', brand.value.trim());
      go.disabled = true; go.textContent = 'Uploading…';
      api('POST', '/products/stock/import', fd, true).then(function (j) {
        msg.appendChild(el('div', { class: 'st-ok', text: j.message }));
        var sh = j.data.sheets || [];
        if (sh.length) msg.appendChild(el('table', { class: 'st-table st-mv st-sheets', style: 'margin-top:.6rem' }, [
          el('thead', {}, [el('tr', {}, ['Sheet', 'Result'].map(function (h) { return el('th', { text: h }); }))]),
          el('tbody', {}, sh.map(function (x) {
            return el('tr', {}, [el('td', { text: x.sheet }), el('td', { class: 'l', style: x.status === 'skipped' ? 'color:#b45309' : '',
              text: x.status === 'skipped' ? 'Skipped — ' + x.reason : x.rows + ' row' + (x.rows === 1 ? '' : 's') + ' → ' + x.place })]);
          }))]));
        (j.data.errors || []).slice(0, 8).forEach(function (er) { msg.appendChild(el('div', { class: 'st-err', text: (er.sheet ? er.sheet + ', ' : '') + 'row ' + er.row + ': ' + er.error })); });
        file.value = '';
        loadAll();
      }).catch(function (e) { msg.appendChild(el('div', { class: 'st-err', text: e.message })); })
        .then(function () { go.disabled = false; go.textContent = 'Upload'; });
    };
  }

  // ── adjust one item at one place ─────────────────────────────────────
  function adjustDialog(it) {
    var loc = locPicker('HAND');
    var mode = el('select', { id: 'st-adj-mode' }, [el('option', { value: 'set', text: 'Set the quantity to' }), el('option', { value: 'add', text: 'Add (use minus to remove)' })]);
    var q = el('input', { type: 'number', step: 'any', id: 'st-adj-qty' });
    var note = el('input', { id: 'st-adj-note', placeholder: 'e.g. stock count, transfer from Karnataka' });
    var msg = el('div');
    var now = el('p', { class: 'hint', style: 'margin:.6rem 0 0' });
    function showNow() {
      var l = loc.get();
      now.textContent = 'Now at ' + placeLabel(l) + ': ' + qty(qtyAt(it, l));
    }
    var save = el('button', { class: 'st-btn pri', id: 'st-adj-save', text: 'Save' });
    var d = dialog('Adjust stock — ' + it.itemCode, it.itemName + (it.brand ? ' · ' + it.brand : ''),
      el('div', {}, [el('div', { class: 'st-grid' }, loc.nodes.concat([field('Change', mode, true), field('Quantity', q, true), field('Note', note, false, true)])), now, msg]),
      [el('button', { class: 'st-btn', text: 'Cancel', onclick: function () { d.close(); } }), save]);
    d.box.querySelectorAll('select,input').forEach(function (s) { s.addEventListener('change', showNow); });
    showNow();
    save.onclick = function () {
      clear(msg);
      var l = loc.get();
      if (l.locType === 'STATE' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Choose the state.' }));
      if (l.locType === 'LOCAL' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the city.' }));
      if (q.value === '') return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the quantity.' }));
      save.disabled = true;
      api('POST', '/products/stock/' + it.id + '/adjust', { locType: l.locType, state: l.state, quantity: Number(q.value), mode: mode.value, note: note.value.trim() })
        .then(function (j) { d.close(); toast(j.message); loadAll(); })
        .catch(function (e) { save.disabled = false; msg.appendChild(el('div', { class: 'st-err', text: e.message })); });
    };
  }

  // ── weekly stock check: type the counted Nos for every item at one place ──
  function countDialog() {
    var loc = locPicker('HAND');
    var q = el('input', { type: 'search', id: 'st-cnt-search', placeholder: 'Filter by code, name or brand…' });
    var onlyDiff = el('input', { type: 'checkbox', id: 'st-cnt-diff' });
    var note = el('input', { id: 'st-cnt-note', placeholder: 'Note (optional), e.g. weekly count — rack B' });
    var box = el('div', { id: 'st-cnt-list', style: 'max-height:52vh;overflow:auto;border:1px solid #e2e8f0;border-radius:.6rem;margin-top:.6rem' }, [el('p', { class: 'hint', style: 'padding:1rem', text: 'Loading all items…' })]);
    var sum = el('p', { class: 'hint', id: 'st-cnt-sum', style: 'margin:.5rem 0 0' });
    var msg = el('div');
    var all = [], counted = {};
    var save = el('button', { class: 'st-btn pri', id: 'st-cnt-save', text: 'Save stock check' });
    var d = dialog('Stock check — count in Nos', 'Pick the place, then type the quantity you counted for each item. Only the rows you fill are saved; the stock is set to exactly the counted Nos and the check is recorded.',
      el('div', {}, [el('div', { class: 'st-grid' }, loc.nodes.concat([field('Note', note, false, true)])),
        el('div', { style: 'display:flex;gap:.7rem;align-items:center;margin-top:.6rem;flex-wrap:wrap' }, [q, el('label', { style: 'font-size:.82rem;display:flex;gap:.3rem;align-items:center' }, [onlyDiff, 'Only rows that differ'])]),
        box, sum, msg]),
      [el('button', { class: 'st-btn', text: 'Close', onclick: function () { d.close(); } }), save], true);
    function where() { return loc.get(); }
    function draw() {
      var l = where(), f = q.value.trim().toLowerCase(), nDiff = 0, nFill = 0;
      var tb = el('tbody');
      all.forEach(function (it) {
        var now = qtyAt(it, l) || 0, c = counted[it.id], filled = c !== undefined && c !== '';
        var diff = filled ? Number(c) - now : 0;
        if (filled) nFill++; if (filled && diff) nDiff++;
        if (f && (it.itemCode + ' ' + it.itemName + ' ' + (it.brand || '')).toLowerCase().indexOf(f) === -1) return;
        if (onlyDiff.checked && !(filled && diff)) return;
        var inp = el('input', { type: 'number', min: '0', step: 'any', 'data-count': it.itemCode, value: filled ? c : '', placeholder: qty(now), style: 'width:90px;border:1px solid #cbd5e1;border-radius:.4rem;padding:.25rem .4rem;text-align:right;background:#fff;color:inherit' });
        var dTd = el('td', { style: 'text-align:right;font-weight:700;' + (diff > 0 ? 'color:#15803d' : diff < 0 ? 'color:#b91c1c' : 'color:#94a3b8'), text: filled ? (diff > 0 ? '+' : '') + qty(diff) : '' });
        inp.oninput = function () { counted[it.id] = inp.value; var dd = inp.value === '' ? 0 : Number(inp.value) - now; dTd.textContent = inp.value === '' ? '' : (dd > 0 ? '+' : '') + qty(dd); dTd.style.color = dd > 0 ? '#15803d' : dd < 0 ? '#b91c1c' : '#94a3b8'; counts(); };
        tb.appendChild(el('tr', {}, [el('td', {}, [el('b', { text: it.itemCode })]), el('td', { text: it.itemName }), el('td', { text: it.brand || '' }),
          el('td', { style: 'text-align:right', text: qty(now) }), el('td', { style: 'text-align:right' }, [inp]), dTd]));
      });
      clear(box).appendChild(el('table', { class: 'st-t', style: 'width:100%;font-size:.82rem' }, [el('thead', {}, [el('tr', {}, ['Item code', 'Item', 'Brand', 'Now (Nos)', 'Counted (Nos)', 'Difference'].map(function (h, i) { return el('th', { style: 'position:sticky;top:0;background:#f8fafc;padding:.4rem;text-align:' + (i >= 3 ? 'right' : 'left'), text: h }); }))]), tb]));
      counts();
      function counts() {
        var a = 0, b = 0; all.forEach(function (it) { var c = counted[it.id]; if (c !== undefined && c !== '') { a++; if (Number(c) !== (qtyAt(it, where()) || 0)) b++; } });
        sum.textContent = a + ' item(s) counted · ' + b + ' will change · ' + all.length + ' items in the list';
      }
    }
    q.oninput = draw; onlyDiff.onchange = draw;
    d.box.querySelectorAll('[data-loc-type],[data-loc-state],[data-loc-city],[data-loc-city-other]').forEach(function (x) { x.addEventListener('change', draw); });
    api('GET', '/products/stock?limit=5000').then(function (j) { all = j.data.items || []; draw(); }).catch(function (e) { clear(box).appendChild(el('div', { class: 'st-err', text: e.message })); });
    save.onclick = function () {
      clear(msg);
      var l = where();
      if (l.locType === 'STATE' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Choose the state.' }));
      if (l.locType === 'LOCAL' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the city.' }));
      var rows = Object.keys(counted).filter(function (k) { return counted[k] !== ''; }).map(function (k) { return { id: k, quantity: Number(counted[k]) }; });
      if (!rows.length) return msg.appendChild(el('div', { class: 'st-err', text: 'Type the counted quantity for at least one item.' }));
      save.disabled = true;
      api('POST', '/products/stock/count', { locType: l.locType, state: l.state, counts: rows, note: note.value.trim() })
        .then(function (j) { d.close(); toast(j.message); loadAll(); })
        .catch(function (e) { save.disabled = false; msg.appendChild(el('div', { class: 'st-err', text: e.message })); });
    };
  }

  // ── add stock by hand (existing item or a new one) ──────────────────
  function addStockDialog() {
    var code = el('input', { id: 'st-add-code', list: 'st-codes', placeholder: 'Type or pick the item code', autocomplete: 'off' });
    var codes = el('datalist', { id: 'st-codes' });
    var found = el('p', { class: 'hint', id: 'st-add-found', style: 'margin:.25rem 0 0' });
    var name = el('input', { id: 'st-add-name', placeholder: 'Item name' });
    var brand = el('input', { id: 'st-add-brand', list: 'st-brands3', placeholder: 'Brand' });
    var bl = el('datalist', { id: 'st-brands3' }, ((meta && meta.suggestedBrands) || []).map(function (b) { return el('option', { value: b }); }));
    var group = el('input', { id: 'st-add-group', placeholder: 'e.g. Insert, Drill' });
    var min = el('input', { id: 'st-add-min', type: 'number', step: 'any', min: '0', placeholder: '0' });
    var price = el('input', { id: 'st-add-price', type: 'number', step: 'any', min: '0', placeholder: '0' });
    var desc = el('textarea', { id: 'st-add-desc', rows: '2', placeholder: 'What it is — size / grade / where it is used' });
    var newBox = el('div', { class: 'st-grid', style: 'display:none;margin-top:.7rem' }, [field('Item name', name, true), field('Brand', el('div', {}, [brand, bl])),
      field('Item group', group), field('Minimum stock', min), field('Net price (₹)', price), field('Description', desc, true, true)]);
    var loc = locPicker('HAND');
    var mode = el('select', { id: 'st-add-mode' }, [el('option', { value: 'add', text: 'Add to what is there' }), el('option', { value: 'set', text: 'Set the quantity to' })]);
    var q = el('input', { type: 'number', step: 'any', id: 'st-add-qty' });
    var note = el('input', { id: 'st-add-note', placeholder: 'e.g. received from supplier, stock count' });
    var msg = el('div'), match = null, t = null;
    function lookup() {
      var v = code.value.trim().toUpperCase();
      match = null;
      if (!v) { found.textContent = ''; newBox.style.display = 'none'; return; }
      api('GET', '/products/stock?limit=20&search=' + encodeURIComponent(v)).then(function (j) {
        var list = Array.isArray(j.data) ? j.data : (j.data.items || []);
        clear(codes); list.forEach(function (x) { codes.appendChild(el('option', { value: x.itemCode, text: x.itemName })); });
        match = list.filter(function (x) { return x.itemCode === v; })[0] || null;
        if (match) {
          var l = loc.get();
          found.textContent = '✓ ' + match.itemName + (match.brand ? ' · ' + match.brand : '') + ' — total ' + qty(match.availableStock) + ', now at ' + placeLabel(l) + ': ' + qty(qtyAt(match, l));
          newBox.style.display = 'none';
        } else { found.textContent = 'New item code — fill in the item details below.'; newBox.style.display = ''; }
      }).catch(function () {});
    }
    code.addEventListener('input', function () { clearTimeout(t); t = setTimeout(lookup, 300); });
    code.addEventListener('change', lookup);
    var save = el('button', { class: 'st-btn pri', id: 'st-add-save', text: 'Save stock' });
    var d = dialog('Add stock', 'Add stock for one item at one place — an existing item, or a new item code.',
      el('div', {}, [field('Item code', el('div', {}, [code, codes, found]), true, true), newBox,
        el('div', { class: 'st-grid', style: 'margin-top:.7rem' }, loc.nodes.concat([field('Change', mode, true), field('Quantity', q, true), field('Note', note, false, true)])), msg]),
      [el('button', { class: 'st-btn', text: 'Cancel', onclick: function () { d.close(); } }), save]);
    d.box.querySelectorAll('[data-loc-type],[data-loc-state],[data-loc-city],[data-loc-city-other]').forEach(function (x) { x.addEventListener('change', function () { if (match) lookup(); }); });
    setTimeout(function () { code.focus(); }, 30);
    save.onclick = function () {
      clear(msg);
      var l = loc.get();
      if (!code.value.trim()) return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the item code.' }));
      if (!match && !name.value.trim()) return msg.appendChild(el('div', { class: 'st-err', text: 'New item code — enter the item name too.' }));
      if (!match && !desc.value.trim()) return msg.appendChild(el('div', { class: 'st-err', text: 'New item — write a short description too.' }));
      if (l.locType === 'STATE' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Choose the state.' }));
      if (l.locType === 'LOCAL' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the city.' }));
      if (q.value === '') return msg.appendChild(el('div', { class: 'st-err', text: 'Enter the quantity.' }));
      save.disabled = true;
      api('POST', '/products/stock/entry', { itemCode: code.value.trim(), itemName: name.value.trim(), brand: match ? '' : brand.value.trim(), itemGroup: group.value.trim(),
        minimumStock: min.value, netPrice: price.value, description: desc.value.trim(), locType: l.locType, state: l.state, quantity: Number(q.value), mode: mode.value, note: note.value.trim() })
        .then(function (j) { d.close(); toast(j.message); loadAll(); })
        .catch(function (e) { save.disabled = false; msg.appendChild(el('div', { class: 'st-err', text: e.message })); });
    };
  }

  // ── add / edit item ──────────────────────────────────────────────────
  function itemDialog(it) {
    var v = it || {};
    function inp(k, attrs) { var i = el('input', Object.assign({ 'data-k': k }, attrs || {})); i.value = v[k] != null ? v[k] : ''; return i; }
    var brand = inp('brand', { list: 'st-brands2' });
    var dl = el('datalist', { id: 'st-brands2' }, ((meta && meta.suggestedBrands) || []).map(function (b) { return el('option', { value: b }); }));
    var fields = [
      field('Item code', inp('itemCode', it && it.hasHistory ? { disabled: true, title: 'This item has stock history — its code cannot change' } : {}), true), field('Item name', inp('itemName'), true),
      field('Brand', el('div', {}, [brand, dl])), field('Item group', inp('itemGroup')), field('Category code', inp('categoryCode')),
      field('Minimum stock (reminder level)', inp('minimumStock', { type: 'number', step: 'any', min: '0' })),
      field('Net price (₹)', inp('netPrice', { type: 'number', step: 'any', min: '0' })), field('Xceed-LP (₹)', inp('xceedLp', { type: 'number', step: 'any', min: '0' })),
      field('EDD', inp('edd')), field('RAD', inp('rad')),
      field('Description', (function () { var t = el('textarea', { 'data-k': 'description', id: 'st-item-desc', rows: '2', placeholder: 'What it is — size / grade / where it is used' }); t.value = v.description || ''; return t; })(), !it, true)
    ];
    var loc = null, open = null;
    if (!it) {
      open = el('input', { type: 'number', step: 'any', 'data-k': 'availableStock', placeholder: '0' });
      loc = locPicker('HAND');
      fields = fields.concat([field('Opening quantity', open)]).concat(loc.nodes);
    }
    var msg = el('div');
    var save = el('button', { class: 'st-btn pri', id: 'st-item-save', text: it ? 'Save changes' : 'Add item' });
    var d = dialog(it ? 'Edit ' + it.itemCode : 'Add stock item', it ? 'Quantities change with Adjust or Upload.' : null,
      el('div', {}, [el('div', { class: 'st-grid' }, fields), msg]),
      [it && me().role === 'SUPER_ADMIN' ? el('button', { class: 'st-btn', id: 'st-item-del', style: 'color:#b91c1c;margin-right:auto', text: '🗑 Delete item', onclick: function () {   // Super Admin
        if (!confirm('Delete stock item ' + it.itemCode + ' and its stock history? This cannot be undone.')) return;
        api('DELETE', '/products/stock/' + it.id).then(function (j) { d.close(); toast(j.message); loadAll(); }).catch(function (e) { msg.appendChild(el('div', { class: 'st-err', text: e.message })); });
      } }) : null, el('button', { class: 'st-btn', text: 'Cancel', onclick: function () { d.close(); } }), save]);
    save.onclick = function () {
      clear(msg);
      var body = {};
      d.box.querySelectorAll('[data-k]').forEach(function (i) { body[i.getAttribute('data-k')] = i.value.trim(); });
      if (!it && (!body.itemCode || !body.itemName)) return msg.appendChild(el('div', { class: 'st-err', text: 'Item code and item name are required.' }));
      if (!it && !body.description) return msg.appendChild(el('div', { class: 'st-err', text: 'Write a short description of the item.' }));
      if (loc) { var l = loc.get(); body.locType = l.locType; body.state = l.state; if (body.availableStock && l.locType === 'STATE' && !l.state) return msg.appendChild(el('div', { class: 'st-err', text: 'Choose the state for the opening quantity.' })); }
      if (it && (it.hasHistory || body.itemCode === it.itemCode)) delete body.itemCode;
      save.disabled = true;
      (it ? api('PUT', '/products/stock/' + it.id, body) : api('POST', '/products/stock', body))
        .then(function (j) { d.close(); toast(j.message); loadAll(); })
        .catch(function (e) { save.disabled = false; msg.appendChild(el('div', { class: 'st-err', text: e.message })); });
    };
  }

  function historyDialog(it) {
    var body = el('div', {}, [el('p', { class: 'hint', text: 'Loading…' })]);
    var d = dialog('Stock history — ' + it.itemCode, it.itemName, body, [el('button', { class: 'st-btn', text: 'Close', onclick: function () { d.close(); } })], true);
    api('GET', '/products/stock/' + it.id + '/movements').then(function (j) {
      clear(body);
      var mv = j.data.movements || [];
      if (!mv.length) return body.appendChild(el('p', { class: 'hint', text: 'No changes recorded yet.' }));
      body.appendChild(el('div', { class: 'st-tw' }, [el('table', { class: 'st-table st-mv', id: 'st-mv' }, [
        el('thead', {}, [el('tr', {}, ['When', 'Place', 'Change', 'Balance there', 'Why', 'By'].map(function (h) { return el('th', { text: h }); }))]),
        el('tbody', {}, mv.map(function (m) {
          return el('tr', {}, [el('td', { text: when(m.createdAt) }), el('td', { text: m.location }),
            el('td', { class: 'q ' + (m.qty < 0 ? 'minus' : 'plus'), text: (m.qty > 0 ? '+' : '') + qty(m.qty) }),
            el('td', { text: m.balance == null ? '' : qty(m.balance) }),
            el('td', { class: 'l', text: (REASON[m.reason] || m.reason) + (m.note ? ' — ' + m.note : '') }), el('td', { text: m.userName || '' })]);
        }))
      ])]));
    }).catch(function (e) { clear(body).appendChild(el('div', { class: 'st-err', text: e.message })); });
  }

  // ── page ─────────────────────────────────────────────────────────────
  function stateCols() {
    // a column for every state that holds stock (from meta), plus any on the rows shown
    var seen = {};
    ((meta && meta.stateStock) || []).forEach(function (s) { seen[s.state] = true; });
    items.forEach(function (it) { Object.keys(it.stateStock || {}).forEach(function (s) { seen[s] = true; }); });
    return Object.keys(seen).sort();
  }

  function localCols() {
    // a column for every city that holds local stock ('' = local stock with no city)
    var seen = {};
    ((meta && meta.localStock) || []).forEach(function (s) { seen[s.city] = true; });
    items.forEach(function (it) { Object.keys(it.localByCity || {}).forEach(function (c) { seen[c] = true; }); });
    var list = Object.keys(seen).sort(function (a, b) { return a === '' ? 1 : b === '' ? -1 : a < b ? -1 : 1; });
    return list.length ? list : [''];
  }

  // Saturday: check all the stock, then mark it done (stops the 4 pm reminder).
  function checkBar() {
    if (!check || !check.isSaturday) return null;
    var d = check.doneToday;
    if (d) return el('div', { class: 'st-check done', id: 'st-check' }, [el('b', { text: '✓ Saturday stock check done' }),
      el('span', { text: 'by ' + (d.name || '—') + ' at ' + when(d.createdAt) + (d.note ? ' — ' + d.note : '') })]);
    var note = el('input', { id: 'st-check-note', placeholder: 'Note (optional), e.g. Mumbai count pending' });
    var btn = canCheck ? el('button', { class: 'st-btn pri sm', id: 'st-check-done', text: '✓ Mark stock check done', onclick: function () {
      btn.disabled = true;
      api('POST', '/products/stock/check', { note: note.value.trim() }).then(function (j) { check = j.data; toast('Stock check marked done'); render(); })
        .catch(function (e) { btn.disabled = false; toast(e.message, 'err'); });
    } }) : null;
    return el('div', { class: 'st-check', id: 'st-check' }, [
      el('b', { text: '🗂 Saturday stock check' }),
      el('span', { text: 'Check all the stock today — Hand stock, Local stock in every city and state stock. Correct quantities with ± or Upload, then mark it done.' }),
      canCheck ? note : null, btn
    ]);
  }

  function remindBar() {
    if (!alerts) return null;
    var s = alerts.summary || {};
    if (!s.lowStock && !s.outOfStock && !s.shortForOrders) return null;
    function link(txt, st) { return el('button', { onclick: function () { f.status = st; render(); loadItems(); }, text: txt }); }
    return el('div', { class: 'st-remind', id: 'st-remind' }, [
      el('b', { text: '⏰ Stock reminder' }),
      s.lowStock ? el('span', {}, [s.lowStock + ' low ', link('show', 'low')]) : null,
      s.outOfStock ? el('span', {}, [s.outOfStock + ' out of stock ', link('show', 'out')]) : null,
      s.shortForOrders ? el('span', { text: s.shortForOrders + ' short for open orders: ' + alerts.shortForOrders.slice(0, 4).map(function (x) { return x.itemCode + ' (need ' + qty(x.reserved) + ', have ' + qty(x.availableStock) + ')'; }).join(', ') }) : null
    ]);
  }

  function tiles() {
    var t = (meta && meta.totals) || {};
    var s = stats || {};
    return el('div', { class: 'st-tiles' }, [
      el('div', { class: 'st-tile' }, [el('b', { text: String(s.total || 0) }), el('span', { text: 'Items' })]),
      el('div', { class: 'st-tile' }, [el('b', { text: qty(t.HAND) }), el('span', { text: 'Hand stock (qty)' })]),
      el('div', { class: 'st-tile' }, [el('b', { text: qty(t.LOCAL) }), el('span', { text: 'Local stock (qty, ' + ((meta && meta.localStock) || []).filter(function (x) { return x.city; }).length + ' cities)' })]),
      el('div', { class: 'st-tile' }, [el('b', { text: qty(t.STATE) }), el('span', { text: 'Other state stock (qty, ' + ((meta && meta.stateStock) || []).length + ' states)' })]),
      el('div', { class: 'st-tile warn' }, [el('b', { text: String(s.lowStock || 0) }), el('span', { text: 'Low stock' })]),
      el('div', { class: 'st-tile bad' }, [el('b', { text: String(s.outOfStock || 0) }), el('span', { text: 'Out of stock' })]),
      el('div', { class: 'st-tile' }, [el('b', { text: money(s.stockValue) }), el('span', { text: 'Stock value (net)' })])
    ]);
  }

  function filters() {
    var search = el('input', { type: 'search', id: 'st-search', placeholder: 'Search code, name, group, brand…', value: f.search });
    var t; search.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { f.search = search.value.trim(); loadItems(); }, 300); });
    var brand = el('select', { id: 'st-fbrand' }, [el('option', { value: '', text: 'All brands' })].concat(((meta && meta.brands) || []).map(function (b) { return el('option', { value: b, text: b }); })).concat([el('option', { value: '__none', text: 'No brand' })]));
    brand.value = f.brand; brand.onchange = function () { f.brand = brand.value; loadItems(); };
    var held = {}; ((meta && meta.localStock) || []).forEach(function (x) { held[x.city] = x.quantity; });
    var loc = el('select', { id: 'st-floc' }, [el('option', { value: '', text: 'All places' }), el('option', { value: 'HAND', text: 'Hand stock' }),
      el('optgroup', { label: 'Local stock' }, [el('option', { value: 'LOCAL', text: 'Local stock — all cities' })].concat(((meta && meta.localCities) || []).map(function (c) {
        return el('option', { value: 'LOCAL:' + c, text: 'Local – ' + c + (held[c] ? ' (' + qty(held[c]) + ')' : '') }); }))),
      el('optgroup', { label: 'Other state stock' }, [el('option', { value: 'STATE', text: 'Any other state' })].concat(((meta && meta.stateStock) || []).map(function (s) { return el('option', { value: 'STATE:' + s.state, text: s.state + ' (' + qty(s.quantity) + ')' }); })))]);
    loc.value = f.loc; loc.onchange = function () { f.loc = loc.value; loadItems(); };
    var status = el('select', { id: 'st-fstatus' }, [['', 'Any status'], ['low', 'Low stock'], ['out', 'Out of stock']].map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
    status.value = f.status; status.onchange = function () { f.status = status.value; loadItems(); };
    var chk = el('input', { type: 'checkbox', id: 'st-instock' }); chk.checked = f.inStock; chk.onchange = function () { f.inStock = chk.checked; loadItems(); };
    return el('div', { class: 'st-filters' }, [search, brand, loc, status, el('label', { style: 'display:flex;gap:.35rem;align-items:center;font-size:.85rem' }, [chk, 'In stock only'])]);
  }

  function table() {
    if (!items.length) return el('div', { class: 'st-empty', text: f.search || f.brand || f.loc || f.status ? 'No items match these filters.' : 'No stock yet — upload the stock template to start.' });
    var states = stateCols(), locals = localCols();
    function num(v, cls) { v = Number(v) || 0; return el('td', { class: (cls || '') + (v < 0 ? ' neg' : v === 0 ? ' zero' : ''), text: qty(v) }); }
    var nShown = items.filter(function (it) { return picked[it.id]; }).length;
    var allBox = canEdit ? el('input', { type: 'checkbox', class: 'st-pick', id: 'st-pick-all', style: 'margin-right:.45rem;vertical-align:middle', title: 'Tick every item shown', 'aria-label': 'Select all items shown' }) : null;
    if (allBox) { allBox.checked = nShown > 0 && nShown === items.length; allBox.indeterminate = nShown > 0 && nShown < items.length;
      allBox.addEventListener('change', function () { items.forEach(function (it) { if (allBox.checked) picked[it.id] = it; else delete picked[it.id]; }); redrawList(); }); }
    var head1 = el('tr', {}, [el('th', { class: 'l item', rowspan: '2' }, [allBox, 'Item']), el('th', { class: 'l', rowspan: '2', text: 'Brand' }),
      el('th', { class: 'grp loc', rowspan: '2', text: 'Hand' }),
      el('th', { class: 'grp loc', colspan: String(locals.length), text: 'Local stock' }),
      states.length ? el('th', { class: 'grp loc', colspan: String(states.length), text: 'Other states' }) : null,
      el('th', { rowspan: '2', text: 'Total' }), el('th', { rowspan: '2', text: 'On order' }), el('th', { rowspan: '2', text: 'Free' }),
      el('th', { rowspan: '2', text: 'Min' }), el('th', { rowspan: '2', text: 'Status' }), el('th', { rowspan: '2', text: 'Net price' }),
      el('th', { rowspan: '2', text: 'Approved price', title: 'Last price approved for a customer on the Price requests page' }),
      canEdit ? el('th', { rowspan: '2', text: '' }) : el('th', { rowspan: '2', text: '' })]);
    var head2 = el('tr', {}, locals.map(function (c) { return el('th', { class: 'loc', text: c || 'Local', title: 'Local stock' + (c ? ' – ' + c : '') }); }).concat(states.map(function (s) { return el('th', { class: 'loc', text: s, title: s + ' state stock' }); })));
    var rows = items.map(function (it) {
      var acts = el('div', { class: 'st-rowacts' }, [
        canEdit ? el('button', { class: 'st-btn sm ico', 'data-adjust': it.itemCode, title: 'Adjust quantity', 'aria-label': 'Adjust ' + it.itemCode, text: '±', onclick: function () { adjustDialog(it); } }) : null,
        el('button', { class: 'st-btn sm ico', 'data-history': it.itemCode, title: 'Stock history', 'aria-label': 'History of ' + it.itemCode, text: '🕘', onclick: function () { historyDialog(it); } }),
        canEdit ? el('button', { class: 'st-btn sm ico', title: 'Edit item', 'aria-label': 'Edit ' + it.itemCode, text: '✎', onclick: function () { itemDialog(it); } }) : null
      ]);
      var pk = canEdit ? el('input', { type: 'checkbox', class: 'st-pick', 'data-stock-pick': it.itemCode, 'aria-label': 'Select ' + it.itemCode }) : null;
      if (pk) { pk.checked = !!picked[it.id]; pk.addEventListener('change', function () { if (pk.checked) picked[it.id] = it; else delete picked[it.id]; redrawList(); }); }
      return el('tr', { 'data-code': it.itemCode, class: picked[it.id] ? 'st-picked' : null }, [
        el('td', { class: 'l item' }, [el('div', { style: 'font-weight:600;display:flex;align-items:center;gap:.45rem' }, [pk, it.itemCode]), el('div', { class: 'sub', text: it.itemName + (it.itemGroup ? ' · ' + it.itemGroup : '') }),
          it.description ? el('div', { class: 'sub st-desc', 'data-desc': it.itemCode, text: it.description }) : null,
          keyLowFor(it.itemCode) ? el('span', { class: 'st-keylow-tag', 'data-keylow': it.itemCode, title: keyLowFor(it.itemCode).map(function (x) { return x.customerName + ' — about ' + qty(x.perMonth) + ' ' + (x.unit || '') + ' a month'; }).join('\n'), text: '⭐ low for ' + keyLowFor(it.itemCode).map(function (x) { return x.customerName; }).join(', ') }) : null, it.extraInfo ? el('div', { class: 'sub', style: 'font-size:.7rem;max-width:360px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', title: it.extraInfo, text: it.extraInfo }) : null]),
        el('td', { class: 'l' }, [el('span', { class: 'st-brand' + (it.brand ? '' : ' none'), text: it.brand || '—' })]),
        num(it.handStock, 'loc')
      ].concat(locals.map(function (c) { return num((it.localByCity || {})[c], 'loc'); })).concat(states.map(function (s) { return num((it.stateStock || {})[s], 'loc'); })).concat([
        num(it.availableStock, 'tot'),
        el('td', { class: it.reservedStock ? '' : 'zero', text: it.reservedStock ? qty(it.reservedStock) : '—' }),
        num(it.freeStock),
        el('td', { class: it.minimumStock ? '' : 'zero', text: it.minimumStock ? qty(it.minimumStock) : '—' }),
        el('td', {}, [el('span', { class: 'st-badge ' + it.stockStatus, text: it.stockStatus === 'OUT' ? 'Out' : it.stockStatus === 'LOW' ? 'Low' : 'OK' })]),
        el('td', { text: it.netPrice ? money(it.netPrice) : '—' }),
        el('td', { class: 'appr', 'data-appr': it.itemCode, text: '' }),
        el('td', {}, [acts])
      ]));
    });
    setTimeout(fillAppr, 0);
    return el('div', {}, [pickBar(), el('div', { class: 'st-tw' }, [el('table', { class: 'st-table', id: 'st-table' }, [el('thead', {}, [head1, head2]), el('tbody', {}, rows)])])]);
  }
  // v11.64: the last price approved on the Price requests page, per item
  var APPR = {}, apprAsked = {};
  function fillAppr() {
    var cells = document.querySelectorAll('td[data-appr]'), need = [];
    cells.forEach(function (td) { var c = String(td.getAttribute('data-appr') || '').toUpperCase(); if (c && !apprAsked[c]) { apprAsked[c] = 1; need.push(c); } });
    var draw = function () {
      document.querySelectorAll('td[data-appr]').forEach(function (td) {
        var a = APPR[String(td.getAttribute('data-appr') || '').toUpperCase()];
        clear(td);
        if (!a) { td.textContent = '—'; td.classList.add('zero'); return; }
        td.classList.remove('zero');
        td.title = 'Approved ' + String(a.at || '').slice(0, 10) + (a.customer ? ' for ' + a.customer : '') + (a.prNo ? ' · ' + a.prNo : '') + (a.leadTime ? ' · lead time ' + a.leadTime : '') + (a.supplier ? ' · supplier ' + a.supplier + (a.supplierNet != null ? ' ' + money(a.supplierNet) + ' net' : '') : '');
        td.appendChild(el('b', { text: money(a.net) }));
        td.appendChild(el('div', { class: 'sub', style: 'font-size:.7rem', text: money(a.price) + (a.discount ? ' − ' + a.discount + '%' : '') + (a.customer ? ' · ' + a.customer : '') }));
      });
    };
    if (!need.length) return draw();
    var chunks = []; for (var i = 0; i < need.length; i += 200) chunks.push(need.slice(i, i + 200));
    Promise.all(chunks.map(function (c) { return api('GET', '/price-requests/approved-prices?codes=' + encodeURIComponent(c.join(','))).then(function (j) { Object.assign(APPR, j.data.prices || {}); }).catch(function () {}); })).then(draw);
  }

  function render() {
    clear(ROOT).appendChild(el('div', { class: 'st-wrap' }, [
      el('div', { class: 'st-head' }, [
        el('div', {}, [el('h1', { text: 'Stock' }), el('p', { text: 'Brand-wise stock by place — hand, local and other states. Supplied orders are taken out automatically.' })]),
        el('div', { class: 'st-actions' }, [
          el('button', { class: 'st-btn', id: 'st-template', text: '⬇ Template', onclick: function () { download('/products/stock/template', 'stock-upload-template.xlsx').catch(function (e) { toast(e.message, 'err'); }); } }),
          canEdit ? el('button', { class: 'st-btn', id: 'st-add-stock', text: '+ Add stock', onclick: addStockDialog }) : null,
          canCheck ? el('button', { class: 'st-btn', id: 'st-count', text: '🗂 Stock check (count)', onclick: countDialog }) : null,
          canEdit ? el('a', { class: 'st-btn', id: 'st-inward', href: '/vendors/#/inward', text: '⇩ Inward from supplier' }) : null,
          canEdit ? el('button', { class: 'st-btn pri', id: 'st-upload', text: '⬆ Upload stock', onclick: uploadDialog }) : null
        ])
      ]),
      pendingPanel(), dupPanel(), checkBar(), remindBar(), keyLowPanel(), tiles(), viewTabs(),
      view === 'brands' ? brandView() : view === 'desc' ? descView() : view === 'office' ? officeView() : el('div', {}, [filters(), el('div', { class: 'st-card', id: 'st-list' }, [table()])])
    ]));
  }

  // ── Office stationery (pens, paper, toner…) — same list as /stationery/ ──
  function officeView() {
    var box = el('div', { id: 'st-office' });
    if (window.StationeryPage) window.StationeryPage.mountPage(box);
    else box.appendChild(el('div', { class: 'st-empty', text: 'Office stationery could not load — open it from the menu.' }));
    return box;
  }

  // ── All items / Brand-wise switch ────────────────────────────────────
  function viewTabs() {
    function tab(key, label) {
      return el('button', { class: 'st-vtab' + (view === key ? ' on' : ''), 'data-view': key, text: label, onclick: function () {
        if (view === key) return;
        view = key; try { localStorage.setItem('crm_stock_view', key); } catch (e) {}
        if (key === 'brands' && !brands) loadBrands(); else if (key === 'desc') loadCatalogue(); else render();
      } });
    }
    return el('div', { class: 'st-vtabs' }, [tab('items', 'All items'), tab('brands', 'Brand-wise'), tab('desc', '📖 Code & description'), tab('office', '🖊 Office stationery'),
      view === 'brands' || view === 'desc' ? el('button', { class: 'st-btn sm', id: 'st-brand-xlsx', style: 'margin-left:auto', text: '⬇ Brand-wise Excel', onclick: function () {
        download('/products/stock/brands/export', 'stock-brand-wise.xlsx').catch(function (e) { toast(e.message, 'err'); }); } }) : null]);
  }

  function loadBrands() {
    return api('GET', '/products/stock/brands').then(function (j) { brands = j.data.brands || []; brandItems = {}; render(); })
      .catch(function (e) { toast(e.message, 'err'); });
  }

  function placesText(map) {
    var k = Object.keys(map || {}).filter(function (x) { return map[x]; });
    return k.length ? k.map(function (x) { return (x || 'Local') + ' ' + qty(map[x]); }).join(' · ') : '';
  }

  function brandView() {
    if (!brands) return el('div', { class: 'st-card' }, [el('div', { class: 'st-empty', text: 'Loading brands…' })]);
    var search = el('input', { type: 'search', id: 'st-brand-search', placeholder: 'Search brand…', value: brandSearch });
    search.addEventListener('input', function () { brandSearch = search.value; var b = document.getElementById('st-brand-body'); if (b) { clear(b); fillBrandRows(b); } });
    var tbody = el('tbody', { id: 'st-brand-body' });
    fillBrandRows(tbody);
    var tot = brands.reduce(function (a, b) { a.items += b.items; a.total += b.total; a.value += b.value; return a; }, { items: 0, total: 0, value: 0 });
    return el('div', {}, [
      el('div', { class: 'st-filters' }, [search, el('span', { class: 'hint', style: 'margin:0', text: brands.length + ' brands · ' + tot.items + ' items · ' + qty(tot.total) + ' qty · ' + money(tot.value) })]),
      el('div', { class: 'st-card' }, [el('div', { class: 'st-tw' }, [el('table', { class: 'st-table st-brands', id: 'st-brand-table' }, [
        el('thead', {}, [el('tr', {}, [el('th', { class: 'l item', text: 'Brand' }), el('th', { text: 'Items' }), el('th', { class: 'loc', text: 'Hand' }),
          el('th', { class: 'loc l', text: 'Local stock (by city)' }), el('th', { class: 'loc l', text: 'Other states' }), el('th', { text: 'Total' }),
          el('th', { text: 'On order' }), el('th', { text: 'Value' }), el('th', { text: 'Low' }), el('th', { text: 'Out' }), el('th', { text: '' })])]),
        tbody])])])
    ]);
  }

  function fillBrandRows(tbody) {
    var q = brandSearch.trim().toLowerCase();
    var list = brands.filter(function (b) { return !q || (b.brand || 'no brand').toLowerCase().indexOf(q) !== -1; });
    if (!list.length) { tbody.appendChild(el('tr', {}, [el('td', { colspan: '11', class: 'st-empty', text: 'No brands match.' })])); return; }
    list.forEach(function (b) {
      var key = b.brand || '__none', open = !!openBrands[key];
      var tr = el('tr', { class: 'st-brand-row' + (open ? ' open' : ''), 'data-brand': key, onclick: function () { openBrands[key] = !open; if (!open && !brandItems[key]) loadBrandItems(key); var bd = document.getElementById('st-brand-body'); clear(bd); fillBrandRows(bd); } }, [
        el('td', { class: 'l item' }, [el('span', { class: 'st-caret', text: open ? '▾' : '▸' }), el('span', { class: 'st-brand' + (b.brand ? '' : ' none'), text: b.brand || 'No brand' })]),
        el('td', { text: String(b.items) }),
        el('td', { class: 'loc' + (b.hand ? '' : ' zero'), text: qty(b.hand) }),
        el('td', { class: 'loc l' }, [el('b', { text: qty(b.localTotal) }), placesText(b.local) ? el('div', { class: 'sub', text: placesText(b.local) }) : null]),
        el('td', { class: 'loc l' }, [el('b', { text: qty(b.stateTotal) }), placesText(b.states) ? el('div', { class: 'sub', text: placesText(b.states) }) : null]),
        el('td', { class: 'tot' + (b.total < 0 ? ' neg' : ''), text: qty(b.total) }),
        el('td', { class: b.onOrder ? '' : 'zero', text: b.onOrder ? qty(b.onOrder) : '—' }),
        el('td', { text: money(b.value) }),
        el('td', {}, [b.low ? el('span', { class: 'st-badge LOW', text: String(b.low) }) : el('span', { class: 'zero', text: '—' })]),
        el('td', {}, [b.out ? el('span', { class: 'st-badge OUT', text: String(b.out) }) : el('span', { class: 'zero', text: '—' })]),
        el('td', {}, [el('button', { class: 'st-btn sm', text: 'Open in list', title: 'Show these items in All items', onclick: function (e) {
          e.stopPropagation(); f.brand = b.brand || '__none'; view = 'items'; try { localStorage.setItem('crm_stock_view', 'items'); } catch (er) {} loadItems().then(render); } })])
      ]);
      tbody.appendChild(tr);
      if (open) tbody.appendChild(el('tr', { class: 'st-brand-items' }, [el('td', { colspan: '11' }, [brandItemsTable(key)])]));
    });
  }

  function loadBrandItems(key) {
    api('GET', '/products/stock?limit=500&brand=' + encodeURIComponent(key)).then(function (j) {
      brandItems[key] = Array.isArray(j.data) ? j.data : (j.data.items || []);
      var bd = document.getElementById('st-brand-body'); if (bd) { clear(bd); fillBrandRows(bd); }
    }).catch(function (e) { toast(e.message, 'err'); });
  }

  function brandItemsTable(key) {
    var list = brandItems[key];
    if (!list) return el('div', { class: 'hint', style: 'margin:.4rem', text: 'Loading items…' });
    if (!list.length) return el('div', { class: 'hint', style: 'margin:.4rem', text: 'No items.' });
    return el('table', { class: 'st-table st-sub' }, [
      el('thead', {}, [el('tr', {}, ['Item', 'Hand', 'Local (by city)', 'Other states', 'Total', 'Min', 'Status', ''].map(function (h, i) { return el('th', { class: i === 0 || i === 2 || i === 3 ? 'l' : '', text: h }); }))]),
      el('tbody', {}, list.map(function (it) {
        return el('tr', { 'data-code': it.itemCode }, [
          el('td', { class: 'l' }, [el('div', { style: 'font-weight:600', text: it.itemCode }), el('div', { class: 'sub', text: it.itemName }), it.description ? el('div', { class: 'sub st-desc', text: it.description }) : null]),
          el('td', { class: it.handStock ? (it.handStock < 0 ? 'neg' : '') : 'zero', text: qty(it.handStock) }),
          el('td', { class: 'l', text: placesText(it.localByCity) || '—' }),
          el('td', { class: 'l', text: placesText(it.stateStock) || '—' }),
          el('td', { class: 'tot', text: qty(it.availableStock) }),
          el('td', { class: it.minimumStock ? '' : 'zero', text: it.minimumStock ? qty(it.minimumStock) : '—' }),
          el('td', {}, [el('span', { class: 'st-badge ' + it.stockStatus, text: it.stockStatus === 'OUT' ? 'Out' : it.stockStatus === 'LOW' ? 'Low' : 'OK' })]),
          el('td', {}, [el('div', { class: 'st-rowacts' }, [
            canEdit ? el('button', { class: 'st-btn sm ico', title: 'Adjust quantity', text: '±', onclick: function () { adjustDialog(it); } }) : null,
            el('button', { class: 'st-btn sm ico', title: 'Stock history', text: '🕘', onclick: function () { historyDialog(it); } })])])
        ]);
      }))
    ]);
  }


  /* ── v11.73: items from other pages wait here until an Admin adds them (with a description) ── */
  var SRC = { PRICE_REQUEST: ['Price request', '#7c3aed'], QUOTATION: ['Quotation', '#0369a1'], ORDER: ['Order', '#b45309'], PURCHASE_ORDER: ['Purchase order', '#0f766e'], PRODUCT: ['Products page', '#475569'], OTHER: ['Other', '#64748b'] };
  function reloadPending(tab) {
    if (tab) pendTab = tab;
    return api('GET', '/products/stock/pending?status=' + pendTab).then(function (j) { pend = j.data; var p = document.getElementById('st-pending'); if (p) p.replaceWith(pendingPanel()); }).catch(function (e) { toast(e.message, 'err'); });
  }
  function pendingPanel() {
    if (!pend) return null;
    var c = pend.counts || {};
    if (!c.PENDING && !c.ADDED && !c.REJECTED) return null;
    var open = pendTab !== 'PENDING' || c.PENDING > 0;
    var tabsEl = el('div', { class: 'st-ptabs' }, [['PENDING', 'Waiting (' + (c.PENDING || 0) + ')'], ['ADDED', 'Added (' + (c.ADDED || 0) + ')'], ['REJECTED', 'Not stock items (' + (c.REJECTED || 0) + ')']].map(function (t) {
      return el('button', { class: 'st-vtab' + (pendTab === t[0] ? ' on' : ''), 'data-ptab': t[0], text: t[1], onclick: function () { reloadPending(t[0]); } });
    }));
    var body = el('div', { class: 'st-tw' });
    var list = pend.items || [];
    if (!list.length) body.appendChild(el('div', { class: 'st-empty', text: pendTab === 'PENDING' ? 'Nothing waiting — every new item has been decided.' : 'None yet.' }));
    else if (pendTab === 'PENDING') {
      body.appendChild(el('table', { class: 'st-table st-pend', id: 'st-pend-table' }, [
        el('thead', {}, [el('tr', {}, ['From', 'Item code', 'Item name + description', 'Brand', 'Min stock', ''].map(function (h, i) { return el('th', { class: i < 4 ? 'l' : '', text: h }); }))]),
        el('tbody', {}, list.map(function (p) {
          var src = SRC[p.source] || SRC.OTHER;
          var ic = el('input', { 'data-p-code': p.id, value: p.itemCode, style: 'width:9.5rem' });
          var nm = el('input', { 'data-p-name': p.id, value: p.itemName, style: 'width:100%;min-width:13rem' });
          var ds = el('textarea', { 'data-p-desc': p.id, rows: '2', placeholder: 'Description (needed) — what it is, size / grade, where used', style: 'width:100%;min-width:13rem;margin-top:.3rem' }); ds.value = p.description || '';
          var br = el('input', { 'data-p-brand': p.id, value: p.brand || '', list: 'st-brands-p', style: 'width:8rem' });
          var mn = el('input', { 'data-p-min': p.id, type: 'number', min: '0', step: 'any', placeholder: '0', style: 'width:5rem' });
          var err = el('div', { class: 'st-err', 'data-p-err': p.id, style: 'display:none' });
          ds.addEventListener('input', function () { err.style.display = 'none'; });
          function fail(e) { err.style.display = ''; err.textContent = e.message; }
          var acts = el('div', { class: 'st-pacts' });
          if (pend.canDecide) {
            acts.appendChild(el('button', { class: 'st-btn pri sm', 'data-p-add': p.id, text: '✓ Add to stock', onclick: function () {
              err.style.display = 'none';
              if (!ds.value.trim()) { fail({ message: 'Write the description first.' }); ds.focus(); return; }
              api('POST', '/products/stock/pending/' + p.id + '/add', { itemCode: ic.value.trim(), itemName: nm.value.trim(), brand: br.value.trim(), description: ds.value.trim(), minimumStock: mn.value })
                .then(function (j) { toast(j.message); loadAll(); }).catch(fail);
            } }));
            if (p.duplicate) acts.appendChild(el('button', { class: 'st-btn sm', 'data-p-link': p.id, title: 'It is the same item — nothing new is added', text: '= Same as ' + p.duplicate.itemCode, onclick: function () {
              api('POST', '/products/stock/pending/' + p.id + '/link', { stockId: p.duplicate.id }).then(function (j) { toast(j.message); loadAll(); }).catch(fail);
            } }));
            else acts.appendChild(el('button', { class: 'st-btn sm', 'data-p-same': p.id, text: '= Same as…', title: 'It is an item already in stock under another code', onclick: function () {
              var q2 = prompt('Item code (or name) of the stock item it is the same as:'); if (!q2) return;
              api('GET', '/products/stock?limit=5&search=' + encodeURIComponent(q2.trim())).then(function (j) {
                var l2 = Array.isArray(j.data) ? j.data : (j.data.items || []);
                var hit = l2.filter(function (x) { return x.itemCode.toUpperCase() === q2.trim().toUpperCase(); })[0] || l2[0];
                if (!hit) throw new Error('No stock item matches "' + q2 + '".');
                if (!confirm(p.itemCode + ' is the same as ' + hit.itemCode + ' — ' + hit.itemName + '?')) return;
                return api('POST', '/products/stock/pending/' + p.id + '/link', { stockId: hit.id }).then(function (j2) { toast(j2.message); loadAll(); });
              }).catch(fail);
            } }));
            acts.appendChild(el('button', { class: 'st-btn sm', style: 'color:#b91c1c', 'data-p-reject': p.id, text: '✕ Not a stock item', onclick: function () {
              var note = prompt('Why is ' + p.itemCode + ' not a stock item? (e.g. special item, bought for one order only)', 'Bought for the order only — not kept in stock');
              if (note === null) return;
              api('POST', '/products/stock/pending/' + p.id + '/reject', { note: note }).then(function (j) { toast(j.message); reloadPending(); }).catch(fail);
            } }));
          }
          return el('tr', { 'data-pending': p.itemCode }, [
            el('td', { class: 'l' }, [el('span', { class: 'st-src', style: '--c:' + src[1], text: src[0] }),
              el('div', { class: 'sub', text: (p.sources || []).slice(-3).map(function (x) { return String(x).replace(/^[A-Z_]+ ?/, ''); }).filter(Boolean).join(' · ') }),
              el('div', { class: 'sub', text: (p.requestedByName ? p.requestedByName + ' · ' : '') + when(p.createdAt) + (p.times > 1 ? ' · asked ' + p.times + '×' : '') })]),
            el('td', { class: 'l' }, [ic]),
            el('td', { class: 'l' }, [nm, ds, p.duplicate ? el('div', { class: 'st-dupnote', 'data-p-dup': p.id, text: '⚠ Looks like ' + p.duplicate.itemCode + ' — ' + p.duplicate.itemName + (p.duplicate.brand ? ' (' + p.duplicate.brand + ')' : '') + ' already in stock' }) : null, err]),
            el('td', { class: 'l' }, [br]), el('td', {}, [mn]), el('td', {}, [acts])]);
        }))]));
      body.appendChild(el('datalist', { id: 'st-brands-p' }, ((meta && meta.suggestedBrands) || []).map(function (b) { return el('option', { value: b }); })));
    } else {
      body.appendChild(el('table', { class: 'st-table', id: 'st-pend-done' }, [
        el('thead', {}, [el('tr', {}, ['Item', 'From', pendTab === 'ADDED' ? 'In stock as' : 'Why', 'Decided by', ''].map(function (h) { return el('th', { class: 'l', text: h }); }))]),
        el('tbody', {}, list.map(function (p) {
          var src = SRC[p.source] || SRC.OTHER;
          return el('tr', {}, [
            el('td', { class: 'l' }, [el('b', { text: p.itemCode }), el('div', { class: 'sub', text: p.itemName }), p.description ? el('div', { class: 'sub st-desc', text: p.description }) : null]),
            el('td', { class: 'l' }, [el('span', { class: 'st-src', style: '--c:' + src[1], text: src[0] }), el('div', { class: 'sub', text: p.sourceRef || '' })]),
            el('td', { class: 'l', text: pendTab === 'ADDED' ? (p.stockCode ? p.stockCode + ' — ' + p.stockName : '') + (p.note ? ' · ' + p.note : '') : (p.note || '') }),
            el('td', { class: 'l', text: (p.decidedByName || '') + ' · ' + when(p.decidedAt) }),
            el('td', {}, [pendTab === 'REJECTED' && pend.canDecide ? el('button', { class: 'st-btn sm', 'data-p-reopen': p.id, text: '↺ Ask again', onclick: function () {
              api('POST', '/products/stock/pending/' + p.id + '/reopen', {}).then(function (j) { toast(j.message); reloadPending('PENDING'); }).catch(function (e) { toast(e.message, 'err'); });
            } }) : null])]);
        }))]));
    }
    var det = el('details', { class: 'st-card st-pendbox', id: 'st-pending' }, [
      el('summary', {}, [el('span', { class: 'st-pcount', text: String(c.PENDING || 0) }),
        el('b', { text: 'Waiting for stock confirmation' }),
        el('span', { class: 'hint', style: 'margin:0', text: 'New items from price requests, quotations, orders and purchase orders are not put in stock by themselves. Check / correct each one, write a description, then add it — or mark it "not a stock item".' })]),
      tabsEl, body]);
    det.open = open;
    return det;
  }
  /* items already in stock that look like the same item */
  function dupPanel() {
    if (!dups || !dups.length) return null;
    return el('details', { class: 'st-card st-dupbox', id: 'st-dups' }, [
      el('summary', {}, [el('b', { text: '⚠ ' + dups.length + ' possible duplicate' + (dups.length === 1 ? '' : 's') + ' in stock' }), el('span', { class: 'hint', style: 'margin:0', text: 'Same code written differently, or same brand + name. Correct one of them (✎) or delete the extra one.' })]),
      el('div', { class: 'st-tw' }, [el('table', { class: 'st-table' }, [el('tbody', {}, dups.map(function (g) {
        return el('tr', { 'data-dup-group': '' }, [el('td', { class: 'l', style: 'width:14rem', text: g.why }), el('td', { class: 'l' }, g.items.map(function (x) {
          return el('div', { style: 'display:flex;gap:.5rem;align-items:center;margin:.15rem 0' }, [el('b', { text: x.itemCode }), el('span', { class: 'sub', text: x.itemName + (x.brand ? ' · ' + x.brand : '') + ' · qty ' + qty(x.qty) }),
            canEdit ? el('button', { class: 'st-btn sm ico', title: 'Edit ' + x.itemCode, text: '✎', onclick: function () { api('GET', '/products/stock?limit=5&search=' + encodeURIComponent(x.itemCode)).then(function (j) { var l = Array.isArray(j.data) ? j.data : j.data.items; itemDialog(l.filter(function (y) { return y.id === x.id; })[0] || l[0]); }); } }) : null]);
        }))]);
      }))])])]);
  }

  /* v11.74: many descriptions at once from Excel — checked first, saved only after "Save" */
  function descUploadDialog() {
    var file = el('input', { type: 'file', id: 'st-desc-file', accept: '.xlsx,.csv' });
    var only = el('input', { type: 'checkbox', id: 'st-desc-only' });
    var msg = el('div', { id: 'st-desc-result' });
    var chk = el('button', { class: 'st-btn', id: 'st-desc-check', text: 'Check file' });
    var save = el('button', { class: 'st-btn pri', id: 'st-desc-save', text: 'Save descriptions', disabled: '' });
    var LBL = { update: ['Will change', '#1d4ed8'], notFound: ['Not in stock', '#b91c1c'], kept: ['Kept (already has one)', '#64748b'], repeat: ['Repeated row', '#b45309'], blank: ['Blank — skipped', '#94a3b8'], same: ['Same as now', '#94a3b8'] };
    function send(mode) {
      if (!file.files[0]) { clear(msg).appendChild(el('div', { class: 'st-err', text: 'Choose the Excel file first.' })); return Promise.reject(); }
      var fd = new FormData(); fd.append('file', file.files[0]); fd.append('mode', mode); fd.append('onlyEmpty', only.checked ? '1' : '0');
      return api('POST', '/products/stock/descriptions/import', fd, true);
    }
    function show(d) {
      clear(msg);
      var c = d.counts;
      msg.appendChild(el('div', { class: 'st-desc-counts', id: 'st-desc-counts' }, ['update', 'notFound', 'kept', 'repeat', 'blank', 'same'].filter(function (k) { return c[k]; }).map(function (k) {
        return el('span', { class: 'st-src', style: '--c:' + LBL[k][1], text: LBL[k][0] + ': ' + c[k] });
      })));
      if (!d.rows.length) { msg.appendChild(el('div', { class: 'hint', text: 'No item rows found in the file.' })); return; }
      msg.appendChild(el('div', { style: 'max-height:46vh;overflow:auto;border:1px solid #e2e8f0;border-radius:.6rem;margin-top:.5rem' }, [el('table', { class: 'st-table', id: 'st-desc-preview', style: 'font-size:.8rem' }, [
        el('thead', {}, [el('tr', {}, ['Row', 'Item', 'Now', 'From the file', ''].map(function (h) { return el('th', { class: 'l', text: h }); }))]),
        el('tbody', {}, d.rows.map(function (r) {
          var L = LBL[r.status];
          return el('tr', { 'data-desc-status': r.status, 'data-desc-code': r.itemCode || r.code }, [
            el('td', { class: 'l sub', style: 'white-space:nowrap', text: (d.sheets.length > 1 ? r.sheet + ' · ' : '') + r.row }),
            el('td', { class: 'l' }, [el('b', { text: r.itemCode || r.code }), r.itemName ? el('div', { class: 'sub', text: r.itemName + (r.brand ? ' · ' + r.brand : '') }) : null]),
            el('td', { class: 'l sub', style: 'min-width:12rem', text: r.old || '—' }),
            el('td', { class: 'l', style: 'min-width:14rem;' + (r.status === 'update' ? 'font-weight:600' : 'color:#64748b'), text: r.new || '—' }),
            el('td', {}, [el('span', { class: 'st-src', style: '--c:' + L[1], text: L[0] })])]);
        }))])]));
    }
    chk.onclick = function () {
      chk.disabled = true; save.disabled = true; clear(msg).appendChild(el('div', { class: 'hint', text: 'Checking…' }));
      send('check').then(function (j) { show(j.data); save.disabled = !j.data.counts.update; save.textContent = j.data.counts.update ? 'Save ' + j.data.counts.update + ' description' + (j.data.counts.update === 1 ? '' : 's') : 'Nothing to save'; })
        .catch(function (e) { if (e) clear(msg).appendChild(el('div', { class: 'st-err', text: e.message })); }).then(function () { chk.disabled = false; });
    };
    file.onchange = function () { save.disabled = true; save.textContent = 'Save descriptions'; if (file.files[0]) chk.onclick(); };
    only.onchange = function () { if (file.files[0]) chk.onclick(); };
    save.onclick = function () {
      save.disabled = true;
      send('save').then(function (j) { d.close(); toast(j.message); cat = null; loadCatalogue(); })
        .catch(function (e) { save.disabled = false; if (e) msg.appendChild(el('div', { class: 'st-err', text: e.message })); });
    };
    var d = dialog('Upload descriptions', 'Use the description template (or any sheet with an Item code and a Description column). You see every change before it is saved.',
      el('div', {}, [field('Excel file (.xlsx / .csv)', file, true, true),
        el('label', { class: 'hint', style: 'display:flex;gap:.4rem;align-items:center;margin:.5rem 0' }, [only, 'Only fill items that have no description (keep the ones already written)']),
        el('p', { class: 'hint', style: 'margin:0' }, ['Matched by item code — "APKT 1604" = "APKT-1604". Blank descriptions are skipped, nothing is deleted. ',
          el('a', { href: '#', style: 'text-decoration:underline', text: 'Download the template', onclick: function (e) { e.preventDefault(); download('/products/stock/descriptions/template', 'stock-descriptions.xlsx').catch(function (er) { toast(er.message, 'err'); }); } })]),
        msg]),
      [el('button', { class: 'st-btn', text: 'Close', onclick: function () { d.close(); } }), chk, save], true);
  }


  /* v11.79: tick several items — set minimum stock / brand, download them, delete (Super Admin) */
  function redrawList() { var l = document.getElementById('st-list'); if (l) clear(l).appendChild(table()); }
  function pickBar() {
    var list = Object.keys(picked).map(function (k) { return picked[k]; });
    if (!list.length) return null;
    var ids = list.map(function (x) { return x.id; });
    function run(body, done) { return api('POST', '/products/stock/bulk', Object.assign({ ids: ids }, body)).then(function (j) { toast(j.message); if (done) done(); loadAll(); }).catch(function (e) { toast(e.message, 'err'); }); }
    var hiddenN = list.filter(function (x) { return !items.some(function (it) { return it.id === x.id; }); }).length;
    return el('div', { class: 'st-pickbar', id: 'st-pickbar' }, [
      el('b', { id: 'st-picked-n', text: list.length + ' item' + (list.length === 1 ? '' : 's') + ' selected' }),
      el('span', { class: 'hint', style: 'margin:0', text: list.slice(0, 5).map(function (x) { return x.itemCode; }).join(', ') + (list.length > 5 ? ' …' : '') + (hiddenN ? ' (' + hiddenN + ' not in this view)' : '') }),
      el('span', { style: 'margin-left:auto;display:flex;gap:.4rem;flex-wrap:wrap' }, [
        el('button', { class: 'st-btn sm', type: 'button', id: 'st-bulk-min', text: 'Set minimum stock…', onclick: function () {
          var v = prompt('Minimum stock (reminder level) for the ' + list.length + ' ticked item' + (list.length === 1 ? '' : 's') + ':', ''); if (v === null || v.trim() === '') return;
          run({ action: 'min', value: Number(v) }); } }),
        el('button', { class: 'st-btn sm', type: 'button', id: 'st-bulk-brand', text: 'Set brand…', onclick: function () {
          var v = prompt('Brand for the ' + list.length + ' ticked item' + (list.length === 1 ? '' : 's') + ':', ''); if (v === null || !v.trim()) return;
          run({ action: 'brand', value: v.trim() }); } }),
        el('button', { class: 'st-btn sm', type: 'button', id: 'st-bulk-csv', text: '⬇ Download (Excel)', onclick: function () {
          var rows = [['Item code', 'Item name', 'Brand', 'Description', 'Hand', 'Total', 'On order', 'Free', 'Minimum', 'Net price']].concat(list.map(function (x) {
            return [x.itemCode, x.itemName, x.brand || '', x.description || '', x.handStock || 0, x.availableStock || 0, x.reservedStock || 0, x.freeStock || 0, x.minimumStock || 0, x.netPrice || 0]; }));
          var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
          var a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'stock-selected-' + new Date().toISOString().slice(0, 10) + '.csv' }); document.body.appendChild(a); a.click(); a.remove(); } }),
        me().role === 'SUPER_ADMIN' ? el('button', { class: 'st-btn sm', type: 'button', id: 'st-bulk-delete', style: 'color:#b91c1c;border-color:#fecaca', text: '🗑 Delete (' + list.length + ')', onclick: function () {
          var ok = prompt('Delete these ' + list.length + ' stock items and their stock history? This cannot be undone.\n\n' + list.slice(0, 15).map(function (x) { return '• ' + x.itemCode + ' — ' + x.itemName + ' (' + qty(x.availableStock) + ' in stock)'; }).join('\n') + (list.length > 15 ? '\n… and ' + (list.length - 15) + ' more' : '') + '\n\nType ' + list.length + ' to confirm:', '');
          if (ok === null) return;
          if (String(ok).trim() !== String(list.length)) { toast('Not deleted — type ' + list.length + ' to confirm.', 'err'); return; }
          run({ action: 'delete' }, function () { picked = {}; }); } }) : null,
        el('button', { class: 'st-btn sm', type: 'button', id: 'st-bulk-clear', text: 'Clear', onclick: function () { picked = {}; redrawList(); } })])]);
  }
  /* v11.78: key customers' regular moving items with stock below the limit (Supplied master) */
  function keyLowFor(code) { return keyLowByCode[String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')] || null; }
  function keyLowPanel() {
    if (!keyReg) return null;
    var lim = keyReg.lowLimit, low = (keyReg.items || []).filter(function (x) { return x.low; });
    if (!low.length) return null;
    var byCode = {};
    low.forEach(function (x) { var k = String(x.itemCode || x.productName).toUpperCase(); (byCode[k] = byCode[k] || []).push(x); });
    var rows = Object.keys(byCode).map(function (k) {
      var g = byCode[k], x = g[0], st = items.filter(function (i) { return String(i.itemCode).toUpperCase().replace(/[^A-Z0-9]/g, '') === k.replace(/[^A-Z0-9]/g, ''); })[0] || null;
      var perMonth = g.reduce(function (a, y) { return a + (Number(y.perMonth) || 0); }, 0);
      return el('tr', { 'data-keylow-row': x.itemCode || x.productName }, [
        el('td', { class: 'l' }, [el('b', { text: x.itemCode || '—' }), el('div', { class: 'sub', text: x.productName + (x.brand ? ' · ' + x.brand : '') })]),
        el('td', { class: 'l' }, g.map(function (y) { return el('div', { text: '⭐ ' + y.customerName }); })),
        el('td', {}, [el('span', { class: 'st-badge OUT', text: (x.stock === null ? '—' : qty(x.stock)) + ' left' })]),
        el('td', { text: qty(perMonth) + ' ' + (x.unit || '') + ' / month' }),
        el('td', { text: perMonth > 0 && x.stock !== null ? (Math.round(x.stock / perMonth * 10) / 10) + ' months' : '—' }),
        el('td', {}, [el('div', { class: 'st-rowacts' }, [
          canEdit && st ? el('button', { class: 'st-btn sm ico', title: 'Add stock / adjust', 'data-keylow-adjust': x.itemCode, text: '±', onclick: function () { adjustDialog(st); } }) : null,
          el('button', { class: 'st-btn sm', title: 'Show this item in the list below', text: 'Show', onclick: function () { f.search = x.itemCode || x.productName; view = 'items'; var s2 = document.getElementById('st-search'); if (s2) s2.value = f.search; loadItems(); setTimeout(function () { var l = document.getElementById('st-list'); if (l) l.scrollIntoView({ behavior: 'smooth' }); }, 300); } })])])
      ]);
    });
    return el('details', { class: 'st-card st-keylow', id: 'st-keylow', open: '' }, [
      el('summary', {}, [el('span', { class: 'st-pcount', style: 'background:#dc2626', text: String(rows.length) }), el('b', { text: '⭐ Low stock for key customers' }),
        el('span', { class: 'hint', style: 'margin:0', text: 'Regular moving items of your key customers with less than ' + lim + ' in stock — restock before they run out.' }),
        el('a', { href: '/orders/supplied/#regular', style: 'margin-left:auto;font-size:.82rem;font-weight:600;color:#b91c1c', text: 'Regular moving items →' })]),
      el('div', { class: 'st-tw' }, [el('table', { class: 'st-table', id: 'st-keylow-table' }, [
        el('thead', {}, [el('tr', {}, ['Item', 'Key customer', 'Stock now', 'They take', 'Lasts about', ''].map(function (h, i) { return el('th', { class: i < 2 ? 'l' : '', text: h }); }))]),
        el('tbody', {}, rows)])])]);
  }
  /* brand-wise, item-code-wise descriptions */
  function loadCatalogue() {
    var q = '?search=' + encodeURIComponent(catQ) + (catBrand ? '&brand=' + encodeURIComponent(catBrand) : '') + (catMissing ? '&missing=1' : '');
    return api('GET', '/products/stock/catalogue' + q).then(function (j) { cat = j.data; if (view === 'desc') { var b = document.getElementById('st-desc-body'); if (b) b.replaceWith(descBody()); else render(); } }).catch(function (e) { toast(e.message, 'err'); });
  }
  function descView() {
    var search = el('input', { type: 'search', id: 'st-desc-search', placeholder: 'Search code, name, description…', value: catQ });
    var t; search.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { catQ = search.value.trim(); loadCatalogue(); }, 300); });
    var brand = el('select', { id: 'st-desc-brand' }, [el('option', { value: '', text: 'All brands' })].concat(((meta && meta.brands) || []).map(function (b) { return el('option', { value: b, text: b }); })).concat([el('option', { value: '__none', text: 'No brand' })]));
    brand.value = catBrand; brand.onchange = function () { catBrand = brand.value; loadCatalogue(); };
    var miss = el('input', { type: 'checkbox', id: 'st-desc-missing' }); miss.checked = catMissing; miss.onchange = function () { catMissing = miss.checked; loadCatalogue(); };
    var tplBtn = el('button', { class: 'st-btn sm', id: 'st-desc-template', title: 'The items shown (brand / missing filter) with their descriptions, to fill in Excel', text: '⬇ Description template', onclick: function () {
      download('/products/stock/descriptions/template?' + (catBrand ? 'brand=' + encodeURIComponent(catBrand) + '&' : '') + (catMissing ? 'missing=1' : ''), 'stock-descriptions.xlsx').catch(function (e) { toast(e.message, 'err'); }); } });
    var upBtn = canEdit ? el('button', { class: 'st-btn pri sm', id: 'st-desc-upload', text: '⬆ Upload descriptions', onclick: descUploadDialog }) : null;
    return el('div', {}, [el('div', { class: 'st-filters' }, [search, brand, el('label', { class: 'hint', style: 'margin:0;display:flex;gap:.35rem;align-items:center' }, [miss, 'Only items without a description']),
      el('span', { style: 'margin-left:auto;display:flex;gap:.4rem' }, [tplBtn, upBtn])]), descBody()]);
  }
  function descBody() {
    if (!cat) return el('div', { class: 'st-card', id: 'st-desc-body' }, [el('div', { class: 'st-empty', text: 'Loading…' })]);
    var box = el('div', { id: 'st-desc-body' });
    if (cat.missingDescriptions) box.appendChild(el('p', { class: 'hint', id: 'st-desc-missing-n', text: '⚠ ' + cat.missingDescriptions + ' item' + (cat.missingDescriptions === 1 ? '' : 's') + ' here without a description — click ✎ to write one.' }));
    if (!cat.brands.length) box.appendChild(el('div', { class: 'st-card' }, [el('div', { class: 'st-empty', text: 'No items match.' })]));
    cat.brands.forEach(function (b) {
      box.appendChild(el('div', { class: 'st-card st-descgrp', 'data-desc-brand': b.brand || '__none' }, [
        el('div', { class: 'st-descgrp-h' }, [el('span', { class: 'st-brand' + (b.brand ? '' : ' none'), text: b.brand || 'No brand' }), el('span', { class: 'hint', style: 'margin:0', text: b.items.length + ' item' + (b.items.length === 1 ? '' : 's') })]),
        el('div', { class: 'st-tw' }, [el('table', { class: 'st-table' }, [
          el('thead', {}, [el('tr', {}, ['Item code', 'Item name', 'Description', 'Qty', 'Net price', 'Added', ''].map(function (h, i) { return el('th', { class: i < 3 || i === 5 ? 'l' : '', text: h }); }))]),
          el('tbody', {}, b.items.map(function (x) {
            return el('tr', { 'data-desc-row': x.itemCode }, [el('td', { class: 'l', style: 'font-weight:600;white-space:nowrap', text: x.itemCode }), el('td', { class: 'l', text: x.itemName }),
              el('td', { class: 'l' + (x.description ? '' : ' zero'), style: 'min-width:16rem', text: x.description || '— no description —' }),
              el('td', { text: qty(x.qty) + (x.unit ? ' ' + x.unit : '') }), el('td', { text: x.netPrice ? money(x.netPrice) : '—' }),
              el('td', { class: 'l sub', style: 'white-space:nowrap', text: x.confirmedBy ? x.confirmedBy + ' · ' + String(x.confirmedAt || '').slice(0, 10) : '' }),
              el('td', {}, [canEdit ? el('button', { class: 'st-btn sm ico', 'data-desc-edit': x.itemCode, title: 'Edit ' + x.itemCode, text: '✎', onclick: function () {
                api('GET', '/products/stock?limit=5&search=' + encodeURIComponent(x.itemCode)).then(function (j) { var l = Array.isArray(j.data) ? j.data : j.data.items; itemDialog(l.filter(function (y) { return y.id === x.id; })[0] || l[0]); });
              } }) : null])]);
          }))])])]));
    });
    return box;
  }

  function itemsQuery() {
    return '?limit=500' + (f.search ? '&search=' + encodeURIComponent(f.search) : '') + (f.brand ? '&brand=' + encodeURIComponent(f.brand) : '') +
      (f.loc ? '&loc=' + encodeURIComponent(f.loc) : '') + (f.status ? '&status=' + f.status : '') + (f.inStock ? '&inStockOnly=true' : '');
  }
  function loadItems() {
    return api('GET', '/products/stock' + itemsQuery()).then(function (j) {
      var d = j.data; items = Array.isArray(d) ? d : (d && (d.items || d.data)) || [];
      var list = document.getElementById('st-list');
      if (list) clear(list).appendChild(table()); else render();
    }).catch(function (e) { toast(e.message, 'err'); });
  }
  function loadAll() {
    return Promise.all([api('GET', '/products/stock/meta'), api('GET', '/products/stock/stats'), api('GET', '/products/stock/alerts').catch(function () { return { data: null }; }),
      api('GET', '/products/stock' + itemsQuery()), api('GET', '/products/stock/check').catch(function () { return { data: null }; }),
      api('GET', '/products/stock/pending?status=' + pendTab).catch(function () { return { data: null }; }), api('GET', '/products/stock/duplicates').catch(function () { return { data: null }; }),
      api('GET', '/supplied/regular?keyOnly=1').catch(function () { return { data: null }; })]).then(function (r) {
      keyReg = r[7].data; keyLowByCode = {};
      ((keyReg && keyReg.items) || []).forEach(function (x) { if (x.low && x.itemCode) { var k = String(x.itemCode).toUpperCase().replace(/[^A-Z0-9]/g, ''); (keyLowByCode[k] = keyLowByCode[k] || []).push(x); } });
      meta = r[0].data; stats = r[1].data; alerts = r[2].data; check = r[4].data; pend = r[5].data; dups = (r[6].data && r[6].data.groups) || [];
      var d = r[3].data; items = Array.isArray(d) ? d : (d && (d.items || d.data)) || [];
      items.forEach(function (it) { if (picked[it.id]) picked[it.id] = it; });   // fresh figures for ticked items
      brands = null; brandItems = {};
      if (view === 'brands') { loadBrands(); return; }
      if (view === 'desc') { loadCatalogue(); return; }
      var keep = document.activeElement && document.activeElement.id === 'st-search';
      render();
      if (keep) { var s = document.getElementById('st-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }).catch(function (e) { clear(ROOT).appendChild(el('div', { class: 'st-empty', text: e.message })); });
  }

  function mountPage(content) {
    injectCss();
    ROOT = content;
    var qs = new URLSearchParams(location.search);
    if (/^(low|out)$/.test(qs.get('status') || '')) f.status = qs.get('status');
    ROOT.appendChild(el('div', { class: 'st-empty', text: 'Loading stock…' }));
    loadAll();
  }
  window.StockPage = { mountPage: mountPage };
})();
