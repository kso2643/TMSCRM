/* quote-sign.js — "Authorised by" and "Designation" on the quotation as pick-lists (v11.64).
   Names = every active user; picking a name fills that person's designation (from their profile /
   the organization chart). Designations = everyone's designations + the usual ones. "✎ Other" lets you
   type anything. The original boxes stay underneath (the quotation code reads them), so loading a
   saved quotation, drafts and the PDF all work as before. */
(function () {
  'use strict';
  if (window.__quoteSign) return;
  window.__quoteSign = true;
  var API = 'https://api.apjtech.in';
  var COMMON = ['Director', 'Managing Director', 'General Manager', 'Sales Manager', 'Sales & Application Engineer', 'Application Engineer', 'Sales Engineer', 'Accounts Manager', 'Purchase Manager'];
  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function setVal(inp, v) {
    var d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(inp, v);
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function look(sel, inp) {
    var cs = getComputedStyle(inp);
    ['backgroundColor', 'color', 'border', 'borderRadius', 'padding', 'fontSize', 'fontFamily', 'height', 'boxSizing'].forEach(function (k) { sel.style[k] = cs[k]; });
    sel.style.width = '100%'; sel.style.cursor = 'pointer';
    // v11.65: the open list is drawn by the browser — on the dark APJ page it was white text on white.
    // Dark page → dark list with light text; light page → dark text on white.
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(inp).color) || [0, 0, 0, 0];
    var lightText = (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) > 150;
    sel.style.colorScheme = lightText ? 'dark' : 'light';
    sel.setAttribute('data-qs-theme', lightText ? 'dark' : 'light');
    if (!document.getElementById('qs-css')) {
      var st = document.createElement('style'); st.id = 'qs-css';
      st.textContent = 'select[data-qs-theme=dark] option{background:#0f2236;color:#e6edf6}select[data-qs-theme=light] option{background:#fff;color:#0f172a}select[data-qs] option:checked{background:#2070c0;color:#fff}';
      document.head.appendChild(st);
    }
  }
  function pick(inp, opts, onPick, label) {
    if (!inp || inp.__qs) return;
    inp.__qs = true;
    var sel = document.createElement('select');
    sel.setAttribute('data-qs', inp.id); sel.setAttribute('aria-label', label);
    function fill() {
      sel.innerHTML = '';
      var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '— Choose —'; sel.appendChild(o0);
      opts().forEach(function (x) { var o = document.createElement('option'); o.value = x.v; o.textContent = x.t || x.v; sel.appendChild(o); });
      var oo = document.createElement('option'); oo.value = '__other'; oo.textContent = '✎ Other — type it'; sel.appendChild(oo);
      sync(true);
    }
    var other = false;
    function sync(force) {
      var v = inp.value.trim(), has = Array.prototype.some.call(sel.options, function (o) { return o.value === v && v; });
      if (has) { if (sel.value !== v) sel.value = v; if (!other || force) { inp.style.display = 'none'; other = false; } }
      else if (v || other) { sel.value = '__other'; inp.style.display = ''; }
      else { sel.value = ''; inp.style.display = 'none'; }
    }
    sel.addEventListener('change', function () {
      if (sel.value === '__other') { other = true; inp.style.display = ''; setVal(inp, ''); inp.focus(); return; }
      other = false; inp.style.display = 'none'; setVal(inp, sel.value);
      if (onPick) onPick(sel.value);
    });
    inp.parentNode.insertBefore(sel, inp);
    look(sel, inp);
    fill();
    setInterval(function () { if (document.activeElement !== inp) sync(false); }, 700);   // a saved quotation / draft loaded into the box
    return { refill: fill, sync: function () { other = false; sync(true); } };
  }
  var people = [];
  function start() {
    var apps = ['app-tms', 'app-apj'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
    if (!apps.length || !token()) return;
    fetch(API + '/api/org-chart', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.json(); }).then(function (j) {
      people = ((j.data && j.data.people) || []).filter(function (p) { return p.name; });
      var desigs = {};
      people.forEach(function (p) { if (p.designation) desigs[p.designation.trim()] = 1; });
      COMMON.forEach(function (d) { desigs[d] = 1; });
      var dList = Object.keys(desigs).sort(function (a, b) { return a.localeCompare(b); });
      apps.forEach(function (app) {
        var nm = app.querySelector('#sign-name'), ds = app.querySelector('#sign-designation');
        var dp = pick(ds, function () { return dList.map(function (d) { return { v: d }; }); }, null, 'Designation of the signatory');
        pick(nm, function () { return people.map(function (p) { return { v: p.name, t: p.name + (p.designation ? ' — ' + p.designation : '') }; }); }, function (name) {
          var p = people.filter(function (x) { return x.name === name; })[0];
          if (p && p.designation && ds) { setVal(ds, p.designation); if (dp) dp.sync(); }
        }, 'Authorised by');
      });
    }).catch(function () { /* boxes stay as they were */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 600); }); else setTimeout(start, 600);
})();
