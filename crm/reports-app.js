/* ══════════════════════════════════════════════════════════════════════
   Reports & exports — a download for every page, plus full data backup.

   Every card downloads one report as CSV, Excel or PDF for the chosen date
   range (blank = all time). Original reports use the existing
   /api/<module>/export endpoints; the newer modules (Orders, Tasks, Price
   requests, Trials, Appointments, Breaks, Daily tracking) use
   /api/reports/<name> (ReportsController.php).

   Super Admin also gets "Full data backup": export the whole database as one
   JSON file, and import such a file back (merge — never deletes anything).
   See BackupController.php.

   NOTE: part of the hand-patched build. `npm run build` from source will
   not regenerate this file — see DEPLOY-README.md.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var API = 'https://api.apjtech.in';
  var SECTIONS = [
    ['CRM & sales', [
      ['Customer report', 'All customers with contact details and category', '/customers/export', 'Building2', '#2563eb', 'customers'],
      ['Follow-up report', 'Meeting history and follow-up status pipeline', '/meetings/export', 'Handshake', '#4f46e5', 'follow-ups'],
      ['Quotation report', 'All quotations with items and approval status', '/quotations/export', 'FileText', '#d97706', 'quotations'],
      ['Product report', 'Product master list with prices and HSN codes', '/products/export', 'Package', '#0d9488', 'products'],
      ['Orders report', 'Orders with items supplied, proforma, procurement and delivery status', '/reports/orders', 'ClipboardList', '#0891b2', 'orders'],
      ['Trials report', 'Trial requests, recommendations, best tool and savings per year', '/reports/trials', 'FlaskConical', '#7c3aed', 'trials'],
      ['Price requests report', 'Price asked vs list vs approved, who decided and when', '/reports/price-requests', 'Wallet', '#b45309', 'price-requests'],
      ['Order invoices report', 'Invoices supplied against each order — number, date, amount, customer, file', '/reports/order-invoices', 'FileText', '#0e7490', 'order-invoices'],
      ['CPR report', 'Opportunity register: customer, potential, expected sale, status, last review', '/reports/cpr', 'Target', '#be123c', 'cpr'],
      ['Projects & Tooled-up report', 'Project, tooled-up and accessories requests with items, value and approval', '/reports/projects', 'Briefcase', '#4d7c0f', 'projects'],
      ['Sales report (entries)', 'Manual sales entries by engineer: order and billed value', '/reports/sales-entries', 'TrendingUp', '#15803d', 'sales-entries']
    ]],
    ['Stock & vendors', [
      ['Stock report', 'Every item: in hand, local, state, total, on open orders, free; movements and brand-wise value', '/reports/stock', 'Boxes', '#0d9488', 'stock'],
      ['Stock inward report', 'Goods received from suppliers — invoice, place, item, qty, rate', '/reports/inwards', 'Truck', '#7c2d12', 'stock-inward'],
      ['Vendor price lists', 'All vendors’ products with price, discount, net price and stock', '/reports/vendors', 'Truck', '#9a3412', 'vendor-price-lists'],
      ['Vendor purchase orders', 'POs to suppliers: vendor, brand, items, totals and status', '/reports/purchase-orders', 'ClipboardList', '#7c2d12', 'purchase-orders']
    ]],
    ['Operations', [
      ['Attendance report', 'Employee attendance and working hours summary', '/attendance/export', 'Clock', '#16a34a', 'attendance'],
      ['Daily tracking report', 'Punch in/out, location points and distance travelled per person per day', '/reports/daily-movement', 'Route', '#0f766e', 'tracking'],
      ['Breaks report', 'Tea and lunch breaks with start, end and duration', '/reports/breaks', 'Coffee', '#a16207', 'breaks'],
      ['Fuel expense report', 'Meter readings, kilometres and fuel claims', '/fuel-expense/export', 'Fuel', '#ea580c', 'fuel'],
      ['Leave report', 'Leave requests history and approval status', '/leaves/export', 'CalendarOff', '#db2777', 'leave'],
      ['Appointments report', 'Scheduled customer visits by engineer and status', '/reports/appointments', 'CalendarCheck', '#4338ca', 'appointments'],
      ['Tasks report', 'Assigned tasks with time worked, due dates and completion notes', '/reports/tasks', 'ListChecks', '#1d4ed8', 'tasks'],
      ['CEO Desk report', 'Messages, tasks, prices and quotations sent on the CEO Desk, with status', '/reports/md-desk', 'Briefcase', '#1e3a5f', 'ceo-desk'],
      ['Internal meeting report', 'Internal meetings: attendees, what was discussed and next actions', '/reports/internal-meetings', 'ClipboardList', '#0369a1', 'internal-meetings'],
      ['MOM report', 'Minutes of customer meetings: attendees, points, actions, next meeting', '/reports/mom', 'FileText', '#6d28d9', 'mom'],
      ['Petty cash report', 'Cash in and spent with category, bills and running balance', '/reports/petty-cash', 'BadgeIndianRupee', '#b91c1c', 'petty-cash', ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTS']]
    ]],
    ['Accounts & HR', [
      ['Accounts report', 'Invoices, receipts and vendor bills with GST, due dates and Tally status', '/reports/accounts', 'Calculator', '#0f766e', 'accounts', ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTS']],
      ['Payroll report', 'Monthly salary per employee: days, gross, deductions, net, paid on', '/reports/payroll', 'Wallet', '#9333ea', 'payroll', ['SUPER_ADMIN', 'ADMIN']],
      ['HR employee report', 'Every employee: code, role, contacts, joining date, emergency / family numbers', '/reports/hr', 'Contact', '#c2410c', 'hr-employees', ['SUPER_ADMIN', 'ADMIN']]
    ]],
    ['Team & audit', [
      ['Team report', 'All team members with roles and status', '/users/export', 'Users', '#9333ea', 'team'],
      ['Activity log report', 'Full audit trail of all user actions', '/activity/export', 'Activity', '#475569', 'activity-log']
    ]]
  ];

  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function role() { try { return (JSON.parse(localStorage.getItem('crm_user') || 'null') || {}).role || ''; } catch (e) { return ''; } }
  function el(tag, attrs, kids) { return window.AppShell.el(tag, attrs, kids); }
  function icon(name, cls) { return window.AppShell.icon(name, cls || 'w-5 h-5'); }

  /** Fetches a file with the auth header and saves it. Resolves the saved file name. */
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
  function download(path, fallbackName) {
    return fetch(API + '/api' + path, { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          throw new Error(r.status === 403 ? 'You don’t have permission for this report.' : ((j && j.message) || 'Download failed'));
        });
      }
      var cd = r.headers.get('Content-Disposition') || '';
      var m = /filename="?([^";]+)"?/.exec(cd);
      var name = m ? m[1] : fallbackName;
      return r.blob().then(function (b) { return checkFile(b, name); }).then(function (b) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        return name;
      });
    });
  }

  function injectCss() {
    if (document.getElementById('reports-extra-css')) return;
    var st = document.createElement('style');
    st.id = 'reports-extra-css';
    st.textContent = [
      '.rp-grid{display:grid;grid-template-columns:1fr;gap:.9rem}',
      '@media(min-width:640px){.rp-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media(min-width:1100px){.rp-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}',
      '.rp-card{display:flex;flex-direction:column;gap:.6rem;padding:1rem}',
      '.rp-ic{width:2.4rem;height:2.4rem;border-radius:.6rem;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--c) 12%,#fff);color:var(--c)}',
      '.dark .rp-ic{background:color-mix(in srgb,var(--c) 22%,#0f172a)}',
      '.rp-t{font-weight:600;font-size:.95rem;color:#0f172a}.dark .rp-t{color:#f1f5f9}',
      '.rp-d{font-size:.8rem;color:#64748b;flex:1}',
      '.rp-btn{display:flex;align-items:center;justify-content:center;gap:.4rem;width:100%;padding:.5rem;border-radius:.5rem;border:0;cursor:pointer;',
      '  background:#f1f5f9;color:#1e3a5f;font-size:.82rem;font-weight:600}.rp-btn:hover{background:#e2e8f0}',
      '.dark .rp-btn{background:#1e293b;color:#e2e8f0}',
      '.rp-btn[disabled]{opacity:.6;cursor:wait}',
      '.rp-msg{font-size:.75rem}.rp-ok{color:#15803d}.rp-err{color:#dc2626}',
      '.rp-sec{font-size:.75rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#64748b;margin:1.2rem 0 .6rem}',
      '.rp-filters{display:grid;gap:.75rem;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end}',
      '@media(min-width:900px){.rp-filters{grid-template-columns:200px 200px 1fr}}',
      '.rp-in{width:100%;border:1px solid #cbd5e1;border-radius:.5rem;padding:.5rem .7rem;font-size:.875rem;background:#fff;color:#0f172a}',
      '.dark .rp-in{background:#0f172a;border-color:#334155;color:#f1f5f9}',
      '.rp-lab{display:block;font-size:.78rem;font-weight:500;color:#475569;margin-bottom:.3rem}',
      '.rp-chip{padding:.3rem .7rem;border-radius:9999px;border:1px solid #e2e8f0;background:#fff;font-size:.75rem;cursor:pointer;color:#475569}',
      '.rp-backup{border:1px solid #c7d2fe;background:linear-gradient(180deg,#eef2ff,#fff)}',
      '.dark .rp-backup{background:#0f172a;border-color:#3730a3}',
      '.rp-tbl{width:100%;font-size:.78rem}.rp-tbl td{padding:.25rem .5rem;border-top:1px solid #e2e8f0}',
      '.rp-warn{font-size:.78rem;background:#fffbeb;color:#92400e;border-radius:.5rem;padding:.55rem .7rem}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  function mount(root) {
    injectCss();
    var from = el('input', { type: 'date', class: 'rp-in', 'aria-label': 'From date' });
    var to = el('input', { type: 'date', class: 'rp-in', 'aria-label': 'To date' });
    function preset(label, f) {
      return el('button', { class: 'rp-chip', type: 'button', text: label, onclick: function () { var r = f(new Date()); from.value = r[0]; to.value = r[1]; } });
    }

    root.appendChild(el('div', { class: 'space-y-4' }, [
      el('div', {}, [
        el('h1', { class: 'page-title', text: 'Reports & exports' }),
        el('p', { class: 'text-sm text-muted mt-1', text: 'Download any page’s data. Excel is the detailed one: the full register, a summary sheet (by status, person, type… with totals) and extra sheets such as order lines, week-wise orders and stock out, quotation items and attendance per employee. Leave the dates blank for all-time data.' })
      ]),
      el('div', { class: 'card p-4 space-y-3' }, [
        el('div', { class: 'rp-filters' }, [
          el('label', {}, [el('span', { class: 'rp-lab', text: 'From date' }), from]),
          el('label', {}, [el('span', { class: 'rp-lab', text: 'To date' }), to]),
          el('div', { class: 'flex gap-2 flex-wrap' }, [
            preset('Today', function (d) { return [iso(d), iso(d)]; }),
            preset('This month', function (d) { return [iso(new Date(d.getFullYear(), d.getMonth(), 1)), iso(d)]; }),
            preset('Last month', function (d) { return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]; }),
            preset('This year', function (d) { return [iso(new Date(d.getFullYear(), 0, 1)), iso(d)]; }),
            el('button', { class: 'rp-chip', type: 'button', text: 'All time', onclick: function () { from.value = ''; to.value = ''; } })
          ])
        ])
      ])
    ]));

    SECTIONS.forEach(function (sec) {
      root.appendChild(el('p', { class: 'rp-sec', text: sec[0] }));
      var grid = el('div', { class: 'rp-grid' });
      var shown = sec[1].filter(function (r) { return !r[6] || r[6].indexOf(role()) !== -1; });
      if (!shown.length) { root.removeChild(root.lastChild); return; }
      shown.forEach(function (r) {
        var msg = el('p', { class: 'rp-msg' });
        function get(fmtv, btn) {
          var q = ['format=' + fmtv];
          if (from.value) q.push('from=' + from.value);
          if (to.value) q.push('to=' + to.value);
          btn.setAttribute('disabled', ''); msg.className = 'rp-msg'; msg.textContent = 'Preparing…';
          download(r[2] + '?' + q.join('&'), r[5] + '-' + iso(new Date()) + '.' + (fmtv === 'excel' ? 'xlsx' : fmtv)).then(function (name) {
            msg.className = 'rp-msg rp-ok'; msg.textContent = 'Downloaded ' + name;
          }).catch(function (e) {
            msg.className = 'rp-msg rp-err'; msg.textContent = e.message;
          }).then(function () { btn.removeAttribute('disabled'); });
        }
        var xl = el('button', { class: 'rp-btn', type: 'button', 'data-fmt': 'excel' }, [icon('Download', 'w-4 h-4'), 'Excel']);
        var pdf = el('button', { class: 'rp-btn', type: 'button', 'data-fmt': 'pdf' }, [icon('Download', 'w-4 h-4'), 'PDF']);
        var csv = el('button', { class: 'text-xs text-muted underline', type: 'button', 'data-fmt': 'csv', text: 'CSV' });
        xl.addEventListener('click', function () { get('excel', xl); });
        pdf.addEventListener('click', function () { get('pdf', pdf); });
        csv.addEventListener('click', function () { get('csv', csv); });
        grid.appendChild(el('div', { class: 'card rp-card', 'data-report': r[5] }, [
          el('div', { class: 'rp-ic', style: '--c:' + r[4] }, [icon(r[3])]),
          el('p', { class: 'rp-t', text: r[0] }),
          el('p', { class: 'rp-d', text: r[1] }),
          el('div', { style: 'display:flex;gap:.4rem' }, [xl, pdf]),
          el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:.4rem' }, [msg, csv])
        ]));
      });
      root.appendChild(grid);
    });

    if (role() === 'SUPER_ADMIN') root.appendChild(backupSection());
  }

  // ── Full data backup (Super Admin) ───────────────────────────────────
  function backupSection() {
    var box = el('div', { class: 'card rp-backup p-5 space-y-3 mt-6' });
    var info = el('p', { class: 'text-sm text-muted', text: 'Loading database summary…' });
    var msg = el('div');
    var file = el('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', class: 'hidden', id: 'rp-backup-file' });

    fetch(API + '/api/backup/summary', { headers: { Authorization: 'Bearer ' + (token() || '') } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.success) throw new Error(j.message);
        info.textContent = j.data.tables.length + ' tables · ' + j.data.totalRows.toLocaleString('en-IN') + ' records in the database';
      }).catch(function (e) { info.textContent = e.message; });

    var exp = el('button', { class: 'btn-primary', type: 'button' }, [icon('Download', 'w-4 h-4'), ' Export company data (.zip)']);
    exp.id = 'rp-backup-export';
    exp.addEventListener('click', function () {
      exp.setAttribute('disabled', ''); msg.innerHTML = '';
      msg.appendChild(el('p', { class: 'rp-msg', text: 'Preparing the company data file (all records + uploaded photos and documents)… this can take a minute.' }));
      download('/backup/export', 'crm-company-data-' + iso(new Date()) + '.zip').then(function (name) {
        msg.innerHTML = ''; msg.appendChild(el('p', { class: 'rp-msg rp-ok', text: 'Saved as ' + name + '. Keep it somewhere safe — it contains all company data.' }));
      }).catch(function (e) { msg.innerHTML = ''; msg.appendChild(el('p', { class: 'rp-msg rp-err', text: e.message })); })
        .then(function () { exp.removeAttribute('disabled'); });
    });

    var imp = el('button', { class: 'btn-secondary', type: 'button', onclick: function () { file.click(); } }, [icon('Upload', 'w-4 h-4'), ' Import company data…']);
    file.addEventListener('change', function () {
      var f = file.files[0];
      file.value = '';
      if (!f) return;
      if (!confirm('Import "' + f.name + '"?\n\nEvery page gets the data from this file: records are added, records with the same ID are updated to the file’s values, missing tables are created and uploaded photos / documents are restored. Nothing that isn’t in the file is deleted.\n\nTip: export the current data first so you can go back.')) return;
      imp.setAttribute('disabled', ''); msg.innerHTML = '';
      var prog = el('p', { class: 'rp-msg', id: 'rp-backup-progress', text: 'Uploading ' + f.name + '…' });
      msg.appendChild(prog);
      var H = { Authorization: 'Bearer ' + (token() || '') };
      var asJson = function (r) { return r.json().catch(function () { return { success: false, message: 'The server stopped (HTTP ' + r.status + ') — try again.' }; }); };
      /* v11.72: sent in small pieces so the host's upload limit (often 2 MB) never blocks a big backup */
      var id = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '').slice(0, 32);
      fetch(API + '/api/backup/limits', { headers: H }).then(asJson).then(function (lj) {
        var size = (lj && lj.success && lj.data.chunk) || 1024 * 1024;
        var total = Math.max(1, Math.ceil(f.size / size)), i = 0;
        function send() {
          if (i >= total) return Promise.resolve();
          var fd = new FormData();
          fd.append('uploadId', id); fd.append('index', String(i)); fd.append('total', String(total));
          fd.append('chunk', f.slice(i * size, Math.min(f.size, (i + 1) * size)), 'part');
          return fetch(API + '/api/backup/chunk', { method: 'POST', headers: H, body: fd }).then(asJson).then(function (cj) {
            if (!cj.success) throw new Error(cj.message || 'Upload failed');
            i++; prog.textContent = 'Uploading ' + f.name + ' — ' + Math.round(100 * i / total) + '% (' + (Math.min(f.size, i * size) / 1048576).toFixed(1) + ' of ' + (f.size / 1048576).toFixed(1) + ' MB)';
            return send();
          });
        }
        return send().then(function () {
          prog.textContent = 'Uploaded. Importing the data and files… this can take a few minutes — keep this page open.';
          var fd = new FormData(); fd.append('uploadId', id); fd.append('total', String(total));
          return fetch(API + '/api/backup/import', { method: 'POST', headers: H, body: fd }).then(asJson);
        });
      })
        .then(function (j) {
          msg.innerHTML = '';
          if (!j.success) throw new Error(j.message);
          var d = j.data;
          msg.appendChild(el('p', { class: 'rp-msg rp-ok', text: 'Imported ' + d.totalRows.toLocaleString('en-IN') + ' records from the backup of ' + (d.backupDate ? new Date(d.backupDate).toLocaleString('en-IN') : 'unknown date') + '.' }));
          if (d.restoredFiles) msg.appendChild(el('p', { class: 'rp-msg rp-ok', text: d.restoredFiles + ' uploaded files (photos, voice notes, documents) restored.' }));
          if (d.createdTables && d.createdTables.length) msg.appendChild(el('p', { class: 'rp-msg', text: 'Tables created: ' + d.createdTables.join(', ') }));
          if (d.addedColumns && d.addedColumns.length) msg.appendChild(el('p', { class: 'rp-msg', text: 'Columns added: ' + d.addedColumns.join(', ') }));
          if (d.skippedTables && d.skippedTables.length) msg.appendChild(el('p', { class: 'rp-msg', text: 'Skipped (not in this database): ' + d.skippedTables.join(', ') }));
          msg.appendChild(el('table', { class: 'rp-tbl mt-2' }, [el('tbody', {}, d.tables.map(function (t) {
            return el('tr', {}, [el('td', { text: t.table }), el('td', { text: t.rows + ' records' })]);
          }))]));
        }).catch(function (e) { msg.innerHTML = ''; msg.appendChild(el('p', { class: 'rp-msg rp-err', text: e.message })); })
        .then(function () { imp.removeAttribute('disabled'); });
    });

    box.appendChild(el('div', { class: 'flex items-start gap-3' }, [
      el('div', { class: 'rp-ic', style: '--c:#4338ca' }, [icon('Database')]),
      el('div', { class: 'flex-1' }, [
        el('p', { class: 'rp-t', text: 'Company data — export / import' }),
        el('p', { class: 'rp-d', text: 'The whole company in one file: customers, meetings, quotations, orders, price requests, stock, tasks, trials, appointments, attendance, leave, payroll and every other page — plus uploaded photos, voice notes and documents. Import it here (on this or a new CRM) and every page shows the data. Super Admin only.' }),
        info
      ])
    ]));
    box.appendChild(el('div', { class: 'flex gap-2 flex-wrap' }, [exp, imp, file]));
    box.appendChild(el('p', { class: 'rp-warn', text: 'The file includes login data (password hashes) — keep it private. Older .json backups can still be imported (data only, no files).' }));
    box.appendChild(msg);
    return box;
  }

  window.ReportsPage = { mountPage: mount };
})();
