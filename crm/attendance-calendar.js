/* v11.71: monthly attendance as a calendar.
   AttCal.team(box, { month, year, onDay(iso) }) — everyone × every day of the month (admins)
   AttCal.mine(box)                               — one person's month, Monday to Sunday */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  // code → [short, label, background, ink]
  var C = {
    P: ['P', 'Present', '#dcfce7', '#166534'], PM: ['P✍', 'Present (marked by admin)', '#d1fae5', '#065f46'],
    H: ['½', 'Half day', '#fef3c7', '#92400e'], A: ['A', 'Absent', '#fee2e2', '#b91c1c'],
    L: ['L', 'Leave', '#dbeafe', '#1e40af'], LP: ['L?', 'Leave asked (waiting)', '#eff6ff', '#3b82f6'],
    NM: ['–', 'Not marked', '#fff7ed', '#c2410c'], S: ['S', 'Sunday', '#e2e8f0', '#64748b'], F: ['', 'Coming day', 'transparent', '#94a3b8'], '': ['', 'Before joining', 'transparent', '#cbd5e1']
  };
  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function get(path) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.success === false) throw new Error(j.message || 'Could not load'); return j; }); });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k]; if (v == null) return;
      if (k === 'text') n.textContent = v; else if (k === 'style') n.style.cssText = v; else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function myId() { try { var u = JSON.parse(localStorage.getItem('crm_user') || 'null'); return u && u.id ? String(u.id) : ''; } catch (e) { return ''; } }
  function iso(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function css() {
    if (document.getElementById('attcal-css')) return;
    document.head.appendChild(el('style', { id: 'attcal-css', text:
      '.ac-wrap{overflow:auto;max-height:70vh}.ac-t{border-collapse:separate;border-spacing:0;font-size:12px}' +
      '.ac-t th,.ac-t td{border-bottom:1px solid rgba(148,163,184,.25);border-right:1px solid rgba(148,163,184,.18);text-align:center;padding:0}' +
      '.ac-t thead th{position:sticky;top:0;background:var(--ac-head,#f8fafc);z-index:2;font-weight:600;color:#475569;padding:4px 0;min-width:28px}' +
      '.dark .ac-t thead th{--ac-head:#1e293b;color:#cbd5e1}' +
      '.ac-t .ac-nm{position:sticky;left:0;background:var(--ac-bg,#fff);z-index:1;text-align:left;padding:4px 10px;white-space:nowrap;min-width:150px;font-weight:600}' +
      '.dark .ac-t .ac-nm{--ac-bg:#0f172a}.ac-t thead .ac-nm{z-index:3;background:var(--ac-head,#f8fafc)}' +
      '.ac-c{display:block;width:28px;height:26px;line-height:26px;font-weight:700;cursor:pointer;font-size:11px}' +
      '.ac-c:hover{outline:2px solid #1e3a8a;outline-offset:-2px}.ac-sun{background:rgba(148,163,184,.12)}.ac-today{box-shadow:inset 0 0 0 2px #f59e0b}' +
      '.ac-tot{padding:4px 8px !important;font-weight:700;white-space:nowrap}' +
      '.ac-leg{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:11px;color:#64748b}.ac-leg i{display:inline-block;width:22px;height:16px;line-height:16px;text-align:center;font-style:normal;font-weight:700;border-radius:3px;margin-right:4px;font-size:10px}' +
      '.ac-m{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.ac-m .ac-h{font-size:11px;font-weight:600;color:#64748b;text-align:center}' +
      '.ac-d{min-height:64px;border-radius:8px;padding:4px 6px;font-size:11px;border:1px solid rgba(148,163,184,.25)}.ac-d b{font-size:12px}' +
      '.ac-d .ac-s{display:block;font-weight:700;margin-top:2px}.ac-d small{display:block;opacity:.85}.ac-d small.ac-noout{color:#b45309;font-weight:700;opacity:1}' +
      '.ac-d[data-ac="-"]{color:#94a3b8!important;border-style:dashed}.ac-c.ac-no{box-shadow:inset 0 -3px 0 #f59e0b}' +
      '@media (max-width:640px){.ac-d{min-height:52px;padding:3px}.ac-d small{display:none}}' +
      '@media print{.ac-wrap{max-height:none;overflow:visible}}' }));
  }
  function legend(codes) {
    return el('div', { class: 'ac-leg' }, codes.map(function (k) { var c = C[k]; return el('span', {}, [el('i', { style: 'background:' + c[2] + ';color:' + c[3] + (k === 'F' ? ';border:1px dashed #cbd5e1' : ''), text: c[0] }), c[1]]); }));
  }
  function tip(name, y, m, x) {
    var c = C[x.c] || C[''];
    return [name, new Date(y, m - 1, x.d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), x.note || c[1],
      x.in ? 'In ' + x.in + (x.out ? ' · Out ' + x.out : '') : '', x.noOut ? '⚠ No punch-out' : '', x.hrs != null ? x.hrs + ' h' : ''].filter(Boolean).join('\n');
  }

  /* ── everyone × days ── */
  function team(box, o) {
    css();
    box.innerHTML = '';
    var head = el('div', { class: 'px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex flex-wrap gap-3 items-center' }, [
      el('span', { class: 'text-sm font-semibold text-slate-900 dark:text-slate-100', text: '📅 Monthly attendance — ' + MONTHS[o.month - 1] + ' ' + o.year }),
      el('span', { class: 'text-xs text-muted', text: 'click a day to mark it' })]);
    var find = el('input', { type: 'search', id: 'ac-find', placeholder: 'Find a person…', class: 'rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-sm', style: 'margin-left:auto;width:170px' });
    var csvB = el('button', { type: 'button', class: 'btn-secondary text-xs', id: 'ac-csv', text: '⬇ Excel (CSV)' });
    var prB = el('button', { type: 'button', class: 'btn-secondary text-xs', id: 'ac-print', text: '🖨 Print' });
    head.appendChild(find); head.appendChild(csvB); head.appendChild(prB);
    var wrap = el('div', { class: 'ac-wrap', id: 'ac-team' }, [el('div', { class: 'p-6 text-center text-sm text-muted', text: 'Loading…' })]);
    box.appendChild(head); box.appendChild(wrap);
    box.appendChild(el('div', { class: 'px-5 py-3 border-t border-slate-200 dark:border-slate-700' }, [legend(['P', 'PM', 'H', 'A', 'L', 'LP', 'NM', 'S'])]));
    get('/attendance/calendar?month=' + o.month + '&year=' + o.year + (o.department ? '&department=' + encodeURIComponent(o.department) : '')).then(function (j) {
      var d = j.data, users = d.users.filter(function (u) { return !o.department || u.department === o.department; });
      var ths = [el('th', { class: 'ac-nm', text: 'Employee' })];
      for (var i = 1; i <= d.days; i++) {
        var wd = new Date(d.year, d.month - 1, i).getDay(); var mon = (wd + 6) % 7;
        ths.push(el('th', { class: (mon === 6 ? 'ac-sun ' : '') + (iso(d.year, d.month, i) === d.today ? 'ac-today' : '') }, [el('div', { text: String(i) }), el('div', { style: 'font-weight:400;font-size:10px;color:#94a3b8', text: WD[mon] })]));
      }
      [['P', 'Present', '#166534'], ['½', 'Half days', '#92400e'], ['A', 'Absent', '#b91c1c'], ['L', 'Leave', '#1e40af'], ['–', 'Not marked', '#c2410c'], ['Hrs', 'Hours', '#334155']].forEach(function (h) { ths.push(el('th', { class: 'ac-tot', title: h[1], style: 'color:' + h[2], text: h[0] })); });
      var tb = el('tbody');
      users.forEach(function (u) {
        var tds = [el('td', { class: 'ac-nm' }, [el('div', { text: u.name }), el('div', { style: 'font-weight:400;font-size:10px;color:#94a3b8', text: [u.code, u.department].filter(Boolean).join(' · ') })])];
        u.days.forEach(function (x) {
          var c = C[x.c] || C[''], date = iso(d.year, d.month, x.d);
          tds.push(el('td', { class: (x.c === 'S' ? 'ac-sun ' : '') + (date === d.today ? 'ac-today' : '') }, [el('span', { class: 'ac-c' + (x.noOut ? ' ac-no' : ''), 'data-ac': x.c || '-', 'data-day': date, 'data-user': u.id, title: tip(u.name, d.year, d.month, x),
            style: 'background:' + c[2] + ';color:' + c[3], text: c[0], onclick: function () { if (o.onDay && x.c !== 'F') o.onDay(date, u.id); } })]));
        });
        var t = u.totals;
        [[t.P, '#166534'], [t.H, '#92400e'], [t.A, '#b91c1c'], [t.L, '#1e40af'], [t.NM, '#c2410c'], [t.hours, '#334155']].forEach(function (v) { tds.push(el('td', { class: 'ac-tot', style: 'color:' + v[1], text: v[0] ? String(v[0]) : '·' })); });
        tb.appendChild(el('tr', { 'data-ac-row': u.id, 'data-name': (u.name || '').toLowerCase() }, tds));
      });
      wrap.innerHTML = '';
      wrap.appendChild(el('table', { class: 'ac-t', id: 'ac-table' }, [el('thead', {}, [el('tr', {}, ths)]), tb]));
      if (!users.length) wrap.appendChild(el('div', { class: 'p-6 text-center text-sm text-muted', text: 'Nobody to show.' }));
      find.oninput = function () { var q = find.value.trim().toLowerCase(); tb.querySelectorAll('tr').forEach(function (r) { r.style.display = !q || r.getAttribute('data-name').indexOf(q) !== -1 ? '' : 'none'; }); };
      csvB.onclick = function () {
        var rows = [['Employee', 'Code', 'Department'].concat(d.users[0] ? d.users[0].days.map(function (x) { return String(x.d); }) : []).concat(['Present', 'Half days', 'Absent', 'Leave', 'Not marked', 'Hours'])];
        users.forEach(function (u) { rows.push([u.name, u.code || '', u.department || ''].concat(u.days.map(function (x) { return x.c === 'PM' ? 'P' : x.c === 'F' ? '' : x.c === 'H' ? 'HD' : x.c; })).concat([u.totals.P, u.totals.H, u.totals.A, u.totals.L, u.totals.NM, u.totals.hours])); });
        var csv = '﻿' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
        var a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'attendance-' + d.year + '-' + pad(d.month) + '.csv' }); document.body.appendChild(a); a.click(); a.remove();
      };
      prB.onclick = function () {
        var w = window.open('', '_blank'); if (!w) return;
        w.document.write('<!doctype html><title>Attendance ' + MONTHS[d.month - 1] + ' ' + d.year + '</title><style>body{font-family:Arial,sans-serif;margin:12px}h2{font-size:15px}table{border-collapse:collapse;font-size:9px}th,td{border:1px solid #cbd5e1;padding:2px 3px;text-align:center}td:first-child,th:first-child{text-align:left;white-space:nowrap}@page{size:A4 landscape;margin:8mm}</style>' +
          '<h2>Monthly attendance — ' + MONTHS[d.month - 1] + ' ' + d.year + '</h2>' + document.getElementById('ac-table').outerHTML.replace(/<div style="font-weight:400[^"]*"[^>]*>[^<]*<\/div>/g, '') + '<p style="font-size:9px">P present · P✍ marked by admin · ½ half day · A absent · L leave · L? leave waiting · – not marked · S Sunday</p>');
        w.document.close(); setTimeout(function () { w.print(); }, 300);
      };
    }).catch(function (e) { wrap.innerHTML = ''; wrap.appendChild(el('div', { class: 'p-6 text-center text-sm', style: 'color:#b91c1c', text: e.message })); });
  }

  /* ── one person's month ── */
  function mine(box, opt) {
    css();
    var now = new Date(), m = now.getMonth() + 1, y = now.getFullYear();
    function paint() {
      box.innerHTML = '';
      var prev = el('button', { type: 'button', class: 'btn-secondary text-xs', id: 'acm-prev', text: '‹', onclick: function () { m--; if (m < 1) { m = 12; y--; } paint(); } });
      var next = el('button', { type: 'button', class: 'btn-secondary text-xs', id: 'acm-next', text: '›', onclick: function () { m++; if (m > 12) { m = 1; y++; } paint(); } });
      var title = el('span', { class: 'text-sm font-semibold text-slate-900 dark:text-slate-100', id: 'acm-title', text: '📅 ' + MONTHS[m - 1] + ' ' + y });
      var chips = el('div', { class: 'flex flex-wrap gap-2 text-xs', id: 'acm-totals' });
      box.appendChild(el('div', { class: 'px-5 py-3 border-b border-slate-200 dark:border-slate-700 flex flex-wrap gap-3 items-center' }, [el('span', { class: 'text-sm font-semibold', text: (opt && opt.title) || 'My attendance calendar' }), prev, title, next, chips]));
      var grid = el('div', { class: 'ac-m p-4', id: 'acm-grid' }, [el('div', { class: 'text-sm text-muted', style: 'grid-column:1/-1', text: 'Loading…' })]);
      box.appendChild(grid);
      box.appendChild(el('div', { class: 'px-5 pb-4' }, [legend(['P', 'PM', 'H', 'A', 'L', 'LP', 'NM', 'S'])]));
      // v11.94: "My attendance" is always the signed-in person's own month (for an admin it used to show the first person in the list)
      var who = (opt && opt.userId) || myId();
      get('/attendance/calendar?month=' + m + '&year=' + y + (who ? '&userId=' + encodeURIComponent(who) : '&mine=1')).then(function (j) {
        var d = j.data, u = d.users[0]; grid.innerHTML = '';
        WD.forEach(function (w, i) { grid.appendChild(el('div', { class: 'ac-h', text: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i] })); });
        if (!u) { grid.appendChild(el('div', { style: 'grid-column:1/-1', class: 'text-sm text-muted', text: 'No attendance.' })); return; }
        for (var k = 1; k < d.firstWeekday; k++) grid.appendChild(el('div'));
        u.days.forEach(function (x) {
          var c = C[x.c] || C[''], date = iso(d.year, d.month, x.d);
          grid.appendChild(el('div', { class: 'ac-d' + (date === d.today ? ' ac-today' : ''), 'data-day': date, 'data-ac': x.c || '-', title: tip(u.name, d.year, d.month, x), style: 'background:' + (x.c === 'F' || !x.c ? 'transparent' : c[2]) + ';color:' + c[3] }, [
            el('b', { text: String(x.d) }), el('span', { class: 'ac-s', text: x.c === 'F' ? '' : !x.c ? 'Before joining' : (x.note || c[1]) }),
            x.in ? el('small', { text: x.in + (x.out ? '–' + x.out : '') + (x.hrs != null ? ' · ' + x.hrs + 'h' : '') }) : null,
            x.noOut ? el('small', { class: 'ac-noout', text: '⚠ no punch-out' }) : null]));
        });
        var t = u.totals;
        [['Present', t.P, '#166534', '#dcfce7'], ['Half days', t.H, '#92400e', '#fef3c7'], ['Absent', t.A, '#b91c1c', '#fee2e2'], ['Leave', t.L, '#1e40af', '#dbeafe'], ['Not marked', t.NM, '#c2410c', '#fff7ed']]
          .concat(t.NO ? [['No punch-out', t.NO, '#b45309', '#fef3c7']] : []).concat([[t.NO ? 'Hours (punched-out days)' : 'Hours', t.hours, '#334155', '#f1f5f9']]).forEach(function (c) {
          chips.appendChild(el('span', { style: 'padding:2px 8px;border-radius:999px;font-weight:600;background:' + c[3] + ';color:' + c[2], text: c[0] + ' ' + c[1] }));
        });
      }).catch(function (e) { grid.innerHTML = ''; grid.appendChild(el('div', { style: 'grid-column:1/-1;color:#b91c1c', class: 'text-sm', text: e.message })); });
    }
    paint();
  }
  window.AttCal = { team: team, mine: mine };
})();
