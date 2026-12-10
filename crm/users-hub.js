/* users-hub.js — one "Users" page (v11.68): 📊 Dashboard · 👥 Users (logins, roles, passwords,
   deactivate DAU- / delete DEL-) · 🗂 HR details (employee records, documents). "+ Add user" always
   opens the full HR form (every detail + documents) — a login is created only when it is complete.
   The old HR page (/hr/) opens the HR details tab here. */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function api(path) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.success === false) throw new Error((j && j.message) || 'Request failed'); return j; });
    });
  }
  function el(tag, attrs, kids) {
    var n = /^(svg|rect|text|line|g)$/.test(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) { var v = attrs[k]; if (v == null || v === false) return; if (k === 'class') n.setAttribute('class', v); else if (k === 'text') n.textContent = v; else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function dmy(s) { var d = new Date(String(s || '').slice(0, 10) + 'T00:00:00'); return isNaN(d) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); }
  var ROLE = { SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', MANAGER: 'Manager', ACCOUNTS: 'Accounts', SALES_ENGINEER: 'Sales engineer', SALES: 'Sales' };
  var TYPE = { FULL_TIME: 'Full-time', PART_TIME: 'Part-time', CONTRACT: 'Contract', INTERN: 'Intern' };

  function css() {
    var st = document.createElement('style');
    st.textContent = [
      '.uh-head{margin-bottom:.6rem}.uh-head p{margin:.2rem 0 0;color:#64748b;font-size:.85rem}',
      '.uh-tabs{display:flex;gap:.2rem;border-bottom:1px solid #e2e8f0;margin-bottom:1rem;overflow-x:auto}.dark .uh-tabs{border-color:#334155}',
      '.uh-tabs button{border:0;background:none;padding:.6rem 1rem;font-weight:600;font-size:.9rem;color:#64748b;border-bottom:3px solid transparent;cursor:pointer;white-space:nowrap}',
      '.uh-tabs button.on{color:#173f60;border-bottom-color:#f08a24}.dark .uh-tabs button.on{color:#93c5fd}',
      '#uh-users .us-head{display:none}',   /* the tab row already has the title and “+ Add user” */
      '.uh-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin-bottom:1rem}',
      '.uh-kpi{background:#fff;border:1px solid #e2e8f0;border-left:4px solid var(--c);border-radius:.9rem;padding:.75rem .95rem;cursor:default}.dark .uh-kpi{background:#1e293b;border-color:#334155;border-left-color:var(--c)}',
      '.uh-kpi span{display:block;font-size:.7rem;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.03em}.uh-kpi b{display:block;font-size:1.5rem;margin-top:.1rem}.uh-kpi small{color:#64748b;font-size:.74rem}',
      'button.uh-kpi{text-align:left;cursor:pointer;font:inherit;color:inherit}button.uh-kpi:hover{border-color:#94a3b8}',
      '.uh-grid{display:grid;grid-template-columns:1fr;gap:1rem}@media(min-width:1000px){.uh-grid{grid-template-columns:1fr 1fr}.uh-wide{grid-column:1/-1}}',
      '.uh-card{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;padding:.9rem 1rem;min-width:0}.dark .uh-card{background:#1e293b;border-color:#334155}',
      '.uh-card h2{font-size:.98rem;font-weight:700;margin:0 0 .6rem}',
      '.uh-row{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,2fr) 2.2rem;gap:.6rem;align-items:center;font-size:.83rem;margin:.3rem 0}',
      '.uh-track{height:11px;background:#f1f5f9;border-radius:999px;overflow:hidden}.dark .uh-track{background:#0f172a}.uh-track i{display:block;height:100%;border-radius:999px;background:var(--c)}',
      '.uh-row b{text-align:right;font-variant-numeric:tabular-nums}.uh-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.uh-list{display:flex;flex-direction:column;gap:.35rem;font-size:.83rem}.uh-list div{display:flex;justify-content:space-between;gap:.6rem;border-bottom:1px dashed #e2e8f0;padding:.25rem 0}.dark .uh-list div{border-color:#334155}',
      '.uh-b{display:inline-block;padding:.03rem .45rem;border-radius:999px;font-size:.7rem;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 13%,transparent);white-space:nowrap}',
      '.uh-svg{width:100%;height:200px}.uh-svg text{font:11px Inter,system-ui,sans-serif;fill:#64748b}.uh-empty{color:#64748b;font-size:.85rem;padding:.6rem 0}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var panes = {}, cur = null, made = {};
  function show(tab) {
    if (!panes[tab]) tab = 'dashboard';
    cur = tab;
    Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== tab; });
    document.querySelectorAll('.uh-tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-uh-tab') === tab); });
    try { history.replaceState(null, '', '#' + tab); } catch (e) {}
    if (!made[tab]) {
      made[tab] = true;
      if (tab === 'users' && window.UsersPage) window.UsersPage.mountPage(panes.users);
      if (tab === 'hr' && window.HR) window.HR.mount(panes.hr);
      if (tab === 'dashboard') dashboard(panes.dashboard);
    } else if (tab === 'dashboard') dashboard(panes.dashboard);
  }
  function newUser() {
    show('hr');
    var tries = 0;
    (function go() { var b = panes.hr.querySelector('[data-new-emp]'); if (b) b.click(); else if (++tries < 40) setTimeout(go, 150); })();
  }

  function bars(obj, color, labels) {
    var keys = Object.keys(obj || {}), max = Math.max.apply(null, keys.map(function (k) { return obj[k]; }).concat([1]));
    if (!keys.length) return el('div', { class: 'uh-empty', text: 'Nothing yet.' });
    return el('div', {}, keys.map(function (k) {
      return el('div', { class: 'uh-row' }, [el('span', { title: k, text: (labels && labels[k]) || k }), el('div', { class: 'uh-track' }, [el('i', { style: 'width:' + Math.max(3, obj[k] / max * 100) + '%;--c:' + color })]), el('b', { text: String(obj[k]) })]);
    }));
  }
  function monthsChart(ms) {
    var W = 720, H = 200, L = 30, B = 24, T = 14, n = ms.length, bw = (W - L) / n;
    var max = Math.max.apply(null, ms.map(function (m) { return Math.max(m.joined, m.left); }).concat([1]));
    var svg = el('svg', { class: 'uh-svg', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'People joined and left per month' });
    for (var g = 0; g <= max; g += Math.max(1, Math.ceil(max / 4))) { var y = H - B - (H - B - T) * g / max; svg.appendChild(el('line', { x1: L, x2: W, y1: y, y2: y, stroke: '#e2e8f0' })); svg.appendChild(el('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', text: String(g) })); }
    ms.forEach(function (m, i) {
      var x = L + i * bw, h1 = (H - B - T) * m.joined / max, h2 = (H - B - T) * m.left / max, w = bw * 0.32;
      var r1 = el('rect', { x: x + bw * 0.15, y: H - B - h1, width: w, height: h1, rx: 2, fill: '#2070c0' }); r1.appendChild(el('title', { text: m.month + ': ' + m.joined + ' joined' })); svg.appendChild(r1);
      var r2 = el('rect', { x: x + bw * 0.15 + w + 2, y: H - B - h2, width: w, height: h2, rx: 2, fill: '#f08a24' }); r2.appendChild(el('title', { text: m.month + ': ' + m.left + ' left' })); svg.appendChild(r2);
      svg.appendChild(el('text', { x: x + bw / 2, y: H - 7, 'text-anchor': 'middle', text: new Date(m.month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'short' }) }));
    });
    return svg;
  }
  function dashboard(box) {
    clear(box).appendChild(el('div', { class: 'uh-empty', text: 'Loading…' }));
    api('/users/dashboard').then(function (j) {
      var d = j.data, T = d.totals; clear(box);
      function kpi(l, v, s, c, go) { return el(go ? 'button' : 'div', { type: go ? 'button' : null, class: 'uh-kpi', style: '--c:' + c, 'data-uh-kpi': l, onclick: go || null }, [el('span', { text: l }), el('b', { text: String(v) }), s ? el('small', { text: s }) : null]); }
      function toUsers(status) { return function () { show('users'); setTimeout(function () { var s = document.getElementById('us-status'); if (s) { s.value = status; s.dispatchEvent(new Event('change')); } }, 300); }; }
      box.appendChild(el('div', { class: 'uh-kpis', id: 'uh-kpis' }, [
        kpi('Active users', T.active, T.locked ? T.locked + ' locked' : 'can log in', '#16a34a', toUsers('active')),
        kpi('Deactivated', T.deactivated, 'DAU- codes · e-mail freed', '#64748b', toUsers('inactive')),
        kpi('Deleted', T.deleted, 'DEL- codes · records kept', '#b91c1c', toUsers('removed')),
        kpi('Joined this year', T.joinedThisYear, '', '#2070c0'),
        kpi('Documents missing', T.missingDocs, 'active people without all 7', T.missingDocs ? '#f08a24' : '#16a34a', function () { show('hr'); }),
        kpi('Never logged in', T.neverLoggedIn, '', '#7c3aed')
      ]));
      var grid = el('div', { class: 'uh-grid' });
      grid.appendChild(el('div', { class: 'uh-card uh-wide' }, [el('h2', {}, ['Joined and left — last 12 months ', el('span', { class: 'uh-b', style: '--c:#2070c0', text: '■ joined' }), ' ', el('span', { class: 'uh-b', style: '--c:#f08a24', text: '■ left' })]), monthsChart(d.months)]));
      grid.appendChild(el('div', { class: 'uh-card' }, [el('h2', { text: 'By role' }), bars(d.byRole, '#173f60', ROLE)]));
      grid.appendChild(el('div', { class: 'uh-card' }, [el('h2', { text: 'By department' }), bars(d.byDepartment, '#2070c0')]));
      grid.appendChild(el('div', { class: 'uh-card' }, [el('h2', { text: 'By company' }), bars(d.byCompany, '#0f766e')]));
      grid.appendChild(el('div', { class: 'uh-card' }, [el('h2', { text: 'By employment type' }), bars(d.byType, '#7c3aed', TYPE)]));
      grid.appendChild(el('div', { class: 'uh-card' }, [el('h2', { text: '🎂 Birthdays & work anniversaries — next 30 days' }),
        d.soon.length ? el('div', { class: 'uh-list' }, d.soon.map(function (x) { return el('div', {}, [el('span', {}, [el('b', { text: x.name }), ' · ' + x.what + (x.years ? ' (' + x.years + ' yr)' : '')]), el('span', { text: x.days === 0 ? 'Today' : dmy(x.date) })]); })) : el('div', { class: 'uh-empty', text: 'None in the next 30 days.' })]));
      grid.appendChild(el('div', { class: 'uh-card', id: 'uh-exits' }, [el('h2', { text: 'Deactivated & deleted' }),
        d.exits.length ? el('div', { class: 'uh-list' }, d.exits.map(function (x) {
          return el('div', { 'data-uh-exit': x.code }, [el('span', {}, [el('span', { class: 'uh-b', style: '--c:' + (x.kind === 'DEL' ? '#b91c1c' : '#64748b'), text: x.code }), ' ', el('b', { text: x.name }), el('small', { style: 'display:block;color:#64748b', text: 'was ' + x.was })]), el('span', { text: dmy(x.at) })]);
        })) : el('div', { class: 'uh-empty', text: 'Nobody deactivated or deleted.' })]));
      box.appendChild(grid);
    }).catch(function (e) { clear(box).appendChild(el('div', { class: 'uh-empty', text: e.message })); });
  }

  function mount(content) {
    css();
    content.appendChild(el('div', { class: 'uh-head' }, [el('h1', { class: 'page-title', text: 'Users' }),
      el('p', { text: 'Everyone who uses the CRM: logins and roles, HR details and documents. A new user is added with every HR detail and document filled in.' })]));
    var tabs = el('div', { class: 'uh-tabs', role: 'tablist' });
    [['dashboard', '📊 Dashboard'], ['users', '👥 Users'], ['hr', '🗂 HR details']].forEach(function (t) {
      tabs.appendChild(el('button', { type: 'button', 'data-uh-tab': t[0], text: t[1], onclick: function () { show(t[0]); } }));
    });
    tabs.appendChild(el('button', { type: 'button', 'data-uh-tab': 'new', id: 'uh-add', style: 'margin-left:auto;color:#fff;background:#173f60;border-radius:.55rem .55rem 0 0', text: '+ Add user', onclick: newUser }));
    content.appendChild(tabs);
    ['dashboard', 'users', 'hr'].forEach(function (k) { panes[k] = el('div', { id: 'uh-' + k, hidden: true }); content.appendChild(panes[k]); });
    var h = location.hash.replace('#', '');
    if (h === 'new') newUser(); else show(h || 'dashboard');
  }
  window.UsersHub = { mount: mount, show: show, newUser: newUser };
})();
