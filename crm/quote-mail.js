/* ══════════════════════════════════════════════════════════════════════
   quote-mail.js — e-mail a quotation (v11.52). Loaded on /quotations/ only.

   ✉ E-mail on every saved quotation (TMS and APJ):
     • the mail is pre-written in the company's wording (Quotation, or Quotation
       confirmation) — To / CC / subject / text can all be changed
     • the quotation PDF is attached; tick catalogues to attach as well
     • it goes to a Manager / Admin / Super Admin for approval first. They check it
       (and can still correct it), then "Approve & send" e-mails it — or send it back
       with a note.
   Approvers see "✉ N mails to approve" at the top of the page (#mail-approvals).
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__quoteMail || !/^\/quotations\/?/.test(location.pathname)) return;
  window.__quoteMail = true;
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function me() { try { return JSON.parse(localStorage.getItem('crm_user') || 'null') || {}; } catch (e) { return {}; } }
  var APPROVER = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'].indexOf(me().role) !== -1;
  function api(method, path, body) {
    var h = { Authorization: 'Bearer ' + token() };
    if (body) h['Content-Type'] = 'application/json';
    return fetch(API + '/api' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.success === false) { var e = new Error((j && j.message) || 'Request failed (' + r.status + ')'); e.data = j; throw e; } return j; });
    });
  }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'value') n.value = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function toast(msg, bad) {
    var t = document.getElementById('qm-toast') || document.body.appendChild(el('div', { id: 'qm-toast' }));
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.style.opacity = '1';
    clearTimeout(t._t); t._t = setTimeout(function () { t.style.opacity = '0'; }, 4500);
  }
  function dt(s) { if (!s) return ''; var d = new Date(String(s).replace(' ', 'T')); return isNaN(d) ? s : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  /* v11.95: the company logo as a data: picture — pasted into Gmail / Outlook web it travels INSIDE the mail
     (a picture from a web link is blocked by Outlook until the customer clicks "show pictures") */
  var logoData = {};
  function preloadLogo(co) {
    co = String(co || 'TMS').toLowerCase();
    if (logoData[co] !== undefined) return Promise.resolve(logoData[co]);
    logoData[co] = null;
    return fetch('/brand/' + co + '-logo.png').then(function (r) { if (!r.ok) throw 0; return r.blob(); })
      .then(function (b) { return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { logoData[co] = String(fr.result); res(logoData[co]); }; fr.onerror = function () { res(null); }; fr.readAsDataURL(b); }); })
      .catch(function () { return null; });
  }
  /* v11.95: the quotation PDF drawn inside the mail window (PDF.js from /vendor/pdfjs) */
  var pdfLibP = null;
  function pdfLib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfLibP) return pdfLibP;
    pdfLibP = new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = '/vendor/pdfjs/pdf.min.js';
      sc.onload = function () { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js'; } catch (e) {} res(window.pdfjsLib); };
      sc.onerror = function () { pdfLibP = null; rej(new Error('Could not load the PDF viewer')); };
      document.head.appendChild(sc);
    });
    return pdfLibP;
  }
  function quotePreview(qid, qno) {
    var url = API + '/api/quotations/' + encodeURIComponent(qid) + '/pdf?inline=1';
    var pages = el('div', { class: 'qm-pv-pages', id: 'qm-preview-pages' }, [el('div', { class: 'qm-pv-msg', text: 'Loading the quotation…' })]);
    var full = el('button', { type: 'button', class: 'qm-btn', 'data-qm-preview-full': '1', text: '⛶ Full screen', onclick: function () {
      if (window.PdfView) window.PdfView.show(url, { title: 'Quotation ' + (qno || ''), fileName: String(qno || 'quotation').replace(/\//g, '-') + '.pdf' });
    } });
    var box = el('details', { class: 'qm-pv', id: 'qm-preview', open: true }, [
      el('summary', {}, [el('b', { text: '👁 Quotation preview' }), el('span', { class: 'sub', style: 'margin:0 0 0 8px', text: 'the PDF that goes with this mail' })]),
      el('div', { style: 'display:flex;justify-content:flex-end;margin:4px 0' }, [window.PdfView ? full : null]), pages]);
    fetch(url, { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || 'Could not make the quotation PDF'); }); return r.arrayBuffer(); })
      .then(function (buf) { return pdfLib().then(function (lib) { return lib.getDocument({ data: buf }).promise; }); })
      .then(function (doc) {
        pages.innerHTML = '';
        var w = Math.max(280, Math.min(pages.clientWidth || 640, 900));
        var chain = Promise.resolve();
        for (var i = 1; i <= Math.min(doc.numPages, 6); i++) (function (n) {
          chain = chain.then(function () { return doc.getPage(n).then(function (pg) {
            var v1 = pg.getViewport({ scale: 1 }), sc = w / v1.width, v = pg.getViewport({ scale: sc * (window.devicePixelRatio || 1) });
            var c = document.createElement('canvas'); c.width = v.width; c.height = v.height; c.style.width = '100%'; c.setAttribute('data-qm-preview-page', String(n));
            pages.appendChild(c);
            return pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
          }); });
        })(i);
        return chain.then(function () { if (doc.numPages > 6) pages.appendChild(el('div', { class: 'qm-pv-msg', text: '… ' + (doc.numPages - 6) + ' more page(s) — press Full screen' })); });
      })
      .catch(function (e) { pages.innerHTML = ''; pages.appendChild(el('div', { class: 'qm-pv-msg', style: 'color:#b91c1c', text: e.message })); });
    return box;
  }
  /* v11.95: photos / files added to the mail — button, paste (screenshot) or drag & drop */
  function extraFilesBox(qid, state, locked) {
    var wrap = el('div', { class: 'qm-extra', id: 'qm-extra' });
    var list = el('div', { class: 'qm-extra-list', id: 'qm-extra-list' });
    var input = el('input', { type: 'file', multiple: true, id: 'qm-extra-file', 'data-no-paste': '1', accept: 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.zip,.dwg,.dxf,.step,.stp,.igs,.iges', style: 'display:none' });
    function thumb(f) {
      var box = el('div', { class: 'qm-x-thumb' }, [el('span', { text: /\.pdf$/i.test(f.fileName) ? '📄' : /\.(xlsx?|csv)$/i.test(f.fileName) ? '📊' : /\.(docx?|txt)$/i.test(f.fileName) ? '📝' : '📎' })]);
      if (/^image\//.test(f.mime || '') || /\.(jpe?g|png|webp|gif)$/i.test(f.fileName)) {
        if (f._local) { box.innerHTML = ''; box.appendChild(el('img', { src: f._local, alt: '' })); }
        else fetch(API + '/api/quote-mail/upload/' + encodeURIComponent(f.id), { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.ok ? r.blob() : null; })
          .then(function (b) { if (b) { f._local = URL.createObjectURL(b); box.innerHTML = ''; box.appendChild(el('img', { src: f._local, alt: '' })); } }).catch(function () {});
      }
      return box;
    }
    function draw() {
      list.innerHTML = '';
      state.extra.forEach(function (f, i) {
        list.appendChild(el('div', { class: 'qm-x', 'data-qm-extra': f.id }, [thumb(f), el('div', { class: 'qm-x-n' }, [el('b', { text: f.fileName }), el('small', { text: kb(f.size || 0) })]),
          locked ? null : el('button', { type: 'button', class: 'qm-x-del', title: 'Remove', 'data-qm-extra-del': f.id, text: '✕', onclick: function () { state.extra.splice(i, 1); draw(); } })]));
      });
      if (!state.extra.length) list.appendChild(el('div', { class: 'sub', style: 'margin:2px 0', text: locked ? 'No photos / files added.' : 'Add photos, drawings or other files — or paste a screenshot (Ctrl+V) or drop files here.' }));
    }
    function upload(files) {
      files = Array.prototype.slice.call(files || []).filter(Boolean);
      if (!files.length) return;
      var fd = new FormData(); fd.append('quotationId', qid);
      files.forEach(function (f, i) { var name = f.name && f.name !== 'image.png' ? f.name : 'photo-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + (i ? '-' + i : '') + '.' + ((f.type || 'image/png').split('/')[1] || 'png'); fd.append('files[]', f, name); });
      var busy = el('div', { class: 'sub', text: 'Uploading ' + files.length + ' file(s)…' }); list.appendChild(busy);
      fetch(API + '/api/quote-mail/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + token() }, body: fd })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || j.success === false) throw new Error(j.message || 'Upload failed'); return j; }); })
        .then(function (j) { (j.data.files || []).forEach(function (f, k) { var src = files[k]; if (src && /^image\//.test(src.type)) f._local = URL.createObjectURL(src); state.extra.push(f); }); draw(); toast(j.message); })
        .catch(function (e) { busy.remove(); toast(e.message, true); });
    }
    input.addEventListener('change', function () { upload(input.files); input.value = ''; });
    if (!locked) {
      wrap.addEventListener('dragover', function (e) { e.preventDefault(); wrap.classList.add('drop'); });
      wrap.addEventListener('dragleave', function () { wrap.classList.remove('drop'); });
      wrap.addEventListener('drop', function (e) { e.preventDefault(); wrap.classList.remove('drop'); upload(e.dataTransfer && e.dataTransfer.files); });
    }
    wrap.appendChild(el('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0 4px' }, [
      el('span', { style: 'font-size:12.5px;color:#64748b', text: 'Photos & files (optional):' }),
      locked ? null : el('button', { type: 'button', class: 'qm-btn', 'data-qm-extra-add': '1', text: '📷 Add photos / files', onclick: function () { input.click(); } }), input]));
    wrap.appendChild(list); draw();
    wrap.__upload = upload;
    return wrap;
  }
  function kb(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  var ST = { PENDING: ['Waiting for approval', '#b45309', '#fef3c7'], REJECTED: ['Sent back', '#b91c1c', '#fee2e2'], APPROVED: ['Approved — open in mail app', '#1d4ed8', '#dbeafe'], SENT: ['E-mailed', '#047857', '#d1fae5'], FAILED: ['Not sent — error', '#b91c1c', '#fee2e2'] };
  function badge(s) { var x = ST[s] || [s, '#475569', '#e2e8f0']; return el('span', { class: 'qm-badge', 'data-qm-status': s, style: 'color:' + x[1] + ';background:' + x[2], text: x[0] }); }

  (function css() {
    var st = document.createElement('style');
    st.textContent = [
      '#qm-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f766e;color:#fff;padding:10px 18px;border-radius:10px;font:600 14px system-ui;z-index:2147483600;opacity:0;transition:opacity .3s;max-width:90vw}',
      '#qm-toast.bad{background:#b91c1c}',
      '.qm-ccbar{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin:-2px 0 8px 78px;font-size:12px}',
      '.qm-chip{border:1px solid #cbd5e1;background:#f8fafc;color:#1e3a8a;border-radius:999px;padding:2px 9px;font:600 12px system-ui;cursor:pointer}.qm-chip.save{background:#1e3a8a;color:#fff;border-color:#1e3a8a}',
      '.qm-sig{margin:8px 0 2px;padding:8px 10px;border:1px dashed #cbd5e1;border-radius:8px;background:#fff;color:#0f172a}.qm-sig-h{font:700 11.5px system-ui;color:#64748b;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px}',
      '.qm-sig-t{white-space:pre-wrap;font:13px/1.4 Calibri,Arial,sans-serif}',
      '.qm-logo-note{display:flex;align-items:center;gap:4px;font-size:12.5px;color:#475569;margin:6px 0 2px;padding:6px 8px;border:1px dashed #cbd5e1;border-radius:8px;background:#fff}',
      '.qm-modal{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:2147483000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 10px}',
      '.qm-dlg{background:#fff;color:#0f172a;border-radius:14px;width:100%;max-width:820px;padding:18px 20px;box-shadow:0 20px 50px rgba(0,0,0,.3);font:14px system-ui,sans-serif}',
      '.dark .qm-dlg{background:#0f172a;color:#e2e8f0}',
      '.qm-dlg h3{margin:0 0 4px;font-size:18px}.qm-dlg .sub{color:#64748b;font-size:12.5px;margin-bottom:12px}',
      '.qm-row{display:grid;grid-template-columns:70px 1fr;gap:8px;align-items:center;margin:6px 0}.qm-row label{font-weight:600;color:#475569;font-size:13px}',
      '.qm-dlg input[type=text],.qm-dlg input[type=email],.qm-dlg textarea,.qm-dlg input[type=search]{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font:14px system-ui;background:transparent;color:inherit}',
      '.qm-dlg textarea{min-height:300px;line-height:1.45;resize:vertical;font-family:system-ui,sans-serif}',
      '.qm-kinds{display:flex;gap:6px;margin-bottom:8px}.qm-kinds button{border:1px solid #cbd5e1;background:transparent;border-radius:999px;padding:5px 12px;font:600 13px system-ui;cursor:pointer;color:inherit}',
      '.qm-kinds button.on{background:#1e3a5f;border-color:#1e3a5f;color:#fff}',
      '.qm-att{border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;margin-top:10px}.qm-att h4{margin:0 0 6px;font-size:13px}',
      '.qm-cats{max-height:170px;overflow:auto;margin-top:6px}.qm-cats label{display:flex;gap:8px;align-items:center;padding:3px 2px;font-size:13px;cursor:pointer}.qm-cats small{color:#64748b;margin-left:auto}',
      '.qm-btns{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px}',
      '.qm-btn{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:8px;padding:8px 14px;font:600 13.5px system-ui;cursor:pointer}',
      '.qm-btn.pri{background:#1e3a5f;border-color:#1e3a5f;color:#fff}.qm-btn.ok{background:#047857;border-color:#047857;color:#fff}.qm-btn.no{color:#b91c1c;border-color:#fca5a5}',
      '.qm-btn:disabled{opacity:.55;cursor:wait}',
      '.qm-pv{border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;margin:8px 0}.qm-pv summary{cursor:pointer;font-size:13px}',
      '.qm-pv-pages{max-height:420px;overflow:auto;background:#e2e8f0;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:8px}.qm-pv-pages canvas{background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.15)}.qm-pv-msg{font-size:13px;color:#475569;padding:10px;text-align:center}',
      '.qm-extra{border-top:1px dashed #e2e8f0;margin-top:8px;padding-top:2px;border-radius:8px}.qm-extra.drop{outline:2px dashed #1e3a5f;background:#eff6ff}',
      '.qm-extra-list{display:flex;flex-wrap:wrap;gap:8px}.qm-x{display:flex;align-items:center;gap:8px;border:1px solid #e2e8f0;border-radius:8px;padding:5px 8px;max-width:100%;min-width:0;background:#fff}.dark .qm-x{background:#0f172a;border-color:#334155}',
      '.qm-x-thumb{width:44px;height:44px;border-radius:6px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none;font-size:20px}.qm-x-thumb img{width:100%;height:100%;object-fit:cover}',
      '.qm-x-n{min-width:0}.qm-x-n b{display:block;font-size:12.5px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.qm-x-n small{color:#64748b;font-size:11.5px}',
      '.qm-x-del{border:0;background:none;color:#b91c1c;font-size:15px;cursor:pointer;padding:2px 4px}',
      '.qm-paste-tip{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483646;background:#1e3a5f;color:#fff;border-radius:12px;padding:12px 16px;max-width:min(560px,92vw);font:14px/1.45 system-ui;box-shadow:0 12px 30px rgba(0,0,0,.35)}.qm-paste-tip b{color:#fde68a}.qm-paste-tip button{margin-top:8px;border:0;border-radius:8px;padding:6px 12px;font:600 13px system-ui;cursor:pointer}',
      '.qm-badge{display:inline-block;border-radius:999px;padding:1px 8px;font:600 11.5px system-ui;margin-left:6px;vertical-align:middle}',
      '.qm-note{background:#fef3c7;color:#92400e;border-radius:8px;padding:8px 10px;font-size:13px;margin:8px 0}',
      '.qm-hist{margin-top:12px;border-top:1px solid #e2e8f0;padding-top:8px;font-size:12.5px;color:#475569}.qm-hist div{padding:2px 0}',
      '#mail-approvals{margin:10px auto 0;max-width:1200px;padding:0 12px}',
      '#mail-approvals .qm-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:#fff7ed;border:1px solid #fdba74;border-radius:12px;padding:10px 14px;font:600 14px system-ui;color:#9a3412;cursor:pointer}',
      '#mail-approvals .qm-list{background:#fff;border:1px solid #e2e8f0;border-radius:12px;margin-top:6px;overflow:hidden}',
      '#mail-approvals .qm-item{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-top:1px solid #f1f5f9;font:13.5px system-ui;color:#0f172a}',
      '#mail-approvals .qm-item:first-child{border-top:0}#mail-approvals .qm-item .grow{flex:1;min-width:220px}#mail-approvals .qm-item small{color:#64748b;display:block}'
    ].join('\n');
    document.head.appendChild(st);
  })();

  // ── the mail dialog: new mail for a quotation, or review / correct an existing one ──
  function openMail(opt) {
    // opt: { quotationId } for a new mail, or { mail } to review / edit one
    var modal = el('div', { class: 'qm-modal' }), dlg = el('div', { class: 'qm-dlg', id: 'qm-dlg' });
    modal.appendChild(dlg);
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.remove(); });
    document.body.appendChild(modal);
    dlg.appendChild(el('div', { text: 'Loading…' }));
    var M = opt.mail || null, kind = M ? M.kind : 'QUOTATION', qid = M ? M.quotationId : opt.quotationId;
    var state = { cats: [], selected: {}, canApprove: APPROVER, info: null, driver: '', extra: M && M.extraFiles ? M.extraFiles.slice() : [] };
    if (M) (M.catalogueIds || []).forEach(function (id) { state.selected[id] = 1; });
    function load(k) {
      return api('GET', '/quote-mail/draft?quotationId=' + encodeURIComponent(qid) + '&kind=' + k).then(function (j) {
        state.cats = j.data.catalogues || []; state.canApprove = j.data.canApprove; state.info = j.data.quotation; state.driver = j.data.driver;
        state.recentCc = j.data.recentCc || []; state.standardCc = j.data.standardCc || ''; state.logo = !!j.data.logo;
        state.senders = j.data.senders || []; state.senderId = j.data.senderId || ''; state.companyName = j.data.companyName || ''; window.__qmCompanyName = state.companyName;
        return j.data.draft;
      });
    }
    var F = {};
    function draw(d) {
      dlg.innerHTML = '';
      if (M && (M.status === 'APPROVED' || M.status === 'SENT')) { sendPanel(dlg, M, function () { modal.remove(); refresh(); }); return; }
      var Q = state.info || {};
      dlg.appendChild(el('h3', { text: '✉ E-mail ' + (Q.quotationNumber || M && M.quotationNumber || '') }));
      dlg.appendChild(el('div', { class: 'sub', text: (Q.customer || (M && M.customer) || '') + ' · ' + (Q.company || (M && M.company) || '') + (M ? ' · by ' + (M.requestedBy || '') : '') }));
      dlg.appendChild(quotePreview(qid, Q.quotationNumber || (M && M.quotationNumber)));
      if (M && M.status === 'REJECTED' && M.reviewNote) dlg.appendChild(el('div', { class: 'qm-note', 'data-qm-reject-note': '1', text: '✖ Sent back by ' + (M.reviewedBy || 'the approver') + ': ' + M.reviewNote + ' — correct it and send again.' }));
      if (M && M.status === 'FAILED' && M.sendError) dlg.appendChild(el('div', { class: 'qm-note', style: 'background:#fee2e2;color:#991b1b', text: '⚠ Could not be sent: ' + M.sendError }));
      if (!M) {
        var kinds = el('div', { class: 'qm-kinds' });
        [['QUOTATION', 'Quotation mail'], ['CONFIRMATION', 'Quotation confirmation']].forEach(function (x) {
          kinds.appendChild(el('button', { type: 'button', class: x[0] === kind ? 'on' : '', 'data-qm-kind': x[0], text: x[1], onclick: function () {
            if (x[0] === kind) return;
            kind = x[0]; load(kind).then(draw).catch(function (e) { toast(e.message, true); });
          } }));
        });
        dlg.appendChild(kinds);
      } else dlg.appendChild(el('div', { class: 'sub', style: 'margin-top:-6px', text: M.kindLabel }));
      function row(label, input) { dlg.appendChild(el('div', { class: 'qm-row' }, [el('label', { text: label }), input])); return input; }
      F.to = row('To', el('input', { type: 'text', id: 'qm-to', value: d.to || '', placeholder: 'customer@company.com (several: separate with commas)' }));
      F.cc = row('CC', el('input', { type: 'text', id: 'qm-cc', value: d.cc || '', placeholder: 'optional' }));
      // v11.80: CC addresses used before — click to add; "Remember CC" keeps them for every mail of this company / kind
      var coName = (Q.company || (M && M.company) || 'TMS'), kindName = kind === 'QUOTATION' ? 'quotation' : 'confirmation';
      var ccBar = el('div', { class: 'qm-ccbar', id: 'qm-cc-bar' });
      function ccChips() {
        ccBar.innerHTML = '';
        var have = F.cc.value.toLowerCase().split(/[,;\s]+/);
        var list = (state.recentCc || []).filter(function (e) { return have.indexOf(e.toLowerCase()) === -1; }).slice(0, 12);
        if (list.length) ccBar.appendChild(el('span', { class: 'sub', text: 'Used before:' }));
        list.forEach(function (e) {
          ccBar.appendChild(el('button', { type: 'button', class: 'qm-chip', 'data-qm-cc-add': e, title: 'Add to CC', text: '+ ' + e, onclick: function () {
            F.cc.value = (F.cc.value.trim() ? F.cc.value.trim().replace(/[,;]\s*$/, '') + ', ' : '') + e; ccChips();
          } }));
        });
        if (state.canApprove) ccBar.appendChild(el('button', { type: 'button', class: 'qm-chip save', 'data-qm-cc-save': '1',
          title: 'These CC addresses come in by themselves in every ' + coName + ' ' + kindName + ' mail', text: '💾 Remember CC for ' + coName + ' ' + kindName + ' mails', onclick: function () {
            api('PUT', '/quote-mail/templates', { company: coName, kind: kind, cc: F.cc.value, ccOnly: 1 }).then(function (j) { toast(j.message); state.standardCc = F.cc.value; }).catch(function (e) { toast(e.message, true); });
          } }));
        if (state.standardCc) ccBar.appendChild(el('span', { class: 'sub', 'data-qm-std-cc': '1', text: '· always CC: ' + state.standardCc }));
      }
      F.cc.addEventListener('input', ccChips);
      dlg.appendChild(ccBar); ccChips();
      // v11.86: "Regards from" — choose who signs the mail; their name, designation, mobile and e-mail go in the
      // Thanks & Regards block and their e-mail in CC
      var autoCc = '';
      if ((state.senders || []).length) {
        var who = el('select', { id: 'qm-from', title: 'The person whose name, mobile and e-mail go under Thanks & Regards' }, state.senders.map(function (u) {
          return el('option', { value: u.id, text: u.name + (u.designation ? ' — ' + u.designation : '') + (u.email ? ' · ' + u.email : ' · (no e-mail on the Users page)') });
        }));
        who.value = state.senderId && state.senders.some(function (u) { return u.id === state.senderId; }) ? state.senderId : state.senders[0].id;
        F.from = row('Regards from', who);
        var cur0 = state.senders.filter(function (u) { return u.id === who.value; })[0];
        autoCc = cur0 && cur0.email ? cur0.email.toLowerCase() : '';
        if (autoCc && autoCc === String(me().email || '').toLowerCase()) autoCc = '';   // my own e-mail stays in CC
        who.onchange = function () {
          var u = state.senders.filter(function (x) { return x.id === who.value; })[0];
          if (!u) return;
          F.body.value = withRegards(F.body.value, regardsFor(u));
          // CC: take out the last signer's e-mail we put in, add this one's
          var list = F.cc.value.split(/[,;\s]+/).filter(Boolean).filter(function (e) { return e.toLowerCase() !== autoCc; });
          autoCc = (u.email || '').toLowerCase();
          var mine = String(me().email || '').toLowerCase();
          if (autoCc && list.map(function (e) { return e.toLowerCase(); }).indexOf(autoCc) === -1) list.push(u.email);
          F.cc.value = list.join(', ');
          if (autoCc === mine) autoCc = '';
          F.cc.dispatchEvent(new Event('input', { bubbles: true }));
          sigPreview();
          toast('Regards from ' + u.name + (u.email ? ' — ' + u.email + ' added to CC' : ' (add their e-mail on the Users page)'));
        };
      }
      F.subject = row('Subject', el('input', { type: 'text', id: 'qm-subject', value: d.subject || '' }));
      F.body = el('textarea', { id: 'qm-body' }); F.body.value = d.body || '';
      dlg.appendChild(F.body);
      // v11.86: the signature as it will look in the mail — the regards with the company logo under it
      var sig = el('div', { class: 'qm-sig', id: 'qm-sig' });
      function sigPreview() {
        var m = /^\s*(thanks\s*&\s*regards|regards|best regards|with regards)[\s\S]*$/im.exec(F.body.value || '');
        sig.innerHTML = '';
        sig.appendChild(el('div', { class: 'qm-sig-h', text: '✍ Signature in the mail' }));
        sig.appendChild(el('div', { class: 'qm-sig-t', text: m ? m[0].trim() : '(no "Thanks & Regards" in the text — the logo goes at the end)' }));
        if (state.logo) sig.appendChild(el('img', { src: '/brand/' + coName.toLowerCase() + '-logo.png', alt: coName + ' logo', 'data-qm-sig-logo': coName, style: 'height:48px;width:auto;display:block;margin-top:6px' }));
      }
      F.body.addEventListener('input', sigPreview);
      dlg.appendChild(sig); sigPreview();
      // attachments
      var att = el('div', { class: 'qm-att' });
      F.pdf = el('input', { type: 'checkbox', id: 'qm-pdf' }); F.pdf.checked = d.attachPdf !== false;
      att.appendChild(el('h4', { text: '📎 Attachments' }));
      att.appendChild(el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:13px' }, [F.pdf, 'Quotation PDF (' + ((Q.quotationNumber || (M && M.quotationNumber) || '').replace(/\//g, '-')) + '.pdf)']));
      var srch = el('input', { type: 'search', placeholder: 'Find a catalogue (brand / title)…', style: 'margin-top:8px' });
      var box = el('div', { class: 'qm-cats', id: 'qm-cats' });
      function cats() {
        box.innerHTML = '';
        var q = srch.value.toLowerCase(), shown = 0;
        state.cats.forEach(function (c) {
          var hay = ((c.brand || '') + ' ' + (c.title || '') + ' ' + (c.docType || '')).toLowerCase();
          if (q && hay.indexOf(q) === -1 && !state.selected[c.id]) return;
          if (++shown > 200) return;
          var cb = el('input', { type: 'checkbox', 'data-qm-cat': c.id }); cb.checked = !!state.selected[c.id];
          cb.onchange = function () { if (cb.checked) state.selected[c.id] = 1; else delete state.selected[c.id]; };
          box.appendChild(el('label', {}, [cb, (c.isLink ? '🔗 ' : '📘 ') + (c.brand ? c.brand + ' — ' : '') + c.title, el('small', { text: c.isLink ? 'link in the mail' : kb(c.size || 0) })]));
        });
        if (!state.cats.length) box.appendChild(el('div', { style: 'color:#64748b;font-size:12.5px', text: 'No catalogues uploaded yet (Catalogues & documents page).' }));
      }
      srch.oninput = cats; cats();
      att.appendChild(el('div', { style: 'font-size:12.5px;color:#64748b;margin-top:6px', text: 'Catalogues (optional):' }));
      att.appendChild(srch); att.appendChild(box);
      var xb = extraFilesBox(qid, state, false);
      att.appendChild(xb);
      // a screenshot pasted anywhere in the mail window (not into the text) is added as a photo
      dlg.addEventListener('paste', function (e) {
        var items = (e.clipboardData && e.clipboardData.files) || [];
        if (!items.length) return;
        if (e.target === F.body || e.target.tagName === 'INPUT') { if (!Array.prototype.some.call(items, function (f) { return /^image\//.test(f.type); })) return; }
        e.preventDefault(); e.stopPropagation(); xb.__upload(items);   // handled here — the page-wide screenshot paste must not add it again
      });
      dlg.appendChild(att);
      dlg.appendChild(el('div', { class: 'sub', style: 'margin:10px 0 0', text: state.canApprove
        ? 'You can approve: then it opens in Gmail / Outlook with everything filled in — you press Send there.'
        : 'It goes to a Manager / Admin / Super Admin for approval. Once approved you get an alert, open it here and it opens in Gmail / Outlook to send.' }));
      var btns = el('div', { class: 'qm-btns' });
      btns.appendChild(el('button', { type: 'button', class: 'qm-btn', text: 'Cancel', onclick: function () { modal.remove(); } }));
      if (state.canApprove && !M) btns.appendChild(el('button', { type: 'button', class: 'qm-btn', 'data-qm-save-tpl': '1', title: 'Use this subject and text as the standard wording for every ' + (Q.company || '') + ' ' + (kind === 'QUOTATION' ? 'quotation' : 'confirmation') + ' mail', text: '💾 Save text & CC for every ' + (Q.company || '') + ' ' + (kind === 'QUOTATION' ? 'quotation' : 'confirmation') + ' mail', onclick: saveTpl }));
      if (M && state.canApprove && M.status !== 'SENT') {
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn no', 'data-qm-reject': '1', text: '✖ Send back…', onclick: reject }));
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn ok', 'data-qm-approve': '1', text: '✔ Approve', onclick: function (e) { submit(e.target, 'approve'); } }));
      } else if (M) {
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn pri', 'data-qm-resubmit': '1', text: 'Save & send for approval again', onclick: function (e) { submit(e.target, 'update'); } }));
      } else {
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn pri', 'data-qm-request': '1', text: 'Send for approval', onclick: function (e) { submit(e.target, 'request'); } }));
        if (state.canApprove) btns.appendChild(el('button', { type: 'button', class: 'qm-btn ok', 'data-qm-sendnow': '1', text: '✔ Approve & open mail app', onclick: function (e) { submit(e.target, 'sendNow'); } }));
      }
      dlg.appendChild(btns);
      var hist = el('div', { class: 'qm-hist' });
      dlg.appendChild(hist);
      api('GET', '/quote-mail?quotationId=' + encodeURIComponent(qid)).then(function (j) {
        var rows = (j.data.mails || []).filter(function (m) { return !M || m.id !== M.id; });
        if (!rows.length) return;
        hist.appendChild(el('b', { text: 'Earlier mails for this quotation' }));
        rows.forEach(function (m) { hist.appendChild(el('div', {}, [m.kindLabel + ' → ' + m.toEmails + ' · ' + dt(m.sentAt || m.createdAt), badge(m.status)])); });
      }).catch(function () {});
    }
    function payload() {
      return { quotationId: qid, kind: kind, to: F.to.value, cc: F.cc.value, subject: F.subject.value, body: F.body.value, attachPdf: F.pdf.checked, catalogueIds: Object.keys(state.selected),
               extraFileIds: state.extra.map(function (f) { return f.id; }) };
    }
    function submit(btn, how) {
      var p = payload();
      if (!p.to.trim()) { toast('Enter the customer’s e-mail address (To).', true); F.to.focus(); return; }
      btn.disabled = true; var old = btn.textContent; btn.textContent = how === 'request' || how === 'update' ? 'Sending…' : 'Approving…';
      var call = how === 'approve' ? api('POST', '/quote-mail/' + M.id + '/approve', p)
        : how === 'update' ? api('PUT', '/quote-mail/' + M.id, p)
        : api('POST', '/quote-mail', Object.assign(p, { sendNow: how === 'sendNow' }));
      call.then(function (j) {
        toast(j.message || 'Done');
        var mm = j.data && j.data.mail;
        // my own mail approved now → straight to the mail app
        if (mm && mm.status === 'APPROVED' && (how === 'sendNow' || mm.requestedById === me().id)) { M = mm; draw(); refresh(); return; }
        modal.remove();
        refresh();
      }).catch(function (e) { btn.disabled = false; btn.textContent = old; toast(e.message, true); if (e.data && e.data.errors && e.data.errors.mail) refresh(); });
    }
    function reject() {
      var note = prompt('What should be corrected? (sent to ' + (M.requestedBy || 'the person') + ')');
      if (note == null) return;
      if (!note.trim()) { toast('Write what should be corrected.', true); return; }
      api('POST', '/quote-mail/' + M.id + '/reject', { note: note }).then(function (j) { modal.remove(); toast(j.message); refresh(); }).catch(function (e) { toast(e.message, true); });
    }
    function saveTpl() {
      var co = (state.info && state.info.company) || 'TMS';
      if (!confirm('Use this subject, text and CC for every ' + co + ' ' + (kind === 'QUOTATION' ? 'quotation' : 'confirmation') + ' mail?\n\nThis customer’s name, Kind Attn, quotation no. / subject and your regards are filled in fresh for each quotation.')) return;
      api('PUT', '/quote-mail/templates', { company: co, kind: kind, subject: F.subject.value, body: F.body.value, cc: F.cc.value, quotationId: qid }).then(function (j) { toast(j.message); }).catch(function (e) { toast(e.message, true); });
    }
    if (M) load(M.kind).then(function () { draw({ to: M.toEmails, cc: M.ccEmails || '', subject: M.subject, body: M.body, attachPdf: M.attachPdf }); }).catch(function (e) { toast(e.message, true); modal.remove(); });
    else load(kind).then(draw).catch(function (e) { toast(e.message, true); modal.remove(); });
  }

  // ── approved mail → Gmail / Outlook with everything filled in; the person presses Send there ──
  function isPhoneApp() { return !!(window.CRMNative && typeof window.CRMNative.composeMail === 'function'); }
  function downloadFile(M, n, name) {
    return fetch(API + '/api/quote-mail/' + M.id + '/file/' + n, { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { if (!r.ok) throw new Error('Could not get ' + name); return r.blob(); })
      .then(function (b) { var u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); });
  }
  function sendPanel(dlg, M, done) {
    dlg.innerHTML = '';
    dlg.appendChild(el('h3', { text: '✉ ' + M.kindLabel + ' — ' + M.quotationNumber }));
    dlg.appendChild(el('div', { class: 'sub', text: (M.customer || '') + ' · approved by ' + (M.reviewedBy || '—') + (M.status === 'SENT' ? ' · e-mailed ' + dt(M.sentAt) : '') }));
    dlg.appendChild(quotePreview(M.quotationId, M.quotationNumber));
    preloadLogo(M.company);
    var info = el('div', { class: 'qm-att', id: 'qm-send-panel' }, [el('div', { text: 'Loading…' })]);
    dlg.appendChild(info);
    var btns = el('div', { class: 'qm-btns' });
    dlg.appendChild(btns);
    api('GET', '/quote-mail/' + M.id + '/compose').then(function (j) {
      var c = j.data.compose; info.innerHTML = '';
      function line(l, v) { info.appendChild(el('div', { class: 'qm-row' }, [el('label', { text: l }), el('div', { text: v || '—' })])); }
      line('To', c.to.join(', ')); line('CC', c.cc.join(', ')); line('Subject', c.subject);
      info.appendChild(el('pre', { id: 'qm-final-body', style: 'white-space:pre-wrap;font:13.5px system-ui;background:rgba(148,163,184,.1);border-radius:8px;padding:10px;margin:8px 0;max-height:260px;overflow:auto', text: c.body }));
      var phone = isPhoneApp();
      // every attachment by name — on a computer each one can be downloaded on its own (a browser may block several at once)
      var attLine = el('div', { style: 'font-size:13px;display:flex;flex-wrap:wrap;gap:6px;align-items:center', id: 'qm-att-list' }, ['📎 ' + (c.files.length ? c.files.length + ' attachment' + (c.files.length > 1 ? 's' : '') + ':' : 'No attachments')]);
      c.files.forEach(function (f, n) {
        attLine.appendChild(phone ? el('span', { style: 'background:#eef2ff;border-radius:6px;padding:2px 8px', text: f.name + ' · ' + kb(f.size || 0) })
          : el('a', { href: '#', 'data-qm-file': String(n), style: 'background:#eef2ff;border-radius:6px;padding:2px 8px;text-decoration:none', title: 'Download this file', text: '⤓ ' + f.name + ' · ' + kb(f.size || 0),
              onclick: function (e) { e.preventDefault(); downloadFile(M, n, f.name).catch(function (x) { toast(x.message, true); }); } }));
      });
      info.appendChild(attLine);
      info.appendChild(el('p', { class: 'sub', style: 'margin:8px 0 0', text: phone
        ? 'Opens Gmail / Outlook (choose one) with To, CC, subject, text and the attachments filled in — check the attachments are there and press Send.'
        : 'Outlook on this laptop: press "📧 Open in Outlook" and click the downloaded file — Outlook opens it as a new mail with the same text' + (c.files.length ? ' and every attachment' : '') + '; you can change the address and edit before Send. ' +
          'Gmail / Outlook in the browser cannot take files from a link: the attachments are downloaded, drag them into the mail before pressing Send.' }));
      function opened() {
        var mark = btns.querySelector('[data-qm-mark-sent]');
        if (mark) { mark.classList.add('ok'); mark.style.outline = '3px solid #86efac'; }
      }
      function enc(x) { return encodeURIComponent(x); }
      var to = c.to.join(','), cc = c.cc.join(',');
      btns.appendChild(el('button', { type: 'button', class: 'qm-btn', text: 'Close', onclick: done }));
      if (phone) {
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn pri', 'data-qm-open-app': '1', text: '✉ Open in mail app (Gmail / Outlook)', onclick: function (e) {
          var b = e.target; b.disabled = true; b.textContent = 'Opening…';
          api('GET', '/quote-mail/' + M.id + '/compose?files=1').then(function (k) {
            window.CRMNative.composeMail(JSON.stringify(k.data.compose));
            b.disabled = false; b.textContent = '✉ Open in mail app again'; opened();
          }).catch(function (x) { b.disabled = false; b.textContent = '✉ Open in mail app (Gmail / Outlook)'; toast(x.message, true); });
        } }));
      } else {
        var dl = function () { c.files.reduce(function (p, f, n) { return p.then(function () { return downloadFile(M, n, f.name); }); }, Promise.resolve()).catch(function (x) { toast(x.message, true); }); };
        // v11.86: web mail cannot take a picture from a link — the text WITH the logo is copied first: paste it in (Ctrl+A, Ctrl+V)
        // v11.95: the text WITH the logo (inside the mail, not a web link) is copied and the new mail opens with an
        // EMPTY message box — press Ctrl+V there. If copying is not allowed, the plain text goes in as before.
        var go = function (urlWithText, urlEmpty, webLogo) { return function () {
          copyWithLogo(c.body, M.company, webLogo).then(function (ok) {
            var u = ok ? urlEmpty : urlWithText;
            window.open(u, '_blank');
            if (ok) pasteTip(); else toast('Could not copy the text with the logo — the text is filled in without it.', true);
            dl(); opened();
          });
        }; };
        // v11.63: Outlook on the laptop — always offered. The mail file opens in Outlook as a NEW mail (not a received one):
        // To / CC / subject / text / attachments all there and all editable; the text is exactly what was approved.
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn ok', 'data-qm-eml': '1', text: '📧 Open in Outlook (laptop app)' + (c.files.length ? ' — with attachments' : ''),
          title: 'Downloads the whole mail' + (c.files.length ? ' with the attachments' : '') + ' (.eml). Open it: the Outlook app shows it as a new mail — change the address, edit, press Send.',
          onclick: function (e) {
            var b = e.target; b.disabled = true;
            fetch(API + '/api/quote-mail/' + M.id + '/eml', { headers: { Authorization: 'Bearer ' + token() } })
              .then(function (r) { if (!r.ok) return r.json().then(function (j) { throw new Error(j.message || 'Could not make the mail file'); }); return r.blob(); })
              .then(function (bl) { var u = URL.createObjectURL(bl), a = document.createElement('a'); a.href = u; a.download = String(M.quotationNumber || 'quotation').replace(/[^A-Za-z0-9._-]+/g, '-') + '-mail.eml'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); toast('Downloaded — click the file (bottom / top of the browser): Outlook opens it as a new mail. Change To / CC, edit, press Send. Tip: in Chrome / Edge open the download menu (⋯) → "Always open files of this type" — next time Outlook opens by itself.'); opened(); })
              .catch(function (x) { toast(x.message, true); }).then(function () { b.disabled = false; });
          } }));
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn', 'data-qm-copy-logo': '1', text: '⧉ Copy mail with logo',
          title: 'For Gmail / Outlook in the browser: copies the text with the ' + (M.company || '') + ' logo under the regards — in the mail press Ctrl+A, then Ctrl+V',
          onclick: function () { copyWithLogo(c.body, M.company, true).then(function (ok) { toast(ok ? 'Copied with the logo — in the mail press Ctrl+A, then Ctrl+V' : 'Could not copy', !ok); }); } }));
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn pri', 'data-qm-gmail': '1', text: 'Open in Gmail',
          onclick: go('https://mail.google.com/mail/?view=cm&fs=1&to=' + enc(to) + (cc ? '&cc=' + enc(cc) : '') + '&su=' + enc(c.subject) + '&body=' + enc(c.body),
                      'https://mail.google.com/mail/?view=cm&fs=1&to=' + enc(to) + (cc ? '&cc=' + enc(cc) : '') + '&su=' + enc(c.subject), true) }));
        // Outlook: the installed app takes mailto links; the two web Outlooks need different addresses
        // (outlook.office.com only works for work / Microsoft 365 accounts — personal accounts got "HTTP ERROR 500").
        var q0 = 'to=' + enc(to) + (cc ? '&cc=' + enc(cc) : '') + '&subject=' + enc(c.subject), q = q0 + '&body=' + enc(c.body);
        btns.appendChild(el('a', { class: 'qm-btn pri', 'data-qm-mailto': '1', style: 'text-decoration:none', text: c.files.length ? 'Mail app (attachments downloaded)' : 'Outlook / mail app on this computer',
          title: 'Opens the Outlook app (or the mail program set on this computer) with To, subject and text — a link cannot carry files, they are downloaded',
          href: 'mailto:' + c.to.map(enc).join(',') + '?' + (cc ? 'cc=' + enc(cc) + '&' : '') + 'subject=' + enc(c.subject) + '&body=' + enc(c.body),
          onclick: function () { dl(); opened(); } }));
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn', 'data-qm-outlook-live': '1', text: 'Outlook.com (web)', title: 'Personal Outlook / Hotmail account in the browser',
          onclick: go('https://outlook.live.com/mail/0/deeplink/compose?' + q, 'https://outlook.live.com/mail/0/deeplink/compose?' + q0) }));
        btns.appendChild(el('button', { type: 'button', class: 'qm-btn', 'data-qm-outlook': '1', text: 'Microsoft 365 Outlook (web)', title: 'Company (work) Outlook account in the browser',
          onclick: go('https://outlook.office.com/mail/0/deeplink/compose?' + q, 'https://outlook.office.com/mail/0/deeplink/compose?' + q0) }));
        if (c.files.length) btns.appendChild(el('button', { type: 'button', class: 'qm-btn', 'data-qm-download': '1', text: '⤓ Attachments only', onclick: dl }));
      }
      if (M.status !== 'SENT') btns.appendChild(el('button', { type: 'button', class: 'qm-btn', 'data-qm-mark-sent': '1', text: '✓ I\'ve sent it', onclick: function (e) {
        e.target.disabled = true;
        api('POST', '/quote-mail/' + M.id + '/sent').then(function (k) { toast(k.message); done(); }).catch(function (x) { e.target.disabled = false; toast(x.message, true); });
      } }));
    }).catch(function (e) { info.innerHTML = ''; info.appendChild(el('div', { text: e.message })); btns.appendChild(el('button', { type: 'button', class: 'qm-btn', text: 'Close', onclick: done })); });
  }
  // v11.86: the Thanks & Regards block for one person (same as the server's)
  function regardsFor(u) {
    var co = '';
    try { co = (document.querySelector('#qm-from') && window.__qmCompanyName) || ''; } catch (e) {}
    return ['Thanks & Regards,', u.name, u.designation, u.phone ? 'Mobile: ' + u.phone : '', u.email ? 'E-mail: ' + u.email : '', window.__qmCompanyName || ''].filter(function (l) { return l && String(l).trim(); }).join('\n');
  }
  function withRegards(body, reg) {
    var m = /^\s*thanks\s*&\s*regards[\s\S]*$/im.exec(body || '');
    return m ? body.slice(0, m.index).replace(/\s+$/, '') + '\n\n' + reg : String(body || '').replace(/\s+$/, '') + '\n\n' + reg;
  }
  // v11.80: the mail text as HTML with the company logo after the regards — pasted into Gmail / Outlook web
  // v11.96: Gmail drops pictures that travel inside pasted text (data:) — for Gmail (and "Copy mail with logo") the logo
  // is the public picture on the API server (/api/quote-mail/logo/tms.png), which Gmail fetches and keeps in the mail.
  // Outlook on the web keeps the inside picture, so it gets that (no "show pictures" click for the customer).
  function webLogoUrl(co) { return API + '/api/quote-mail/logo/' + String(co || 'TMS').toLowerCase() + '.png'; }
  function mailHtml(text, co, webLogo) {
    var esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    var ls = String(text || '').replace(/\r/g, '').split('\n'), at = -1;
    for (var i = ls.length - 1; i >= 0; i--) if (/^\s*(thanks\s*&\s*regards|regards|best regards|with regards)/i.test(ls[i])) { at = i; for (var j = i + 1; j < ls.length && ls[j].trim(); j++) at = j; break; }
    var lsrc = webLogo ? webLogoUrl(co) : (logoData[String(co || 'TMS').toLowerCase()] || webLogoUrl(co));
    var logo = '<img src="' + lsrc + '" alt="' + esc(co || '') + '" height="60" style="height:60px;width:auto;display:block;margin-top:6px;border:0">';
    var out = ls.map(function (l, k) { return esc(l).replace(/ {2,}/g, function (m) { return new Array(m.length).join('&nbsp;') + ' '; }) + '<br>' + (k === at ? logo : ''); }).join('');
    if (at === -1) out += logo;
    return '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000">' + out + '</div>';
  }
  function copyWithLogo(text, co, webLogo) {
    var html = mailHtml(text, co, webLogo);
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write)
      return navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]).then(function () { return true; }, function () { return legacy(); });
    return Promise.resolve(legacy());
    function legacy() {
      var box = el('div', { contenteditable: 'true', style: 'position:fixed;left:-9999px;top:0' }); box.innerHTML = html; document.body.appendChild(box);
      var r = document.createRange(); r.selectNodeContents(box); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} sel.removeAllRanges(); box.remove(); return ok;
    }
  }
  function pasteTip() {
    document.querySelectorAll('.qm-paste-tip').forEach(function (x) { x.remove(); });
    var mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
    var t = el('div', { class: 'qm-paste-tip', role: 'alert', id: 'qm-paste-tip' }, [
      el('div', {}, ['✅ The mail text ', el('b', { text: 'with the logo' }), ' is copied.']),
      el('div', {}, ['In the new mail: click in the empty message box and press ', el('b', { text: mac ? '⌘ + V' : 'Ctrl + V' }), ' — then attach the downloaded files and press Send.']),
      el('button', { type: 'button', text: 'OK', onclick: function () { t.remove(); } })]);
    document.body.appendChild(t);
    setTimeout(function () { if (t.isConnected) t.remove(); }, 25000);
  }
  window.openQuoteMail = openMail;
  window.__qmMailHtml = mailHtml;   // for the tests

  // ── buttons on the saved quotation cards + last mail status ──
  var lastByQ = {};
  function decorate() {
    Array.prototype.forEach.call(document.querySelectorAll('#completed-list button[onclick*="_editQuotation("]'), function (b) {
      var m = /_editQuotation\('([^']+)'\)/.exec(b.getAttribute('onclick') || ''); if (!m) return;
      var id = m[1], wrap = b.parentElement;
      if (!wrap) return;
      var btn = wrap.querySelector('[data-qm-mail]');
      if (!btn) {
        btn = el('button', { type: 'button', class: b.className.replace(/btn-primary/, '').trim() || 'btn', 'data-qm-mail': id, title: 'E-mail this quotation to the customer (after approval)', text: '✉ E-mail',
          style: 'background:#0f766e;color:#fff;border-color:#0f766e', onclick: function () { openMail({ quotationId: id }); } });
        wrap.appendChild(btn);
      }
      var last = lastByQ[id], cur = wrap.querySelector('[data-qm-status]');
      if (last && (!cur || cur.getAttribute('data-qm-status') !== last.status)) { if (cur) cur.remove(); var bd = badge(last.status); bd.title = last.kindLabel + ' → ' + last.toEmails + ' — click to open'; bd.style.cursor = 'pointer'; bd.addEventListener('click', function (lm) { return function (e) { e.stopPropagation(); openMail({ mail: lm }); }; }(last)); wrap.appendChild(bd); }
    });
  }
  // approvals bar (approvers) / my sent-back mails (everyone)
  var bar = null;
  function refresh() {
    api('GET', '/quote-mail').then(function (j) {
      var mails = j.data.mails || [];
      lastByQ = {};
      mails.forEach(function (m) { if (!lastByQ[m.quotationId]) lastByQ[m.quotationId] = m; });
      decorate();
      var mine = function (m) { return m.requestedById === me().id; };
      var todo = mails.filter(function (m) { return (APPROVER && m.status === 'PENDING') || (m.status === 'APPROVED' && (mine(m) || APPROVER)) || (mine(m) && m.status === 'REJECTED'); });
      drawBar(todo);
    }).catch(function () {});
  }
  function drawBar(todo) {
    if (!bar) {
      bar = el('div', { id: 'mail-approvals' });
      var anchor = document.getElementById('company-switcher');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(bar, anchor.nextSibling);
      else { var mn = document.querySelector('main') || document.body; mn.insertBefore(bar, mn.firstChild); }
    }
    bar.innerHTML = '';
    if (!todo.length) { bar.style.display = 'none'; return; }
    bar.style.display = '';
    // v11.95: a short list (up to 3) is shown; a longer one starts folded so the form stays in view
    var open = typeof bar._open === 'boolean' ? bar._open : todo.length <= 3;
    var list = el('div', { class: 'qm-list', style: open ? '' : 'display:none' });
    bar.appendChild(el('div', { class: 'qm-bar', 'data-qm-bar': '1', onclick: function () { bar._open = list.style.display === 'none'; list.style.display = bar._open ? '' : 'none'; } }, [
      (function () {
        var p = todo.filter(function (m) { return m.status === 'PENDING'; }).length, a = todo.filter(function (m) { return m.status === 'APPROVED'; }).length, r = todo.length - p - a;
        return '✉ ' + [p ? p + ' quotation mail' + (p > 1 ? 's' : '') + ' waiting for your approval' : '', a ? a + ' approved — open in Gmail / Outlook to send' : '', r ? r + ' sent back — correct and send again' : ''].filter(Boolean).join(' · ');
      })(),
      el('span', { style: 'margin-left:auto;font-weight:500', text: open ? 'Hide ▴' : 'Show ▾' })
    ]));
    todo.forEach(function (m) {
      list.appendChild(el('div', { class: 'qm-item', 'data-qm-item': m.id }, [
        el('div', { class: 'grow' }, [el('b', { text: m.quotationNumber + ' — ' + (m.customer || '') }), el('small', { text: m.kindLabel + ' → ' + m.toEmails + ' · by ' + (m.requestedBy || '') + ' · ' + dt(m.createdAt) }),
          m.status === 'REJECTED' && m.reviewNote ? el('small', { style: 'color:#b91c1c', text: '✖ ' + m.reviewNote }) : null]),
        badge(m.status),
        el('button', { type: 'button', class: 'qm-btn pri', 'data-qm-review': m.id, text: m.status === 'APPROVED' ? '✉ Open in mail app' : m.status === 'PENDING' ? 'Review' : 'Correct', onclick: function () { openMail({ mail: m }); } })
      ]));
    });
    bar.appendChild(list);
  }
  new MutationObserver(function () { clearTimeout(decorate._t); decorate._t = setTimeout(decorate, 120); }).observe(document.documentElement, { childList: true, subtree: true });
  function start() { refresh(); setInterval(refresh, 120000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
