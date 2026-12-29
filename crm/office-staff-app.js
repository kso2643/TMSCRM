/* ══════════════════════════════════════════════════════════════════════
   Office cleaners & helpers (v11.88) — a card on /attendance/ for
   Super Admin / Admin / Manager / Accounts.

   People who work in the office but don't log in (cleaner, office boy…).
   Mark each day Present / Half day / Absent; the month's wages are worked out
   from the daily or monthly wage, payments (salary / advance) are kept and the
   balance to pay is shown. API: /api/office-staff (OfficeStaffController.php).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  var ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'ACCOUNTS'];
  var ST = { PRESENT: { t: 'P', c: 'p', label: 'Present' }, HALF_DAY: { t: '½', c: 'h', label: 'Half day' }, ABSENT: { t: 'A', c: 'a', label: 'Absent' } };
  var CYCLE = ['', 'PRESENT', 'HALF_DAY', 'ABSENT'];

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
  function rs(v) { return '₹' + Math.round(Number(v || 0)).toLocaleString('en-IN'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr() { return ymd(new Date()); }
  function nice(d) { var x = new Date(d + 'T00:00:00'); return x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function wageText(p) { return rs(p.wage) + (p.wageType === 'MONTHLY' ? ' / month' : ' / day'); }
  function toast(msg, bad) {
    var t = document.getElementById('oh-toast');
    if (!t) { t = el('div', { id: 'oh-toast' }); document.body.appendChild(t); }
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.opacity = '1';
    clearTimeout(t._t); t._t = setTimeout(function () { t.style.opacity = '0'; }, 3500);
  }

  function css() {
    if (document.getElementById('oh-css')) return;
    var s = document.createElement('style'); s.id = 'oh-css';
    s.textContent = [
      '#oh-card h2{margin:0;font-size:1.02rem}.oh-top{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;justify-content:space-between;margin-bottom:.4rem}',
      '.oh-tools{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}.oh-hint{font-size:.78rem;color:#64748b;margin:.1rem 0 .8rem}',
      '.oh-btn{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:.55rem;padding:.4rem .75rem;font:600 .84rem system-ui,sans-serif;cursor:pointer;white-space:nowrap}.oh-btn.pri{background:#1e3a8a;border-color:#1e3a8a;color:#fff}.oh-btn.sm{padding:.25rem .5rem;font-size:.76rem}.oh-btn.red{color:#b91c1c;border-color:#fecaca}',
      '.dark .oh-btn{background:#0f172a;color:#e2e8f0;border-color:#334155}.dark .oh-btn.pri{background:#3b82f6;border-color:#3b82f6;color:#fff}',
      '#oh-card input[type=month],#oh-card input[type=date]{border:1px solid #cbd5e1;border-radius:.5rem;padding:.35rem .5rem;font:inherit;font-size:.84rem;background:#fff;color:inherit}.dark #oh-card input{background:#0f172a;border-color:#334155}',
      '.oh-sec{font-size:.74rem;font-weight:700;text-transform:uppercase;letter-spacing:.03em;color:#64748b;margin:.6rem 0 .4rem;display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}',
      '.oh-rows{display:grid;gap:.45rem}.oh-row{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;border:1px solid #e2e8f0;border-radius:.7rem;padding:.55rem .7rem}.dark .oh-row{border-color:#334155}',
      '.oh-who{flex:1 1 180px;min-width:0}.oh-who b{display:block;font-size:.92rem}.oh-who small{color:#64748b;font-size:.76rem}.oh-off{opacity:.55}',
      '.oh-marks{display:flex;gap:.35rem}.oh-mk{min-width:2.9rem;border:2px solid #e2e8f0;background:#fff;border-radius:.55rem;padding:.4rem .55rem;font:700 .82rem system-ui,sans-serif;cursor:pointer;color:#475569}.dark .oh-mk{background:#0f172a;border-color:#334155;color:#cbd5e1}',
      '.oh-mk.p.on{background:#16a34a;border-color:#16a34a;color:#fff}.oh-mk.h.on{background:#d97706;border-color:#d97706;color:#fff}.oh-mk.a.on{background:#dc2626;border-color:#dc2626;color:#fff}',
      '.oh-regw{overflow-x:auto;border:1px solid #e2e8f0;border-radius:.7rem}.dark .oh-regw{border-color:#334155}',
      '.oh-reg{border-collapse:collapse;font-size:.76rem;width:100%}.oh-reg th,.oh-reg td{border-bottom:1px solid #f1f5f9;padding:.3rem .25rem;text-align:center;white-space:nowrap}.dark .oh-reg th,.dark .oh-reg td{border-color:#334155}',
      '.oh-reg th{font-size:.68rem;color:#64748b;font-weight:600}.oh-reg .nm{text-align:left;position:sticky;left:0;background:#fff;z-index:1;padding-left:.5rem;min-width:7.5rem;max-width:11rem;overflow:hidden;text-overflow:ellipsis}.dark .oh-reg .nm{background:#1e293b}',
      '.oh-reg .sun{background:#f8fafc}.dark .oh-reg .sun{background:#172033}.oh-reg .num{font-variant-numeric:tabular-nums;padding:.3rem .45rem}.oh-reg tfoot td{font-weight:700;border-top:2px solid #e2e8f0}',
      '.oh-c{width:1.55rem;height:1.55rem;border-radius:.35rem;border:1px solid #e2e8f0;background:#fff;font:700 .72rem system-ui,sans-serif;color:#94a3b8;cursor:pointer;padding:0}.dark .oh-c{background:#0f172a;border-color:#334155}',
      '.oh-c.p{background:#dcfce7;border-color:#86efac;color:#15803d}.oh-c.h{background:#fef3c7;border-color:#fcd34d;color:#b45309}.oh-c.a{background:#fee2e2;border-color:#fca5a5;color:#b91c1c}.oh-c:disabled{opacity:.35;cursor:default}',
      '.oh-bal{color:#b91c1c}.oh-ok{color:#15803d}',
      '.oh-modal{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:1rem}',
      '.oh-dlg{background:#fff;border-radius:.9rem;padding:1rem;max-width:460px;width:100%;display:grid;gap:.55rem;max-height:92vh;overflow:auto;box-sizing:border-box}.dark .oh-dlg{background:#1e293b}.oh-dlg h3{margin:0;font-size:1rem}',
      '.oh-dlg label{display:block;font-size:.74rem;font-weight:600;color:#64748b}.oh-dlg input,.oh-dlg select{width:100%;border:1px solid #cbd5e1;border-radius:.5rem;padding:.45rem .55rem;font-size:.9rem;background:#fff;color:inherit;box-sizing:border-box}.dark .oh-dlg input,.dark .oh-dlg select{background:#0f172a;border-color:#334155}',
      '.oh-g{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}.oh-err{color:#b91c1c;font-size:.8rem;min-height:1em}.oh-acts{display:flex;gap:.4rem;justify-content:flex-end;flex-wrap:wrap}',
      '.oh-pays{width:100%;border-collapse:collapse;font-size:.8rem}.oh-pays td{padding:.3rem .25rem;border-bottom:1px solid #f1f5f9}.oh-calc{font-size:.8rem;background:#f8fafc;border-radius:.5rem;padding:.5rem .6rem;line-height:1.5}.dark .oh-calc{background:#0f172a}',
      '#oh-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483600;background:#0f766e;color:#fff;padding:.6rem 1rem;border-radius:.6rem;font:500 .88rem system-ui,sans-serif;transition:opacity .3s;max-width:92vw}#oh-toast.bad{background:#b91c1c}',
      '@media(max-width:600px){.oh-g{grid-template-columns:1fr}.oh-marks{width:100%}.oh-mk{flex:1}}'
    ].join('');
    document.head.appendChild(s);
  }

  function allowed() { return ROLES.indexOf(me().role) !== -1; }

  function card() {
    css();
    var S = { month: todayStr().slice(0, 7), date: todayStr(), data: null };
    var box = el('div', { class: 'at-card', id: 'oh-card' });
    var monthIn = el('input', { type: 'month', id: 'oh-month', value: S.month, max: S.month });
    var dateIn = el('input', { type: 'date', id: 'oh-date', value: S.date, max: S.date });
    var body = el('div', { id: 'oh-body' }, [el('div', { class: 'oh-hint', text: 'Loading…' })]);
    box.appendChild(el('div', { class: 'oh-top' }, [
      el('h2', { text: '🧹 Office cleaners & helpers' }),
      el('div', { class: 'oh-tools' }, [monthIn,
        el('button', { class: 'oh-btn', type: 'button', id: 'oh-csv', text: '⬇ Excel', onclick: csv }),
        el('button', { class: 'oh-btn pri', type: 'button', id: 'oh-add', text: '＋ Add person', onclick: function () { personDialog(null); } })])]));
    box.appendChild(el('div', { class: 'oh-hint', text: 'For people who don\'t log in. Daily wage = wage × days present (half day = ½). Monthly wage = month\'s wage ÷ days in the month × days present (half day = ½). Days not marked are not paid — mark Sundays / holidays Present to pay them.' }));
    box.appendChild(body);

    monthIn.addEventListener('change', function () {
      if (!/^\d{4}-\d{2}$/.test(monthIn.value)) return;
      S.month = monthIn.value;
      var t = todayStr();
      S.date = t.slice(0, 7) === S.month ? t : S.month + '-' + pad(new Date(+S.month.slice(0, 4), +S.month.slice(5), 0).getDate());
      if (S.date > t) S.date = t;
      load();
    });
    dateIn.addEventListener('change', function () {
      if (!dateIn.value) return;
      S.date = dateIn.value;
      if (S.date.slice(0, 7) !== S.month) { S.month = S.date.slice(0, 7); monthIn.value = S.month; load(); } else draw();
    });

    function load() {
      return api('GET', '/office-staff?month=' + S.month).then(function (j) { S.data = j.data; draw(); })
        .catch(function (e) { clear(body).appendChild(el('div', { class: 'oh-hint', text: e.message })); });
    }

    function mark(p, date, status) {
      return api('PUT', '/office-staff/' + encodeURIComponent(p.id) + '/day', { date: date, status: status || '' })
        .then(function (j) { toast(j.message); return load(); }).catch(function (e) { toast(e.message, true); });
    }

    function draw() {
      var d = S.data; if (!d) return;
      dateIn.value = S.date; monthIn.value = S.month;
      clear(body);
      if (!d.people.length) {
        body.appendChild(el('div', { class: 'oh-hint', id: 'oh-empty', text: 'No one added yet. Press "＋ Add person" to add the office cleaner (name, daily or monthly wage).' }));
        return;
      }
      // ── mark one day ──
      // v11.89: days not marked are not paid, so one tap marks everyone still unmarked on this date present
      var todo = d.people.filter(function (p) { return p.active && !p.days[S.date] && !(p.joinedOn && S.date < p.joinedOn); });
      var allBtn = todo.length ? el('button', { class: 'oh-btn sm', type: 'button', id: 'oh-all-present', style: 'text-transform:none;letter-spacing:0', text: '✓ All present (' + todo.length + ' not marked)', onclick: function () {
        allBtn.disabled = true;
        todo.reduce(function (pr, p) { return pr.then(function () { return api('PUT', '/office-staff/' + encodeURIComponent(p.id) + '/day', { date: S.date, status: 'PRESENT' }); }); }, Promise.resolve())
          .then(function () { toast(todo.length + ' marked present on ' + nice(S.date)); load(); })
          .catch(function (e) { toast(e.message, true); load(); });
      } }) : null;
      body.appendChild(el('div', { class: 'oh-sec' }, ['Mark attendance for', dateIn, el('span', { style: 'text-transform:none;font-weight:500', text: nice(S.date) }), allBtn]));
      var rows = el('div', { class: 'oh-rows' });
      d.people.forEach(function (p) {
        var cur = p.days[S.date] || '';
        var before = p.joinedOn && S.date < p.joinedOn;
        rows.appendChild(el('div', { class: 'oh-row' + (p.active ? '' : ' oh-off'), 'data-oh-row': p.id }, [
          el('div', { class: 'oh-who' }, [el('b', { text: p.name + (p.active ? '' : ' (left)') }), el('small', { text: p.work + ' · ' + wageText(p) + (p.phone ? ' · ' + p.phone : '') })]),
          before ? el('small', { class: 'oh-hint', style: 'margin:0', text: 'Joined ' + nice(p.joinedOn) }) :
          el('div', { class: 'oh-marks' }, ['PRESENT', 'HALF_DAY', 'ABSENT'].map(function (k) {
            return el('button', { type: 'button', class: 'oh-mk ' + ST[k].c + (cur === k ? ' on' : ''), 'data-oh-mark': k, title: cur === k ? 'Press again to clear' : ST[k].label,
              text: k === 'HALF_DAY' ? '½ Half' : ST[k].label, onclick: function () { mark(p, S.date, cur === k ? '' : k); } });
          }))
        ]));
      });
      body.appendChild(rows);

      // ── month register + wages ──
      var y = +S.month.slice(0, 4), m = +S.month.slice(5), dim = new Date(y, m, 0).getDate(), t = todayStr();
      var mName = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      body.appendChild(el('div', { class: 'oh-sec', text: mName + ' — attendance and wages (tap a day to change it)' }));
      var head = [el('th', { class: 'nm', text: 'Name' })];
      for (var i = 1; i <= dim; i++) {
        var dt = new Date(y, m - 1, i);
        head.push(el('th', { class: dt.getDay() === 0 ? 'sun' : null, title: dt.toLocaleDateString('en-IN', { weekday: 'long' }), text: String(i) }));
      }
      ['P', '½', 'A', 'Wage', 'Earned', 'Paid', 'Balance', ''].forEach(function (h) { head.push(el('th', { text: h, 'data-oh-col': h === 'Earned' ? 'earned' : null })); });
      var tb = el('tbody');
      d.people.forEach(function (p) {
        var tr = el('tr', { 'data-oh-reg': p.id }, [el('td', { class: 'nm', title: p.name, text: p.name })]);
        for (var i = 1; i <= dim; i++) {
          (function (ds, sun) {
            var cur = p.days[ds] || '';
            var off = ds > t || (p.joinedOn && ds < p.joinedOn);
            var note = p.dayNotes && p.dayNotes[ds];
            tr.appendChild(el('td', { class: sun ? 'sun' : null }, [el('button', { type: 'button', class: 'oh-c' + (cur ? ' ' + ST[cur].c : ''), 'data-oh-cell': p.id + '|' + ds, disabled: off,
              title: nice(ds) + (cur ? ' — ' + ST[cur].label : '') + (note ? ' — ' + note : ''), text: cur ? ST[cur].t : '·',
              onclick: function () { mark(p, ds, CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length]); } })]));
          })(S.month + '-' + pad(i), new Date(y, m - 1, i).getDay() === 0);
        }
        var w = p.month;
        [w.present, w.half, w.absent].forEach(function (n) { tr.appendChild(el('td', { class: 'num', text: String(n) })); });
        tr.appendChild(el('td', { class: 'num', text: wageText(p) }));
        tr.appendChild(el('td', { class: 'num', 'data-oh-earned': p.id, title: calcText(p), text: rs(w.earned) }));
        tr.appendChild(el('td', { class: 'num', 'data-oh-paid': p.id, text: rs(w.paid) }));
        tr.appendChild(el('td', { class: 'num ' + (w.balance > 0 ? 'oh-bal' : 'oh-ok'), 'data-oh-balance': p.id, text: rs(w.balance) }));
        tr.appendChild(el('td', { style: 'text-align:left' }, [
          el('button', { class: 'oh-btn sm', type: 'button', 'data-oh-pay': p.id, text: '₹ Pay', onclick: function () { payDialog(p); } }), ' ',
          el('button', { class: 'oh-btn sm', type: 'button', 'data-oh-edit': p.id, title: 'Edit', text: '✎', onclick: function () { personDialog(p); } }), ' ',
          el('button', { class: 'oh-btn sm red', type: 'button', 'data-oh-del': p.id, title: 'Remove', text: '🗑', onclick: function () {
            if (!confirm('Remove ' + p.name + ' with all their attendance and payments? (To keep the history, edit and untick "Still working" instead.)')) return;
            api('DELETE', '/office-staff/' + encodeURIComponent(p.id)).then(function (j) { toast(j.message); load(); }).catch(function (e) { toast(e.message, true); });
          } })]));
        tb.appendChild(tr);
      });
      var foot = el('tfoot', {}, [el('tr', {}, [el('td', { class: 'nm', text: 'Total' }), el('td', { colspan: String(dim + 4) }),
        el('td', { class: 'num', id: 'oh-tot-earned', text: rs(d.totals.earned) }), el('td', { class: 'num', text: rs(d.totals.paid) }),
        el('td', { class: 'num ' + (d.totals.balance > 0 ? 'oh-bal' : 'oh-ok'), id: 'oh-tot-balance', text: rs(d.totals.balance) }), el('td')])]);
      var regw = el('div', { class: 'oh-regw', id: 'oh-regw' }, [el('table', { class: 'oh-reg', id: 'oh-reg' }, [el('thead', {}, [el('tr', {}, head)]), tb, foot])]);
      body.appendChild(regw);
      // open at today's column with the wages in view (the days before scroll back to the left)
      // (on a phone: Earned · Paid · Balance right after the name)
      setTimeout(function () {
        var e = regw.querySelector('[data-oh-col="earned"]'), n = regw.querySelector('th.nm');
        regw.scrollLeft = e && n ? e.offsetLeft - n.offsetWidth : regw.scrollWidth;
      }, 0);
    }

    function calcText(p) {
      var w = p.month;
      if (p.wageType === 'MONTHLY') return rs(p.wage) + ' ÷ ' + w.daysInMonth + ' days = ' + rs(w.perDay) + ' a day × ' + w.paidDays + ' days (' + w.present + ' present' + (w.half ? ' + ½ × ' + w.half + ' half days' : '') + ') = ' + rs(w.earned);
      return rs(p.wage) + ' a day × ' + w.paidDays + ' days (' + w.present + ' present' + (w.half ? ' + ½ × ' + w.half + ' half days' : '') + ') = ' + rs(w.earned);
    }

    function modal(kids) {
      var bg = el('div', { class: 'oh-modal' });
      var dlg = el('div', { class: 'oh-dlg', role: 'dialog' }, kids);
      bg.appendChild(dlg);
      bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
      document.body.appendChild(bg);
      return bg;
    }

    function personDialog(p) {
      var dl = el('datalist', { id: 'oh-works' }, ['Cleaner', 'Housekeeping', 'Office boy', 'Security', 'Gardener', 'Cook', 'Driver'].map(function (w) { return el('option', { value: w }); }));
      var f = {
        name: el('input', { id: 'oh-f-name', value: p ? p.name : '', placeholder: 'e.g. Lakshmi' }),
        phone: el('input', { id: 'oh-f-phone', type: 'tel', value: p ? p.phone || '' : '', placeholder: 'Optional' }),
        work: el('input', { id: 'oh-f-work', list: 'oh-works', value: p ? p.work : 'Cleaner' }),
        wageType: el('select', { id: 'oh-f-type' }, [el('option', { value: 'DAILY', text: 'Daily wage' }), el('option', { value: 'MONTHLY', text: 'Monthly wage' })]),
        wage: el('input', { id: 'oh-f-wage', type: 'number', min: '0', step: 'any', inputmode: 'decimal', value: p ? String(p.wage) : '', placeholder: '₹' }),
        joinedOn: el('input', { id: 'oh-f-join', type: 'date', value: p ? p.joinedOn || '' : todayStr(), max: todayStr() }),
        notes: el('input', { id: 'oh-f-notes', value: p ? p.notes || '' : '', placeholder: 'Optional — timings, bank / UPI…' })
      };
      f.wageType.value = p ? p.wageType : 'DAILY';
      var wl = el('label', { text: f.wageType.value === 'MONTHLY' ? 'Wage for the month (₹)' : 'Wage for a day (₹)' });
      f.wageType.addEventListener('change', function () { wl.textContent = f.wageType.value === 'MONTHLY' ? 'Wage for the month (₹)' : 'Wage for a day (₹)'; });
      var active = el('input', { type: 'checkbox', id: 'oh-f-active', style: 'width:auto' }); active.checked = !p || !!p.active;
      var err = el('div', { class: 'oh-err', id: 'oh-f-err' });
      var save = el('button', { class: 'oh-btn pri', type: 'button', id: 'oh-f-save', text: p ? 'Save' : '＋ Add', onclick: function () {
        var b = {}; Object.keys(f).forEach(function (k) { b[k] = f[k].value; });
        if (p) b.active = active.checked ? 1 : 0;
        save.disabled = true; err.textContent = '';
        (p ? api('PUT', '/office-staff/' + encodeURIComponent(p.id), b) : api('POST', '/office-staff', b))
          .then(function (j) { bg.remove(); toast(j.message); load(); })
          .catch(function (e) { err.textContent = e.message; save.disabled = false; });
      } });
      var bg = modal([el('h3', { text: p ? 'Edit ' + p.name : 'Add office cleaner / helper' }), dl,
        el('div', { class: 'oh-g' }, [el('div', {}, [el('label', { text: 'Name' }), f.name]), el('div', {}, [el('label', { text: 'Phone' }), f.phone])]),
        el('div', { class: 'oh-g' }, [el('div', {}, [el('label', { text: 'Work' }), f.work]), el('div', {}, [el('label', { text: 'Joined on' }), f.joinedOn])]),
        el('div', { class: 'oh-g' }, [el('div', {}, [el('label', { text: 'Paid' }), f.wageType]), el('div', {}, [wl, f.wage])]),
        el('div', {}, [el('label', { text: 'Notes' }), f.notes]),
        p ? null : el('div', { class: 'oh-hint', style: 'margin:0', text: 'Wages count from the joining date — set an earlier date if they already work here.' }),
        p ? el('label', { style: 'display:flex;gap:.4rem;align-items:center;font-size:.85rem;color:inherit' }, [active, 'Still working here']) : null,
        err, el('div', { class: 'oh-acts' }, [el('button', { class: 'oh-btn', type: 'button', text: 'Cancel', onclick: function () { bg.remove(); } }), save])]);
      setTimeout(function () { f.name.focus(); }, 30);
    }

    function payDialog(p) {
      var w = p.month;
      var amt = el('input', { id: 'oh-p-amt', type: 'number', min: '1', step: 'any', inputmode: 'decimal', value: w.balance > 0 ? String(w.balance) : '' });
      var kind = el('select', { id: 'oh-p-kind' }, [el('option', { value: 'SALARY', text: 'Salary / wages' }), el('option', { value: 'ADVANCE', text: 'Advance' })]);
      var on = el('input', { id: 'oh-p-on', type: 'date', value: todayStr(), max: todayStr() });
      var note = el('input', { id: 'oh-p-note', placeholder: 'Optional — cash / UPI…' });
      var err = el('div', { class: 'oh-err' });
      var list = el('table', { class: 'oh-pays', id: 'oh-p-list' }, [el('tbody', {}, (p.pays || []).map(function (x) {
        return el('tr', {}, [el('td', { text: nice(x.paidOn) }), el('td', { text: x.kind === 'ADVANCE' ? 'Advance' : 'Salary' }), el('td', { style: 'text-align:right', text: rs(x.amount) }),
          el('td', { style: 'color:#64748b', text: (x.note || '') + (x.byName ? ' · ' + x.byName : '') }),
          el('td', {}, [el('button', { class: 'oh-btn sm red', type: 'button', 'data-oh-paydel': x.id, text: '✕', title: 'Remove this payment', onclick: function () {
            if (!confirm('Remove this payment of ' + rs(x.amount) + '?')) return;
            api('DELETE', '/office-staff/pay/' + encodeURIComponent(x.id)).then(function (j) { bg.remove(); toast(j.message); load(); }).catch(function (e) { toast(e.message, true); });
          } })])]);
      }))]);
      var save = el('button', { class: 'oh-btn pri', type: 'button', id: 'oh-p-save', text: '₹ Save payment', onclick: function () {
        save.disabled = true; err.textContent = '';
        api('POST', '/office-staff/' + encodeURIComponent(p.id) + '/pay', { month: S.month, amount: amt.value, kind: kind.value, paidOn: on.value, note: note.value })
          .then(function (j) { bg.remove(); toast(j.message); load(); })
          .catch(function (e) { err.textContent = e.message; save.disabled = false; });
      } });
      var bg = modal([el('h3', { text: 'Pay ' + p.name + ' — ' + new Date(S.month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) }),
        el('div', { class: 'oh-calc', id: 'oh-p-calc' }, [el('div', { text: calcText(p) }), el('div', { text: 'Paid so far ' + rs(w.paid) + ' · Balance ' + rs(w.balance) + (w.notMarked ? ' · ' + w.notMarked + ' day(s) not marked — not paid' : '') })]),
        (p.pays || []).length ? list : null,
        el('div', { class: 'oh-g' }, [el('div', {}, [el('label', { text: 'Amount (₹)' }), amt]), el('div', {}, [el('label', { text: 'Type' }), kind])]),
        el('div', { class: 'oh-g' }, [el('div', {}, [el('label', { text: 'Paid on' }), on]), el('div', {}, [el('label', { text: 'Note' }), note])]),
        err, el('div', { class: 'oh-acts' }, [el('button', { class: 'oh-btn', type: 'button', text: 'Close', onclick: function () { bg.remove(); } }), save])]);
    }

    function csv() {
      var d = S.data; if (!d || !d.people.length) { toast('Nothing to download yet.', true); return; }
      var y = +S.month.slice(0, 4), m = +S.month.slice(5), dim = new Date(y, m, 0).getDate();
      var head = ['Name', 'Work', 'Phone', 'Wage type', 'Wage'];
      for (var i = 1; i <= dim; i++) head.push(String(i));
      head = head.concat(['Present', 'Half day', 'Absent', 'Days paid', 'Earned', 'Paid', 'Balance']);
      var rows = [head];
      d.people.forEach(function (p) {
        var r = [p.name, p.work, p.phone || '', p.wageType === 'MONTHLY' ? 'Monthly' : 'Daily', p.wage];
        for (var i = 1; i <= dim; i++) { var s = p.days[S.month + '-' + pad(i)]; r.push(s ? (s === 'HALF_DAY' ? 'H' : ST[s].t) : ''); }
        var w = p.month;
        rows.push(r.concat([w.present, w.half, w.absent, w.paidDays, w.earned, w.paid, w.balance]));
      });
      var text = '\ufeff' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
      var a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: 'office-cleaners-' + S.month + '.csv' });
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }

    load();
    return box;
  }

  window.OfficeStaff = { allowed: allowed, card: card };
})();
