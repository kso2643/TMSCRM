/* crm-drafts.js — every form keeps what you type (v11.61). Loaded by crm-global.js on every page.

   While you type in a form (a pop-up, a "new …" page, a note box) each field is kept in this
   browser. If the page is left before saving — Back pressed by mistake, a refresh, the app closed,
   the phone ran out of charge — the typing is put back when the same form opens again, and a small
   bar says so (with "Throw away"). Saving clears it: a Save / Submit / Send click followed by the
   server accepting it.

   Safe by design: a field is only filled back if it still holds exactly what it held when you
   started typing (so opening a different record, or a record changed since, is never overwritten).
   Passwords, search / filter boxes, file pickers and log-in pages are never kept.
   The quotation designer keeps its own draft (quote-draft.js). */
(function () {
  'use strict';
  if (window.__crmDrafts) return;
  window.__crmDrafts = true;
  var path = location.pathname.replace(/index\.html$/, '');
  if (/^\/(login|trial-sheet|quotations)\//.test(path) || path === '/') return;

  var KEY = 'crm_drafts_v1', MAX_AGE = 7 * 864e5, MAX_LEN = 20000;
  var store = load();
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}, now = Date.now(), changed = false;
      Object.keys(s).forEach(function (p) {
        Object.keys(s[p] || {}).forEach(function (c) { if (!s[p][c] || now - (s[p][c].at || 0) > MAX_AGE) { delete s[p][c]; changed = true; } });
        if (!Object.keys(s[p] || {}).length) { delete s[p]; changed = true; }
      });
      if (changed) try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
      return s;
    } catch (e) { return {}; }
  }
  var saveT = null;
  function persistNow() { clearTimeout(saveT); try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {} }
  // v11.85: what was typed in the last moment before a refresh is kept too
  ['pagehide', 'beforeunload'].forEach(function (ev) { window.addEventListener(ev, function () { if (saveT) persistNow(); }); });
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(store)); }
      catch (e) {   // full → drop the oldest pages' drafts and try once more
        var all = []; Object.keys(store).forEach(function (p) { Object.keys(store[p]).forEach(function (c) { all.push([store[p][c].at, p, c]); }); });
        all.sort(function (a, b) { return a[0] - b[0]; }).slice(0, Math.ceil(all.length / 2)).forEach(function (x) { delete store[x[1]][x[2]]; });
        try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e2) {}
      }
    }, 250);
  }
  function page() { return store[path] || (store[path] = {}); }

  // ── which fields ──────────────────────────────────────────────────
  var TYPES = /^(text|tel|email|number|date|time|datetime-local|month|week|url|)$/;
  var SKIP_NAME = /search|filter|password|passwd|otp|captcha|token|quick.?find|query/i;
  var SKIP_BOX = /filter|toolbar|search|pagination|pager|ac-bar|pr-filters|crm-qs|quick-?search|ox-bar|ls-list/i;
  function cls(n) { return typeof n.className === 'string' ? n.className : (n.getAttribute && n.getAttribute('class')) || ''; }
  function eligible(el) {
    if (!el || !el.tagName || el.disabled || el.readOnly) return false;
    var t = el.tagName;
    if (t === 'INPUT') { if (!TYPES.test((el.getAttribute('type') || '').toLowerCase())) return false; }
    else if (t !== 'TEXTAREA' && t !== 'SELECT' && !(el.isContentEditable && (!el.parentElement || !el.parentElement.isContentEditable))) return false;
    if (SKIP_NAME.test([el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('autocomplete')].join(' '))) return false;
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      if (n.hasAttribute && (n.hasAttribute('data-no-draft') || n.getAttribute('role') === 'search')) return false;
      var tg = n.tagName;
      if (tg === 'HEADER' || tg === 'ASIDE' || tg === 'NAV') return false;
      if (SKIP_BOX.test(cls(n) + ' ' + (n.id || ''))) return false;
      if (/^(crm-alerts|crm-md-pop|crm-nav-drawer|ac-sugg)$/.test(n.id || '')) return false;
    }
    // a one-line box / pick-list straight on a list page is a filter, not a form — only note boxes count there
    if (t !== 'TEXTAREA' && !el.isContentEditable && !el.closest(FORMISH)) return false;
    if (el.closest('td') && !rowId(el)) return false;   // a table row without an id — can't tell rows apart safely
    return true;
  }
  var FORMISH = '.fixed.inset-0,form,[role=dialog],dialog,[class*=modal],[class*=Modal],[class*=dlg],[class*=dialog],[class*=drawer],[class*=sheet],[class*=editor],[class*=form],[class*=Form],[id*=form],[class*=compose],[class*=-new],[id*=-new],[id^=new]';
  function rowId(el) {
    var r = el.closest('[data-id],[data-row-id],[data-item-id],[data-key],tr[id]');
    return r ? (r.getAttribute('data-id') || r.getAttribute('data-row-id') || r.getAttribute('data-item-id') || r.getAttribute('data-key') || r.id) : '';
  }
  var BOX_SEL = '[role=dialog],.fixed.inset-0,dialog,[class*=modal],[class*=Modal],[class*=dlg],[class*=dialog],[class*=drawer],[class*=sheet],form';
  function box(el) { return el.closest(BOX_SEL) || el.closest('main,#app-shell-root') || document.body; }
  function boxKey(b) {
    var h = b.querySelector('h1,h2,h3,h4,legend,[class*=title]');
    var head = h ? (h.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    var tag = b === document.body ? 'page' : b.tagName.toLowerCase() + (b.id ? '#' + b.id : '');
    return tag + '|' + head + '|' + (location.hash || '').slice(0, 40);
  }
  function labelOf(el) {
    var l = '';
    if (el.id) { try { var lb = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (lb) l = lb.textContent; } catch (e) {} }
    if (!l && el.closest('label')) l = el.closest('label').textContent;
    if (!l) l = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || el.id || '';
    if (!l) { var p = el.previousElementSibling; if (p && /LABEL|SPAN|B|P|DIV/.test(p.tagName) && (p.textContent || '').length < 60) l = p.textContent; }
    if (!l && el.parentElement) { var pl = el.parentElement.querySelector('label'); if (pl) l = pl.textContent; }
    return (l || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  }
  function fieldKey(el, b) {
    var base = el.tagName + ':' + (el.getAttribute('type') || '') + ':' + labelOf(el) + ':' + rowId(el);
    // the n-th field with the same description in this box
    var same = 0, all = b.querySelectorAll('input,textarea,select,[contenteditable]');
    for (var i = 0; i < all.length; i++) { if (all[i] === el) break; if (all[i].tagName === el.tagName && eligible(all[i]) && labelOf(all[i]) === labelOf(el) && rowId(all[i]) === rowId(el)) same++; }
    return base + '#' + same;
  }
  function getV(el) { return el.isContentEditable && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' ? el.innerHTML : el.value; }
  function setV(el, v) {
    if (el.isContentEditable && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') { el.innerHTML = v; }
    else {
      if (el.tagName === 'SELECT' && !Array.prototype.some.call(el.options, function (o) { return o.value === v; })) return false;
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      var d = Object.getOwnPropertyDescriptor(proto, 'value');
      if (d && d.set) d.set.call(el, v); else el.value = v;   // works with the React pages too
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // ── keeping the typing ────────────────────────────────────────────
  var orig = new WeakMap();
  function startOf(el) { if (!orig.has(el)) orig.set(el, getV(el)); return orig.get(el); }
  document.addEventListener('focusin', function (e) { if (eligible(e.target)) startOf(e.target); }, true);
  function record(e) {
    var el = e.target;
    if (!e.isTrusted || !eligible(el)) return;
    var o = startOf(el), v = getV(el), b = box(el), bk = boxKey(b), fk = fieldKey(el, b), P = page();
    if (v === o || String(v).length > MAX_LEN) {
      if (P[bk] && P[bk].f[fk]) { delete P[bk].f[fk]; if (!Object.keys(P[bk].f).length) delete P[bk]; persist(); }
      return;
    }
    P[bk] = P[bk] || { at: 0, f: {} };
    P[bk].at = Date.now();
    P[bk].f[fk] = { o: o, v: v };
    persist();
  }
  document.addEventListener('input', record, true);
  document.addEventListener('change', record, true);

  // ── saved → forget ────────────────────────────────────────────────
  // A Save / Submit / Send (click, form submit or Enter in a one-line box), then the server says OK.
  var SAVE_TXT = /save|submit|create|add|update|send|post|approve|confirm|done|apply|upload|raise|request|book|record|punch|log|reply|ok\b|✓|➤|➜/i;
  var NOT_SAVE = /draft|cancel|close|back|discard|clear|reset|remove|delete|search|filter|preview|download|print|template/i;
  var armed = [];   // [{ box, key, until }]
  function arm(b) { armed.push({ box: b, key: boxKey(b), until: Date.now() + 8000 }); }
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest && e.target.closest('button,[type=submit],a[role=button],[role=button]');
    if (!btn) return;
    var t = (btn.textContent || '') + ' ' + (btn.getAttribute('aria-label') || '') + ' ' + (btn.getAttribute('title') || '');
    if ((btn.type === 'submit' || SAVE_TXT.test(t)) && !NOT_SAVE.test(t)) arm(box(btn));
  }, true);
  document.addEventListener('submit', function (e) { arm(box(e.target)); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && e.target && e.target.tagName === 'INPUT' && eligible(e.target)) arm(box(e.target)); }, true);
  var BACKGROUND = /location|ping|alerts-feed|\/read\b|heartbeat|presence|track|unread|activity-log|seen|typing/i;   // the page's own background calls don't count
  function serverOk(method, url) {
    if (/^(GET|HEAD|OPTIONS)$/i.test(method || 'GET') || BACKGROUND.test(url || '')) return;
    var now = Date.now(), P = page(), hit = false;
    armed = armed.filter(function (a) { return a.until > now; });
    armed.forEach(function (a) { if (P[a.key]) { delete P[a.key]; hit = true; } });
    armed = [];
    if (hit) { persist(); var c = document.getElementById('crm-draft-chip'); if (c) c.remove(); }
  }
  var of = window.fetch;
  if (of) window.fetch = function (u, o) {
    var m = (o && o.method) || (u && u.method) || 'GET', p = of.apply(this, arguments);
    p.then(function (r) { if (r && r.ok) serverOk(m, typeof u === 'string' ? u : (u && u.url) || ''); }).catch(function () {});
    return p;
  };
  var xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__dm = m; this.__du = String(u || ''); return xo.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    var x = this;
    x.addEventListener('load', function () { if (x.status >= 200 && x.status < 300) serverOk(x.__dm, x.__du); });
    return xs.apply(this, arguments);
  };

  // ── putting it back ───────────────────────────────────────────────
  var seen = new WeakSet(), pending = [], restored = [];
  function scan() {
    var P = store[path];
    if (!P || !Object.keys(P).length) return;
    document.querySelectorAll('input,textarea,select,[contenteditable]').forEach(function (el) {
      if (seen.has(el) || !eligible(el)) return;
      seen.add(el);
      pending.push({ el: el, until: Date.now() + 6000 });
    });
    tryPending();
  }
  function tryPending() {
    var P = store[path] || {}, now = Date.now();
    pending = pending.filter(function (p) {
      var el = p.el;
      if (!el.isConnected || now > p.until) return false;
      var b = box(el), bk = boxKey(b), d = P[bk];
      if (!d) return true;
      var f = d.f[fieldKey(el, b)];
      if (!f) return true;               // the box's heading may still be loading — look again
      if (getV(el) !== f.o) return true; // not (yet) in the state the typing started from
      if (f.v === f.o) return false;
      if (!setV(el, f.v)) return true;   // select option not there yet
      orig.set(el, f.o);
      restored.push({ el: el, o: f.o, bk: bk });
      chip();
      return false;
    });
  }
  setInterval(function () { if (pending.length) tryPending(); }, 500);
  var mt = null;
  new MutationObserver(function () { clearTimeout(mt); mt = setTimeout(scan, 200); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();

  function chip() {
    if (document.getElementById('crm-draft-chip')) return;
    var c = document.createElement('div');
    c.id = 'crm-draft-chip';
    c.setAttribute('role', 'status');
    c.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483300;display:flex;gap:10px;align-items:center;background:#0f2c45;color:#fff;' +
      'padding:9px 12px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.3);font:600 13px/1.3 Inter,system-ui,sans-serif;max-width:calc(100vw - 24px)';
    var t = document.createElement('span'); t.textContent = '📝 What you typed before is back — not saved yet.';
    var x = document.createElement('button'); x.type = 'button'; x.textContent = 'Throw away'; x.setAttribute('data-draft-discard', '1');
    x.style.cssText = 'border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;border-radius:8px;padding:4px 10px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap';
    x.onclick = function () {
      // v11.85: everything kept for this page goes — also boxes not put back yet — and is written at once,
      // so a refresh right after cannot bring it back
      restored.forEach(function (r) { if (r.el.isConnected) setV(r.el, r.o); });
      restored = []; pending = [];
      delete store[path]; persistNow(); c.remove();
    };
    var ok = document.createElement('button'); ok.type = 'button'; ok.textContent = 'OK';
    ok.style.cssText = 'border:0;background:#f08a24;color:#fff;border-radius:8px;padding:4px 12px;font:700 12px Inter,system-ui,sans-serif;cursor:pointer';
    ok.onclick = function () { c.remove(); };
    c.appendChild(t); c.appendChild(x); c.appendChild(ok);
    document.body.appendChild(c);
    setTimeout(function () { if (c.parentNode) c.remove(); }, 15000);
  }
  window.CRMDrafts = { forget: function () { delete store[path]; persistNow(); }, _store: function () { return store; } };
})();
