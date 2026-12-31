/* ══════════════════════════════════════════════════════════════════════
   Site-wide runtime, loaded on every CRM page (React pages and the
   standalone ones alike, next to appointments-reminder-app.js).

   1. Live alerts with sound. Polls GET /api/alerts-feed every 30 s while
      a CRM tab is open and, for anything new that concerns you, plays a
      chime and shows a toast (and a desktop notification if you allowed
      them and the tab is in the background):
        - a task was assigned to you
        - a task you assigned was completed (Super Admin: any task)
        - new price request / your price request was answered
        - new trial request / your trial was approved or rejected /
          a trial was completed
      Pages can react too: a `crm-alert` event is dispatched on window
      with the new events (the Tasks and Trials pages refresh on it).
      Browsers only allow sound after you've clicked somewhere on the page
      once — until then the toast says so.

   2. CRM menu on every page. Pages that keep their own layout and have no
      CRM sidebar (Meetings, Quotations, Payroll…) get a floating "Menu"
      button that slides out the same sidebar (AppShell.drawer()).

   NOTE: part of the hand-patched build. `npm run build` from source will
   not regenerate this file — see DEPLOY-README.md.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__crmGlobal) return;
  window.__crmGlobal = true;

  // ── 0. React page changes are always real page loads — see hard-nav.js (loaded first on the
  //       React pages; added here too in case a page doesn't have it yet).
  if (window.__next_f && !window.__crmHardNav) {
    var hn = document.createElement('script'); hn.src = '/hard-nav.js'; document.head.appendChild(hn);
  }

  var API = 'https://api.apjtech.in';
  var POLL_MS = 30000;
  var path = location.pathname;
  // CRM name + logo (Admin → Notifications & branding) — on every page, the login page too.
  (function loadBrand() {
    if (window.__crmBrand || /^\/trial-sheet(\/|$)/.test(path)) return;
    var me = document.currentScript || document.querySelector('script[src*="crm-global.js"]');
    var v = me && /[?&]v=([^&]+)/.exec(me.getAttribute('src') || '');
    var sc = document.createElement('script');
    sc.src = '/crm-brand.js' + (v ? '?v=' + v[1] : '');
    (document.head || document.documentElement).appendChild(sc);
  })();
  // Theme (Admin → Notifications & branding → 🎨 Theme) — on every page, the login page too.
  (function loadTheme() {
    if (window.CRMTheme || /^\/trial-sheet(\/|$)/.test(path)) return;
    var me = document.currentScript || document.querySelector('script[src*="crm-global.js"]');
    var v = me && /[?&]v=([^&]+)/.exec(me.getAttribute('src') || '');
    var sc = document.createElement('script');
    sc.src = '/crm-theme.js' + (v ? '?v=' + v[1] : '');
    (document.head || document.documentElement).appendChild(sc);
  })();
  // The look (v11.59): APJ + TMS logos in the sidebar (crm-ui.js); the colours are in crm-ui.css (in every page's head).
  (function loadUi() {
    if (window.__crmUi || /^\/(login|trial-sheet)\//.test(path)) return;
    var me = document.currentScript || document.querySelector('script[src*="crm-global.js"]');
    var v = me && /[?&]v=([^&]+)/.exec(me.getAttribute('src') || '');
    var sc = document.createElement('script');
    sc.src = '/crm-ui.js' + (v ? '?v=' + v[1] : '');
    (document.head || document.documentElement).appendChild(sc);
    // v11.61: every form keeps what is typed (drafts) + note boxes: Ctrl+B / I / U and "1." numbering
    ['/crm-drafts.js', '/crm-format.js'].forEach(function (f) {
      var x = document.createElement('script'); x.src = f + (v ? '?v=' + v[1] : '');
      (document.head || document.documentElement).appendChild(x);
    });
    if (!document.querySelector('link[href*="crm-ui.css"]') && !/^\/quotations\//.test(path)) {   // a page without it in its head (the quotation designer keeps its own look)
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/crm-ui.css' + (v ? '?v=' + v[1] : '');
      var th = document.getElementById('crm-theme-css');
      if (th) document.head.insertBefore(l, th); else document.head.appendChild(l);
    }
  })();
  // Excel template + upload (v11.57) on the pages that keep lists of records.
  (function loadBulk() {
    if (window.__bulkImport || !/^\/(vendors|customers|hr|tasks|md-desk|appointments|fuel-expense|accounts|meetings|orders|orders\/supplied|quotations|admin\/users)\/?$/.test(path)) return;
    var me = document.currentScript || document.querySelector('script[src*="crm-global.js"]');
    var v = me && /[?&]v=([^&]+)/.exec(me.getAttribute('src') || '');
    var sc = document.createElement('script');
    sc.src = '/bulk-import.js' + (v ? '?v=' + v[1] : '');
    (document.head || document.documentElement).appendChild(sc);
  })();
  // ── Downloads inside the Android app ───────────────────────────────
  // The app can't save "blob:" files the normal way. Every way a page makes a file — a link with
  // "download", jsPDF / FileSaver saves (they click a link that is never put on the page), window.open
  // of a PDF, a link whose blob is revoked straight after the click — is caught here and handed to
  // the app (CRMNative.saveFile), which puts it in Downloads / APJ CRM and opens it.
  // Lives in the website (not only in the app) so it works with every app version and can be fixed
  // without reinstalling. Setting __crmNative stops the app's older built-in copy (no double saves).
  (function appDownloads() {
    var N = window.CRMNative;
    if (!N || !N.saveFile) return;
    window.__crmNative = 1;
    var keep = {};   // blob URLs the page revokes too early — kept until the save has read them
    var origRevoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = function (u) { if (keep[u]) return; return origRevoke(u); };
    var recent = {};
    function guessName(name, type) {
      name = String(name || '').trim() || 'download';
      if (!/\.[a-z0-9]{2,5}$/i.test(name)) {
        var ext = /pdf/.test(type) ? '.pdf' : /sheet|excel/.test(type) ? '.xlsx' : /png/.test(type) ? '.png' : /jpe?g/.test(type) ? '.jpg' : /zip/.test(type) ? '.zip' : /csv/.test(type) ? '.csv' : '';
        name += ext;
      }
      return name;
    }
    function save(href, name) {
      var k = href + '|' + name, now = Date.now();
      if (recent[k] && now - recent[k] < 2500) return;   // one tap = one file
      recent[k] = now;
      keep[href] = 1;
      fetch(href).then(function (r) { return r.blob(); }).then(function (b) {
        var fr = new FileReader();
        fr.onload = function () { try { N.saveFile(String(fr.result), guessName(name, b.type), b.type || ''); } catch (e) { alert('Could not save the file: ' + e.message); } };
        fr.readAsDataURL(b);
      }).catch(function (e) { alert('Could not save the file: ' + e.message); })
        .then(function () { setTimeout(function () { delete keep[href]; origRevoke(href); }, 60000); });
    }
    function fileHref(h) { return /^(blob|data):/.test(String(h || '')); }
    window.CRMSaveFile = function (blob, name) { save(URL.createObjectURL(blob), name); };
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || !fileHref(a.getAttribute('href'))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      save(a.href, a.getAttribute('download') || a.download);
    }, true);
    var aClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (fileHref(this.href)) { save(this.href, this.getAttribute('download') || this.download); return; }
      return aClick.call(this);
    };
    var aDispatch = HTMLAnchorElement.prototype.dispatchEvent;   // FileSaver.js / jsPDF doc.save()
    HTMLAnchorElement.prototype.dispatchEvent = function (ev) {
      if (ev && ev.type === 'click' && fileHref(this.href) && !this.isConnected) { save(this.href, this.getAttribute('download') || this.download); return true; }
      return aDispatch.call(this, ev);
    };
    var wOpen = window.open;
    window.open = function (u) {
      var s0 = String(u || '');
      if (fileHref(s0)) { save(s0, 'document'); return null; }
      if (s0 === '' || s0 === 'about:blank') {   // "open a window now, put the file in it later"
        var fake = { closed: false, close: function () { fake.closed = true; }, focus: function () {}, document: { write: function () {}, close: function () {} } };
        var loc = { set href(v) { if (fileHref(v)) save(v, 'document'); }, assign: function (v) { if (fileHref(v)) save(v, 'document'); }, replace: function (v) { if (fileHref(v)) save(v, 'document'); } };
        Object.defineProperty(fake, 'location', { get: function () { return loc; }, set: function (v) { if (fileHref(v)) save(String(v), 'document'); } });
        return fake;
      }
      return wOpen.apply(window, arguments);
    };
  })();

  // ── "← Back" button in the top bar of every page (v11.58) ──
  //    Goes back to the page you came from; opened directly (no CRM page before it) → Dashboard.
  (function backButton() {
    function cameFromCrm() {
      try { return document.referrer && new URL(document.referrer).origin === location.origin && new URL(document.referrer).pathname !== location.pathname; } catch (e) { return false; }
    }
    // v11.86: every page — the start pages (Dashboard) only when you came from another CRM page
    if (window.__crmBack || /^\/login\/?$/.test(location.pathname) || (/^\/(dashboard\/?)?$/.test(location.pathname) && !cameFromCrm())) return;
    window.__crmBack = true;
    // a page that already has its own back link (Quotations "← Back", Meetings "← Dashboard")
    function hasOwnBack() {
      if (document.getElementById('cs-back')) return true;
      return Array.prototype.some.call(document.querySelectorAll('a, button'), function (x) {
        if (x.id === 'crm-back') return false;
        var r = x.getBoundingClientRect();
        return r.width && r.top < 140 && /^\s*(←|⟵)\s*(back|dashboard|reports)\b/i.test(x.textContent || '');
      });
    }
    function goBack() {
      if (cameFromCrm() && history.length > 1) history.back();
      else location.href = '/dashboard/';
    }
    function add() {
      if (document.getElementById('crm-back')) return true;
      if (document.getElementById('cs-back')) return true;   // Quotations: its top bar has "← Back" (APJ's own <header> must not get a second one)
      var hd = document.querySelector('header.fixed, header.sticky, header') || document.querySelector('.payroll-nav');
      if (!hd) return hasOwnBack();
      if (!hd.matches('header') && hasOwnBack()) return true;
      var b = document.createElement('button');
      b.id = 'crm-back'; b.type = 'button';
      b.setAttribute('aria-label', 'Back'); b.title = 'Back';
      b.innerHTML = '<span aria-hidden="true" style="font-size:16px;line-height:1">←</span><span class="crm-back-t">Back</span>';
      b.style.cssText = 'display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border-radius:8px;border:1px solid rgba(148,163,184,.55);background:transparent;color:inherit;font-size:13px;font-weight:600;cursor:pointer;flex:0 0 auto';
      b.addEventListener('click', goBack);
      var h1 = hd.querySelector('h1');
      if (h1 && h1.parentNode === hd) hd.insertBefore(b, h1);
      else if (hd.id === 'appbar' || hd.classList.contains('payroll-nav')) { b.style.marginRight = '8px'; hd.insertBefore(b, hd.firstChild); }   // Trial sheet, Payroll tabs
      else hd.insertBefore(b, hd.children[1] || null);
      if (!document.getElementById('crm-back-css')) {
        var st = document.createElement('style'); st.id = 'crm-back-css';
        st.textContent = '#crm-back:hover{background:rgba(148,163,184,.15)}@media (max-width:480px){#crm-back .crm-back-t{display:none}#crm-back{padding:6px 9px}}@media print{#crm-back{display:none}}';
        document.head.appendChild(st);
      }
      return true;
    }
    if (!add()) {
      var mo = new MutationObserver(function () { if (add()) mo.disconnect(); });
      mo.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(function () { mo.disconnect(); }, 20000);
    }
    // React pages redraw the top bar — put the button back if it goes
    setInterval(function () { if (!document.getElementById('crm-back') && !hasOwnBack()) add(); }, 1500);
    // v11.86: no page scrolls sideways on a phone because one wide box sticks out
    if (!document.getElementById('crm-mobile-css')) {
      var mc = document.createElement('style'); mc.id = 'crm-mobile-css';
      mc.textContent = '@media (max-width:760px){html,body{overflow-x:clip;max-width:100%}img{max-width:100%}}';
      (document.head || document.documentElement).appendChild(mc);
    }
  })();

  // ── Photos open in the CRM's viewer (⬇ Download, ↗ Share), not as a download (v11.57) ──
  (function photoViewer() {
    if (window.__crmPhotoViewer) return;
    window.__crmPhotoViewer = true;
    var me = document.currentScript || document.querySelector('script[src*="crm-global.js"]');
    var v = me && /[?&]v=([^&]+)/.exec(me.getAttribute('src') || '');
    var sc = document.createElement('script'); sc.src = '/image-view.js' + (v ? '?v=' + v[1] : '');
    (document.head || document.documentElement).appendChild(sc);
    // remember which page-made file links are photos
    var photos = {};
    var mkUrl = URL.createObjectURL;
    URL.createObjectURL = function (o) {
      var u = mkUrl.apply(URL, arguments);
      try { if (o && /^image\//.test(o.type || '')) photos[u] = o; } catch (e) {}
      return u;
    };
    window.CRMIsPhotoUrl = function (u) { return !!photos[String(u || '')]; };
    var open0 = window.open;
    window.open = function (u) {
      var s0 = String(u || '');
      if (photos[s0] && window.CRMImageView) {
        window.CRMImageView.show({ src: s0, blob: photos[s0], name: photos[s0].name || 'photo' });
        return { closed: false, close: function () {}, focus: function () {}, document: { write: function () {}, close: function () {} }, location: {} };
      }
      return open0.apply(window, arguments);
    };
  })();

  // ── Hosting firewalls that refuse DELETE / PUT / PATCH ("Failed to fetch") ──
  // Every page's delete / edit call to the CRM API goes as POST with "X-HTTP-Method-Override",
  // which the API treats as the real method. Covers fetch() and XMLHttpRequest (axios).
  (function methodOverride() {
    if (window.__crmMethodOverride) return;
    window.__crmMethodOverride = true;
    var OV = { DELETE: 1, PUT: 1, PATCH: 1 };
    function isApi(u) { return /\/api\//.test(String(u || '')) && !/\/api\/payroll\//.test(String(u || '')); }
    // the real method rides in the address (?_method=DELETE): no extra header, so the browser's
    // cross-site pre-flight check stays exactly as for any other save
    function withMethod(u, m) { u = String(u); var h = u.indexOf('#'), tail = h >= 0 ? u.slice(h) : ''; if (h >= 0) u = u.slice(0, h); return u + (u.indexOf('?') >= 0 ? '&' : '?') + '_method=' + m + tail; }
    var of = window.fetch;
    if (of) window.fetch = function (input, init) {
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var m = String((init && init.method) || (input && typeof input !== 'string' && input.method) || 'GET').toUpperCase();
        if (OV[m] && isApi(url)) {
          var hdr = (init && init.headers) || (input && typeof input !== 'string' && input.headers) || undefined;
          init = Object.assign({}, init || {}, { method: 'POST' });
          if (hdr && !init.headers) init.headers = hdr;
          input = withMethod(url, m);
        }
      } catch (e) {}
      return of.call(this, input, init);
    };
    var XHR = window.XMLHttpRequest;
    if (XHR && !XHR.prototype.__crmOv) {
      XHR.prototype.__crmOv = true;
      var open = XHR.prototype.open;
      XHR.prototype.open = function (m, u) {
        var mm = String(m || '').toUpperCase();
        if (OV[mm] && isApi(u)) {
          var args = Array.prototype.slice.call(arguments); args[0] = 'POST'; args[1] = withMethod(u, mm);
          return open.apply(this, args);
        }
        return open.apply(this, arguments);
      };
    }
  })();

  // Android app: signed out → stop the background alerts on the phone.
  try { if (window.CRMNative && window.CRMNative.clearSession && !localStorage.getItem('crm_token')) window.CRMNative.clearSession(); } catch (e) {}
  if (/^\/(login|trial-sheet)(\/|$)/.test(path) || /^\/404/.test(path)) return;

  function token() { try { return localStorage.getItem('crm_token'); } catch (e) { return null; } }
  function user() { try { return JSON.parse(localStorage.getItem('crm_user') || 'null'); } catch (e) { return null; } }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  if (!token()) return;

  // ── 2. menu drawer on pages without a sidebar ───────────────────────
  function hasSidebar() {
    return !!document.getElementById('app-shell-aside') || !!document.querySelector('aside .sidebar-link');
  }
  function loadShell(cb) {
    if (window.AppShell) return cb();
    var sc = document.createElement('script');
    sc.src = '/app-shell.js';
    sc.onload = cb;
    document.head.appendChild(sc);
  }
  // React pages always draw their own sidebar — just a moment after loading,
  // so "no sidebar yet" must not be mistaken for "no sidebar".
  function isReactPage() {
    return !!(window.__next_f || document.querySelector('script[src*="/_next/static/chunks/main-app"]'));
  }
  // If the add-on menu (or the padding it docks with) ever ends up on a page
  // that has its own sidebar, take it away again.
  function dropExtraMenu() {
    if (!document.querySelector('aside .sidebar-link') && !document.getElementById('app-shell-aside')) return;
    var d = document.getElementById('crm-nav-drawer');
    if (d) d.remove();
    var html = document.documentElement;
    if (html.classList.contains('crm-docked') || html.classList.contains('crm-docked-early')) {
      html.classList.remove('crm-docked', 'crm-docked-early');
      html.style.paddingLeft = '';
    }
  }
  function ensureMenu() {
    if (isReactPage()) { dropExtraMenu(); return; }
    if (hasSidebar() || document.getElementById('crm-nav-drawer')) return;
    loadShell(function () { if (window.AppShell && AppShell.drawer && !hasSidebar() && !isReactPage()) AppShell.drawer(); });
  }

  // ── 5. React pages → hand-coded pages always open as a full page ──────
  // Pages like Meetings or Alerts exist both as an old page inside the React
  // app and as the newer hand-coded page. A React link would open the old one
  // (and a refresh the new one), so on React pages any click on such a link is
  // turned into a normal page load.
  var HARD_PAGES = /^\/(meetings|alerts|admin\/reports|admin\/users|admin\/location-history|orders|trials|tasks|appointments|fuel-expense|hr|payroll(\/[a-z-]+)?|quotations|cpr|price-requests|leaves|stock|chat|vendors|attendance|md-desk|accounts|catalogue|projects|tooled-up|machine-accessories|documents|sales-report|internal-meetings|mom|admin\/categories|admin\/notifications|engineer-performance|engineer-notes)\/?$/;
  function hardLinks() {
    if (!window.__next_f) return; // only the compiled React pages need this
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      var u;
      try { u = new URL(a.getAttribute('href'), location.href); } catch (x) { return; }
      if (u.origin !== location.origin || !HARD_PAGES.test(u.pathname)) return;
      e.preventDefault(); e.stopPropagation();
      location.assign(u.pathname.replace(/\/?$/, '/') + u.search + u.hash);
    }, true);
  }

  // ── 3. Products page: Excel template + import ───────────────────────
  // The Products page is part of the compiled React app, so the two buttons
  // are placed next to its "Add product" button (and put back if React
  // re-renders the header). Import is Admin / Super Admin, like the API.
  function isManager() { return ['SUPER_ADMIN', 'ADMIN'].indexOf((user() || {}).role) !== -1; }
  function productButtons() {
    if (!/^\/products\/?$/.test(location.pathname) || !isManager()) return;
    function place() {
      if (document.getElementById('crm-prod-import')) return;
      var add = Array.prototype.filter.call(document.querySelectorAll('button'), function (b) { return /add product/i.test(b.textContent || ''); })[0];
      if (!add || !add.parentNode) return;
      var wrap = document.createElement('span');
      wrap.id = 'crm-prod-import';
      wrap.style.cssText = 'display:inline-flex;gap:8px;margin-right:8px;vertical-align:middle';
      var tpl = document.createElement('button');
      tpl.type = 'button'; tpl.className = 'btn-secondary'; tpl.textContent = '⤓ Excel template';
      tpl.addEventListener('click', function () { downloadTemplate(tpl); });
      var imp = document.createElement('button');
      imp.type = 'button'; imp.className = 'btn-secondary'; imp.textContent = '⤒ Import from Excel';
      imp.addEventListener('click', openImport);
      wrap.appendChild(tpl); wrap.appendChild(imp);
      add.parentNode.insertBefore(wrap, add);
    }
    place();
    new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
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
  // v11.64: Products page — under each price, the last price approved on the Price requests page
  // (put on the price cell as an attribute + style, so the compiled page's own elements are not touched)
  function productApproved() {
    if (!/^\/products\/?$/.test(location.pathname)) return;
    var st = document.createElement('style');
    st.textContent = 'td[data-appr]::after{content:attr(data-appr);display:block;margin-top:2px;font-size:.7rem;font-weight:600;color:#15803d;white-space:pre-line;line-height:1.25}.dark td[data-appr]::after{color:#4ade80}';
    document.head.appendChild(st);
    var got = {}, asked = {}, t = null;
    function codeOf(tr) { var td = tr.cells[0]; if (!td) return ''; var n = td.firstChild; return String(n && n.nodeType === 3 ? n.nodeValue : td.textContent || '').trim().toUpperCase(); }
    function priceCol(table) { var ths = table.querySelectorAll('thead th'); for (var i = 0; i < ths.length; i++) if (/price/i.test(ths[i].textContent)) return i; return -1; }
    function paint() {
      document.querySelectorAll('main table').forEach(function (table) {
        var pc = priceCol(table); if (pc < 0) return;
        table.querySelectorAll('tbody tr').forEach(function (tr) {
          var a = got[codeOf(tr)], td = tr.cells[pc]; if (!td) return;
          if (!a) { if (td.hasAttribute('data-appr')) td.removeAttribute('data-appr'); return; }
          var txt = '✓ Approved ₹' + Number(a.net).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' net' + (a.discount ? '\n(₹' + Number(a.price).toLocaleString('en-IN') + ' − ' + a.discount + '%)' : '');
          if (td.getAttribute('data-appr') !== txt) td.setAttribute('data-appr', txt);
          td.title = 'Approved ' + String(a.at || '').slice(0, 10) + (a.customer ? ' for ' + a.customer : '') + (a.prNo ? ' · ' + a.prNo : '') + (a.leadTime ? ' · lead time ' + a.leadTime : '');
        });
      });
    }
    function scan() {
      var need = [];
      document.querySelectorAll('main table tbody tr').forEach(function (tr) { var c = codeOf(tr); if (c && c.length < 80 && !asked[c]) { asked[c] = 1; need.push(c); } });
      if (!need.length) return paint();
      fetch(API + '/api/price-requests/approved-prices?codes=' + encodeURIComponent(need.slice(0, 400).join(',')), { headers: { Authorization: 'Bearer ' + token() } })
        .then(function (r) { return r.json(); }).then(function (j) { if (j && j.data) Object.assign(got, j.data.prices || {}); paint(); }).catch(function () {});
    }
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 300); }).observe(document.body, { childList: true, subtree: true });
    scan();
  }
  function downloadTemplate(btn) {
    var t = btn.textContent; btn.textContent = 'Downloading…';
    fetch(API + '/api/products/template', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { if (!r.ok) throw new Error('Download failed'); return r.blob(); })
      .then(function (b) { return checkFile(b, 'x.xlsx'); })
      .then(function (b) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'product-upload-template.xlsx';
        document.body.appendChild(a); a.click(); a.remove();
      }).catch(function (e) { alert(e.message); }).then(function () { btn.textContent = t; });
  }
  function openImport() {
    var host = document.createElement('div');
    var sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = '<style>' +
      ':host{all:initial}.bk{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:2147483100;display:flex;align-items:center;justify-content:center;padding:16px;' +
      'font:14px/1.45 Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a}' +
      '.m{background:#fff;border-radius:14px;width:min(520px,100%);max-height:90vh;overflow:auto;padding:22px;box-shadow:0 20px 60px rgba(15,23,42,.35)}' +
      'h2{font-size:18px;margin:0 0 4px}p{margin:0}.mut{color:#64748b;font-size:13px}' +
      '.st{display:flex;gap:12px;margin-top:16px}.n{width:26px;height:26px;border-radius:999px;background:#1e3a5f;color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:13px}' +
      'button{font:inherit;cursor:pointer;border-radius:8px;padding:8px 14px;border:1px solid #cbd5e1;background:#fff;color:#1e3a5f;font-weight:600}' +
      'button.pri{background:#1e3a5f;color:#fff;border-color:#1e3a5f}button[disabled]{opacity:.6;cursor:wait}' +
      '.ft{display:flex;justify-content:flex-end;gap:8px;margin-top:20px}.ok{color:#15803d;font-weight:600}.er{color:#dc2626}' +
      'ul{margin:8px 0 0;padding-left:18px;font-size:13px;color:#92400e;max-height:160px;overflow:auto}' +
      '.fn{font-size:13px;color:#334155;margin-top:6px;word-break:break-all}</style>' +
      '<div class="bk"><div class="m" role="dialog" aria-modal="true" aria-label="Import products from Excel">' +
      '<h2>Import products from Excel</h2><p class="mut">Add new products and update existing ones in one go.</p>' +
      '<div class="st"><div class="n">1</div><div><p><b>Download the template</b> and fill one product per row.</p>' +
      '<p class="mut">Item code and product name are required. An existing item code is updated; a new one is added. Blank cells keep the current value.</p>' +
      '<p style="margin-top:8px"><button type="button" id="tpl">⤓ Download template</button></p></div></div>' +
      '<div class="st"><div class="n">2</div><div><p><b>Upload the filled file</b> (.xlsx or .csv).</p>' +
      '<p style="margin-top:8px"><button type="button" id="pick">Choose file…</button><input type="file" id="f" accept=".xlsx,.csv" hidden></p><p class="fn" id="fn"></p></div></div>' +
      '<div id="res" style="margin-top:14px"></div>' +
      '<div class="ft"><button type="button" id="close">Close</button><button type="button" class="pri" id="go" disabled>Import</button></div></div></div>';
    document.body.appendChild(host);
    var $ = function (id) { return sh.getElementById(id); };
    var file = null, changed = false;
    function close() { host.remove(); if (changed) location.reload(); }
    $('close').addEventListener('click', close);
    sh.querySelector('.bk').addEventListener('click', function (e) { if (e.target.classList.contains('bk')) close(); });
    $('tpl').addEventListener('click', function () { downloadTemplate($('tpl')); });
    $('pick').addEventListener('click', function () { $('f').click(); });
    $('f').addEventListener('change', function () {
      file = $('f').files[0] || null;
      $('fn').textContent = file ? file.name + ' (' + Math.ceil(file.size / 1024) + ' KB)' : '';
      if (file) $('go').removeAttribute('disabled'); else $('go').setAttribute('disabled', '');
    });
    $('go').addEventListener('click', function () {
      if (!file) return;
      var fd = new FormData(); fd.append('file', file);
      $('go').setAttribute('disabled', ''); $('go').textContent = 'Importing…';
      fetch(API + '/api/products/import', { method: 'POST', headers: { Authorization: 'Bearer ' + token() }, body: fd })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var res = $('res'); res.innerHTML = '';
          var p1 = document.createElement('p');
          if (!j.success) { p1.className = 'er'; p1.textContent = j.message; res.appendChild(p1); return; }
          changed = j.data.created + j.data.updated > 0;
          p1.className = 'ok';
          p1.textContent = '✓ ' + j.data.created + ' new product' + (j.data.created === 1 ? '' : 's') + ' added, ' + j.data.updated + ' updated' + (j.data.skipped ? ', ' + j.data.skipped + ' skipped' : '') + '.';
          res.appendChild(p1);
          if (j.data.errors && j.data.errors.length) {
            var ul = document.createElement('ul');
            j.data.errors.forEach(function (x) { var li = document.createElement('li'); li.textContent = x; ul.appendChild(li); });
            res.appendChild(ul);
          }
          if (changed) { var p2 = document.createElement('p'); p2.className = 'mut'; p2.style.marginTop = '8px'; p2.textContent = 'The product list refreshes when you close this window.'; res.appendChild(p2); }
        }).catch(function (e) { $('res').textContent = e.message; })
        .then(function () { $('go').textContent = 'Import'; $('go').removeAttribute('disabled'); });
    });
  }

  // ── 4. Tracking: mandatory location, pings, stationary → break prompt ─
  var STAT_KEY = 'crm_stationary_' + ((user() || {}).id || 'me');
  var STAT_MOVE_M = 150;            // moving more than this resets the "same place" timer
  var STAT_MIN = 30;                // minutes in one place before asking about a break
  var PING_MS = 120000;             // location point every 2 minutes while punched in
  var trk = { punchedIn: false, active: null, watchId: null, last: null, lastPingAt: 0, locOff: false, promptEl: null };

  function metersBetween(a, b) {
    var R = 6371000, p = Math.PI / 180;
    var x = Math.sin((b.lat - a.lat) * p / 2), y = Math.sin((b.lng - a.lng) * p / 2);
    var h = x * x + Math.cos(a.lat * p) * Math.cos(b.lat * p) * y * y;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function statGet() { try { return JSON.parse(lsGet(STAT_KEY) || 'null'); } catch (e) { return null; } }
  function statSet(v) { lsSet(STAT_KEY, JSON.stringify(v)); }
  function post(path, body) {
    return fetch(API + '/api' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.message || 'Request failed'); return j; }); });
  }
  // Location points: each carries the time it was taken. With no network the point is kept on the device
  // (up to 300) and sent with the next one that goes through — so the route and km stay complete (v11.47).
  var PQ_KEY = 'crm_ping_queue';
  function pqGet() { try { return JSON.parse(lsGet(PQ_KEY) || '[]') || []; } catch (e) { return []; } }
  function sendPing(fix) {
    var p = { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, at: fix.t || Date.now() };
    function keep(x) { var q = pqGet(); q.push(x); lsSet(PQ_KEY, JSON.stringify(q.slice(-300))); }
    return post('/attendance/ping', p).then(function () {
      var q = pqGet(); if (!q.length) return;
      lsSet(PQ_KEY, '[]');
      (function next(i) { if (i >= q.length) return; post('/attendance/ping', q[i]).then(function () { next(i + 1); }, function (e) { if (!/Punch in/i.test(e.message || '')) { var rest = q.slice(i); var cur = pqGet(); lsSet(PQ_KEY, JSON.stringify(rest.concat(cur).slice(-300))); } }); })(0);
    }, function (e) { if (!/Punch in|lat and lng/i.test((e && e.message) || '')) keep(p); });
  }

  // 6:30–7:30 pm (grace): a banner on every page to punch out; after 7:30 pm it says the reason will be asked.
  function punchOutReminder() {
    if (!trk.punchedIn || /^\/attendance/.test(location.pathname)) { var o = tRoot && tRoot.querySelector('.outrem'); if (o) o.remove(); return; }
    var d = new Date(), hm = d.getHours() * 60 + d.getMinutes();
    if (hm < 18 * 60 + 30) return;
    var late = hm >= 19 * 60 + 30, key = 'crm_outrem_' + d.toDateString() + (late ? '_late' : '');
    if (lsGet(key)) return;
    var r = tUi(); if (r.querySelector('.outrem')) return;
    var ban = mkEl('div', 'ban outrem', late ? '⏰ It is after 7:30 pm and you are still punched in. Punch out — you will be asked the reason (working late / travelling).' : '🕡 It is punch-out time (6:30 pm, grace till 7:30 pm). Please punch out with your closing odometer.');
    ban.style.background = late ? '#b45309' : '#1e3a5f';
    var go = mkEl('button', '', 'Punch out'); go.addEventListener('click', function () { location.href = '/attendance/'; });
    var later = mkEl('button', '', 'Later'); later.style.background = 'transparent'; later.style.color = '#fff'; later.style.border = '1px solid rgba(255,255,255,.6)';
    later.addEventListener('click', function () { lsSet(key, '1'); ban.remove(); });
    ban.appendChild(go); ban.appendChild(later); r.appendChild(ban);
  }
  setInterval(punchOutReminder, 60000);
  setTimeout(punchOutReminder, 5000);

  function getPos(timeout) {
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) return rej({ code: 2, message: 'This device has no GPS / location support.' });
      navigator.geolocation.getCurrentPosition(function (p) { res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); },
        rej, { enableHighAccuracy: true, timeout: timeout || 15000, maximumAge: 30000 });
    });
  }

  // Punch in / out: the attendance page only waits 5 s for GPS and would send
  // an empty location, which the API now refuses. Intercept the request, get
  // the location properly (15 s, high accuracy) and add it — or explain how to
  // turn location on.
  function installPunchLocationHook() {
    var XHR = window.XMLHttpRequest;
    if (!XHR || XHR.prototype.__crmLocHook) return;
    XHR.prototype.__crmLocHook = true;
    var open = XHR.prototype.open, send = XHR.prototype.send;
    XHR.prototype.open = function (m, u) { this.__crmM = String(m || '').toUpperCase(); this.__crmU = String(u || ''); return open.apply(this, arguments); };
    XHR.prototype.send = function (body) {
      var xhr = this, args = arguments;
      if (xhr.__crmM === 'POST' && /\/api\/attendance\/check(in|out)\b/.test(xhr.__crmU)) {
        var data = {};
        try { data = JSON.parse(body || '{}') || {}; } catch (e) {}
        xhr.addEventListener('load', function () { setTimeout(refreshTracking, 600); });
        if (typeof data.lat !== 'number' || typeof data.lng !== 'number') {
          getPos(15000).then(function (p) {
            data.lat = p.lat; data.lng = p.lng;
            send.call(xhr, JSON.stringify(data));
          }, function (err) {
            locationHelp(/checkin/.test(xhr.__crmU) ? 'in' : 'out', err);
            send.apply(xhr, args); // the API answers "Location is required…"
          });
          return;
        }
      }
      return send.apply(xhr, args);
    };
  }

  // A small overlay host for tracking UI (help dialog, break prompt, break pill, banner).
  var tHost, tRoot;
  function tUi() {
    if (tRoot) { if (!tHost.isConnected) document.body.appendChild(tHost); return tRoot; }
    tHost = document.createElement('div'); tHost.id = 'crm-tracking';
    tRoot = tHost.attachShadow({ mode: 'open' });
    var st = document.createElement('style');
    st.textContent =
      ':host{all:initial}*{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}' +
      '.bk{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:2147483200;display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.m{background:#fff;color:#0f172a;border-radius:16px;width:min(440px,100%);padding:22px;box-shadow:0 24px 60px rgba(15,23,42,.35);font-size:14px;line-height:1.45}' +
      '.m h2{margin:0 0 6px;font-size:18px}.m p{margin:0 0 8px;color:#475569}.m ol{margin:6px 0 0;padding-left:20px;color:#334155}' +
      '.big{font-size:34px;line-height:1;margin-bottom:10px}' +
      '.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}' +
      '.b{font:600 14px/1 inherit;cursor:pointer;border-radius:10px;padding:11px 14px;border:1px solid #cbd5e1;background:#fff;color:#1e3a5f;flex:1;min-width:120px}' +
      '.b:hover{background:#f1f5f9}.b.p{background:#1e3a5f;border-color:#1e3a5f;color:#fff}.b.p:hover{background:#274b78}' +
      '.pill{position:fixed;left:16px;bottom:16px;z-index:2147482500;display:flex;align-items:center;gap:8px;padding:8px 10px 8px 14px;border-radius:999px;' +
      'background:#fff;color:#0f172a;border:1px solid #e2e8f0;box-shadow:0 8px 24px rgba(15,23,42,.18);font-size:13px;font-weight:600}' +
      '.pill.on{background:#fffbeb;border-color:#fcd34d}.pill button{font:600 12px/1 inherit;border:0;border-radius:999px;padding:7px 11px;cursor:pointer;background:#1e3a5f;color:#fff}' +
      '.pill .t{font-variant-numeric:tabular-nums;font-family:ui-monospace,Menlo,monospace}' +
      /* v11.76: in the top bar (a slot is kept for it there, so nothing on the page is covered) */
      '.pill.top{bottom:auto !important;left:auto;box-shadow:none;padding:3px 4px 3px 10px;font-size:12px;height:34px}.pill.top button{padding:6px 10px}' +
      '.pill.top.mini{padding:3px}.pill.top.mini .lbl{display:none}' +
      '.menu{display:flex;gap:6px}.menu button{background:#f1f5f9;color:#1e3a5f}' +
      '.ban{position:fixed;top:0;left:0;right:0;z-index:2147482600;background:#dc2626;color:#fff;font-size:13px;font-weight:600;padding:9px 16px;text-align:center}' +
      '.ban button{margin-left:10px;font:600 12px/1 inherit;border:0;border-radius:6px;padding:6px 10px;background:#fff;color:#b91c1c;cursor:pointer}';
    tRoot.appendChild(st);
    document.body.appendChild(tHost);
    return tRoot;
  }
  function mkEl(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function locationHelp(dir, err) {
    var r = tUi();
    var old = r.querySelector('.help'); if (old) old.remove();
    var bk = mkEl('div', 'bk help');
    var m = mkEl('div', 'm');
    m.setAttribute('role', 'alertdialog');
    m.appendChild(mkEl('div', 'big', '📍'));
    m.appendChild(mkEl('h2', '', 'Turn on location to punch ' + dir));
    m.appendChild(mkEl('p', '', err && err.code === 1
      ? 'This site is not allowed to use your location. Location is required for attendance and live tracking.'
      : 'Your location could not be found. Make sure location (GPS) is switched on, then try again.'));
    var ol = mkEl('ol');
    ['Switch on Location / GPS on your phone or laptop.',
     'Tap the lock 🔒 icon next to the address bar → Site settings → Location → Allow.',
     'Come back to this page and press Punch ' + dir + ' again.'].forEach(function (t) { ol.appendChild(mkEl('li', '', t)); });
    m.appendChild(ol);
    var row = mkEl('div', 'row');
    var retry = mkEl('button', 'b p', 'I turned it on — check again');
    retry.addEventListener('click', function () {
      retry.textContent = 'Checking…';
      getPos(15000).then(function () { retry.textContent = '✓ Location is on — press Punch ' + dir + ' now'; setTimeout(function () { bk.remove(); }, 1500); },
        function () { retry.textContent = 'Still off — try the steps above'; });
    });
    var close = mkEl('button', 'b', 'Close');
    close.addEventListener('click', function () { bk.remove(); });
    row.appendChild(retry); row.appendChild(close); m.appendChild(row);
    bk.appendChild(m); r.appendChild(bk);
  }

  function refreshTracking() {
    if (!token()) return;
    fetch(API + '/api/breaks/today', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.data) return;
        var was = trk.punchedIn;
        trk.punchedIn = j.data.punchedIn;
        trk.active = j.data.active;
        if (trk.active) trk.active.fetchedAt = Date.now();
        if (trk.punchedIn && !was) startWatch();
        if (!trk.punchedIn) { stopWatch(); statSet(null); }
        // Android app: track with the phone's GPS in the background while punched in (also when the app is closed)
        try { if (window.CRMNative && window.CRMNative.setTracking) window.CRMNative.setTracking(!!trk.punchedIn); } catch (e) {}
        renderPill();
      }).catch(function () {});
  }

  function startWatch() {
    if (trk.watchId !== null || !navigator.geolocation) { if (!navigator.geolocation) setLocOff(true); return; }
    trk.watchId = navigator.geolocation.watchPosition(onFix, onFixError, { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 });
  }
  function stopWatch() {
    if (trk.watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(trk.watchId);
    trk.watchId = null; setLocOff(false);
  }
  function onFix(p) {
    var fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, t: Date.now() };
    trk.last = fix;
    setLocOff(false);
    // Location points (the attendance page sends its own; the Android app sends them itself, also
    // when the app is closed): every 30 s while moving, every 2 min when standing still. Vague fixes
    // (> 100 m) are only used when nothing better came for 5 minutes, so the route stays accurate.
    var native = false;
    try { native = !!(window.CRMNative && window.CRMNative.isTracking && window.CRMNative.isTracking()); } catch (e) {}
    var since = Date.now() - trk.lastPingAt;
    var moved = trk.lastSent ? metersBetween(trk.lastSent, fix) : Infinity;
    var good = fix.accuracy <= 100 || since > 5 * 60000;
    if (!native && good && !/^\/attendance/.test(location.pathname) && (since > PING_MS || (since > 30000 && moved > Math.max(50, fix.accuracy)))) {
      trk.lastPingAt = Date.now(); trk.lastSent = fix;
      sendPing(fix);
    }
    // Same place?
    if (fix.accuracy > 300) return; // too vague to judge movement
    var a = statGet();
    if (!a || metersBetween(a, fix) > STAT_MOVE_M) statSet({ lat: fix.lat, lng: fix.lng, t: Date.now(), askAfter: Date.now() + STAT_MIN * 60000 });
    checkStationary();
  }
  function onFixError(err) {
    if (err && (err.code === 1 || err.code === 2)) setLocOff(true);
  }
  function setLocOff(off) {
    if (off === trk.locOff) return;
    trk.locOff = off;
    var r = tUi(), old = r.querySelector('.ban');
    if (old) old.remove();
    if (!off || !trk.punchedIn) return;
    var ban = mkEl('div', 'ban', '📍 Your location is off — live tracking is paused. Turn on Location / GPS and allow this site to use it.');
    var b = mkEl('button', '', 'Retry');
    b.addEventListener('click', function () { stopWatch(); startWatch(); });
    ban.appendChild(b);
    r.appendChild(ban);
    var lf = trk.last || {};
    post('/breaks/stationary', { eventType: 'LOCATION_OFF', lat: lf.lat, lng: lf.lng }).catch(function () {});
  }

  function checkStationary() {
    var a = statGet();
    if (!trk.punchedIn || trk.active || !a || Date.now() < a.askAfter || trk.promptEl) return;
    showBreakPrompt(a);
  }
  function showBreakPrompt(a) {
    var mins = Math.round((Date.now() - a.t) / 60000);
    var r = tUi();
    var bk = mkEl('div', 'bk');
    var m = mkEl('div', 'm');
    m.setAttribute('role', 'alertdialog');
    m.appendChild(mkEl('div', 'big', '☕'));
    m.appendChild(mkEl('h2', '', 'Are you on a break?'));
    m.appendChild(mkEl('p', '', 'You have been at the same place for ' + mins + ' minutes. If you are taking a break, choose which one — your manager sees break times.'));
    var row = mkEl('div', 'row');
    function done() { bk.remove(); trk.promptEl = null; clearTimeout(noAnswer); }
    [['TEA', '☕ Tea break', 'b p'], ['LUNCH', '🍽 Lunch break', 'b p']].forEach(function (o) {
      var b = mkEl('button', o[2], o[1]);
      b.addEventListener('click', function () {
        b.textContent = 'Starting…';
        post('/breaks/start', { type: o[0], trigger: 'AUTO', lat: a.lat, lng: a.lng }).then(function () { done(); refreshTracking(); })
          .catch(function (e) { b.textContent = e.message; });
      });
      row.appendChild(b);
    });
    var w = mkEl('button', 'b', 'No — I’m working here');
    w.addEventListener('click', function () {
      post('/breaks/stationary', { eventType: 'STATIONARY_WORKING', minutes: mins, sinceAt: new Date(a.t).toISOString(), lat: a.lat, lng: a.lng }).catch(function () {});
      a.askAfter = Date.now() + 60 * 60000; statSet(a); // ask again after another hour here
      done();
    });
    row.appendChild(w);
    m.appendChild(row);
    bk.appendChild(m); r.appendChild(bk);
    trk.promptEl = bk;
    chime(typeSound('STATIONARY'));
    try {
      if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        new Notification('Are you on a break?', { body: 'Same place for ' + mins + ' min — tap to choose tea or lunch break.', tag: 'crm-break', icon: '/icons/icon-192x192.png' });
      }
    } catch (e) {}
    // No answer within 10 minutes → let Super Admin know (prompt stays open).
    var noAnswer = setTimeout(function () {
      if (!trk.promptEl) return;
      post('/breaks/stationary', { eventType: 'STATIONARY_NO_RESPONSE', minutes: mins + 10, sinceAt: new Date(a.t).toISOString(), lat: a.lat, lng: a.lng }).catch(function () {});
      a.askAfter = Date.now() + 60 * 60000; statSet(a);
    }, 10 * 60000);
  }

  // Break pill: "Take a break" while working, live timer + "End break" while on one.
  var pillTimer = null;
  function renderPill() {
    var r = tUi(), old = r.querySelector('.pill');
    if (old) old.remove();
    clearInterval(pillTimer);
    if (!trk.punchedIn) return;
    var pill = mkEl('div', 'pill' + (trk.active ? ' on' : ''));
    var sidebarShown = window.innerWidth >= 768 && (document.documentElement.classList.contains('crm-docked') ||
      document.getElementById('app-shell-aside') || document.querySelector('aside .sidebar-link'));
    if (sidebarShown) pill.style.left = '272px';                 // just right of the sidebar
    else if (document.getElementById('crm-nav-drawer')) pill.style.bottom = '70px'; // above the Menu button
    pill.setAttribute('data-base', pill.style.bottom || '16px');
    if (breakSlot()) { pill.classList.add('top'); if (window.innerWidth < 640) pill.classList.add('mini'); }
    if (trk.active) {
      var a = trk.active;
      var label = mkEl('span', '', ''); label.appendChild(mkEl('span', '', a.type === 'LUNCH' ? '🍽 ' : '☕ ')); label.appendChild(mkEl('span', 'lbl', a.type === 'LUNCH' ? 'Lunch break ' : 'Tea break '));
      var t = mkEl('span', 't');
      var base = a.seconds, t0 = a.fetchedAt || Date.now();
      function tick() { var sec = base + Math.floor((Date.now() - t0) / 1000); t.textContent = Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2); }
      tick(); pillTimer = setInterval(tick, 1000);
      var end = mkEl('button', '', 'End break');
      end.addEventListener('click', function () {
        end.textContent = '…';
        post('/breaks/end').then(function () { statSet(null); refreshTracking(); }).catch(function (e) { end.textContent = e.message; });
      });
      label.appendChild(t); pill.appendChild(label); pill.appendChild(end);
    } else {
      var take = mkEl('button', '', ''); take.appendChild(document.createTextNode('☕')); take.appendChild(mkEl('span', 'lbl', ' Take a break')); take.title = 'Take a break';
      take.addEventListener('click', function () {
        pill.innerHTML = '';
        var menu = mkEl('span', 'menu');
        [['TEA', '☕ Tea'], ['LUNCH', '🍽 Lunch']].forEach(function (o) {
          var b = mkEl('button', '', o[1]);
          b.addEventListener('click', function () {
            var p = trk.last || {};
            post('/breaks/start', { type: o[0], trigger: 'MANUAL', lat: p.lat, lng: p.lng }).then(refreshTracking).catch(function (e) { b.textContent = e.message; });
          });
          menu.appendChild(b);
        });
        var x = mkEl('button', '', '✕'); x.style.background = 'transparent'; x.style.color = '#64748b';
        x.addEventListener('click', renderPill);
        menu.appendChild(x);
        pill.appendChild(menu);
        placePill();
      });
      pill.appendChild(take);
    }
    r.appendChild(pill);
    placePill();
  }
  /* v11.76: the break button sits in the top bar, in a slot made next to the bell / quick search,
     so the header items move aside for it and no text on the page is hidden behind it. */
  function breakSlot() {
    var slot = document.getElementById('crm-break-slot');
    if (slot && slot.isConnected && slot.closest('header, #company-switcher, .payroll-nav, .topbar')) return slot;
    if (slot) slot.remove();
    slot = document.createElement('span'); slot.id = 'crm-break-slot';
    slot.style.cssText = 'display:inline-block;flex:none;height:34px;width:0;margin-right:.4rem;vertical-align:middle';
    // v11.85: right next to the theme (☾ / ☀) button in the top bar
    var hdr = Array.prototype.filter.call(document.querySelectorAll('header'), function (h) { var r = h.getBoundingClientRect(); return r.height && r.top < 80; })[0];
    if (hdr) {
      var theme = Array.prototype.filter.call(hdr.querySelectorAll('button'), function (x) {
        return /^[☾☀🌙]$/.test((x.textContent || '').trim()) || x.querySelector('svg.lucide-moon, svg.lucide-sun, svg[class*="moon"], svg[class*="sun"]') || /theme|dark mode|light mode/i.test((x.getAttribute('aria-label') || '') + ' ' + (x.title || ''));
      })[0];
      if (theme) { theme.parentNode.insertBefore(slot, theme); return slot; }
      var qs = Array.prototype.filter.call(hdr.querySelectorAll('button, a'), function (x) { return /Quick search/i.test(x.textContent || '') || x.hasAttribute('data-quick-search'); })[0];
      if (qs) {
        var bell = document.getElementById('crm-bell') || Array.prototype.filter.call(hdr.querySelectorAll('a[href="/alerts/"], a[href="/alerts"]'), function (x) { return !x.closest('nav'); })[0];
        var before = bell && bell.parentNode === qs.parentNode ? bell : qs;
        before.parentNode.insertBefore(slot, before);
        return slot;
      }
    }
    // pages with their own top bar: Quotations (TMS / APJ switch), Payroll tabs, Meetings
    var bar = document.querySelector('#company-switcher .cs-inner') || document.querySelector('.payroll-nav') || document.querySelector('.topbar');
    if (bar && bar.getBoundingClientRect().top < 120) {
      if (!bar.matches('#company-switcher .cs-inner')) slot.style.marginLeft = 'auto';
      else slot.style.marginLeft = '.6rem';
      bar.appendChild(slot);
      return slot;
    }
    return null;
  }
  function placePill() {
    var pl = tRoot && tRoot.querySelector('.pill');
    if (!pl) { var old = document.getElementById('crm-break-slot'); if (old) old.style.width = '0'; return; }
    var slot = breakSlot();
    if (!slot) { pl.classList.remove('top', 'mini'); return; }
    if (!pl.classList.contains('top')) { pl.classList.add('top'); if (window.innerWidth < 640) pl.classList.add('mini'); }
    var w = Math.ceil(pl.getBoundingClientRect().width);
    if (slot.style.width !== w + 'px') slot.style.width = w + 'px';
    var r = slot.getBoundingClientRect();
    pl.style.left = Math.round(r.left) + 'px';
    pl.style.top = Math.round(r.top + (r.height - pl.getBoundingClientRect().height) / 2) + 'px';
  }
  window.addEventListener('resize', function () { var pl = tRoot && tRoot.querySelector('.pill'); if (pl && pl.classList.contains('top')) { pl.classList.toggle('mini', window.innerWidth < 640); placePill(); } });
  // a top bar that scrolls with the page: the button follows it
  var placeRaf = 0;
  window.addEventListener('scroll', function () { if (placeRaf) return; placeRaf = requestAnimationFrame(function () { placeRaf = 0; var pl = tRoot && tRoot.querySelector('.pill'); if (pl && pl.classList.contains('top')) placePill(); }); }, { passive: true, capture: true });

  function startTracking() {
    installPunchLocationHook();
    refreshTracking();
    setInterval(refreshTracking, 60000);
    setInterval(checkStationary, 30000);
    // For testing / other scripts.
    window.CRMTracking = { refresh: refreshTracking, check: checkStationary, state: trk, help: locationHelp, fix: function (lat, lng, acc) { onFix({ coords: { latitude: lat, longitude: lng, accuracy: acc || 10 } }); } };
  }

  // ── 1. alerts ────────────────────────────────────────────────────────
  var u = user() || {};
  var SINCE_KEY = 'crm_alert_since_' + (u.id || 'me');
  var SEEN_KEY = 'crm_alert_seen';
  var SOUND_KEY = 'crm_alert_sound'; // 'off' to mute
  var LOCK_KEY = 'crm_alert_poll_lock';
  var TAB_ID = Math.random().toString(36).slice(2);

  var TYPE_STYLE = {
    APPOINTMENT_REMINDER:   { color: '#d97706', icon: '⏰' },
    PUNCH_REMINDER:         { color: '#dc2626', icon: '🕘' },
    LATE_PUNCH_REQUEST:     { color: '#d97706', icon: '🕘' },
    LATE_PUNCH_DECIDED:     { color: '#0f766e', icon: '🕘' },
    APPOINTMENT_ASSIGNED:   { color: '#4f46e5', icon: '📅' },
    TASK_ASSIGNED:          { color: '#2563eb', icon: '📋' },
    TASK_COMPLETED:         { color: '#16a34a', icon: '✅' },
    PRICE_REQUEST_NEW:      { color: '#d97706', icon: '₹' },
    PRICE_REQUEST_REMINDER: { color: '#dc2626', icon: '⏰' },
    STOCK_LOW:              { color: '#ea580c', icon: '📦' },
    RESTOCK_NEEDED:         { color: '#b45309', icon: '🔁' },
    QUOTE_REMINDER:         { color: '#b45309', icon: '⏰' },
    QUOTE_FOLLOW_DUE:       { color: '#dc2626', icon: '📞' },
    AUTO_PO_NEEDED:         { color: '#7c3aed', icon: '🧾' },
    PO_RAISED:              { color: '#15803d', icon: '🧾' },
    SUPPLY_PENDING:         { color: '#0369a1', icon: '🚚' },
    KEY_LOW_STOCK:          { color: '#dc2626', icon: '⭐' },
    STOCK_CHECK:            { color: '#0d9488', icon: '🗂' },
    PRICE_REQUEST_ANSWERED: { color: '#16a34a', icon: '₹' },
    TRIAL_REQUESTED:        { color: '#7c3aed', icon: '🧪' },
    TRIAL_DECIDED:          { color: '#7c3aed', icon: '🧪' },
    TRIAL_COMPLETED:        { color: '#16a34a', icon: '🧪' },
    TRIAL_PDF:              { color: '#7c3aed', icon: '📄' },
    CHAT_MESSAGE:           { color: '#0284c7', icon: '💬' },
    LEAVE_REQUESTED:        { color: '#db2777', icon: '🌴' },
    LEAVE_DECIDED:          { color: '#db2777', icon: '🌴' },
    BREAK_STARTED:          { color: '#a16207', icon: '☕' },
    STATIONARY:             { color: '#d97706', icon: '⏸' },
    LOCATION_OFF:           { color: '#dc2626', icon: '📵' },
    CHANGE_NOTICE:          { color: '#7c3aed', icon: '✎' },
    PETTY_CASH_LOW:         { color: '#dc2626', icon: '💵' }
  };

  // ── Notification settings (Admin → Notifications & branding) ─────────
  // Per alert type: off, its own sound, no phone / desktop notification, or the
  // title / text rewritten ({title} {body} {name} are filled in). Kept on this
  // device and refreshed every few minutes, so a change applies on every page.
  var NSET_KEY = 'crm_notify_settings';
  var NMINE_KEY = 'crm_notify_mine_' + ((user() || {}).id || 'me');
  var nset = {}, nmine = {};   // company settings, and this person's own sounds (override the company sound)
  try { nset = JSON.parse(lsGet(NSET_KEY) || '{}') || {}; } catch (e) {}
  try { nmine = JSON.parse(lsGet(NMINE_KEY) || '{}') || {}; } catch (e) {}
  function loadNotifySettings() {
    if (!token()) return;
    fetch(API + '/api/app-settings', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.data || !j.data.notifications) return;
        nset = j.data.notifications || {}; lsSet(NSET_KEY, JSON.stringify(nset));
        nmine = j.data.mine || {}; lsSet(NMINE_KEY, JSON.stringify(nmine));
        nativeSession();
      })
      .catch(function () {});
  }
  // Android app: the phone keeps showing alerts (WhatsApp-style) when the app is closed —
  // it needs the login and the notification settings (AlertService in the app).
  function nativeSession() {
    try {
      var N = window.CRMNative;
      if (!N || !N.setSession || !token()) return;
      N.setSession(token(), String((user() || {}).id || ''), brandName(), JSON.stringify({ n: nset, m: nmine }));
    } catch (e) {}
  }
  // Android app: if notifications or background running are not allowed, alerts can't reach the
  // phone while the app is closed — say so once a day, with a link to fix it.
  function phoneAlertNudge() {
    try {
      var N = window.CRMNative;
      if (!N || !N.alertStatus || /^\/admin\/notifications/.test(location.pathname)) return;
      var st = JSON.parse(N.alertStatus() || '{}');
      if (st.notifications !== false && st.background !== false) return;
      var key = 'crm_phone_nudge', today = new Date().toDateString();
      if (lsGet(key) === today) return;
      lsSet(key, today);
      var bar = document.createElement('div');
      bar.id = 'crm-phone-nudge';
      bar.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483645;background:#7c2d12;color:#fff;border-radius:12px;padding:12px 14px;font:500 14px system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center;justify-content:space-between';
      var t = document.createElement('span');
      t.textContent = '📵 Alerts can’t reach this phone when the app is closed. ' + (st.notifications === false ? 'Notifications are off.' : 'Allow the app to run in the background.');
      var go = document.createElement('a'); go.href = '/admin/notifications/'; go.textContent = 'Fix now';
      go.style.cssText = 'background:#fff;color:#7c2d12;border-radius:8px;padding:6px 10px;font-weight:700;white-space:nowrap';
      var x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Close'); x.style.cssText = 'background:none;border:0;color:#fff;font-size:16px';
      x.onclick = function () { bar.remove(); };
      bar.appendChild(t); bar.appendChild(go); bar.appendChild(x);
      document.body.appendChild(bar);
    } catch (e) {}
  }
  function brandName() { try { return (window.CRMBrand && window.CRMBrand.get().name) || 'APJ CRM'; } catch (e) { return 'APJ CRM'; } }
  function fillTpl(tpl, ev) {
    return String(tpl).replace(/\{title\}/g, ev.title || '').replace(/\{body\}/g, ev.body || '').replace(/\{name\}/g, brandName());
  }
  // The alert as the settings say it should look — or null when that type is turned off.
  function applyRule(ev) {
    var r = ev && nset[ev.type], mine = ev && nmine[ev.type];
    if (!r && !mine) return ev;
    r = r || {};
    if (r.on === false) return null;
    var out = {};
    for (var k in ev) if (Object.prototype.hasOwnProperty.call(ev, k)) out[k] = ev[k];
    if (r.title) out.title = fillTpl(r.title, ev);
    if (r.body) out.body = fillTpl(r.body, ev);
    if (r.sound) out.sound = r.sound;
    if (mine && mine !== 'default') out.sound = mine;   // the person's own choice wins
    if (r.push === false) out.noPush = true;
    return out;
  }
  function typeSound(type) { var r = nset[type]; return r && r.on === false ? 'none' : nmine[type] || (r && r.sound) || 'chime'; }
  var SOUND_RANK = ['alarm', 'urgent', 'bell', 'ding', 'chime', 'pop', 'soft'];
  function soundOf(ev) { return ev.sound || (isUrgent(ev) ? 'urgent' : 'chime'); }
  // Several alerts at once play one sound: the strongest of them.
  function soundFor(evs) {
    var best = null;
    evs.forEach(function (ev) {
      var s = soundOf(ev);
      if (s === 'none') return;
      if (best === null || SOUND_RANK.indexOf(s) < SOUND_RANK.indexOf(best)) best = s;
    });
    return best || 'none';
  }

  // Sound: every alert chimes (WebAudio, no audio file needed). Urgent ones
  // (urgent tasks / price requests, punch-in, location off, out of stock…)
  // play a louder three-note chime. Browsers only allow sound after the first
  // click / tap on the page: a chime that arrives before that is kept and
  // played at that first touch, so no alert is silent.
  var audioCtx = null, audioUnlocked = false, pendingChime = null, lastChimeAt = 0;
  var URGENT_TYPES = { PUNCH_REMINDER: 1, LOCATION_OFF: 1, LATE_PUNCH_REQUEST: 1, RESTOCK_NEEDED: 0 };
  function isUrgent(ev) {
    if (!ev) return false;
    if (URGENT_TYPES[ev.type]) return true;
    return /urgent|out of stock|overdue/i.test((ev.title || '') + ' ' + (ev.body || ''));
  }
  function unlockAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      audioUnlocked = true;
      refreshSoundHint();
      if (pendingChime) { var lv = pendingChime; pendingChime = null; setTimeout(function () { chime(lv); }, 60); }
    } catch (e) {}
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { window.addEventListener(ev, unlockAudio, { passive: true }); });
  // Sites the browser already lets play sound (used before) start unlocked.
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'running') audioUnlocked = true;
  } catch (e) {}
  // In the Android app the phone plays its own notification sound (web audio is often blocked there).
  function nativeApp() { try { return !!(window.CRMNative && window.CRMNative.playSound); } catch (e) { return false; } }
  // The alert sounds: [frequency, start s, volume, fade s] per note, and the wave shape.
  // The Android app plays the same sounds (apps/android res/raw/snd_*.wav).
  var SOUNDS = {
    chime:  { wave: 'sine',     notes: [[880, 0, 0.25, 0.45], [1318.5, 0.16, 0.25, 0.45]] },
    urgent: { wave: 'triangle', notes: [[988, 0, 0.32, 0.45], [1319, 0.18, 0.32, 0.45], [1568, 0.36, 0.34, 0.45], [1319, 0.7, 0.3, 0.45], [1568, 0.88, 0.32, 0.45]] },
    bell:   { wave: 'sine',     notes: [[1046.5, 0, 0.3, 1.4], [2093, 0, 0.08, 0.8], [523.25, 0, 0.1, 1.4]] },
    ding:   { wave: 'sine',     notes: [[1568, 0, 0.3, 0.8]] },
    pop:    { wave: 'sine',     notes: [[520, 0, 0.35, 0.12], [780, 0.09, 0.25, 0.14]] },
    alarm:  { wave: 'square',   notes: [[880, 0, 0.12, 0.2], [660, 0.22, 0.12, 0.2], [880, 0.44, 0.12, 0.2], [660, 0.66, 0.12, 0.2], [880, 0.88, 0.12, 0.2], [660, 1.1, 0.12, 0.2]] },
    soft:   { wave: 'sine',     notes: [[523.25, 0, 0.12, 0.6], [659.25, 0.22, 0.12, 0.6]] }
  };
  var STRONG = { urgent: 1, alarm: 1 };
  function normSound(s) { return s === 'normal' || s === 'default' || !s ? 'chime' : s; }
  function chime(level, force) {
    if (!force && lsGet(SOUND_KEY) === 'off') return;
    level = normSound(level);
    if (level === 'none') return;
    if (!SOUNDS[level]) level = 'chime';
    if (nativeApp()) {
      try { if (window.CRMNative.playSoundType) window.CRMNative.playSoundType(level); else window.CRMNative.playSound(STRONG[level] ? 'urgent' : 'normal'); } catch (e) {}
      return;
    }
    if (!audioCtx || !audioUnlocked || audioCtx.state !== 'running') {
      if (audioCtx && audioCtx.state === 'suspended') { try { audioCtx.resume(); } catch (e) {} }
      if (!audioCtx || audioCtx.state !== 'running') { if (!pendingChime || SOUND_RANK.indexOf(level) < SOUND_RANK.indexOf(pendingChime)) pendingChime = level; return; }
    }
    var now = Date.now();
    if (!force && now - lastChimeAt < 1500) return; // two alerts at once = one sound
    lastChimeAt = now;
    try {
      var t0 = audioCtx.currentTime, snd = SOUNDS[level];
      snd.notes.forEach(function (n) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = snd.wave; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t0 + n[1]);
        g.gain.exponentialRampToValueAtTime(n[2], t0 + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + n[3]);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0 + n[1]); o.stop(t0 + n[1] + n[3] + 0.05);
      });
      try { if (navigator.vibrate) navigator.vibrate(STRONG[level] ? [180, 80, 180] : 120); } catch (e) {}
    } catch (e) {}
  }

  // Toasts live in a Shadow DOM so page CSS can't touch them.
  var host, box, hintEl, hidden = 0;
  // Sit above a page's sticky bottom button bar (e.g. the Trials save/submit
  // bar) — checked continuously since pages render that bar after alerts arrive.
  setInterval(function () {
    // The break pill (and alerts) also step up over a page's sticky bottom bar
    // (Price requests "Raise request", CPR "Save review", Trials).
    var bar = null;
    document.querySelectorAll('.pr-foot, .cp-save, .trl-bar').forEach(function (b) {
      var r = b.getBoundingClientRect();
      if (r.height && r.bottom > window.innerHeight - 40 && r.top < window.innerHeight) bar = r;
    });
    var pl = tRoot && tRoot.querySelector('.pill');
    if (pl && (pl.classList.contains('top') || breakSlot())) { placePill(); pl = null; }
    if (pl) {
      var base = parseInt(pl.getAttribute('data-base') || '16', 10);
      pl.style.bottom = (bar ? Math.max(base, Math.ceil(window.innerHeight - bar.top) + 10) : base) + 'px';
    }
    if (!box) return;
    // ...and above the Save/Cancel footer of an open form drawer (Meetings, CPR).
    var foot = document.querySelector('.drawer-backdrop:not(.is-hidden) .drawer-footer, .cp-back .cp-df');
    box.style.bottom = foot ? (Math.ceil(foot.getBoundingClientRect().height) + 16) + 'px'
      : bar ? (Math.ceil(window.innerHeight - bar.top) + 12) + 'px' : '16px';
    // While a form drawer is open only the newest alert shows, so the stack
    // doesn't cover the form; the rest come back when the drawer closes.
    box.classList.toggle('compact', !!foot);
  }, 700);
  function ensureBox() {
    if (box) { if (!host.isConnected) document.body.appendChild(host); return; }
    host = document.createElement('div');
    host.id = 'crm-alerts';
    var sh = host.attachShadow({ mode: 'open' });
    var st = document.createElement('style');
    st.textContent =
      ':host{all:initial}' +
      '.box{position:fixed;bottom:16px;right:16px;z-index:2147483000;display:flex;flex-direction:column;gap:10px;width:min(360px,calc(100vw - 32px));' +
      'max-height:calc(100vh - 32px);overflow-y:auto;' +
      'font:14px/1.4 Inter,system-ui,-apple-system,Segoe UI,sans-serif;pointer-events:none}.box>*{pointer-events:auto}' +
      '.t{background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-left:4px solid var(--c);border-radius:12px;padding:12px 12px 10px 14px;' +
      'box-shadow:0 12px 32px rgba(15,23,42,.18);animation:in .25s ease-out}' +
      '@keyframes in{from{transform:translateY(16px);opacity:0}to{transform:none;opacity:1}}' +
      '.t.out{transition:opacity .2s ease,transform .2s ease;opacity:0;transform:translateX(24px)}' +
      '@media (prefers-reduced-motion:reduce){.t{animation:none}.t.out{transition:none}}' +
      '.h{display:flex;align-items:flex-start;gap:10px}.ic{width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;' +
      'background:color-mix(in srgb,var(--c) 14%,#fff);color:var(--c);font-weight:700;flex-shrink:0}' +
      '.tt{font-weight:600;font-size:14px}.bd{color:#475569;font-size:13px;margin-top:2px;word-break:break-word}' +
      '.x{margin-left:auto;border:0;background:none;color:#94a3b8;font-size:16px;cursor:pointer;line-height:1;padding:2px 4px}.x:hover{color:#0f172a}' +
      '.ft{display:flex;gap:12px;align-items:center;margin-top:8px;padding-left:38px}' +
      '.a{font-size:12.5px;font-weight:600;color:#1e3a5f;text-decoration:none;cursor:pointer;background:none;border:0;padding:0}' +
      '.a:hover{text-decoration:underline}.muted{font-size:12px;color:#94a3b8}' +
      '.bar{display:flex;justify-content:space-between;gap:8px;align-items:center;background:#0f172a;color:#e2e8f0;border-radius:10px;padding:8px 12px;font-size:12.5px}' +
      '.bar .a{color:#93c5fd}' +
      '.box.compact .bar,.box.compact .more,.box.compact .t~.t{display:none!important}' +
      '.dark .t{background:#0f172a;color:#f1f5f9;border-color:#334155}.dark .bd{color:#cbd5e1}.dark .a{color:#93c5fd}';
    box = document.createElement('div');
    box.className = 'box' + (document.documentElement.classList.contains('dark') ? ' dark' : '');
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Notifications');
    box.setAttribute('aria-live', 'polite');
    sh.appendChild(st); sh.appendChild(box);
    document.body.appendChild(host);
  }
  function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function refreshSoundHint() {
    if (!box) return;
    box.querySelectorAll('.more').forEach(function (m) { m.remove(); });
    if (!box.querySelector('.t')) hidden = 0;
    if (hintEl && hintEl.parentNode) hintEl.parentNode.removeChild(hintEl);
    hintEl = null;
    var toasts = box.querySelectorAll('.t').length;
    if (!toasts) return;
    if (hidden) {
      var more = mk('a', 'a', '+' + hidden + ' more alert' + (hidden === 1 ? '' : 's') + ' — see all');
      more.href = '/alerts/';
      more.style.cssText = 'display:block;text-align:right;font-size:12px';
      box.appendChild(more);
      more.className = 'a more';
    }
    var muted = lsGet(SOUND_KEY) === 'off';
    var needClick = !audioUnlocked && !muted && !nativeApp();
    var canAsk = !nativeApp() && 'Notification' in window && Notification.permission === 'default';
    hintEl = mk('div', 'bar');
    hintEl.appendChild(mk('span', '', muted ? '🔇 Sound is off' : needClick ? '🔈 Click anywhere on the page to turn on alert sounds' : '🔔 Alert sounds on'));
    var acts = mk('span');
    var snd = mk('button', 'a', muted ? 'Turn sound on' : 'Mute');
    snd.addEventListener('click', function () { lsSet(SOUND_KEY, muted ? 'on' : 'off'); unlockAudio(); refreshSoundHint(); });
    acts.appendChild(snd);
    if (canAsk) {
      var dn = mk('button', 'a', 'Desktop alerts');
      dn.style.marginLeft = '10px';
      dn.addEventListener('click', function () { Notification.requestPermission().then(refreshSoundHint); });
      acts.appendChild(dn);
    }
    var all = mk('button', 'a', toasts > 1 ? 'Dismiss all' : 'Dismiss');
    all.style.marginLeft = '10px';
    all.setAttribute('data-dismiss-all', '1');
    all.addEventListener('click', function () { box.querySelectorAll('.t').forEach(function (t) { closeToast(t, 'all'); t.remove(); }); hidden = 0; markAllRead(); refreshSoundHint(); });
    acts.appendChild(all);
    hintEl.appendChild(acts);
    box.insertBefore(hintEl, box.firstChild);
  }

  // v11.57: alerts dismissed here stay dismissed (2 days, on this device) — reminders made in the
  // browser (appointments, punch in) used to come straight back on the next check.
  var DISMISS_KEY = 'crm_dismissed_alerts';
  function dismissedMap() { try { var m = JSON.parse(lsGet(DISMISS_KEY) || '{}') || {}, now = Date.now(), out = {}; Object.keys(m).forEach(function (k) { if (now - m[k] < 2 * 864e5) out[k] = m[k]; }); return out; } catch (e) { return {}; } }
  function rememberDismissed(id) { if (!id) return; var m = dismissedMap(); m[String(id)] = Date.now(); lsSet(DISMISS_KEY, JSON.stringify(m)); }
  function isDismissed(id) { return !!(id && dismissedMap()[String(id)]); }
  // v11.59: a dismissed alert is also marked read on the server (red count goes down, every device and the phone app agree)
  var readQ = [], readT = null;
  function serverRead(id) {
    if (!id || /^(punch-remind|local-)/.test(String(id))) return;
    readQ.push(String(id)); clearTimeout(readT);
    readT = setTimeout(function () {
      var ids = readQ.splice(0);
      fetch(API + '/api/alerts-feed/read', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ids }) })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.data && j.data.count != null) setUnread(j.data.count); }).catch(function () {});
    }, 300);
  }
  var serverReadIds = {};
  function closeToast(t, how) {
    var ev = t.__ev || {};
    rememberDismissed(ev.id);
    if (how !== 'all') serverRead(ev.id);
    try { if (how === 'open') { if (ev.onOpen) ev.onOpen(); } else if (ev.onClose) ev.onClose(); } catch (e) {}
  }
  function toast(ev) {
    ensureBox();
    var sty = TYPE_STYLE[ev.type] || { color: '#1e3a5f', icon: '🔔' };
    var t = mk('div', 't');
    t.__ev = ev;
    t.style.setProperty('--c', sty.color);
    t.setAttribute('data-id', ev.id);
    var h = mk('div', 'h');
    h.appendChild(mk('div', 'ic', sty.icon));
    var txt = mk('div');
    txt.appendChild(mk('div', 'tt', ev.title));
    txt.appendChild(mk('div', 'bd', ev.body));
    h.appendChild(txt);
    var x = mk('button', 'x', '✕');
    x.setAttribute('aria-label', 'Dismiss');
    x.addEventListener('click', function () { leave(t); closeToast(t, 'close'); });
    h.appendChild(x);
    t.appendChild(h);
    var ft = mk('div', 'ft');
    if (ev.link) {
      var a = mk('a', 'a', 'Open →');
      a.href = ev.link;
      a.addEventListener('click', function () { t.remove(); closeToast(t, 'open'); });
      ft.appendChild(a);
    }
    ft.appendChild(mk('span', 'muted', fmtWhen(ev.at)));
    t.appendChild(ft);
    var first = box.querySelector('.t');
    box.insertBefore(t, first || null);
    // New tasks stay until dismissed; everything else tidies itself away.
    if (ev.type !== 'TASK_ASSIGNED' && !ev.sticky) {
      setTimeout(function () { if (t.parentNode && !t.matches(':hover')) leave(t); }, 20000);
    }
    // At most 3 on screen, so alerts never bury the page; the rest are summarised.
    // Sticky reminders (e.g. punch in) are never pushed out.
    if (ev.sticky) t.setAttribute('data-sticky', '1');
    var list = box.querySelectorAll('.t:not([data-sticky])'), room = 3 - box.querySelectorAll('.t[data-sticky]').length;
    for (var i = Math.max(0, room); i < list.length; i++) { hidden++; list[i].remove(); }
  }
  // Fade / slide a toast away, then tidy the stack.
  function leave(t) {
    if (!t.parentNode || t.classList.contains('out')) return;
    t.classList.add('out');
    setTimeout(function () { t.remove(); refreshSoundHint(); }, 200);
  }
  function fmtWhen(at) {
    var d = new Date(String(at || '').replace(' ', 'T'));
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  function desktop(ev) {
    if (ev.noPush) return;   // this alert type is set to "no phone / desktop notification"
    // Android app: a real phone notification (top bar, with its sound) when the app is in the background
    if (nativeApp() && window.CRMNative.showNotification) {
      try {
        var snd = soundOf(ev);
        if (window.CRMNative.showNotification2) window.CRMNative.showNotification2(String(ev.title || brandName()), String(ev.body || ''), String(ev.link || ''), snd === 'chime' && !ev.sound ? 'default' : snd);
        else window.CRMNative.showNotification(String(ev.title || brandName()), String(ev.body || ''), String(ev.link || ''));
      } catch (e) {}
      return;
    }
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
      var lg = window.CRMBrand && window.CRMBrand.get().logo;
      var n = new Notification(ev.title, { body: ev.body, tag: ev.id, icon: lg ? API + lg : '/icons/icon-192x192.png', silent: soundOf(ev) === 'none' });
      n.onclick = function () { window.focus(); if (ev.link) location.href = ev.link; n.close(); };
    } catch (e) {}
  }

  // ── unread count: a red badge on "Alerts & reminders" (sidebar / menu) and on the bell in the top bar ──
  var unread = 0, readAt = null;
  function setUnread(n) {
    unread = Math.max(0, n | 0);
    var label = unread > 99 ? '99+' : String(unread);
    document.querySelectorAll('a[href="/alerts/"], a[href="/alerts"]').forEach(function (a) {
      var b = a.querySelector('.crm-unread');
      if (!unread) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement('span'); b.className = 'crm-unread'; b.style.cssText = 'margin-left:auto;min-width:1.25rem;height:1.25rem;padding:0 .35rem;border-radius:999px;background:#dc2626;color:#fff;font:700 .7rem/1.25rem system-ui,sans-serif;text-align:center;display:inline-block'; a.appendChild(b); }
      if (a.closest('header') && !a.closest('nav')) { a.style.position = 'relative'; b.style.cssText = 'position:absolute;top:-2px;right:-4px;min-width:1.05rem;height:1.05rem;padding:0 .25rem;border-radius:999px;background:#dc2626;color:#fff;font:700 .62rem/1.05rem system-ui,sans-serif;text-align:center;pointer-events:none'; }
      b.textContent = label; b.title = unread + ' unread alert' + (unread === 1 ? '' : 's');
    });
    var bell = document.getElementById('crm-bell');
    var hdrBell = Array.prototype.filter.call(document.querySelectorAll('header a[href="/alerts/"], header a[href="/alerts"]'), function (x) { return x.id !== 'crm-bell' && !x.closest('nav'); })[0];
    if (!bell && document.body && !hdrBell) {
      var qsBtn = Array.prototype.filter.call(document.querySelectorAll('header button, header a'), function (x) { return /Quick search/i.test(x.textContent || ''); })[0];
      if (qsBtn && qsBtn.parentNode) {
        bell = document.createElement('a'); bell.id = 'crm-bell'; bell.href = '/alerts/'; bell.setAttribute('aria-label', 'Alerts');
        bell.style.cssText = 'position:relative;display:inline-flex;align-items:center;justify-content:center;width:2.25rem;height:2.25rem;border-radius:.6rem;color:inherit;margin-right:.4rem';
        bell.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="dot" style="position:absolute;top:2px;right:2px;min-width:1.05rem;height:1.05rem;padding:0 .25rem;border-radius:999px;background:#dc2626;color:#fff;font:700 .62rem/1.05rem system-ui,sans-serif;text-align:center;display:none"></span>';
        qsBtn.parentNode.insertBefore(bell, qsBtn);
      }
    }
    if (bell) { var d = bell.querySelector('.dot'); d.style.display = unread ? '' : 'none'; d.textContent = label; bell.title = unread ? unread + ' unread alert' + (unread === 1 ? '' : 's') : 'Alerts'; }
    try { document.title = document.title.replace(/^\(\d+\+?\) /, '') ; if (unread) document.title = '(' + label + ') ' + document.title; } catch (e) {}
  }
  function refreshUnread() {
    if (!token()) return;
    fetch(API + '/api/alerts-feed/unread', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.data) { readAt = j.data.readAt || readAt; setUnread(j.data.count); } }).catch(function () {});
  }
  function markAllRead() {
    setUnread(0);
    return fetch(API + '/api/alerts-feed/read-all', { method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.data) readAt = j.data.readAt; }).catch(function () {});
  }
  window.CRMUnread = { refresh: refreshUnread, markAllRead: markAllRead, set: setUnread, get: function () { return unread; } };

  function seenList() { try { return JSON.parse(lsGet(SEEN_KEY) || '[]'); } catch (e) { return []; } }

  // Only one open tab polls at a time (the lock is refreshed every poll);
  // the seen-list stops a second tab repeating an alert if two ever overlap.
  function holdLock() {
    var raw = lsGet(LOCK_KEY), now = Date.now();
    var lock = null;
    try { lock = JSON.parse(raw || 'null'); } catch (e) {}
    if (lock && lock.tab !== TAB_ID && now - lock.at < POLL_MS * 1.6) return false;
    lsSet(LOCK_KEY, JSON.stringify({ tab: TAB_ID, at: now }));
    return true;
  }

  var polling = false;
  function poll(force) {
    if (polling || !token()) return;
    if (force) lsSet(LOCK_KEY, JSON.stringify({ tab: TAB_ID, at: Date.now() })); // the tab you're looking at takes over
    else if (!holdLock()) return;
    polling = true;
    var since = lsGet(SINCE_KEY), firstRun = !since;
    fetch(API + '/api/alerts-feed' + (since ? '?since=' + encodeURIComponent(since) : '?count=1'), {
      headers: { Authorization: 'Bearer ' + token() }
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      polling = false;
      if (!j || !j.data) return;
      lsSet(SINCE_KEY, j.data.now);
      if (j.data.readAt) readAt = j.data.readAt;
      (j.data.readIds || []).forEach(function (x) { serverReadIds[x] = 1; });
      if (j.data.unread != null) setUnread(j.data.unread);
      var seen = seenList();
      var fresh = (j.data.events || []).filter(function (ev) { return seen.indexOf(ev.id) === -1; });
      // first time on this device / after signing in: what came while you were away is counted
      // (red badge) — not popped up all at once
      if (firstRun) { lsSet(SEEN_KEY, JSON.stringify(seen.concat(fresh.map(function (ev) { return ev.id; })).slice(-300))); return; }
      // already read (Dismiss all / Alerts page on any device) → no pop-up
      if (readAt) fresh = fresh.filter(function (ev) { return !ev.at || String(ev.at) > readAt; });
      fresh = fresh.filter(function (ev) { return !isDismissed(ev.id) && !serverReadIds[ev.id]; });   // dismissed here or on another device
      if (!fresh.length) return;
      lsSet(SEEN_KEY, JSON.stringify(seen.concat(fresh.map(function (ev) { return ev.id; })).slice(-300)));
      fresh = fresh.map(applyRule).filter(Boolean);   // types turned off are dropped, templates applied
      if (!fresh.length) return;
      fresh.slice().reverse().forEach(function (ev) { toast(ev); desktop(ev); });
      setUnread(unread + fresh.length);
      refreshSoundHint();
      chime(soundFor(fresh));
      try { window.dispatchEvent(new CustomEvent('crm-alert', { detail: { events: fresh } })); } catch (e) {}
    }).catch(function () { polling = false; });
  }

  // React pages may rebuild <body> right after loading (hydration), which
  // drops anything added to it. Put our overlays back if that happens.
  function keepOverlays() {
    var put = function (n) { if (n && !n.isConnected && document.body) document.body.appendChild(n); };
    var fix = function () { put(tHost); put(host); };
    new MutationObserver(fix).observe(document.documentElement, { childList: true, subtree: true });
    setInterval(fix, 1000);
  }

  // ── 6. Punch-in reminder: 9:25 – 9:40 AM (India time), Mon – Sat ───
  // Every few minutes in that window, until the attendance API says you have
  // punched in today. Once punched in the reminder stops (and is removed).
  var PUNCH_FLAG = 'crm_punched_in';
  function istNow() { var d = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000); return d; }
  function punchReminder() {
    if (!token()) return;
    var d = istNow(), mins = d.getHours() * 60 + d.getMinutes(), day = d.toDateString();
    var clearIt = function () { if (box) box.querySelectorAll('.t[data-id^="punch-remind-"]').forEach(function (n) { n.remove(); }); };
    if (lsGet(PUNCH_FLAG) === day) { clearIt(); return; }
    if (d.getDay() === 0 || mins < 9 * 60 + 25 || mins > 9 * 60 + 40) return;
    fetch(API + '/api/attendance/today', { headers: { Authorization: 'Bearer ' + token() } })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.data && j.data.record) { lsSet(PUNCH_FLAG, day); clearIt(); return; }
        if (/^\/attendance\/?$/.test(location.pathname)) return; // the page itself shows it
        var slot = Math.floor(mins / 5) * 5, left = 9 * 60 + 45 - mins;
        clearIt();
        window.CRMAlerts.show({ id: 'punch-remind-' + day.replace(/\W/g, '') + '-' + slot, type: 'PUNCH_REMINDER', sticky: true,
          title: 'Punch in now', link: '/attendance/', at: new Date().toISOString(),
          body: mins < 9 * 60 + 30 ? 'You have not punched in yet. On time until 9:30 AM.' : 'Grace time — ' + left + ' min left before punch-in locks at 9:45 AM.' });
      }).catch(function () {});
  }

  // ── 7. CEO Desk (was MD desk): unread items addressed to me stay on screen on every page ─
  // until opened or acknowledged (GET /md-desk/unread, POST /md-desk/:id/ack).
  var mdHost = null, mdBusy = false;
  function mdPoll() {
    if (mdBusy || /^\/md-desk\/?$/.test(location.pathname)) { if (mdHost) mdHost.remove(); return; }
    mdBusy = true;
    fetch(API + '/api/md-desk/unread', { headers: { Authorization: 'Bearer ' + (token() || '') } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { mdShow((j && j.data && j.data.items) || []); })
      .catch(function () {}).then(function () { mdBusy = false; });
  }
  function mdShow(items) {
    if (!items.length) { if (mdHost) { mdHost.remove(); mdHost = null; } return; }
    if (!mdHost) {
      mdHost = document.createElement('div'); mdHost.id = 'crm-md-pop';
      mdHost.attachShadow({ mode: 'open' });
    }
    if (!mdHost.isConnected) document.body.appendChild(mdHost);
    var sh = mdHost.shadowRoot, ICON = { MESSAGE: '💬', TASK: '📌', PRICE: '₹', QUOTATION: '📄' }, LABEL = { MESSAGE: 'Message', TASK: 'Important task', PRICE: 'Price given', QUOTATION: 'New quotation' };
    sh.innerHTML = '';
    var st = document.createElement('style');
    st.textContent = ':host{all:initial}.w{position:fixed;top:72px;right:16px;z-index:2147483100;width:min(380px,calc(100vw - 32px));font:14px/1.4 Inter,system-ui,-apple-system,Segoe UI,sans-serif;' +
      'background:#fff;color:#0f172a;border:1px solid #c7d2fe;border-top:4px solid #1e3a8a;border-radius:12px;box-shadow:0 16px 40px rgba(15,23,42,.25);animation:in .25s ease-out}' +
      '@keyframes in{from{transform:translateY(-10px);opacity:0}to{transform:none;opacity:1}}' +
      '.h{display:flex;align-items:center;justify-content:space-between;padding:9px 12px;font-weight:700;font-size:13px;color:#1e3a8a;border-bottom:1px solid #e2e8f0}' +
      '.i{display:flex;gap:10px;padding:10px 12px;border-bottom:1px solid #f1f5f9}.i:last-child{border-bottom:0}.ic{flex:none;width:30px;height:30px;border-radius:8px;background:#eef2ff;display:flex;align-items:center;justify-content:center;font-weight:700;color:#1e3a8a}' +
      '.t{font-weight:600}.s{font-size:12px;color:#64748b}.u{color:#dc2626;font-weight:700}.b{display:flex;gap:6px;margin-top:6px}' +
      'button{font:600 12px/1 inherit;font-family:inherit;border-radius:7px;padding:6px 10px;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#0f172a}button.p{background:#1e3a8a;border-color:#1e3a8a;color:#fff}button.xa{border:0;background:none;color:#64748b;padding:2px 4px;font-size:12px}button.xa:hover{color:#0f172a;text-decoration:underline}';
    var w = document.createElement('div'); w.className = 'w'; w.setAttribute('role', 'alert');
    var h = document.createElement('div'); h.className = 'h';
    h.appendChild(document.createTextNode('📣 From the CEO Desk' + (items.length > 1 ? ' (' + items.length + ')' : '')));
    // v11.59: dismiss them all at once (each one is marked noted)
    var xa = document.createElement('button'); xa.className = 'xa'; xa.setAttribute('data-md-dismiss-all', '1'); xa.title = 'Dismiss — mark ' + (items.length > 1 ? 'all as noted' : 'as noted');
    xa.textContent = items.length > 1 ? '✕ Dismiss all' : '✕';
    xa.onclick = function () {
      if (mdHost) { mdHost.remove(); }
      Promise.all(items.map(function (it) { return fetch(API + '/api/md-desk/' + encodeURIComponent(it.id) + '/ack', { method: 'POST', headers: { Authorization: 'Bearer ' + (token() || '') } }).catch(function () {}); })).then(mdPoll, mdPoll);
    };
    h.appendChild(xa);
    w.appendChild(h);
    items.slice(0, 3).forEach(function (it) {
      var row = document.createElement('div'); row.className = 'i';
      var ic = document.createElement('div'); ic.className = 'ic'; ic.textContent = ICON[it.type] || '💬';
      var col = document.createElement('div'); col.style.flex = '1'; col.style.minWidth = '0';
      var t = document.createElement('div'); t.className = 't'; t.textContent = it.title;
      var sub = document.createElement('div'); sub.className = 's';
      if (it.priority === 'URGENT') { var u = document.createElement('span'); u.className = 'u'; u.textContent = 'URGENT · '; sub.appendChild(u); }
      sub.appendChild(document.createTextNode((LABEL[it.type] || 'Message') + ' from ' + (it.fromName || 'MD') + (it.dueDate ? ' · due ' + new Date(it.dueDate + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '')));
      var b = document.createElement('div'); b.className = 'b';
      var open = document.createElement('button'); open.className = 'p'; open.textContent = 'Open';
      open.onclick = function () { location.assign('/md-desk/#' + encodeURIComponent(it.id)); };
      var ok = document.createElement('button'); ok.textContent = 'OK, noted';
      ok.onclick = function () {
        row.remove();
        fetch(API + '/api/md-desk/' + encodeURIComponent(it.id) + '/ack', { method: 'POST', headers: { Authorization: 'Bearer ' + (token() || '') } }).then(mdPoll, mdPoll);
      };
      b.appendChild(open); b.appendChild(ok);
      col.appendChild(t); col.appendChild(sub); col.appendChild(b);
      row.appendChild(ic); row.appendChild(col); w.appendChild(row);
    });
    sh.appendChild(st); sh.appendChild(w);
  }

  function start() {
    keepOverlays();
    setTimeout(mdPoll, 2500);
    setInterval(function () { if (document.visibilityState === 'visible') mdPoll(); }, 60000);
    window.addEventListener('crm-alert', function (e) { var ev = (e && e.detail) || []; if ([].concat(ev.events || ev).some(function (x) { return x && /^MD_DESK/.test(x.type); })) mdPoll(); });
    setTimeout(punchReminder, 4000);
    setInterval(punchReminder, 60000);
    hardLinks();
    ensureMenu();
    productButtons();
    productApproved();
    startTracking();
    setTimeout(ensureMenu, 1500); // React pages render their sidebar a moment after load
    setTimeout(dropExtraMenu, 3000);
    nativeSession();
    setTimeout(phoneAlertNudge, 6000);
    loadNotifySettings();
    setInterval(loadNotifySettings, 5 * 60000);
    poll(true);
    setInterval(function () { poll(false); }, POLL_MS);
    // the unread badge: on load, every 5 minutes, and the menu re-drawn by the page keeps it
    setTimeout(refreshUnread, 1500);
    setInterval(refreshUnread, 300000);
    setInterval(function () { if (unread) setUnread(unread); }, 2000);
    // opening the Alerts page reads them all
    if (/^\/alerts\/?$/.test(location.pathname)) setTimeout(markAllRead, 2500);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') poll(true); });
  }
  // ── Sidebar sections (CRM, Sales, Reports, Operations, Admin) fold away ──
  // Click a section heading to minimise / open it; the choice is remembered on
  // this device. The page you are on stays visible even inside a folded section.
  // Works on both sidebars (React pages and the hand-built pages use the same markup).
  var SB_KEY = 'crm_sidebar_folded';
  function sbFolded() { try { return JSON.parse(localStorage.getItem(SB_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function sbApply() {
    var f = sbFolded();
    Array.prototype.forEach.call(document.querySelectorAll('p.sidebar-section'), function (h) {
      var name = (h.textContent || '').trim(), g = h.parentNode;
      if (!g || !name) return;
      if (!h.hasAttribute('data-sb')) {
        h.setAttribute('data-sb', name); h.setAttribute('role', 'button'); h.setAttribute('tabindex', '0');
        h.title = 'Click to minimise / open ' + name;
      }
      g.classList.toggle('sb-folded', !!f[name]);
      h.setAttribute('aria-expanded', f[name] ? 'false' : 'true');
    });
  }
  function sbToggle(h) {
    var f = sbFolded(), name = h.getAttribute('data-sb');
    if (f[name]) delete f[name]; else f[name] = true;
    try { localStorage.setItem(SB_KEY, JSON.stringify(f)); } catch (e) {}
    sbApply();
  }
  function sidebarFold() {
    if (!document.getElementById('sb-fold-css')) {
      var st = document.createElement('style'); st.id = 'sb-fold-css';
      st.textContent = 'p.sidebar-section[data-sb]{cursor:pointer;user-select:none;display:flex;align-items:center;justify-content:space-between}' +
        'p.sidebar-section[data-sb]::after{content:"\\25BE";font-size:.8em;opacity:.6;transition:transform .15s}' +
        '.sb-folded>p.sidebar-section[data-sb]::after{transform:rotate(-90deg)}' +
        '.sb-folded>:not(.sidebar-section):not(.sidebar-link-active){display:none!important}';
      document.head.appendChild(st);
    }
    document.addEventListener('click', function (e) { var h = e.target && e.target.closest && e.target.closest('p.sidebar-section[data-sb]'); if (h) { e.preventDefault(); sbToggle(h); } }, true);
    document.addEventListener('keydown', function (e) { var h = e.target && e.target.closest && e.target.closest('p.sidebar-section[data-sb]'); if (h && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sbToggle(h); } }, true);
    sbApply();
    // React re-renders its sidebar after load and on navigation — fold again when it does
    var t = null;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(sbApply, 60); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sidebarFold); else sidebarFold();


  // ── Page access (set by the Super Admin on the Users page) ────────────
  // hidden → link removed from the menu and the page blocked; view → read only
  // (add / edit / delete buttons hidden); edit → delete buttons hidden.
  // The API refuses the same writes, so this is only about not showing them.
  var PA_KEY = 'crm_page_access';
  var PA_VIEW_TXT = /^\s*(?:[+＋✎🗑⤒📎💰🔔]|(?:new|add|edit|delete|remove|save|upload|import|send|submit|mark|approve|reject|create|duplicate|convert|assign|book|restore|deactivate|reset|enter|set|change|record|log|start|stop|copy to|move)\b)/iu;
  var PA_VIEW_TTL = /\b(add|new|edit|delete|remove|upload|save|rename|assign)\b/i;
  var PA_DEL_TXT = /^\s*(?:🗑|(?:delete|remove|deactivate)\b)/iu;
  var PA_DEL_TTL = /\b(delete|remove)\b/i;
  var PA_SAFE = /\b(close|dismiss|cancel|search|filter|back|view|open|download|print|export|refresh|show|hide|expand|collapse)\b/i;
  var paState = null;
  function paPageFor(path, pages) {
    var best = null, len = 0;
    (pages || []).forEach(function (pg) { pg.paths.forEach(function (p) { if ((path === p || path.indexOf(p + '/') === 0) && p.length > len) { best = pg; len = p.length; } }); });
    return best;
  }
  function paApply() {
    if (!paState) return;
    var acc = paState.access || {}, pages = paState.pages || [];
    var css = '';
    pages.forEach(function (pg) {
      if (acc[pg.key] !== 'hidden') return;
      pg.paths.forEach(function (p) { css += 'a[href="' + p + '"],a[href="' + p + '/"],a[href^="' + p + '/?"],a[href^="' + p + '/#"]{display:none!important}'; });
    });
    var st = document.getElementById('pa-css');
    if (!st) { st = document.createElement('style'); st.id = 'pa-css'; document.head.appendChild(st); }
    if (st.textContent !== css) st.textContent = css;
    var pg = paPageFor(location.pathname.replace(/\/+$/, '') || '/', pages), lvl = pg ? acc[pg.key] || 'full' : 'full';
    document.documentElement.setAttribute('data-page-access', lvl);
    var block = document.getElementById('pa-block'), banner = document.getElementById('pa-banner');
    if (lvl === 'hidden') {
      if (!block) {
        block = document.createElement('div'); block.id = 'pa-block';
        block.style.cssText = 'position:fixed;inset:0;z-index:2147483300;background:rgba(248,250,252,.97);display:flex;align-items:center;justify-content:center;font:15px/1.5 Inter,system-ui,sans-serif;color:#0f172a;text-align:center;padding:1rem';
        block.innerHTML = '<div><div style="font-size:2.4rem">🔒</div><b style="font-size:1.1rem"></b><p style="color:#64748b;margin:.4rem 0 1rem">You do not have access to this page. Ask the Super Admin if you need it.</p><a href="/dashboard/" style="display:inline-block;background:#1e3a8a;color:#fff;border-radius:.5rem;padding:.5rem 1rem;text-decoration:none;font-weight:600">Go to the dashboard</a></div>';
        block.querySelector('b').textContent = pg.label;
        document.body.appendChild(block);
      }
    } else if (block) block.remove();
    if (lvl === 'view' || lvl === 'edit') {
      if (!banner) {
        banner = document.createElement('div'); banner.id = 'pa-banner';
        banner.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147482000;background:' + (lvl === 'view' ? '#fef3c7;color:#92400e;border:1px solid #fcd34d' : '#dbeafe;color:#1e3a8a;border:1px solid #93c5fd') + ';border-radius:999px;padding:.3rem .9rem;font:600 12.5px Inter,system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.08);pointer-events:none';
        banner.textContent = lvl === 'view' ? '👁 View only — you can look but not add, edit or delete' : '✎ You can add and edit here, but not delete';
        document.body.appendChild(banner);
      }
      paHideButtons(lvl);
    } else if (banner) banner.remove();
  }
  function paHideButtons(lvl) {
    var nodes = document.querySelectorAll('button, a.btn-primary, a.btn-secondary, [role="button"], label.btn-primary, label.btn-secondary');
    for (var i = 0; i < nodes.length; i++) {
      var b = nodes[i];
      if (b.hasAttribute('data-pa-off') || b.closest('.sidebar-link, aside, nav, #pa-banner, #pa-block, .sidebar-section')) continue;
      var txt = (b.textContent || '').trim(), ttl = (b.getAttribute('title') || '') + ' ' + (b.getAttribute('aria-label') || '');
      if (PA_SAFE.test(ttl) || /^(close|cancel|✕ close)$/i.test(txt)) continue;
      var hit = lvl === 'view' ? (PA_VIEW_TXT.test(txt) || PA_VIEW_TTL.test(ttl) || ((txt === '✕' || txt === '×') && PA_DEL_TTL.test(ttl)))
                               : (PA_DEL_TXT.test(txt) || PA_DEL_TTL.test(ttl));
      if (hit && !PA_SAFE.test(txt.replace(/^[^a-z]+/i, '').split(/\s/)[0] || '')) { b.setAttribute('data-pa-off', ''); b.style.setProperty('display', 'none', 'important'); }
    }
  }
  function pageAccess() {
    if (!token()) return;
    try { paState = JSON.parse(localStorage.getItem(PA_KEY) || 'null'); } catch (e) { paState = null; }
    paApply();
    fetch(API + '/api/page-access/me', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.data) return;
      paState = { access: j.data.access || {}, pages: j.data.pages || [] };
      try { localStorage.setItem(PA_KEY, JSON.stringify(paState)); } catch (e) {}
      paApply();
    }).catch(function () {});
    var t = null, last = location.pathname;
    new MutationObserver(function () {
      if (t) return;
      t = setTimeout(function () { t = null; if (location.pathname !== last) { last = location.pathname; var b = document.getElementById('pa-banner'); if (b) b.remove(); } paApply(); }, 150);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pageAccess); else pageAccess();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // For other scripts / testing: CRMAlerts.check() polls right away.
  // CRMAlerts.show(ev) puts another script's alert in the same stack, e.g. the
  // appointment reminders ({ id, type, title, body, link, at, sticky, onOpen, onClose }).
  window.CRMAlerts = {
    check: function () { poll(true); },
    chime: chime,
    show: function (ev) {
      if (!ev || !document.body) return false;
      ensureBox();
      if (ev.id && box.querySelector('.t[data-id="' + String(ev.id).replace(/"/g, '') + '"]')) return true;
      if (isDismissed(ev.id)) return true;   // dismissed here already
      ev = applyRule(ev);
      if (!ev) return true;   // turned off in the notification settings
      toast(ev); desktop(ev); refreshSoundHint();
      if (!ev.silent) chime(soundOf(ev));
      return true;
    },
    // For the Notifications & branding page: play a sound now / pick up saved settings.
    preview: function (sound) { unlockAudio(); chime(sound, true); },
    sounds: function () { return Object.keys(SOUNDS); },
    settings: function () { return nset; },
    typeSound: typeSound,
    mine: function () { return nmine; },
    reloadSettings: function (n, mine) {
      if (n) { nset = n; lsSet(NSET_KEY, JSON.stringify(n)); }
      if (mine) { nmine = mine; lsSet(NMINE_KEY, JSON.stringify(mine)); }
      if (n || mine) nativeSession();
      if (!n && !mine) loadNotifySettings();
    }
  };

  // ── Paste a screenshot (Ctrl+V) into the page's file box ──────────────
  // Copy a screenshot (Print Screen, Win+Shift+S, Snipping tool…) and press Ctrl+V on any page:
  // the image goes into the upload box you were working near (the one in the open pop-up, or the
  // one closest to where you last clicked), exactly as if you had chosen the file. Boxes that only
  // take Excel / PDF, and camera-only boxes (attendance selfie) are left alone.
  var pasteNear = null;
  document.addEventListener('pointerdown', function (e) { pasteNear = e.target; }, true);
  document.addEventListener('focusin', function (e) { pasteNear = e.target; }, true);
  function takesImages(inp) {
    if (inp.disabled || inp.hasAttribute('capture') || inp.hasAttribute('data-no-paste')) return false;
    var acc = (inp.getAttribute('accept') || '').toLowerCase().trim();
    if (!acc) return true;
    return acc.split(',').some(function (x) { x = x.trim(); return x === '*/*' || x === 'image/*' || x.indexOf('image/') === 0 || /^\.(png|jpe?g|webp|gif)$/.test(x); });
  }
  function onScreen(el) {
    for (var n = el; n && n !== document.documentElement; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    }
    return true;
  }
  function depthShared(a, b) {
    if (!a || !b) return 0;
    var pa = []; for (var n = a; n; n = n.parentElement) pa.unshift(n);
    var pb = []; for (var m = b; m; m = m.parentElement) pb.unshift(m);
    var d = 0; while (d < pa.length && d < pb.length && pa[d] === pb[d]) d++;
    return d;
  }
  function pasteTarget() {
    var list = Array.prototype.filter.call(document.querySelectorAll('input[type=file]'), function (inp) {
      return takesImages(inp) && onScreen(inp.parentElement || inp);   // the input itself is often hidden behind a button
    });
    if (!list.length) return null;
    // an open pop-up / drawer wins over the page behind it
    var dlg = list.filter(function (inp) { return inp.closest('[role=dialog], [data-order-view], .drawer-backdrop, .modal, [aria-modal=true]'); });
    if (dlg.length) list = dlg;
    var near = pasteNear && pasteNear.isConnected ? pasteNear : document.activeElement;
    list.sort(function (x, y) { return depthShared(y, near) - depthShared(x, near); });
    return list[0];
  }
  function boxLabel(inp) {
    var t = (inp.labels && inp.labels[0] && inp.labels[0].textContent) || inp.getAttribute('aria-label') || inp.getAttribute('title') || '';
    if (!t) { var lab = inp.closest('label'); if (lab) t = lab.textContent; }
    if (!t) { var box = inp.parentElement; for (var k = 0; k < 3 && box && !t; k++, box = box.parentElement) { var h = box.querySelector('label, .label, span.text-xs, h3, h2'); if (h) t = h.textContent; } }
    t = String(t || '').replace(/\s+/g, ' ').trim();
    return t.length > 40 ? t.slice(0, 40) + '…' : t;
  }
  function pasteNote(msg, bad) {
    var n = document.getElementById('crm-paste-note');
    if (!n) {
      n = document.createElement('div'); n.id = 'crm-paste-note';
      n.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483646;padding:10px 16px;border-radius:10px;font:500 14px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.18);transition:opacity .3s';
      document.body.appendChild(n);
    }
    n.textContent = msg; n.style.background = bad ? '#7f1d1d' : '#0f172a'; n.style.color = '#fff'; n.style.opacity = '1';
    clearTimeout(n._t); n._t = setTimeout(function () { n.style.opacity = '0'; }, 3500);
  }
  document.addEventListener('paste', function (e) {
    var cd = e.clipboardData;
    if (!cd) return;
    var img = null;
    Array.prototype.some.call(cd.items || [], function (it) { if (it.kind === 'file' && /^image\//.test(it.type)) { img = it.getAsFile(); return true; } return false; });
    if (!img) return;   // ordinary text paste
    // Typing in a box: the upload box that belongs to it (same form / pop-up) gets the picture;
    // with no upload box there (chat, notes, replies…) the picture goes into the text itself.
    var field = typingField(document.activeElement);
    var inp = field ? nearbyFileInput(field) : pasteTarget();
    if (!inp) {
      if (field) { e.preventDefault(); pasteIntoText(field, img); }
      else pasteNote('Click in a text box or an upload box, then press Ctrl+V.', true);
      return;
    }
    e.preventDefault();
    var d = new Date(), pad = function (v) { return ('0' + v).slice(-2); };
    var ext = (img.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    var name = 'screenshot-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.' + ext;
    var file;
    try { file = new File([img], name, { type: img.type, lastModified: Date.now() }); } catch (x) { file = img; }
    var dt = new DataTransfer();
    if (inp.multiple) Array.prototype.forEach.call(inp.files || [], function (f) { dt.items.add(f); });
    dt.items.add(file);
    inp.files = dt.files;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    var lbl = boxLabel(inp);
    pasteNote('📋 Screenshot attached' + (lbl ? ' — ' + lbl : '') + (inp.multiple && dt.files.length > 1 ? ' (' + dt.files.length + ' files)' : ''));
    var vis = onScreen(inp) ? inp : inp.parentElement;
    if (vis && vis.animate) try { vis.animate([{ boxShadow: '0 0 0 3px #22c55e' }, { boxShadow: '0 0 0 0 transparent' }], { duration: 1200 }); } catch (x) {}
  });
  window.CRMPaste = { target: pasteTarget };

  function typingField(el) {
    if (!el || el.disabled || el.readOnly) return null;
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return el;
    if (el.tagName === 'INPUT' && /^(text|search|email|url|tel)?$/i.test(el.getAttribute('type') || '')) return el;
    return null;
  }
  // The upload box of the form / pop-up / card you are typing in — never one elsewhere on the page.
  function nearbyFileInput(field) {
    var n = field;
    for (var k = 0; k < 7 && n && n.parentElement && n !== document.body; k++) {
      n = n.parentElement;
      var list = Array.prototype.filter.call(n.querySelectorAll('input[type=file]'), function (inp) { return takesImages(inp) && onScreen(inp.parentElement || inp); });
      if (list.length) { list.sort(function (x, y) { return depthShared(y, field) - depthShared(x, field); }); return list[0]; }
      if (n.matches && n.matches('form, [role=dialog], [aria-modal=true], [data-order-view], .modal, .drawer, .drawer-backdrop, .card, main')) break;
    }
    return null;
  }
  function pasteIntoText(field, img) {
    var start = field.selectionStart, end = field.selectionEnd;
    pasteNote('Adding the screenshot…');
    var fd = new FormData();
    var ext = (img.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    fd.append('file', img, 'screenshot.' + ext);
    fetch(API + '/api/pasted-images', { method: 'POST', headers: { Authorization: 'Bearer ' + (token() || '') }, body: fd })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.success) throw new Error(j.message || 'Could not add the screenshot'); return j; }); })
      .then(function (j) {
        var url = API + j.data.url;
        field.focus();
        if (typeof start === 'number' && field.setSelectionRange) try { field.setSelectionRange(start, end); } catch (x) {}
        var before = field.isContentEditable ? '' : String(field.value || '').slice(0, typeof start === 'number' ? start : undefined);
        var text = (before && !/\s$/.test(before) ? ' ' : '') + '📷 ' + url + ' ';
        var ok = false;
        try { ok = document.execCommand('insertText', false, text); } catch (x) {}
        if (!ok && !field.isContentEditable) {   // fallback that React-built boxes also notice
          var v = String(field.value || ''), a = typeof start === 'number' ? start : v.length, b = typeof end === 'number' ? end : v.length;
          var setter = Object.getOwnPropertyDescriptor(field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set;
          setter.call(field, v.slice(0, a) + text + v.slice(b));
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }
        pasteNote('📋 Screenshot added — it shows as a picture under the box');
        syncStrip(field);
      }).catch(function (er) { pasteNote(er.message, true); });
  }

  // Pasted-screenshot links show as the picture on every page (tap to see it big).
  var PASTED_RE = /https?:\/\/[^\s"'<>]+\/api\/pasted-images\/[a-f0-9]{40}\.(?:png|jpg|webp|gif)/g;
  function pastedPictures(root) {
    if (!root || !root.querySelectorAll) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (t) {
      if (!t.nodeValue || t.nodeValue.indexOf('/api/pasted-images/') === -1) return NodeFilter.FILTER_SKIP;
      var p = t.parentElement;
      if (!p || p.closest('textarea, input, script, style, [contenteditable=""], [contenteditable=true], [data-pasted-pic]')) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    } });
    var list = [], t;
    while ((t = w.nextNode())) list.push(t);
    var react = isReactPage();
    list.forEach(function (node) {
      var txt = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
      if (react) {   // React owns that text: leave it, put the pictures right after its element
        var host = node.parentElement, urls = txt.match(PASTED_RE) || [];
        if (!host || host.getAttribute('data-pasted-done') === txt) return;
        host.setAttribute('data-pasted-done', txt);
        urls.forEach(function (u) { host.parentNode.insertBefore(picLink(u), host.nextSibling); });
        return;
      }
      PASTED_RE.lastIndex = 0;
      while ((m = PASTED_RE.exec(txt))) {
        frag.appendChild(document.createTextNode(txt.slice(last, m.index).replace(/📷\s*$/, '')));
        frag.appendChild(picLink(m[0]));
        last = m.index + m[0].length;
      }
      frag.appendChild(document.createTextNode(txt.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }
  function picLink(u) {
    var a = document.createElement('a');
    a.href = u; a.setAttribute('data-pasted-pic', '1'); a.title = 'Screenshot — tap to enlarge';
    a.style.cssText = 'display:inline-block;margin:4px 0;vertical-align:top';
    var im = document.createElement('img');
    im.src = u; im.alt = 'Screenshot'; im.loading = 'lazy';
    im.style.cssText = 'max-width:min(240px,100%);max-height:180px;border-radius:8px;border:1px solid #e2e8f0;display:block;background:#fff';
    a.appendChild(im);
    a.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); bigPicture(this.href); });
    return a;
  }
  function bigPicture(src) {
    var o = document.createElement('div');
    o.setAttribute('data-pasted-pic', 'big');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(15,23,42,.85);display:flex;align-items:center;justify-content:center;padding:16px;cursor:zoom-out';
    var im = document.createElement('img'); im.src = src; im.style.cssText = 'max-width:100%;max-height:100%;border-radius:8px;background:#fff';
    o.appendChild(im);
    o.addEventListener('click', function () { o.remove(); });
    document.addEventListener('keydown', function k(ev) { if (ev.key === 'Escape') { o.remove(); document.removeEventListener('keydown', k); } });
    document.body.appendChild(o);
  }
  /* v11.78: while you write, screenshots pasted into a text box show as thumbnails right under it
     (tap one to see it big, × takes it out of the text). The link stays in the text so the picture
     also shows wherever the text is shown after saving. */
  function stripHost(field) {
    var p = field.parentElement;
    if (!p) return null;
    var cs = getComputedStyle(p);   // a box sitting in a row (text + send button) → put the pictures under the row
    if (/flex/.test(cs.display) && !/column/.test(cs.flexDirection) && p.parentElement) return p;
    return field;
  }
  function pastedUrls(v) {
    var out = [];
    String(v || '').replace(PASTED_RE, function (u) { if (out.indexOf(u) === -1) out.push(u); return u; });
    return out;
  }
  function setFieldValue(field, v) {
    var proto = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, v);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function syncStrip(field) {
    if (!field || field.isContentEditable || field.hasAttribute('data-no-paste')) return;
    var urls = pastedUrls(field.value), strip = field._pzStrip;
    if (!urls.length || !field.isConnected) { if (strip) { strip.remove(); field._pzStrip = null; } return; }
    if (!strip || !strip.isConnected) {
      strip = document.createElement('div');
      strip.className = 'crm-pz-strip'; strip.setAttribute('data-pasted-strip', '');
      strip.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 2px;align-items:flex-start';
      var host = stripHost(field);
      if (!host) return;
      host.insertAdjacentElement('afterend', strip);
      field._pzStrip = strip; strip._field = field; strip._key = '';
    }
    var key = urls.join('|');
    if (strip._key === key) return;
    strip._key = key; strip.innerHTML = '';
    urls.forEach(function (u, i) {
      var box = document.createElement('div');
      box.setAttribute('data-pasted-thumb', String(i + 1));
      box.style.cssText = 'position:relative;width:96px;height:72px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,.12)';
      var im = document.createElement('img');
      im.src = u; im.alt = 'Screenshot ' + (i + 1); im.title = 'Screenshot ' + (i + 1) + ' — tap to see it big';
      im.style.cssText = 'width:100%;height:100%;object-fit:cover;cursor:zoom-in;display:block';
      im.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      im.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); bigPicture(u); });
      var x = document.createElement('button');
      x.type = 'button'; x.textContent = '×'; x.title = 'Take this screenshot out'; x.setAttribute('aria-label', 'Remove screenshot ' + (i + 1));
      x.setAttribute('data-pasted-remove', String(i + 1));
      x.style.cssText = 'position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;border:0;background:rgba(15,23,42,.75);color:#fff;font:700 14px/22px system-ui,sans-serif;cursor:pointer;padding:0';
      x.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      x.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var esc = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        var v = String(field.value || '').replace(new RegExp('[ \\t]*(?:📷[ \\t]*)?' + esc + '[ \\t]?', 'g'), ' ').replace(/ +\n/g, '\n').replace(/^ +| +$/g, '');
        setFieldValue(field, v);
        syncStrip(field);
      });
      var n = document.createElement('span');
      n.textContent = '📷 ' + (i + 1);
      n.style.cssText = 'position:absolute;left:3px;bottom:3px;background:rgba(15,23,42,.7);color:#fff;border-radius:4px;padding:0 4px;font:600 10px/16px system-ui,sans-serif';
      box.appendChild(im); box.appendChild(x); box.appendChild(n);
      strip.appendChild(box);
    });
  }
  function scanFields(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('textarea, input'), function (f) {
      if (f._pzStrip || (f.value && f.value.indexOf('/api/pasted-images/') !== -1)) { if (typingField(f) || f._pzStrip) syncStrip(f); }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-pasted-strip]'), function (st) { if (!st._field || !st._field.isConnected) st.remove(); });
  }
  document.addEventListener('input', function (e) { var f = e.target; if (f && (f.tagName === 'TEXTAREA' || f.tagName === 'INPUT') && (f._pzStrip || String(f.value || '').indexOf('/api/pasted-images/') !== -1)) syncStrip(f); }, true);
  document.addEventListener('focusin', function (e) { var f = e.target; if (f && (f.tagName === 'TEXTAREA' || f.tagName === 'INPUT') && String(f.value || '').indexOf('/api/pasted-images/') !== -1) syncStrip(f); }, true);
  (function watchPictures() {
    var pend = null;
    function run() { pend = null; pastedPictures(document.body); scanFields(document); }
    if (document.body) run(); else document.addEventListener('DOMContentLoaded', run);
    new MutationObserver(function () { if (!pend) pend = setTimeout(run, 250); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  })();
  window.CRMPaste.render = pastedPictures;

  // ── Location gate for sales engineers ──────────────────────────────
  // SALES / SALES_ENGINEER users must keep location on to use the CRM: a live
  // fix is kept on every page and sent with each API call (X-CRM-Geo:
  // lat,lng,accuracy,ageSec); the API refuses saves without it (LocationGuard),
  // and while location is off the page is covered by a "Turn on location" lock.
  var geo = { fix: null, off: false, started: false, lock: null, firstAt: 0 };
  function geoRole() { try { var u = JSON.parse(localStorage.getItem('crm_user') || 'null'); return u && (u.role === 'SALES' || u.role === 'SALES_ENGINEER'); } catch (e) { return false; } }
  function geoHeader() {
    if (!geo.fix) return null;
    return geo.fix.lat.toFixed(6) + ',' + geo.fix.lng.toFixed(6) + ',' + Math.round(geo.fix.acc || 0) + ',' + Math.max(0, Math.round((Date.now() - geo.fix.t) / 1000));
  }
  var API_HOST = 'api.' + 'apjtech.in';   // also matches when another script talks to the API by its full address
  function isApi(url) {
    var u = typeof url === 'string' ? url : (url && url.url ? String(url.url) : '');
    return u.indexOf(API) === 0 || u.indexOf('//' + API_HOST + '/') > 0;
  }
  // Logging a meeting / visit checks the distance to the customer, so it needs a fresh, precise GPS
  // fix — not the low-power tower / Wi-Fi fix kept for the other saves (that can be 1–3 km off).
  function needsPrecise(method, url) { return String(method || 'GET').toUpperCase() === 'POST' && /\/api\/meetings\/?(\?|$)/.test(String(url || '')); }
  function preciseFix() {
    return new Promise(function (res) {
      if (!navigator.geolocation) return res(null);
      var done = false, t = setTimeout(function () { if (!done) { done = true; res(null); } }, 13000);
      navigator.geolocation.getCurrentPosition(function (p) { if (done) return; done = true; clearTimeout(t); geoOk(p); res(geo.fix); },
        function () { if (done) return; done = true; clearTimeout(t); res(null); }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 });
    });
  }
  (function patchRequests() {
    if (window.__crmGeoPatched) return; window.__crmGeoPatched = true;
    var of = window.fetch;
    if (of) window.fetch = function (input, init) {
      var self = this, url = typeof input === 'string' ? input : (input && input.url) || '';
      function go() {
        var h = geoRole() && isApi(input) ? geoHeader() : null;
        if (h) {
          init = Object.assign({}, init || {});
          var hd = new Headers(init.headers || (input && input.headers) || {});
          hd.set('X-CRM-Geo', h); init.headers = hd;
        }
        return of.call(self, input, init).then(function (r) { if (r && r.status === 423 && geoRole()) geoCheck(true); return r; });
      }
      if (geoRole() && isApi(input) && needsPrecise((init && init.method) || (input && input.method), url)) return preciseFix().then(go);
      return go();
    };
    var oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, url) { this.__crmApi = isApi(String(url)); this.__crmPrecise = needsPrecise(m, url); return oo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function () {
      var x = this, args = arguments;
      function go() {
        if (x.__crmApi && geoRole()) { var h = geoHeader(); if (h) try { x.setRequestHeader('X-CRM-Geo', h); } catch (e) {} }
        return os.apply(x, args);
      }
      if (x.__crmApi && x.__crmPrecise && geoRole()) { preciseFix().then(go); return; }
      return go();
    };
  })();
  function geoOk(p) {
    geo.fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
    geoSetOff(false);
  }
  function geoErr(err) {
    if (err && (err.code === 1 || err.code === 2)) geoSetOff(true);
    else if (!geo.fix && Date.now() - geo.firstAt > 45000) geoSetOff(true);   // still no fix after 45 s
  }
  function geoCheck(force) {
    if (!navigator.geolocation) { geoSetOff(true); return; }
    navigator.geolocation.getCurrentPosition(geoOk, geoErr, { enableHighAccuracy: !!force, maximumAge: force ? 0 : 60000, timeout: 30000 });
  }
  function geoStart() {
    if (geo.started || !token() || !geoRole() || /^\/login/.test(location.pathname)) return;
    geo.started = true; geo.firstAt = Date.now();
    if (!navigator.geolocation) { geoSetOff(true); return; }
    navigator.geolocation.watchPosition(geoOk, geoErr, { enableHighAccuracy: false, maximumAge: 120000, timeout: 45000 });
    geoCheck(false);
    setInterval(function () { if (document.visibilityState === 'visible') geoCheck(false); }, 120000);   // keep the fix fresh while standing still
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') geoCheck(false); });
    // permission already refused → lock at once; changed in settings → check again
    try { navigator.permissions.query({ name: 'geolocation' }).then(function (st) { if (st.state === 'denied') geoSetOff(true); st.onchange = function () { if (st.state === 'denied') geoSetOff(true); else geoCheck(true); }; }); } catch (e) {}
    // the location prompt was ignored / GPS gives nothing: lock after 45 s without any fix
    setTimeout(function () { if (!geo.fix) geoSetOff(true); }, 45000);
  }
  function geoSetOff(off) {
    geo.off = off;
    if (!off) { if (geo.lock) { geo.lock.remove(); geo.lock = null; } return; }
    if (geo.lock || !document.body) return;
    var host = document.createElement('div'); host.id = 'crm-geo-lock';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483640';
    var r = host.attachShadow({ mode: 'open' });
    r.innerHTML = '<style>:host{all:initial}.w{position:fixed;inset:0;background:rgba(15,23,42,.92);display:flex;align-items:center;justify-content:center;padding:1rem;font:15px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#0f172a}' +
      '.m{background:#fff;border-radius:16px;max-width:430px;width:100%;padding:1.4rem 1.3rem;text-align:center;box-shadow:0 30px 70px rgba(0,0,0,.4)}.big{font-size:2.6rem}h2{margin:.3rem 0 .4rem;font-size:1.2rem}' +
      'p{margin:0 0 .8rem;color:#475569;font-size:.9rem}ol{text-align:left;margin:0 0 1rem;padding-left:1.2rem;color:#334155;font-size:.88rem}li{margin:.25rem 0}' +
      'button{border:0;border-radius:10px;padding:.65rem 1rem;font:600 .92rem Inter,system-ui,sans-serif;cursor:pointer;background:#1e3a8a;color:#fff;width:100%}a{display:inline-block;margin-top:.7rem;color:#64748b;font-size:.82rem}</style>' +
      '<div class="w" role="alertdialog" aria-modal="true" aria-labelledby="t"><div class="m"><div class="big">📍</div><h2 id="t">Turn on your location</h2>' +
      '<p>Sales engineers can use the CRM only with location on. Nothing can be saved until it is back on.</p>' +
      '<ol><li>Switch on <b>Location / GPS</b> on your phone or laptop.</li><li>Allow location for the CRM: in the app, phone Settings → Apps → APJ CRM → Permissions → Location → Allow; in a browser, tap the 🔒 next to the address → Location → Allow.</li><li>Press <b>Check again</b>.</li></ol>' +
      '<button id="c">Check again</button><br><a href="/login/" id="o">Sign out</a></div></div>';
    r.getElementById('c').addEventListener('click', function () { var b = this; b.textContent = 'Checking…'; geoCheck(true); setTimeout(function () { b.textContent = geo.off ? 'Still off — follow the steps above' : 'Check again'; }, 4000); });
    r.getElementById('o').addEventListener('click', function () { try { localStorage.removeItem('crm_token'); } catch (e) {} });
    document.body.appendChild(host); geo.lock = host;
  }
  window.CRMGeo = { check: function () { geoCheck(true); }, state: function () { return { off: geo.off, fix: geo.fix }; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', geoStart); else geoStart();

  // ── Quick search (Ctrl / ⌘ + K, or "Quick search…" in the top bar) ───
  // One box for the whole CRM: pages from the menu, plus customers, products,
  // quotations, orders, price requests, trials, appointments, CEO Desk, MOM,
  // meetings, vendors / POs, people and petty cash from GET /api/search (which
  // applies each page's visibility). Results open the page; links with ?q=
  // fill that page's own search box (qsPrefill below).
  var qs = null;
  function qsPages() {
    var seen = {}, out = [];
    var links = document.querySelectorAll('aside a[href^="/"], nav a[href^="/"]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i], href = a.getAttribute('href'), label = (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!label || seen[href] || /login/.test(href)) continue;
      if (getComputedStyle(a).display === 'none') continue;   // hidden by page access
      seen[href] = 1; out.push({ title: label, sub: 'Page', link: href });
    }
    return out;
  }
  function qsOpen() {
    if (!token()) return;
    if (!qs) qsBuild();
    qs.host.style.display = 'block';
    qs.input.value = ''; qsRender([], ''); qs.input.focus();
  }
  function qsClose() { if (qs) { qs.host.style.display = 'none'; clearTimeout(qs.t); } }
  function qsBuild() {
    var host = document.createElement('div'); host.id = 'crm-qs';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483450;display:none';
    var root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' +
      ':host{all:initial}.ov{position:fixed;inset:0;background:rgba(15,23,42,.5);display:flex;justify-content:center;align-items:flex-start;padding:10vh 1rem 1rem;font:14px/1.4 Inter,system-ui,-apple-system,Segoe UI,sans-serif}' +
      '.bx{width:min(640px,100%);background:#fff;color:#0f172a;border-radius:14px;box-shadow:0 24px 60px rgba(15,23,42,.35);overflow:hidden;display:flex;flex-direction:column;max-height:78vh}' +
      '.in{display:flex;align-items:center;gap:.6rem;padding:.8rem 1rem;border-bottom:1px solid #e2e8f0}.in span{color:#94a3b8;font-size:1.1rem}' +
      'input{flex:1;border:0;outline:0;font:inherit;font-size:1.02rem;background:transparent;color:inherit;min-width:0}kbd{font:600 11px Inter,system-ui;color:#64748b;background:#f1f5f9;border-radius:5px;padding:.1rem .35rem}' +
      '.rs{overflow:auto;padding:.35rem 0}.g{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#64748b;padding:.55rem 1rem .25rem}' +
      '.it{display:block;padding:.45rem 1rem;cursor:pointer;text-decoration:none;color:inherit;border-left:3px solid transparent}.it b{display:block;font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.it small{display:block;color:#64748b;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.it.on{background:#eff6ff;border-left-color:#1e3a8a}' +
      '.em{padding:1.2rem 1rem;color:#64748b;text-align:center}.ft{display:flex;gap:1rem;padding:.45rem 1rem;border-top:1px solid #e2e8f0;color:#94a3b8;font-size:12px}' +
      '.dark .bx{background:#0f172a;color:#f1f5f9}.dark .in,.dark .ft{border-color:#334155}.dark .it.on{background:#1e293b;border-left-color:#93c5fd}.dark kbd{background:#1e293b;color:#cbd5e1}' +
      '</style><div class="ov"><div class="bx" role="dialog" aria-label="Quick search"><div class="in"><span>⌕</span><input id="q" placeholder="Search customers, orders, quotations, products, pages…" autocomplete="off" aria-label="Quick search"><kbd>Esc</kbd></div>' +
      '<div class="rs" id="rs"></div><div class="ft"><span>↑ ↓ to move</span><span>Enter to open</span><span>Ctrl K anywhere</span></div></div></div>';
    document.body.appendChild(host);
    qs = { host: host, root: root, input: root.getElementById('q'), list: root.getElementById('rs'), items: [], sel: 0, t: null, seq: 0 };
    root.querySelector('.ov').addEventListener('mousedown', function (e) { if (e.target.classList.contains('ov')) qsClose(); });
    qs.input.addEventListener('input', function () {
      var v = qs.input.value.trim();
      clearTimeout(qs.t);
      qsRender([], v, v.length >= 2);
      if (v.length < 2) return;
      var seq = ++qs.seq;
      qs.t = setTimeout(function () {
        fetch(API + '/api/search?q=' + encodeURIComponent(v), { headers: { Authorization: 'Bearer ' + token() } })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { if (seq === qs.seq) qsRender((j && j.data && j.data.groups) || [], v); })
          .catch(function () { if (seq === qs.seq) qsRender([], v); });
      }, 220);
    });
    qs.input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); qsClose(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); qsMove(e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter') { e.preventDefault(); var it = qs.items[qs.sel]; if (it) qsGo(it.link); }
    });
  }
  function qsGo(link) { qsClose(); location.href = link; }
  function qsMove(d) {
    if (!qs.items.length) return;
    qs.sel = (qs.sel + d + qs.items.length) % qs.items.length;
    var nodes = qs.list.querySelectorAll('.it');
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle('on', i === qs.sel);
    if (nodes[qs.sel]) nodes[qs.sel].scrollIntoView({ block: 'nearest' });
  }
  function qsRender(groups, v, loading) {
    var lv = v.toLowerCase();
    var pages = qsPages().filter(function (p) { return !lv || p.title.toLowerCase().indexOf(lv) >= 0; }).slice(0, lv ? 6 : 8);
    var all = (pages.length ? [{ label: lv ? 'Pages' : 'Go to', items: pages }] : []).concat(groups);
    qs.root.querySelector('.bx').parentNode.classList.toggle('dark', document.documentElement.classList.contains('dark'));
    qs.items = []; qs.sel = 0;
    var html = '';
    all.forEach(function (g) {
      html += '<div class="g">' + esc(g.label) + '</div>';
      g.items.forEach(function (it) {
        html += '<a class="it' + (qs.items.length ? '' : ' on') + '" data-i="' + qs.items.length + '" href="' + esc(it.link) + '"><b>' + esc(it.title) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</a>';
        qs.items.push(it);
      });
    });
    if (!qs.items.length) html = '<div class="em">' + (loading ? 'Searching…' : v.length >= 2 ? 'Nothing found for “' + esc(v) + '”' : 'Type at least 2 letters') + '</div>';
    else if (loading) html += '<div class="em">Searching…</div>';
    qs.list.innerHTML = html;
    var nodes = qs.list.querySelectorAll('.it');
    for (var i = 0; i < nodes.length; i++) nodes[i].addEventListener('click', function (e) { e.preventDefault(); qsGo(qs.items[+this.getAttribute('data-i')].link); });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (qs && qs.host.style.display === 'block') qsClose(); else qsOpen(); }
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button, [data-quick-search]');
    if (!b) return;
    if (b.hasAttribute('data-quick-search') || /Quick search/i.test(b.textContent || '')) { e.preventDefault(); qsOpen(); }
  }, true);
  window.CRMQuickSearch = { open: qsOpen, close: qsClose };
  // The React top bar hides its "Quick search…" button on phones: add an icon button there.
  function qsMobileBtn() {
    var bs = document.querySelectorAll('header button');
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i];
      if (b.hasAttribute('data-quick-search') || !/Quick search/.test(b.textContent || '') || b.previousElementSibling && b.previousElementSibling.hasAttribute('data-qs-mobile')) continue;
      var m = document.createElement('button');
      m.setAttribute('data-quick-search', '1'); m.setAttribute('data-qs-mobile', '1'); m.setAttribute('aria-label', 'Quick search');
      m.className = 'md:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800';
      m.textContent = '⌕'; m.style.fontSize = '1.15rem';
      b.parentNode.insertBefore(m, b);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', qsMobileBtn); else qsMobileBtn();
  setTimeout(qsMobileBtn, 1500); setTimeout(qsMobileBtn, 4000);

  // ── "⬇ Report" in the top bar: this page's report as Excel or PDF ─────
  // The same downloads as the Reports page, one click from the page itself
  // (managers and above; money / salary / staff pages only for the roles allowed to see them).
  var MGR = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];
  var PAGE_REPORTS = [
    [/^\/customers\/?$/, '/customers/export', 'customers'], [/^\/meetings\/?$/, '/meetings/export', 'follow-ups'],
    [/^\/quotations\/?$/, '/quotations/export', 'quotations'], [/^\/products\/?$/, '/products/export', 'products'],
    [/^\/orders\/?$/, '/reports/orders', 'orders'], [/^\/trials\/?$/, '/reports/trials', 'trials'],
    [/^\/price-requests\/?$/, '/reports/price-requests', 'price-requests'], [/^\/stock\/?$/, '/reports/stock', 'stock'],
    [/^\/vendors\/?$/, '/reports/purchase-orders', 'purchase-orders'], [/^\/attendance\/?$/, '/attendance/export', 'attendance'],
    [/^\/fuel-expense\/?$/, '/fuel-expense/export', 'fuel'], [/^\/leaves\/?$/, '/leaves/export', 'leave'],
    [/^\/appointments\/?$/, '/reports/appointments', 'appointments'], [/^\/md-desk\/?$/, '/reports/md-desk', 'ceo-desk'],
    [/^\/tasks\/?$/, '/reports/tasks', 'tasks'], [/^\/(admin\/)?users\/?$/, '/users/export', 'team'],
    [/^\/admin\/activity\/?$/, '/activity/export', 'activity-log'], [/^\/cpr\/?$/, '/reports/cpr', 'cpr'],
    [/^\/(projects|tooled-up|machine-accessories)\/?$/, '/reports/projects', 'projects'],
    [/^\/accounts\/?$/, '/reports/accounts', 'accounts', ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTS']],
    [/^\/payroll(\/[a-z-]+)?\/?$/, '/reports/payroll', 'payroll', ['SUPER_ADMIN', 'ADMIN']],
    [/^\/hr\/?$/, '/reports/hr', 'hr-employees', ['SUPER_ADMIN', 'ADMIN']],
    [/^\/sales-report\/?$/, '/reports/sales-entries', 'sales-entries'], [/^\/internal-meetings\/?$/, '/reports/internal-meetings', 'internal-meetings'],
    [/^\/mom\/?$/, '/reports/mom', 'mom'], [/^\/admin\/location-history\/?$/, '/reports/daily-movement', 'tracking']
  ];
  function pageReport() {
    var r = (user() || {}).role, p = location.pathname;
    for (var i = 0; i < PAGE_REPORTS.length; i++) if (PAGE_REPORTS[i][0].test(p)) return (PAGE_REPORTS[i][3] || MGR).indexOf(r) !== -1 ? PAGE_REPORTS[i] : null;
    return null;
  }
  function reportGet(rep, fmt, range) {
    var d = new Date(), pad = function (v) { return ('0' + v).slice(-2); };
    var iso = function (x) { return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
    var q = ['format=' + fmt];
    if (range === 'month') { q.push('from=' + iso(new Date(d.getFullYear(), d.getMonth(), 1))); q.push('to=' + iso(d)); }
    var name = rep[2] + (range === 'month' ? '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) : '-all') + '.' + (fmt === 'excel' ? 'xlsx' : 'pdf');
    pasteNote('Preparing ' + name + '…');
    return fetch(API + '/api' + rep[1] + '?' + q.join('&'), { headers: { Authorization: 'Bearer ' + (token() || '') } }).then(function (res) {
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.message || 'Could not make the report'); });
      return res.blob();
    }).then(function (b) {
      return b.slice(0, 4).arrayBuffer().then(function (h) {
        var u8 = new Uint8Array(h);
        var ok = fmt === 'excel' ? (u8[0] === 80 && u8[1] === 75) : (u8[0] === 37 && u8[1] === 80 && u8[2] === 68 && u8[3] === 70);
        if (!ok) throw new Error('The server sent an error instead of the file.');
        var u = URL.createObjectURL(b), a = document.createElement('a');
        a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
        pasteNote('⬇ Downloaded ' + name);
      });
    }).catch(function (e) { pasteNote(e.message, true); });
  }
  function reportButton() {
    var rep = pageReport();
    if (!rep || document.querySelector('[data-page-report]')) return;
    var csb = document.querySelector('#company-switcher .cs-buttons');   // Quotations: in its own top bar, for TMS and APJ alike
    var qs = csb || Array.prototype.find.call(document.querySelectorAll('header button'), function (b) { return /Quick search/.test(b.textContent || '') && !b.hasAttribute('data-qs-mobile'); });
    // pages with their own top bar (Payroll…): next to the page title instead
    var title = qs ? null : Array.prototype.find.call(document.querySelectorAll('h1.page-title, main h1'), function (h) { return h.offsetParent && !/Checking access/.test(h.textContent || ''); });
    if (!qs && !title) return;
    var wrap = document.createElement('div');
    wrap.setAttribute('data-page-report', rep[2]);
    wrap.style.cssText = 'position:relative;display:inline-block;margin-right:.5rem';
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = '⬇ Report'; b.setAttribute('aria-haspopup', 'menu'); b.title = 'Download this page’s report (Excel / PDF)';
    b.className = 'btn-secondary btn-sm';
    var menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.style.cssText = 'display:none;position:absolute;right:0;top:110%;z-index:60;min-width:220px;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.15);padding:6px;font-size:13px';
    [['This month — Excel', 'excel', 'month'], ['This month — PDF', 'pdf', 'month'], ['All time — Excel', 'excel', 'all'], ['All time — PDF', 'pdf', 'all']].forEach(function (o) {
      var it = document.createElement('button');
      it.type = 'button'; it.textContent = o[0]; it.setAttribute('role', 'menuitem'); it.setAttribute('data-report-fmt', o[1] + '-' + o[2]);
      it.style.cssText = 'display:block;width:100%;text-align:left;padding:7px 10px;border-radius:6px;background:none;border:0;cursor:pointer;color:inherit';
      it.onmouseenter = function () { it.style.background = '#f1f5f9'; }; it.onmouseleave = function () { it.style.background = 'none'; };
      it.addEventListener('click', function () { menu.style.display = 'none'; reportGet(rep, o[1], o[2]); });
      menu.appendChild(it);
    });
    if (MGR.indexOf((user() || {}).role) !== -1) {
      var more = document.createElement('a');
      more.href = '/admin/reports/'; more.textContent = 'Other dates & all reports →';
      more.style.cssText = 'display:block;padding:7px 10px;border-top:1px solid #e2e8f0;margin-top:4px;color:#1e3a5f;font-weight:600';
      menu.appendChild(more);
    }
    b.addEventListener('click', function (e) { e.stopPropagation(); menu.style.display = menu.style.display === 'none' ? 'block' : 'none'; });
    document.addEventListener('click', function () { menu.style.display = 'none'; });
    wrap.appendChild(b); wrap.appendChild(menu);
    if (qs) qs.parentNode.insertBefore(wrap, qs);
    else { wrap.style.cssText += ';margin:0 0 0 .75rem;vertical-align:middle;font-size:13px;font-weight:500;line-height:1.2;letter-spacing:0;text-transform:none'; b.style.fontSize = '13px'; title.appendChild(wrap); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reportButton); else reportButton();
  // React pages change page without reloading (and may redraw the top bar): keep the button right
  var repPath = location.pathname;
  setInterval(function () {
    if (location.pathname !== repPath) { repPath = location.pathname; var w = document.querySelector('[data-page-report]'); if (w) w.remove(); }
    reportButton();
  }, 1500);

  // ?q=… from a quick-search result: type it into the page's own search box.
  (function qsPrefill() {
    var q = null;
    try { q = new URLSearchParams(location.search).get('q'); } catch (e) {}
    if (!q) return;
    var tries = 0;
    (function look() {
      var cands = document.querySelectorAll('input[type="search"], input[placeholder^="Search" i], input[placeholder^="search" i]');
      for (var i = 0; i < cands.length; i++) {
        var inp = cands[i];
        if (!inp.offsetParent || inp.disabled || inp.readOnly) continue;
        var set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        set.call(inp, q);
        ['input', 'keyup', 'change'].forEach(function (t) { inp.dispatchEvent(new Event(t, { bubbles: true })); });
        return;
      }
      if (++tries < 40) setTimeout(look, 300);
    })();
  })();
})();
