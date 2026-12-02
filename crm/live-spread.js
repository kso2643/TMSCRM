/* ══════════════════════════════════════════════════════════════════════
   live-spread.js — Live tracking map: people at the same place (v11.59)

   When several people are at one place (e.g. 12 punched in at the office) their
   pins sat exactly on top of each other: the map showed one pin for 12 people.
   Now pins at the same spot are spread in a ring around it, each joined to the
   real spot by a thin line and labelled with the person's first name, and the
   spot gets a "12" badge — tap it for the list of names (tap a name to open
   that person). Spreading is done in screen space, so it is redone on zoom;
   the real positions are kept (the 15-second refresh keeps working).
   Pages: /admin/live-tracking/, /admin/live-map/.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__liveSpread || !/^\/admin\/live-(tracking|map)\/?$/.test(location.pathname)) return;
  window.__liveSpread = true;
  var API = 'https://api.apjtech.in';
  var people = [];   // from /attendance/live: [{name, lat, lng}]
  function token() { try { return localStorage.getItem('crm_token') || ''; } catch (e) { return ''; } }
  function loadPeople() {
    return fetch(API + '/api/attendance/live', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { return r.json(); }).then(function (j) {
      people = ((j && j.data && j.data.live) || []).filter(function (x) { return x.lastLocation; }).map(function (x) { return { name: (x.user && x.user.name) || '', lat: x.lastLocation.lat, lng: x.lastLocation.lng }; });
    }).catch(function () {});
  }
  function css() {
    if (document.getElementById('ls-css')) return;
    var s = document.createElement('style'); s.id = 'ls-css';
    s.textContent = '.ls-name{background:rgba(15,23,42,.82);color:#fff;border:0;border-radius:6px;padding:1px 6px;font:600 11px/1.4 system-ui,sans-serif;box-shadow:none}' +
      '.ls-name:before{display:none}' +
      '.ls-hub{width:30px;height:30px;border-radius:50%;background:#dc2626;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:800 12px/1 system-ui,sans-serif;cursor:pointer}' +
      '.ls-list{font:13px/1.4 system-ui,sans-serif;min-width:170px;max-height:240px;overflow:auto}.ls-list b{display:block;margin-bottom:4px}' +
      '.ls-list button{display:block;width:100%;text-align:left;border:0;background:none;padding:4px 2px;border-bottom:1px solid #e2e8f0;cursor:pointer;color:#1d4ed8;font:inherit}.ls-list button:hover{background:#eff6ff}';
    document.head.appendChild(s);
  }

  function hook(L) {
    if (!L || !L.Map || L.__lsHooked) return;
    L.__lsHooked = true;
    css();
    L.Map.addInitHook(function () { setup(L, this); });
  }

  function setup(L, map) {
    var tracked = [], legs = L.layerGroup(), hubs = L.layerGroup(), timer = null, fitted = 0;
    legs.__ls = hubs.__ls = true;
    function isPerson(m) {
      var h = m.options && m.options.icon && m.options.icon.options && m.options.icon.options.html;
      return typeof h === 'string' && /width:34px/.test(h);
    }
    function initialOf(m) { var h = m.options.icon.options.html, x = h.replace(/<[^>]*>/g, '').trim(); return x.charAt(0).toUpperCase(); }
    function track(m) {
      if (m.__ls || !isPerson(m)) return;
      m.__ls = true;
      m.__real = m.getLatLng();
      var orig = m.setLatLng;
      m.__set = function (ll) { return orig.call(m, ll); };
      m.setLatLng = function (ll) { m.__real = L.latLng(ll); schedule(); return orig.call(m, ll); };   // the page's refresh: remember the real spot
      tracked.push(m);
      schedule();
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(layout, 120); }
    function nameFor(m, used) {
      var r = m.__real, ini = initialOf(m), best = null;
      people.forEach(function (p, i) {
        if (used[i] || p.name.charAt(0).toUpperCase() !== ini) return;
        if (Math.abs(p.lat - r.lat) < 1e-6 && Math.abs(p.lng - r.lng) < 1e-6 && best == null) best = i;
      });
      if (best == null) return '';
      used[best] = true;
      return people[best].name;
    }
    function layout() {
      tracked = tracked.filter(function (m) { return map.hasLayer(m); });
      legs.clearLayers(); hubs.clearLayers();
      if (!map.hasLayer(legs)) legs.addTo(map);
      if (!map.hasLayer(hubs)) hubs.addTo(map);
      // group pins that touch on screen (34 px pins closer than 30 px overlap) — chains join one group
      var groups = [];
      tracked.forEach(function (m) {
        var p = map.latLngToContainerPoint(m.__real), hit = [];
        groups.forEach(function (g, i) { if (g.pts.some(function (q) { return q.distanceTo(p) < 30; })) hit.push(i); });
        var g = { pts: [p], list: [m] };
        hit.reverse().forEach(function (i) { var o = groups.splice(i, 1)[0]; g.pts = g.pts.concat(o.pts); g.list = g.list.concat(o.list); });
        groups.push(g);
      });
      function centre(g) {   // the ring goes round the middle of the group
        var x = 0, y = 0; g.pts.forEach(function (q) { x += q.x; y += q.y; });
        g.p = L.point(x / g.pts.length, y / g.pts.length); g.ll = map.containerPointToLatLng(g.p);
      }
      function ringR(n) { return n > 1 ? Math.max(42, 14 + n * 5.5) : 0; }
      groups.forEach(centre);
      // two rings that would run into each other become one bigger ring
      for (var guard = 0, merged = true; merged && guard < 30; guard++) {
        merged = false;
        for (var i = 0; i < groups.length && !merged; i++) for (var j = i + 1; j < groups.length && !merged; j++) {
          var a = groups[i], c = groups[j];
          if (a.list.length < 2 && c.list.length < 2) continue;
          if (a.p.distanceTo(c.p) < ringR(a.list.length) + ringR(c.list.length) + 40) {
            a.pts = a.pts.concat(c.pts); a.list = a.list.concat(c.list); groups.splice(j, 1); centre(a); merged = true;
          }
        }
      }
      var used = {}, maxR = 0;
      groups.forEach(function (g) { if (g.list.length > 1) maxR = Math.max(maxR, ringR(g.list.length)); });
      // first time: zoom so every ring fits inside the map (the page fits only the real spots)
      if (maxR) lastPad = maxR + 28;
      var outside = maxR && tracked.some(function (m) {
        var g = map.latLngToContainerPoint(m.__real), sz = map.getSize();
        return g.x < maxR + 10 || g.y < maxR + 10 || g.x > sz.x - maxR - 10 || g.y > sz.y - maxR - 10;
      });
      var pad = maxR + 28;
      // zoom out a step (at most 3) until every ring is inside the map
      if (outside && fitted < 3 && tracked.length && map.getZoom() > 3) {
        fitted++;
        var b = L.latLngBounds(tracked.map(function (m) { return m.__real; }));
        map.setView(b.getCenter(), map.getZoom() - 1, { animate: false });
        schedule(); return;   // lays it out again at the new zoom
      }
      groups.forEach(function (g) {
        g.list.forEach(function (m) { m.__name = nameFor(m, used); });
        if (g.list.length === 1) {
          var m = g.list[0];
          m.__set(m.__real);
          if (m.getTooltip()) m.unbindTooltip();
          return;
        }
        var n = g.list.length, R = Math.max(42, 14 + n * 5.5);
        g.list.sort(function (a, b) { return (a.__name || '').localeCompare(b.__name || ''); });
        g.list.forEach(function (m, k) {
          var a = 2 * Math.PI * k / n - Math.PI / 2;
          var pt = L.point(g.p.x + R * Math.cos(a), g.p.y + R * Math.sin(a));
          var ll = map.containerPointToLatLng(pt);
          m.__set(ll);
          L.polyline([g.list.length && g.pts.length ? m.__real : g.ll, ll], { color: '#475569', weight: 1.5, opacity: .7, dashArray: '3 3', interactive: false }).addTo(legs);
          var first = (m.__name || '').split(' ')[0];
          if (first) {
            if (m.getTooltip()) m.setTooltipContent(first);
            else m.bindTooltip(first, { permanent: true, direction: 'bottom', offset: [0, 16], className: 'ls-name' });
          }
        });
        var hub = L.marker(g.ll, { icon: L.divIcon({ className: '', html: '<div class="ls-hub" title="' + n + ' people here">' + n + '</div>', iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: -500, keyboard: false });
        hub.__ls = true;
        var box = document.createElement('div'); box.className = 'ls-list';
        var t = document.createElement('b'); t.textContent = n + ' people at this place'; box.appendChild(t);
        g.list.forEach(function (m) {
          var b = document.createElement('button'); b.type = 'button'; b.textContent = m.__name || 'Employee';
          b.onclick = function () { map.closePopup(); m.fire('click'); if (m.getPopup()) m.openPopup(); };
          box.appendChild(b);
        });
        hub.bindPopup(box, { maxWidth: 260 });
        hub.addTo(hubs);
      });
    }
    // v11.59: the page re-fits the map on every 15-second refresh — that threw away your zoom / pan each time.
    // Once you move or zoom the map yourself it stays where you put it; tapping a person (or the list) still
    // zooms to them, and closing the trail goes back to everyone.
    var userMoved = false, allowUntil = 0, el = map.getContainer();
    function pageMayMove() { return !userMoved || Date.now() < allowUntil; }
    map.on('dragstart', function () { userMoved = true; });
    el.addEventListener('wheel', function () { userMoved = true; }, { passive: true });
    el.addEventListener('dblclick', function () { userMoved = true; });
    el.addEventListener('touchstart', function (e) { if (e.touches && e.touches.length > 1) userMoved = true; }, { passive: true });
    el.addEventListener('click', function (e) { if (e.target.closest('.leaflet-control-zoom')) userMoved = true; }, true);
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest && t.closest('.leaflet-control-zoom')) return;
      if (!el.contains(t) || (t.closest && t.closest('.leaflet-marker-icon, .ls-list'))) { userMoved = false; allowUntil = Date.now() + 6000; }   // a person picked / trail closed
    }, true);
    window.__liveSpreadUser = function () { return { userMoved: userMoved }; };
    // the page fits the map to the real spots — leave room for the rings around them
    var lastPad = 0, origFit = map.fitBounds, origSet = map.setView;
    map.fitBounds = function (b, o) {
      if (!pageMayMove()) return map;   // you moved the map: keep your view
      fitted = 0;   // the page re-fitted (new people) — check the rings again
      o = Object.assign({}, o || {});
      if (lastPad) { var p = L.point(o.padding || [0, 0]); o.padding = [Math.max(p.x, lastPad), Math.max(p.y, lastPad)]; }
      return origFit.call(map, b, o);
    };
    map.setView = function (c, z, o) {
      // the page's own "one person: centre on them at zoom 14" (2 arguments); Leaflet's zoom / pan pass options
      if (arguments.length === 2 && Array.isArray(c) && z === 14 && !pageMayMove()) return map;
      return origSet.apply(map, arguments);
    };
    map.on('layeradd', function (e) { if (e.layer instanceof L.Marker && !e.layer.__ls) track(e.layer); });
    map.on('zoomend', schedule);
    map.eachLayer(function (l) { if (l instanceof L.Marker) track(l); });
    loadPeople().then(schedule);
    setInterval(function () { loadPeople().then(schedule); }, 15000);
    window.__liveSpreadMap = map;
  }

  // Leaflet arrives with the map's chunk — hook it the moment it is set
  if (window.L && window.L.Map) hook(window.L);
  else {
    var cur;
    try {
      Object.defineProperty(window, 'L', { configurable: true, get: function () { return cur; }, set: function (v) { cur = v; try { hook(v); } catch (e) {} } });
    } catch (e) {
      var iv = setInterval(function () { if (window.L && window.L.Map) { clearInterval(iv); hook(window.L); } }, 30);
    }
  }
})();
