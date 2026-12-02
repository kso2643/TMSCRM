/* ══════════════════════════════════════════════════════════════════════
   org-chart-app.js — Organization chart for TMS and APJ (v11.59). Page /org-chart/.

   Tabs: TMS · APJ · Both companies. Each chart starts at the top person and shows
   everyone under the person they report to, as cards (photo initials, name,
   designation, department, phone). The company's logo heads the chart.
   Super Admin / Admin: tap a card → company (TMS / APJ / Both), reports to,
   designation → Save. People not placed yet are arranged by role (CEO → Admin /
   Manager / Accounts → engineers) and marked "by role".
   🖨 Print / PDF prints just the chart.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function api(method, path, body) {
    var o = { method: method, headers: { Authorization: 'Bearer ' + token() } };
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(API + '/api' + path, o).then(function (r) {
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
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(''); }
  function toast(m, err) {
    Array.prototype.forEach.call(document.querySelectorAll('.oc-toast'), function (x) { x.remove(); });
    var t = el('div', { class: 'oc-toast' + (err ? ' err' : ''), role: 'status', text: m }); document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3500);
  }
  var LOGO = { TMS: '/brand/tms-logo.png', APJ: '/brand/apj-logo.png' };
  var NAME = { TMS: 'Tulips Machining Solutions', APJ: 'APJ Technologies', ALL: 'APJ Technologies · Tulips Machining Solutions' };
  var ROLE_C = { SUPER_ADMIN: '#173f60', ADMIN: '#2070c0', MANAGER: '#0f766e', ACCOUNTS: '#7c3aed', SALES_ENGINEER: '#f08a24', SALES: '#d97706' };

  function css() {
    if (document.getElementById('oc-css')) return;
    var s = el('style', { id: 'oc-css' });
    s.textContent = [
      '.oc-wrap{display:flex;flex-direction:column;gap:14px}',
      '.oc-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.oc-tabs{display:inline-flex;background:#fff;border:1px solid #e3e9f1;border-radius:12px;padding:3px}.dark .oc-tabs{background:#111d2e;border-color:#1f2f45}',
      '.oc-tabs button{border:0;background:none;padding:7px 16px;border-radius:9px;font-weight:700;cursor:pointer;color:#51627a}',
      '.oc-tabs button.on{background:#173f60;color:#fff}',
      '.oc-btn{border:1px solid #d6dfea;background:#fff;color:#173f60;border-radius:10px;padding:7px 12px;font-weight:600;cursor:pointer}.dark .oc-btn{background:#13233a;color:#e6edf6;border-color:#1f2f45}',
      '.oc-btn.pri{background:#2070c0;border-color:#2070c0;color:#fff}',
      '.oc-sheet{background:#fff;border:1px solid #e3e9f1;border-radius:16px;padding:18px 14px 26px;overflow:auto;box-shadow:0 1px 2px rgba(15,31,51,.05),0 6px 18px rgba(15,31,51,.05)}.dark .oc-sheet{background:#111d2e;border-color:#1f2f45}',
      '.oc-head{display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid #eef2f7}.dark .oc-head{border-color:#1f2f45}',
      '.oc-head img{height:46px;width:auto}.oc-head h2{margin:0;font-size:1.25rem;font-weight:800;color:#173f60}.dark .oc-head h2{color:#e6edf6}.oc-head small{display:block;font-weight:600;color:#5b6b80;font-size:.78rem}',
      '.oc-zoom{transform-origin:top center;transition:transform .15s;width:max-content;margin:0 auto}',
      /* tree */
      '.oc-tree ul{display:flex;justify-content:center;padding-top:22px;position:relative;margin:0;padding-left:0}',
      '.oc-tree li{list-style:none;position:relative;padding:22px 8px 0;display:flex;flex-direction:column;align-items:center}',
      '.oc-tree li::before,.oc-tree li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:22px;border-top:2px solid #c3d0df}',
      '.oc-tree li::after{right:auto;left:50%;border-left:2px solid #c3d0df}',
      '.oc-tree li:only-child::before,.oc-tree li:only-child::after{display:none}.oc-tree li:only-child{padding-top:0}',
      '.oc-tree li:first-child::before,.oc-tree li:last-child::after{border:0 none}',
      '.oc-tree li:last-child::before{border-right:2px solid #c3d0df;border-radius:0 8px 0 0}.oc-tree li:first-child::after{border-radius:8px 0 0 0}',
      '.oc-tree ul ul::before{content:"";position:absolute;top:0;left:50%;border-left:2px solid #c3d0df;height:22px}',
      '.oc-tree > ul{padding-top:0}.oc-tree > ul > li{padding-top:0}.oc-tree > ul > li::before,.oc-tree > ul > li::after{display:none}',
      '.dark .oc-tree li::before,.dark .oc-tree li::after,.dark .oc-tree ul ul::before{border-color:#2b3f5a}',
      /* card */
      '.oc-card{width:178px;background:#fff;border:1px solid #e3e9f1;border-radius:14px;padding:12px 10px 10px;text-align:center;position:relative;box-shadow:0 1px 2px rgba(15,31,51,.06),0 4px 12px rgba(15,31,51,.05);cursor:default}',
      '.dark .oc-card{background:#13233a;border-color:#1f2f45}',
      '.oc-card.edit{cursor:pointer}.oc-card.edit:hover{border-color:#2070c0;box-shadow:0 0 0 3px rgba(32,112,192,.15)}',
      '.oc-card::before{content:"";position:absolute;left:0;right:0;top:0;height:4px;border-radius:14px 14px 0 0;background:var(--c,#2070c0)}',
      '.oc-av{width:44px;height:44px;border-radius:50%;margin:2px auto 6px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:.95rem;background:var(--c,#2070c0);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.15)}',
      '.oc-nm{font-weight:800;font-size:.9rem;color:#0f1f33;line-height:1.2}.dark .oc-nm{color:#e6edf6}',
      '.oc-ds{font-size:.76rem;color:#2070c0;font-weight:600;margin-top:2px}.oc-dp{font-size:.72rem;color:#5b6b80;margin-top:2px}',
      '.oc-tags{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;margin-top:6px}',
      '.oc-tag{font-size:.66rem;font-weight:700;border-radius:999px;padding:1px 7px;background:#eef3f9;color:#173f60}.oc-tag.tms{background:#e8f1fb;color:#185a9c}.oc-tag.apj{background:#fff3e6;color:#b45f06}.oc-tag.auto{background:#f1f5f9;color:#64748b}',
      '.oc-ph{font-size:.72rem;margin-top:5px}.oc-ph a{color:#173f60;text-decoration:none}.dark .oc-ph a{color:#93c5fd}',
      '.oc-team{display:grid;grid-template-columns:repeat(5,178px);gap:14px;padding:14px;border:2px dashed #c3d0df;border-radius:16px;background:rgba(32,112,192,.03)}.dark .oc-team{border-color:#2b3f5a}',
      '@media (max-width:1100px){.oc-team{grid-template-columns:repeat(3,178px)}}@media (max-width:700px){.oc-team{grid-template-columns:repeat(2,160px)}.oc-team .oc-card{width:160px}}',
      '.oc-count{position:absolute;bottom:-11px;left:50%;transform:translateX(-50%);background:#173f60;color:#fff;font-size:.66rem;font-weight:800;border-radius:999px;padding:1px 7px;border:2px solid #fff}',
      /* edit panel */
      '.oc-modal{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.oc-dlg{background:#fff;border-radius:16px;padding:18px;width:100%;max-width:420px;box-shadow:0 20px 50px rgba(0,0,0,.3)}.dark .oc-dlg{background:#111d2e;color:#e6edf6}',
      '.oc-dlg h3{margin:0 0 4px;font-size:1.05rem}.oc-dlg label{display:flex;flex-direction:column;gap:4px;font-size:.78rem;font-weight:600;color:#51627a;margin-top:10px}',
      '.oc-dlg select,.oc-dlg input{padding:8px 10px;border:1px solid #d6dfea;border-radius:10px;font-size:.9rem;background:#fff;color:#0f1f33}',
      '.oc-dlg .oc-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}',
      '.oc-toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 16px;border-radius:10px;z-index:4000;font-size:.88rem}.oc-toast.err{background:#b91c1c}',
      '.oc-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:.74rem;color:#5b6b80;justify-content:center;margin-top:16px}.oc-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:-1px}',
      '@media print{body *{visibility:hidden!important}#oc-print,#oc-print *{visibility:visible!important}#oc-print{position:absolute;left:0;top:0;width:100%;border:0;box-shadow:none;overflow:visible}.oc-zoom{transform:none!important}.oc-card{box-shadow:none;break-inside:avoid}.oc-card.edit:hover{box-shadow:none}@page{size:landscape;margin:10mm}}'
    ].join('');
    document.head.appendChild(s);
  }

  function mount(host) {
    css();
    var st = { tab: (location.hash.match(/^#(TMS|APJ|ALL)$/) || [])[1] || 'TMS', people: [], canEdit: false, zoom: 1 };
    var root = el('div', { class: 'oc-wrap', id: 'oc-root' });
    host.appendChild(root);
    function load() { return api('GET', '/org-chart').then(function (j) { st.people = j.data.people || []; st.canEdit = !!j.data.canEdit; draw(); }).catch(function (e) { clear(root).appendChild(el('div', { class: 'oc-sheet', text: e.message })); }); }

    function inChart(p) { return st.tab === 'ALL' || p.company === st.tab || p.company === 'BOTH'; }
    function draw() {
      clear(root);
      root.appendChild(el('div', {}, [el('h1', { class: 'page-title', text: 'Organization chart' }),
        el('p', { class: 'page-subtitle', text: 'Who reports to whom in TMS and APJ.' + (st.canEdit ? ' Tap a person to set their company, who they report to and their designation.' : '') })]));
      var tabs = el('div', { class: 'oc-tabs', role: 'tablist' }, [['TMS', 'TMS'], ['APJ', 'APJ'], ['ALL', 'Both companies']].map(function (t) {
        return el('button', { type: 'button', class: st.tab === t[0] ? 'on' : '', 'data-oc-tab': t[0], text: t[1], onclick: function () { st.tab = t[0]; try { history.replaceState(null, '', '#' + t[0]); } catch (e) {} draw(); } });
      }));
      root.appendChild(el('div', { class: 'oc-bar' }, [tabs, el('span', { style: 'flex:1' }),
        el('button', { class: 'oc-btn', type: 'button', title: 'Smaller', text: '−', onclick: function () { st.zoom = Math.max(.4, st.zoom - .1); zoomBox.style.transform = 'scale(' + st.zoom + ')'; } }),
        el('button', { class: 'oc-btn', type: 'button', title: 'Bigger', text: '+', onclick: function () { st.zoom = Math.min(1.4, st.zoom + .1); zoomBox.style.transform = 'scale(' + st.zoom + ')'; } }),
        el('button', { class: 'oc-btn pri', type: 'button', id: 'oc-print-btn', text: '🖨 Print / PDF', onclick: function () { window.print(); } })]));

      var list = st.people.filter(inChart), byId = {};
      list.forEach(function (p) { byId[p.id] = p; p._kids = []; });
      var roots = [];
      list.forEach(function (p) { if (p.reportsToId && byId[p.reportsToId]) byId[p.reportsToId]._kids.push(p); else roots.push(p); });
      function count(p) { return p._kids.reduce(function (n, k) { return n + 1 + count(k); }, 0); }
      function node(p) {
        var c = ROLE_C[p.role] || '#2070c0', n = count(p);
        var card = el('div', { class: 'oc-card' + (st.canEdit ? ' edit' : ''), 'data-oc-person': p.id, style: '--c:' + c, tabindex: st.canEdit ? '0' : null, title: st.canEdit ? 'Change ' + p.name : null }, [
          el('div', { class: 'oc-av', text: initials(p.name) }),
          el('div', { class: 'oc-nm', text: p.name }),
          el('div', { class: 'oc-ds', text: p.designation || '' }),
          p.department ? el('div', { class: 'oc-dp', text: p.department }) : null,
          el('div', { class: 'oc-tags' }, [
            p.company === 'BOTH' ? el('span', { class: 'oc-tag', text: 'TMS · APJ' }) : el('span', { class: 'oc-tag ' + p.company.toLowerCase(), text: p.company }),
            p.employeeCode ? el('span', { class: 'oc-tag', text: p.employeeCode }) : null,
            p.auto && st.canEdit ? el('span', { class: 'oc-tag auto', title: 'Placed by role — set "Reports to" to fix it', text: 'by role' }) : null]),
          p.phone ? el('div', { class: 'oc-ph' }, [el('a', { href: 'tel:' + String(p.phone).replace(/[^\d+]/g, ''), text: '📞 ' + p.phone })]) : null,
          n ? el('span', { class: 'oc-count', title: n + ' under ' + p.name, text: String(n) }) : null]);
        if (st.canEdit) { card.addEventListener('click', function (e) { if (e.target.closest('a')) return; edit(p); }); card.addEventListener('keydown', function (e) { if (e.key === 'Enter') edit(p); }); }
        p._kids.sort(function (a, b) { return (lv(a) - lv(b)) || a.name.localeCompare(b.name); });
        // a big team with nobody under them → a neat grid under the manager instead of one very long row
        var leafTeam = p._kids.length > 5 && p._kids.every(function (k) { return !k._kids.length; });
        return el('li', {}, [card, !p._kids.length ? null : leafTeam
          ? el('ul', { class: 'oc-grid', 'data-oc-team': p.id }, [el('li', {}, [el('div', { class: 'oc-team' }, p._kids.map(function (k) { return node(k).firstChild; }))])])
          : el('ul', {}, p._kids.map(node))]);
      }
      function lv(p) { return { SUPER_ADMIN: 0, ADMIN: 1, MANAGER: 2, ACCOUNTS: 2, SALES_ENGINEER: 3, SALES: 3 }[p.role] || 4; }
      roots.sort(function (a, b) { return (lv(a) - lv(b)) || a.name.localeCompare(b.name); });
      var head = st.tab === 'ALL'
        ? el('div', { class: 'oc-head' }, [el('img', { src: LOGO.APJ, alt: 'APJ' }), el('img', { src: LOGO.TMS, alt: 'TMS', style: 'height:36px' }), el('div', {}, [el('h2', { text: 'Organization chart' }), el('small', { text: NAME.ALL })])])
        : el('div', { class: 'oc-head' }, [el('img', { src: LOGO[st.tab], alt: st.tab, style: st.tab === 'TMS' ? 'height:38px' : '' }), el('div', {}, [el('h2', { text: NAME[st.tab] }), el('small', { text: 'Organization chart · ' + list.length + ' people · ' + new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) })])]);
      var zoomBox = el('div', { class: 'oc-zoom oc-tree', id: 'oc-tree', style: 'transform:scale(' + st.zoom + ')' }, [list.length ? el('ul', {}, roots.map(node)) : el('p', { class: 'page-subtitle', text: 'Nobody in ' + NAME[st.tab] + ' yet.' })]);
      var legend = el('div', { class: 'oc-legend' }, [['SUPER_ADMIN', 'CEO / MD'], ['ADMIN', 'Admin'], ['MANAGER', 'Manager'], ['ACCOUNTS', 'Accounts'], ['SALES_ENGINEER', 'Sales / service engineers']].map(function (r) { return el('span', {}, [el('i', { style: 'background:' + ROLE_C[r[0]] }), r[1]]); }));
      var sheet = el('div', { class: 'oc-sheet', id: 'oc-print' }, [head, zoomBox, legend]);
      root.appendChild(sheet);
      setTimeout(function () { sheet.scrollLeft = Math.max(0, (sheet.scrollWidth - sheet.clientWidth) / 2); }, 0);   // start with the top person in view
    }

    function edit(p) {
      var others = st.people.filter(function (x) { return x.id !== p.id; });
      var co = el('select', { id: 'oc-e-company' }, [['TMS', 'TMS — Tulips Machining Solutions'], ['APJ', 'APJ — APJ Technologies'], ['BOTH', 'Both companies']].map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
      co.value = p.company;
      var boss = el('select', { id: 'oc-e-boss' }, [el('option', { value: '', text: '— Nobody (top of the chart) —' })].concat(others.map(function (x) { return el('option', { value: x.id, text: x.name + (x.designation ? ' — ' + x.designation : '') }); })));
      boss.value = p.reportsToId || '';
      var des = el('input', { id: 'oc-e-desig', value: p.ownDesignation || '', placeholder: p.roleLabel });
      var m = el('div', { class: 'oc-modal', id: 'oc-modal' });
      var save = el('button', { class: 'oc-btn pri', type: 'button', id: 'oc-e-save', text: 'Save' });
      save.onclick = function () {
        save.disabled = true;
        api('PUT', '/org-chart/' + encodeURIComponent(p.id), { company: co.value, reportsToId: boss.value, designation: des.value })
          .then(function (j) { st.people = j.data.people; m.remove(); toast(j.message); draw(); })
          .catch(function (e) { save.disabled = false; toast(e.message, true); });
      };
      m.appendChild(el('div', { class: 'oc-dlg', role: 'dialog', 'aria-modal': 'true' }, [
        el('h3', { text: p.name }), el('div', { class: 'page-subtitle', style: 'font-size:.8rem', text: p.roleLabel + (p.auto ? ' · placed by role until "Reports to" is set' : '') }),
        el('label', {}, ['Company', co]), el('label', {}, ['Reports to', boss]), el('label', {}, ['Designation (shown on the chart)', des]),
        el('div', { class: 'oc-acts' }, [el('button', { class: 'oc-btn', type: 'button', text: 'Cancel', onclick: function () { m.remove(); } }), save])]));
      m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
      document.body.appendChild(m);
      boss.focus();
    }
    load();
  }
  window.OrgChart = { mount: mount };
})();
