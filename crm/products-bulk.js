/* v11.80: Products page — tick several products and delete them (Super Admin).
   The Products page is a compiled page, so this adds a tick box to each row of its table,
   a "tick all on this page" box in the header, and a bar with "Delete selected". */
(function () {
  'use strict';
  var API = 'https://api.apjtech.in';
  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function role() { try { return (JSON.parse(localStorage.getItem('crm_user') || 'null') || {}).role || ''; } catch (e) { return ''; } }
  if (!/^\/products\/?$/.test(location.pathname) || role() !== 'SUPER_ADMIN') return;
  var picked = {};   // item code → product name
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (v == null) return; if (k === 'text') n.textContent = v; else if (k === 'style') n.style.cssText = v; else n.setAttribute(k, v); });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function css() {
    if (document.getElementById('pb-css')) return;
    document.head.appendChild(el('style', { id: 'pb-css', text:
      '.pb-pick{width:16px;height:16px;margin-right:.5rem;vertical-align:middle;cursor:pointer;accent-color:#b91c1c}' +
      'tr.pb-on>td{background:#fef2f2 !important}.dark tr.pb-on>td{background:rgba(185,28,28,.15) !important}' +
      '#pb-bar{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;padding:.6rem .9rem;margin:0 0 .6rem;border:1px solid #fca5a5;background:#fef2f2;border-radius:.75rem;color:#7f1d1d;font-size:.85rem}' +
      '.dark #pb-bar{background:rgba(185,28,28,.15);color:#fecaca}#pb-bar button{border:1px solid #fecaca;background:#fff;border-radius:.5rem;padding:.35rem .75rem;font-weight:600;cursor:pointer;font-size:.82rem}' +
      '#pb-bar button.del{color:#b91c1c;margin-left:auto}#pb-bar .codes{color:#991b1b;opacity:.85}'
    }));
  }
  function codeOf(tr) {
    var c = tr.cells && tr.cells[0]; if (!c) return '';
    for (var i = 0; i < c.childNodes.length; i++) { var n = c.childNodes[i]; if (n.nodeType === 3 && n.textContent.trim()) return n.textContent.trim(); }
    return '';
  }
  function table() { return document.querySelector('main table'); }
  function rows() { var t = table(); return t ? Array.prototype.filter.call(t.querySelectorAll('tbody tr'), function (r) { return r.cells.length > 2 && codeOf(r); }) : []; }
  function bar() {
    var t = table(); if (!t) return;
    var host = t.closest('.card') || t.parentElement;
    var b = document.getElementById('pb-bar'), codes = Object.keys(picked);
    if (!codes.length) { if (b) b.remove(); return; }
    if (!b) { b = el('div', { id: 'pb-bar' }); host.parentElement.insertBefore(b, host); }
    b.innerHTML = '';
    b.appendChild(el('b', { id: 'pb-n', text: codes.length + ' product' + (codes.length === 1 ? '' : 's') + ' selected' }));
    b.appendChild(el('span', { class: 'codes', text: codes.slice(0, 6).join(', ') + (codes.length > 6 ? ' …' : '') }));
    var del = el('button', { class: 'del', type: 'button', id: 'pb-delete', text: '🗑 Delete selected (' + codes.length + ')' });
    del.addEventListener('click', remove);
    var clr = el('button', { type: 'button', id: 'pb-clear', text: 'Clear' });
    clr.addEventListener('click', function () { picked = {}; sync(); });
    b.appendChild(del); b.appendChild(clr);
  }
  function remove() {
    var codes = Object.keys(picked);
    if (!codes.length) return;
    var ok = prompt('Delete these ' + codes.length + ' products? This cannot be undone.\n\n' + codes.slice(0, 15).map(function (c) { return '• ' + c + ' — ' + picked[c]; }).join('\n') +
      (codes.length > 15 ? '\n… and ' + (codes.length - 15) + ' more' : '') + '\n\nOld quotations and orders keep the item name and code. Stock items are not deleted (delete them on the Stock page).\n\nType ' + codes.length + ' to confirm:', '');
    if (ok === null) return;
    if (String(ok).trim() !== String(codes.length)) { alert('Not deleted — type ' + codes.length + ' to confirm.'); return; }
    var btn = document.getElementById('pb-delete'); if (btn) { btn.disabled = true; btn.textContent = 'Deleting…'; }
    fetch(API + '/api/products/bulk-delete', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ codes: codes }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (!j.success) throw new Error(j.message || 'Delete failed');
        picked = {};
        try { sessionStorage.setItem('pb-done', j.message); } catch (e) {}
        location.reload();
      }).catch(function (e) { alert(e.message); if (btn) { btn.disabled = false; btn.textContent = '🗑 Delete selected (' + codes.length + ')'; } });
  }
  var noted = false;
  function sync() {
    var t = table(); if (!t) return;
    css();
    if (!noted) { noted = true; setTimeout(done, 300); }   // after the page has finished drawing
    var rs = rows();
    rs.forEach(function (r) {
      var code = codeOf(r), cb = r.querySelector('input.pb-pick');
      if (!cb) {
        cb = el('input', { type: 'checkbox', class: 'pb-pick', 'data-pb': code, 'aria-label': 'Select ' + code, title: 'Tick to delete' });
        cb.addEventListener('click', function (e) { e.stopPropagation(); });
        cb.addEventListener('change', function () { var c2 = codeOf(r); if (cb.checked) picked[c2] = (r.cells[1] && r.cells[1].textContent.trim()) || ''; else delete picked[c2]; sync(); });
        r.cells[0].insertBefore(cb, r.cells[0].firstChild);
      }
      cb.setAttribute('data-pb', code);
      cb.checked = !!picked[code];
      r.classList.toggle('pb-on', !!picked[code]);
    });
    var th = t.querySelector('thead th');
    if (th) {
      var all = th.querySelector('input.pb-pick');
      if (!all) {
        all = el('input', { type: 'checkbox', class: 'pb-pick', id: 'pb-all', title: 'Tick every product on this page', 'aria-label': 'Select all on this page' });
        all.addEventListener('change', function () { rows().forEach(function (r) { var c = codeOf(r); if (all.checked) picked[c] = (r.cells[1] && r.cells[1].textContent.trim()) || ''; else delete picked[c]; }); sync(); });
        th.insertBefore(all, th.firstChild);
      }
      var on = rs.filter(function (r) { return picked[codeOf(r)]; }).length;
      all.checked = on > 0 && on === rs.length; all.indeterminate = on > 0 && on < rs.length;
    }
    bar();
  }
  function done() {
    var m = null; try { m = sessionStorage.getItem('pb-done'); sessionStorage.removeItem('pb-done'); } catch (e) {}
    if (!m) return;
    var t = el('div', { id: 'pb-toast', style: 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#0f766e;color:#fff;padding:.6rem 1rem;border-radius:.6rem;z-index:99999;font-size:.85rem', text: '✓ ' + m });
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 5000);
  }
  var tm = null;
  new MutationObserver(function () { if (tm) return; tm = setTimeout(function () { tm = null; sync(); }, 150); }).observe(document.documentElement, { childList: true, subtree: true });
  function start() { sync(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
