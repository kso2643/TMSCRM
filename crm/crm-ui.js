/* crm-ui.js — the logos in the sidebar (v11.59). Loaded by crm-global.js on every page.
   Puts the APJ and TMS logos at the top of the sidebar (under the CRM name), as the
   look of the CRM is taken from them (crm-ui.css). Put back if the page redraws its sidebar. */
(function () {
  'use strict';
  if (window.__crmUi) return;
  window.__crmUi = true;
  function add() {
    var aside = document.querySelector('aside');
    if (!aside || aside.querySelector('.ui-logos')) return;
    var head = aside.firstElementChild;
    if (!head) return;
    var box = document.createElement('div');
    box.className = 'ui-logos';
    box.setAttribute('aria-label', 'APJ Technologies and Tulips Machining Solutions');
    box.innerHTML = '<img src="/brand/apj-logo.png" alt="APJ Technologies"><span class="ui-sep"></span><img src="/brand/tms-logo.png" alt="TMS — Tulips Machining Solutions" style="height:24px">' +
      '<span class="ui-cap">APJ Technologies<small>Tulips Machining</small></span>';
    head.parentNode.insertBefore(box, head.nextSibling);
  }
  add();
  new MutationObserver(function () { if (!document.querySelector('aside .ui-logos')) add(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
