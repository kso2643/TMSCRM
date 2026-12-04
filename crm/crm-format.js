/* crm-format.js — writing notes / descriptions anywhere in the CRM (v11.61). Loaded by crm-global.js.

   • Numbered lists: type "1. first point", press Enter → "2. " is put in for you (also "1)" and
     "- " / "• " bullets). Enter on an empty "3. " ends the list. Numbers below are renumbered.
   • Ctrl+B bold, Ctrl+I italic, Ctrl+U underline on the selected text (press again to undo).
     Note boxes can't hold real formatting, so the letters themselves are turned into bold / italic
     letters (𝗯𝗼𝗹𝗱, 𝘪𝘵𝘢𝘭𝘪𝘤) and underline marks (u̲n̲d̲e̲r̲) — they stay formatted when saved, shown on
     other pages, pasted into Gmail / Outlook / WhatsApp, and in the quotation mail. PDFs print
     them as plain letters (their fonts have no such letters).
   • A small B / I / U / 1. / • bar over the note box you are in (handy on the phone).
   • Paste cells from Excel / Google Sheets → a lined-up table (see below).
   Ctrl+Z undoes any of it. A box marked data-no-format is left alone. */
(function () {
  'use strict';
  if (window.CRMFormat) return;

  // ── styled letters ────────────────────────────────────────────────
  var BOLD = [0x1D5D4, 0x1D5EE, 0x1D7EC], ITAL = [0x1D608, 0x1D622, null], BOTH = [0x1D63C, 0x1D656, 0x1D7EC], UL = '̲';
  // a character → { c: plain letter, b: bold?, i: italic? }
  function decode(ch) {
    var cp = ch.codePointAt(0);
    if (cp === 0x210E) return { c: 'h', b: false, i: true };
    if (cp >= 0x1D7CE && cp <= 0x1D7FF) { var k = Math.floor((cp - 0x1D7CE) / 10); return { c: String((cp - 0x1D7CE) % 10), b: k === 0 || k === 4, i: false }; }
    if (cp >= 0x1D400 && cp <= 0x1D6A3) {
      var st = Math.floor((cp - 0x1D400) / 52), o = (cp - 0x1D400) % 52;
      var c = String.fromCharCode(o < 26 ? 65 + o : 97 + o - 26);
      return { c: c, b: [0, 2, 9, 11, 4, 7].indexOf(st) !== -1, i: [1, 2, 10, 11].indexOf(st) !== -1 };
    }
    return { c: ch, b: false, i: false };
  }
  function encode(c, b, i) {
    var set = b && i ? BOTH : b ? BOLD : i ? ITAL : null;
    if (!set) return c;
    var x = c.charCodeAt(0);
    if (x >= 65 && x <= 90) return String.fromCodePoint(set[0] + x - 65);
    if (x >= 97 && x <= 122) return String.fromCodePoint(set[1] + x - 97);
    if (x >= 48 && x <= 57 && set[2]) return String.fromCodePoint(set[2] + x - 48);
    return c;
  }
  function isAlnum(c) { return /[A-Za-z0-9]/.test(c); }
  // text → [{ c, b, i, u }]
  function parts(s) {
    var out = [], a = Array.from(s);
    for (var k = 0; k < a.length; k++) {
      if (a[k] === UL) { if (out.length) out[out.length - 1].u = true; continue; }
      var d = decode(a[k]); d.u = false; out.push(d);
    }
    return out;
  }
  function join(ps) { return ps.map(function (p) { return encode(p.c, p.b, p.i) + (p.u && p.c !== '\n' ? UL : ''); }).join(''); }
  function plain(s) { return parts(String(s == null ? '' : s)).map(function (p) { return p.c; }).join(''); }
  function toggle(s, what) {
    var ps = parts(s), letters = ps.filter(function (p) { return what === 'u' ? p.c !== '\n' && p.c !== ' ' : isAlnum(p.c); });
    if (!letters.length) return s;
    var all = letters.every(function (p) { return p[what]; });
    ps.forEach(function (p) { if (what === 'u' ? p.c !== '\n' : isAlnum(p.c)) p[what] = !all; });
    return join(ps);
  }

  // ── which boxes ───────────────────────────────────────────────────
  function textBox(el) {
    if (!el || el.disabled || el.readOnly || (el.closest && el.closest('[data-no-format]'))) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') return /^(text|)$/i.test(el.getAttribute('type') || '') && !/search|password|email|otp|code|no\b|number|qty|price|amount|gst|pin|phone|mobile/i.test([el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label')].join(' '));
    return false;
  }
  // replace [a, b) with text — through the browser's own typing, so Ctrl+Z works and React pages notice
  function put(el, a, b, text, selA, selB) {
    el.focus();
    el.setSelectionRange(a, b);
    var ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) {}
    if (!ok || el.value.slice(a, a + text.length) !== text) {
      var v = el.value.slice(0, a) + text + el.value.slice(b);
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.setSelectionRange(selA == null ? a + text.length : selA, selB == null ? (selA == null ? a + text.length : selA) : selB);
  }
  function style(el, what) {
    var a = el.selectionStart, b = el.selectionEnd;
    if (a == null) return false;
    if (a === b) {   // nothing selected → the word at the cursor
      var v = el.value; while (a > 0 && /\S/.test(v[a - 1]) && v[a - 1] !== '\n') a--; while (b < v.length && /\S/.test(v[b])) b++;
      if (a === b) return false;
      while (b < v.length && v[b] === UL) b++;
    }
    var s = el.value.slice(a, b), t = toggle(s, what);
    if (t === s) return false;
    put(el, a, b, t, a, a + t.length);
    return true;
  }

  // ── numbered lists ────────────────────────────────────────────────
  var NUM = /^(\s*)(\d{1,3})([.)])(\s+)(.*)$/, BUL = /^(\s*)([-•*])(\s+)(.*)$/;
  function lineAt(v, pos) { var s = v.lastIndexOf('\n', pos - 1) + 1, e = v.indexOf('\n', pos); return { s: s, e: e === -1 ? v.length : e }; }
  function enter(el) {
    var v = el.value, pos = el.selectionStart;
    if (pos !== el.selectionEnd) return false;
    var L = lineAt(v, pos), line = v.slice(L.s, L.e), before = v.slice(L.s, pos), m;
    if ((m = NUM.exec(line))) {
      if (pos - L.s < m[1].length + m[2].length + m[3].length) return false;   // cursor inside the number itself
      if (!m[5].trim() && !v.slice(pos, L.e).trim()) { put(el, L.s, L.e, m[1]); return true; }   // empty point → end the list
      var n = parseInt(m[2], 10) + 1, ins = '\n' + m[1] + n + m[3] + ' ';
      // renumber the points below in the same list
      var rest = v.slice(L.e), tail = '', k = 0, n2 = n + 1, lines = rest.split('\n');
      // lines[0] is '' (the text after the cursor's line starts with \n) unless at end
      for (k = 1; k < lines.length; k++) {
        var mm = NUM.exec(lines[k]);
        if (!mm || mm[1] !== m[1] || mm[3] !== m[3]) break;
        lines[k] = mm[1] + (n2++) + mm[3] + mm[4] + mm[5];
      }
      if (k > 1) {
        tail = lines.slice(0, k).join('\n');
        var origLen = rest.split('\n').slice(0, k).join('\n').length;
        var after = v.slice(pos, L.e);
        put(el, pos, L.e + origLen, ins + after + tail, pos + ins.length);
      } else put(el, pos, pos, ins);
      return true;
    }
    if ((m = BUL.exec(line))) {
      if (pos - L.s < m[1].length + 1) return false;
      if (!m[4].trim() && !v.slice(pos, L.e).trim()) { put(el, L.s, L.e, m[1]); return true; }
      put(el, pos, pos, '\n' + m[1] + m[2] + ' ');
      return true;
    }
    return false;
  }
  // the 1. / • buttons: number (or bullet) the selected lines, or start a list on this line
  function listify(el, kind) {
    var v = el.value, a = el.selectionStart, b = el.selectionEnd;
    var s = lineAt(v, a).s, e = lineAt(v, b).e, lines = v.slice(s, e).split('\n');
    var already = lines.every(function (l) { return kind === 'n' ? NUM.test(l) : BUL.test(l); });
    var n = 1;
    var out = lines.map(function (l) {
      if (already) { var m = kind === 'n' ? NUM.exec(l) : BUL.exec(l); return m[1] + (kind === 'n' ? m[5] : m[4]); }
      var t = l.replace(NUM, '$1$5').replace(BUL, '$1$4');
      if (!t.trim() && lines.length > 1) return t;
      return (kind === 'n' ? (n++) + '. ' : '• ') + t;
    }).join('\n');
    put(el, s, e, out, s + out.length);
  }

  document.addEventListener('keydown', function (e) {
    var el = e.target;
    if (!textBox(el) || e.defaultPrevented || e.isComposing) return;
    var k = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i' || k === 'u')) {
      e.preventDefault();          // Ctrl+U would otherwise open the page source
      style(el, k === 'b' ? 'b' : k === 'i' ? 'i' : 'u');
      return;
    }
    if (k === 'enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && el.tagName === 'TEXTAREA') {
      if (enter(el)) { e.preventDefault(); e.stopPropagation(); }
    }
  }, true);

  // ── the little bar ────────────────────────────────────────────────
  var bar = null, cur = null, hideT = null;
  function mk() {
    bar = document.createElement('div');
    bar.id = 'crm-fmt-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Text style');
    bar.style.cssText = 'position:fixed;z-index:2147483200;display:none;gap:2px;padding:3px;border-radius:9px;background:#0f2c45;box-shadow:0 6px 18px rgba(0,0,0,.25)';
    [['b', 'B', 'Bold (Ctrl+B)', 'font-weight:800'], ['i', 'I', 'Italic (Ctrl+I)', 'font-style:italic;font-family:Georgia,serif'], ['u', 'U', 'Underline (Ctrl+U)', 'text-decoration:underline'],
     ['n', '1.', 'Numbered list (Enter gives the next number)', ''], ['l', '•', 'Bullet list', '']].forEach(function (x) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.textContent = x[1]; btn.title = x[2]; btn.setAttribute('aria-label', x[2]); btn.setAttribute('data-fmt', x[0]);
      btn.style.cssText = 'min-width:28px;height:26px;border:0;border-radius:6px;background:transparent;color:#fff;font:600 13px Inter,system-ui,sans-serif;cursor:pointer;' + x[3];
      btn.addEventListener('mouseenter', function () { btn.style.background = 'rgba(255,255,255,.15)'; });
      btn.addEventListener('mouseleave', function () { btn.style.background = 'transparent'; });
      btn.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the cursor / selection in the box
      btn.addEventListener('click', function () {
        if (!cur) return;
        if (x[0] === 'n' || x[0] === 'l') listify(cur, x[0] === 'n' ? 'n' : 'l'); else style(cur, x[0]);
      });
      bar.appendChild(btn);
    });
    document.body.appendChild(bar);
  }
  function place() {
    if (!bar || !cur || !cur.isConnected) return;
    var r = cur.getBoundingClientRect();
    if (r.width < 120 || r.bottom < 0 || r.top > innerHeight) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    var w = bar.offsetWidth || 150, h = bar.offsetHeight || 32;
    var top = r.top - h - 4; if (top < 4) top = Math.min(r.bottom + 4, innerHeight - h - 4);
    bar.style.top = top + 'px';
    bar.style.left = Math.max(4, Math.min(r.right - w, innerWidth - w - 4)) + 'px';
  }
  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (el && el.tagName === 'TEXTAREA' && textBox(el) && !(el.closest && el.closest('#crm-chat,[data-no-format-bar]'))) {
      clearTimeout(hideT); cur = el; if (!bar) mk(); place();
    }
  }, true);
  document.addEventListener('focusout', function (e) {
    if (e.target !== cur) return;
    hideT = setTimeout(function () { if (bar && document.activeElement !== cur) { bar.style.display = 'none'; cur = null; } }, 150);
  }, true);
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);

  // ── PDFs made on the page (jsPDF): print styled letters as plain ones ──
  function patchJsPdf() {
    var J = window.jspdf && window.jspdf.jsPDF || window.jsPDF;
    if (!J || !J.API || J.API.__crmPlain) return !!(J && J.API && J.API.__crmPlain);
    var A = J.API; A.__crmPlain = true;
    function fix(t) { return Array.isArray(t) ? t.map(fix) : typeof t === 'string' ? plain(t) : t; }
    ['text', 'splitTextToSize', 'getTextWidth', 'getStringUnitWidth', 'textWithLink'].forEach(function (fn) {
      var o = A[fn]; if (typeof o !== 'function') return;
      A[fn] = function (t) { var a = Array.prototype.slice.call(arguments); a[0] = fix(t); return o.apply(this, a); };
    });
    return true;
  }
  var tries = 0, iv = setInterval(function () { if (patchJsPdf() || ++tries > 120) clearInterval(iv); }, 1000);


  // ── pasting a table from Excel / Google Sheets / Word (v11.62) ─────
  // Excel copies cells as text with Tab between columns. In a note box that turned into a jumble;
  // now it becomes a lined-up table that stays readable everywhere:
  //   | Item        | Qty | Price |
  //   |-------------|----:|------:|
  //   | Drill 6 mm  |  10 | 1,200 |
  // Note boxes with a table switch to an even-width font so the columns line up, and every page that
  // shows such a note shows it the same way. In a one-line box the rows are joined with " ; ".
  function cellsFromHtml(html) {
    try {
      var d = new DOMParser().parseFromString(html, 'text/html'), t = d.querySelector('table');
      if (!t) return null;
      var rows = [];
      t.querySelectorAll('tr').forEach(function (tr) { var r = []; tr.querySelectorAll('th,td').forEach(function (c) { r.push((c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim()); }); rows.push(r); });
      return rows.length ? rows : null;
    } catch (e) { return null; }
  }
  function cellsFromTsv(txt) {
    txt = String(txt || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    if (txt.indexOf('\t') === -1) return null;
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < txt.length; i++) {   // Excel puts a cell with line breaks in "quotes"
      var c = txt[i];
      if (q) { if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
      if (c === '"' && cell === '') { q = true; continue; }
      if (c === '\t') { row.push(cell); cell = ''; continue; }
      if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
      cell += c;
    }
    row.push(cell); rows.push(row);
    rows = rows.map(function (r) { return r.map(function (x) { return x.replace(/\s*\n\s*/g, ' ').trim(); }); });
    var withTabs = rows.filter(function (r) { return r.length > 1; }).length;
    return withTabs && (rows.length > 1 || rows[0].length > 2) ? rows : null;
  }
  function tidy(rows) {
    var n = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    rows = rows.map(function (r) { while (r.length < n) r.push(''); return r; });
    // drop columns / rows that are empty all the way
    var keep = []; for (var c = 0; c < n; c++) if (rows.some(function (r) { return r[c] !== ''; })) keep.push(c);
    return rows.map(function (r) { return keep.map(function (c) { return r[c].replace(/\|/g, '/'); }); }).filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  }
  function w(s) { return Array.from(s).filter(function (ch) { return ch !== UL; }).length; }
  function isNum(s) { return /^[-+(]?[₹$€]?\s?[\d,]+(\.\d+)?%?\)?$/.test(s.trim()); }
  function tableText(rows) {
    rows = tidy(rows);
    if (!rows.length || !rows[0].length) return '';
    var n = rows[0].length, wid = [], right = [];
    for (var c = 0; c < n; c++) {
      wid[c] = Math.max(3, Math.max.apply(null, rows.map(function (r) { return w(r[c]); })));
      var body = rows.slice(1).map(function (r) { return r[c]; }).filter(Boolean);
      right[c] = body.length > 0 && body.every(isNum);
    }
    function pad(s, c) { var sp = new Array(wid[c] - w(s) + 1).join(' '); return right[c] ? sp + s : s + sp; }
    var line = function (r) { return '| ' + r.map(pad).join(' | ') + ' |'; };
    var sep = '|' + wid.map(function (x, c) { return new Array(x + 3).join('-').replace(/-$/, right[c] ? ':' : '-'); }).join('|') + '|';
    return [line(rows[0]), sep].concat(rows.slice(1).map(line)).join('\n');
  }
  var TABLE_RX = /^[ \t]*\|.*\|[ \t]*\n[ \t]*\|[ \t:|-]*-[ \t:|-]*\|[ \t]*$/m;
  function markBox(el) {   // even-width font while the box holds a table
    if (!el || el.tagName !== 'TEXTAREA') return;
    var has = TABLE_RX.test(el.value);
    if (has && !el.hasAttribute('data-crm-ptable')) { el.setAttribute('data-crm-ptable', '1'); el.style.fontFamily = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'; el.style.whiteSpace = 'pre'; el.style.overflowX = 'auto'; }
    else if (!has && el.hasAttribute('data-crm-ptable')) { el.removeAttribute('data-crm-ptable'); el.style.fontFamily = ''; el.style.whiteSpace = ''; el.style.overflowX = ''; }
  }
  document.addEventListener('paste', function (e) {
    var el = e.target;
    if (!textBox(el) || !e.clipboardData) return;
    var txt = e.clipboardData.getData('text/plain'), html = e.clipboardData.getData('text/html');
    var rows = cellsFromTsv(txt) || (html && /<table/i.test(html) ? cellsFromHtml(html) : null);
    if (!rows) return;
    e.preventDefault();
    var a = el.selectionStart, b = el.selectionEnd, out;
    if (el.tagName === 'TEXTAREA') {
      out = tableText(rows);
      var before = el.value.slice(0, a);
      if (before && !/\n$/.test(before)) out = '\n' + out;
      if (el.value.slice(b) && !/^\n/.test(el.value.slice(b))) out += '\n';
    } else {
      out = tidy(rows).map(function (r) { return r.filter(Boolean).join(' | '); }).join(' ; ');
    }
    put(el, a, b, out);
    markBox(el);
    if (el.tagName === 'TEXTAREA' && el.scrollHeight > el.clientHeight) el.style.height = Math.min(440, el.scrollHeight + 6) + 'px';   // show the whole table
  }, true);
  document.addEventListener('input', function (e) { if (e.target && e.target.tagName === 'TEXTAREA') markBox(e.target); }, true);
  document.addEventListener('focusin', function (e) { if (e.target && e.target.tagName === 'TEXTAREA') markBox(e.target); }, true);

  // notes shown on any page: a block holding such a table is shown in the even-width font, columns lined up
  var st = document.createElement('style');
  st.textContent = '[data-crm-ptable]:not(textarea){font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace!important;white-space:pre!important;overflow-x:auto;font-size:.92em;max-width:100%;'
    + '-webkit-line-clamp:unset!important;line-clamp:unset!important;max-height:none!important;text-overflow:clip!important}'   // a 2-line preview would cut the table
    + '[data-crm-ptable]:not(textarea)[style*="-webkit-box"],[data-crm-ptable].line-clamp-1,[data-crm-ptable].line-clamp-2,[data-crm-ptable].line-clamp-3,[data-crm-ptable].truncate{display:block!important}';
  (document.head || document.documentElement).appendChild(st);
  function scanTables(root) {
    if (!root || !root.querySelectorAll) return;
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.nodeValue.indexOf('|-') !== -1 || n.nodeValue.indexOf('|:') !== -1 ? 1 : 3; } });
    var t;
    while ((t = tw.nextNode())) {
      var p = t.parentElement;
      if (!p || p.closest('textarea,input,script,style,[contenteditable],[data-crm-ptable]')) continue;
      if (TABLE_RX.test(p.textContent)) {
        p.setAttribute('data-crm-ptable', '1');
        // a "2-line preview" box (line-clamp) would cut the table off — show it whole
        [p, p.parentElement].forEach(function (x) { if (x && /box/.test(getComputedStyle(x).display) && getComputedStyle(x).webkitLineClamp !== 'none') { x.style.display = 'block'; x.style.webkitLineClamp = 'unset'; x.style.maxHeight = 'none'; x.style.overflowX = 'auto'; } });
      }
    }
  }
  var scT = null;
  new MutationObserver(function () { clearTimeout(scT); scT = setTimeout(function () { scanTables(document.body); document.querySelectorAll('textarea').forEach(markBox); }, 250); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  if (document.body) scanTables(document.body); else document.addEventListener('DOMContentLoaded', function () { scanTables(document.body); });

  window.CRMFormat = { tableText: tableText, plain: plain, toggle: toggle, style: style, listify: listify };
})();
