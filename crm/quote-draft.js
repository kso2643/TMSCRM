/* quote-draft.js — the quotation being typed is kept on this device (v11.61).
   Every 2 seconds (and when the page is left) the open TMS / APJ form is compared with what was
   last saved or loaded; if it differs it is kept in this browser. Coming back to the page — after
   pressing Back by mistake, a refresh, closing the app — puts it back, still editing the same
   quotation, with a bar to throw it away. Saving the quotation clears it. */
(function () {
  'use strict';
  if (window.__quoteDraft) return;
  window.__quoteDraft = true;
  var KEY = 'crm_quote_draft_v1', MAX_AGE = 14 * 864e5;
  function firm() { try { return localStorage.getItem('activeCompany') === 'TMS' ? 'TMS' : 'APJ'; } catch (e) { return 'APJ'; } }
  function apiOf(f) { return f === 'TMS' ? window.tms_draftApi : window.apj_draftApi; }
  function collect(f) { var c = f === 'TMS' ? window.tms_collectDraft : window.apj_collectDraft; try { return c ? c() : null; } catch (e) { return null; } }
  // what matters for "was anything typed": everything except the throw-away id and the dates the form fills by itself
  function sig(d) {
    if (!d) return '';
    var x = JSON.parse(JSON.stringify(d));
    delete x.id; delete x.date; delete x.enquiryDate;
    (x.items || []).forEach(function (i) { delete i.id; });
    return JSON.stringify(x);
  }
  function meaningful(d) {
    if (!d) return false;
    if ((d.customer || '').trim() || (d.subject || '').trim() || (d.attention || '').trim()) return true;
    return (d.items || []).some(function (i) { return ['itemCode', 'productCode', 'productName', 'description', 'spec', 'brand', 'unitPrice', 'moq', 'notes'].some(function (k) { return i[k] != null && String(i[k]).trim() !== ''; }); });
  }
  function read() { try { var d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && Date.now() - d.at < MAX_AGE ? d : null; } catch (e) { return null; } }
  function drop() { try { localStorage.removeItem(KEY); } catch (e) {} }
  var base = {};       // firm → signature of the last saved / loaded / blank form
  var paused = true;   // until the start-up restore is done

  function setBase(f) { base[f || firm()] = sig(collect(f || firm())); }
  var discarded = false;   // v11.85: "Throw away" pressed — never save the form again on this page load
  function tick() {
    if (paused || discarded) return;
    var f = firm(), d = collect(f);
    if (!d) return;
    var s = sig(d);
    if (s === base[f] || !meaningful(d)) { var old = read(); if (old && old.firm === f) drop(); return; }
    var api = apiOf(f);
    try { localStorage.setItem(KEY, JSON.stringify({ firm: f, at: Date.now(), editingId: api ? api.editingId() : null, data: d })); } catch (e) {}
  }

  // saved, or a saved quotation opened for editing → that is the new "nothing typed yet" point
  var of = window.fetch;
  window.fetch = function (u, o) {
    var p = of.apply(this, arguments);
    var url = typeof u === 'string' ? u : (u && u.url) || '';
    var m = ((o && o.method) || 'GET').toUpperCase();
    if (/\/api\/quotations(\/[^/?]+)?(\?|$)/.test(url) && !/\/pdf/.test(url)) {
      p.then(function (r) {
        if (!r.ok) return;
        var saving = m === 'POST' || m === 'PUT', opening = m === 'GET' && /\/api\/quotations\/[^/?]+/.test(url);
        if (saving || opening) setTimeout(function () { setBase(); if (saving) drop(); }, opening ? 700 : 300);
      }).catch(function () {});
    }
    return p;
  };
  ['pagehide', 'beforeunload'].forEach(function (ev) { window.addEventListener(ev, tick); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') tick(); });

  function bar(d) {
    var old = document.getElementById('qd-bar'); if (old) old.remove();
    var b = document.createElement('div');
    b.id = 'qd-bar';
    b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;' +
      'background:#0f2c45;color:#fff;padding:10px 14px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.3);font:600 13px/1.35 Inter,system-ui,sans-serif;max-width:calc(100vw - 24px)';
    var t = new Date(d.at);
    var what = (d.data.customer ? d.data.customer + ' · ' : '') + ((d.data.items || []).filter(function (i) { return i.productName || i.itemCode; }).length) + ' items';
    b.innerHTML = '<span>📝 Your unsaved quotation is back (' + d.firm + ' · ' + what.replace(/[<>&]/g, '') + ' · typed ' +
      t.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + '). Press Save when ready.</span>';
    var x = document.createElement('button');
    x.type = 'button'; x.textContent = 'Throw away'; x.setAttribute('data-qd-discard', '1');
    x.style.cssText = 'border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;border-radius:8px;padding:5px 10px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer';
    x.onclick = function () {
      if (!confirm('Throw away this unsaved quotation?')) return;
      // v11.85: the page used to save the restored form again while reloading, so it came back — stop that first
      discarded = true; paused = true; drop();
      b.remove();
      var f = firm(), clear = f === 'TMS' ? window.tms_newQuotation : window.apj_newQuotation;
      if (clear) {   // empty form straight away, no reload
        var oc = window.confirm; window.confirm = function () { return true; };
        try { clear(); } catch (e) {} finally { window.confirm = oc; }
        drop(); setBase(f); discarded = false; paused = false;
      } else location.reload();
    };
    var ok = document.createElement('button');
    ok.type = 'button'; ok.textContent = 'OK';
    ok.style.cssText = 'border:0;background:#f08a24;color:#fff;border-radius:8px;padding:5px 12px;font:700 12px Inter,system-ui,sans-serif;cursor:pointer';
    ok.onclick = function () { b.remove(); };
    b.appendChild(x); b.appendChild(ok);
    document.body.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.remove(); }, 20000);
  }

  function start() {
    if (!window.tms_draftApi && !window.apj_draftApi) return setTimeout(start, 300);
    setTimeout(function () {
      setBase('TMS'); setBase('APJ');
      var d = read();
      // opened from a link to a particular quotation → that wins, keep the draft for later
      if (d && !/[?&](id|edit|quotationId|desk)=/.test(location.search)) {
        try {
          if (d.firm !== firm() && window.setActiveCompany) window.setActiveCompany(d.firm);
          var api = apiOf(d.firm);
          if (api) {
            api.restore(d.data, d.editingId);
            setTimeout(function () { if (window.QuoteFirm && d.data.quotationNo) { var n = document.getElementById('meta-no'); if (n) n.value = d.data.quotationNo; } }, 120);
            bar(d);
          }
        } catch (e) { /* a broken draft — leave the form as it is */ }
      }
      paused = false;
      setInterval(tick, 2000);
    }, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
