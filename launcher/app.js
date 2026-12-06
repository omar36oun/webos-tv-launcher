/* webos-tv-launcher. Vanilla JS, no persistent service, no self-updater.
   Network: Open-Meteo only if launcher/local.js sets a location (cached 60 min); Cloudflare only when
   the user starts a network test. */
(function () {
  'use strict';
  var CFG_KEY = 'cleanlg.cfg.v2', WX_KEY = 'cleanlg.cache.weather';
  var LANGS = ['ar', 'en', 'he'];
  function isRtl() { return cfg.lang === 'ar' || cfg.lang === 'he'; }
  var LOCALE = { ar: 'ar', en: 'en-GB', he: 'he' };
  var LOCAL = (typeof CLEANLG_LOCAL !== 'undefined' && CLEANLG_LOCAL) || {};   // per-installation settings (launcher/local.js)
  var WX = LOCAL.weather || null;   // { lat, lon, tz, city: { ar, en, he } } or null = widget off
  var CITY = WX && WX.city ? WX.city : { ar: '', en: '', he: '' };
  var LONG_MS = 600;               // long-press threshold (OK key or pointer button)
  var COLS = 6, ROW_PITCH = 318;   // grid columns; vertical distance between rows (tile 232 + label 52 + row gap 34)
  var SHADE = [0.15, 0.3, 0.45, 0.6, 0.75];   // background dimming steps (brightness 5 .. 1)
  var BG_PHOTO = 'bg/fire_photo.jpg', BG_VIDEO = 'bg/fire_loop.mp4';
  var HAS_LIVE = typeof BG_LIVE !== 'undefined' && BG_LIVE === true;   // 'live' is offered only when a verified real loop is packaged
  var BG_MODES = HAS_LIVE ? ['dark', 'photo', 'live'] : ['dark', 'photo'];
  var t0 = Date.now();

  // ---- apps come from icons/apps.js (generated from the TV's own launch-point list: verified IDs + 512 px icons).
  //      The ORDER in that file is the preferred default order.
  var DEFAULT_APPS = (typeof APPS_META !== 'undefined' ? APPS_META : []).map(function (m) {
    return { id: m.id, title: m.title, icon: m.icon, color: m.color, alt: m.alt, hidden: !!m.hidden, lowres: !!m.lowres, removable: m.removable, mark: markOf(m.title) };
  });
  function markOf(t) { return String(t).replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?'; }
  var DOCK_APPS = {
    usb: 'com.webos.app.mediadiscovery',   // verified on this TV
    settings: 'com.palm.app.settings',     // unverified id
    home: 'com.webos.app.home'             // native LG Home; the guaranteed way back
  };

  var cfg = load();
  function mk(d, s) {
    return { id: d.id, title: d.title, icon: d.icon || '', color: /^#[0-9a-fA-F]{3,8}$/.test(d.color || '') ? d.color : '#2a2a2a', mark: d.mark || markOf(d.title), alt: d.alt || '', lowres: !!d.lowres, removable: d.removable,
      custom: !!d.custom, hidden: s ? !!s.hidden : !!d.hidden, fav: s ? !!s.fav : false, missing: s ? !!s.missing : false };
  }
  function load() {
    var c = {};
    try { c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) { c = {}; }
    c.lang = LANGS.indexOf(c.lang) >= 0 ? c.lang : 'en';   // English / LTR by default; ar and he are optional
    c.bgChosen = !!c.bgChosen;   // until the user picks a background themselves the lightweight photo is used
    c.bgMode = c.bgChosen && BG_MODES.indexOf(c.bgMode) >= 0 ? c.bgMode : 'photo';   // measured: live costs ~75 MB RAM + 40-70 MB graphics memory, so the static photo is the default; live is optional
    c.bright = Math.min(5, Math.max(1, +c.bright || 3));
    c.ssMin = [0, 1, 2, 5, 10, 15, 30].indexOf(c.ssMin) >= 0 ? c.ssMin : 10;   // screensaver timeout in minutes (0 = off)
    c.customOrder = !!c.customOrder;   // false => always the preferred default order; true => the user's saved order
    var stored = Array.isArray(c.apps) ? c.apps : [], pos = {}, sm = {}, inMeta = {}, out = [];
    stored.forEach(function (s, i) { if (s && s.id) { pos[s.id] = i; sm[s.id] = s; } });
    DEFAULT_APPS.forEach(function (d) { inMeta[d.id] = 1; out.push(mk(d, sm[d.id])); });
    stored.forEach(function (s) { if (s && s.custom && s.id && !inMeta[s.id]) out.push(mk(s, s)); });   // apps found by a runtime refresh
    if (c.customOrder) {   // keep the saved order; anything new goes AFTER the saved apps (in default order)
      var known = out.filter(function (a) { return pos[a.id] !== undefined; }).sort(function (a, b) { return pos[a.id] - pos[b.id]; });
      var fresh = out.filter(function (a) { return pos[a.id] === undefined; });
      out = known.concat(fresh);
    }
    c.apps = out;
    return c;
  }
  function save() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function S(k, v) { var s = (I18N[cfg.lang] || I18N.en)[k] || I18N.en[k] || k; if (v) for (var p in v) s = s.replace('{' + p + '}', v[p]); return s; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---- webOS bridge
  function luna(uri, params, ok, fail) {
    if (typeof PalmServiceBridge === 'undefined') { if (fail) fail('no_bridge'); return; }
    var b = new PalmServiceBridge();
    b.onservicecallback = function (m) {
      var r = {}; try { r = JSON.parse(m); } catch (e) {}
      if (r.returnValue === false) { if (fail) fail(r.errorText || 'error'); } else if (ok) ok(r);
    };
    b.call(uri, JSON.stringify(params || {}));
  }
  function launch(id, title) {
    luna('luna://com.webos.applicationManager/launch', { id: id }, null, function (err) {
      toast(err === 'no_bridge' ? S('no_bridge') : S('launch_fail', { n: title || id }));
    });
  }

  // ---- state. zones: row (grid) | top (header buttons) | menu | move | clean
  var zone = 'row', idx = 0, topIdx = 2, cleanIdx = 0, netIdx = 0;
  var clockTimer = 0, wxAbort = null, toastTimer = 0;
  var moveId = null, moveBackup = null;
  var menu = { items: [], idx: 0, title: '', onCancel: null }, menuOpenAt = 0;
  var okDown = false, okLast = 0, lpTimer = 0, lpFired = false, ptTimer = 0, suppressClickUntil = 0;

  var query = '';
  function norm(s) { var t = String(s).toLowerCase(); return t.normalize ? t.normalize('NFKC') : t; }
  function visibleApps() {
    var q = norm(query);
    return cfg.apps.filter(function (a) { return !a.hidden && !a.missing && (!q || norm(a.title + ' ' + (a.alt || '')).indexOf(q) >= 0); });
  }
  function openSearch() { var s = $('search'); s.hidden = false; s.value = query; s.placeholder = S('search_ph'); s.focus(); }
  function closeSearch(clear) {
    var s = $('search'); s.blur(); if (clear) { query = ''; s.value = ''; s.hidden = true; renderRow(); }
  }
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'search') { query = e.target.value; idx = 0; renderRow(); } });

  // ---- render
  function applyLang() {
    document.documentElement.lang = cfg.lang;
    document.documentElement.dir = I18N[cfg.lang].dir;
    $('search').placeholder = S('search_ph');
    $('tSearch').setAttribute('aria-label', S('search')); $('tHome').setAttribute('aria-label', S('lghome')); $('tTools').setAttribute('aria-label', S('tools'));
    var cb = document.querySelectorAll('[data-clean]'), ck = ['c_release', 'c_cache', 'c_guide', 'c_close'];
    for (var i = 0; i < cb.length; i++) cb[i].textContent = S(ck[i]);
    $('cTitle').textContent = S('c_title');
    var nb = document.querySelectorAll('[data-net]'), nk = ['net_quick', 'net_speed', 'net_close'];
    for (var q = 0; q < nb.length; q++) nb[q].textContent = S(nk[q]);
    $('nTitle').textContent = S('net_title'); $('nNote').textContent = S('net_note');
    if (moveId) $('moveHint').textContent = S('mv_hint');
  }
  function renderRow() {
    var row = $('row'), apps = visibleApps(), html = '';
    apps.forEach(function (a, i) {
      var cls = 'tile' + (a.lowres ? ' lowres' : '') + (a.id === moveId ? ' moving' : '');
      html += '<div class="' + cls + '" role="listitem" data-i="' + i + '"><div class="ico" style="background:' + (a.icon ? esc(a.color) : 'linear-gradient(145deg,' + esc(a.color) + ',#161616)') + '">' +
        (a.icon ? '<img src="' + esc(a.icon) + '" alt="" decoding="async" data-mark="' + esc(a.mark) + '">' : esc(a.mark)) + '</div>' +
        (a.fav ? '<span class="star"><svg viewBox="0 0 24 24" width="30" height="30"><path fill="#ffd54a" d="M12 2l3 6.9 7.5.7-5.7 5-1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5 7.5-.7z"/></svg></span>' : '') +
        '<div class="name">' + esc(a.title) + '</div></div>';
    });
    row.innerHTML = html;
    if (idx >= apps.length) idx = Math.max(0, apps.length - 1);
    paintFocus();
  }
  function clearFocus() {
    var f = document.querySelectorAll('.f'); for (var i = 0; i < f.length; i++) f[i].classList.remove('f');
  }
  function paintFocus() {
    clearFocus();
    var el = null;
    if (zone === 'row' || zone === 'move') {
      el = $('row').children[idx];
      var r = Math.floor(idx / COLS);   // keep the focused row in view: compositor-only translate of the grid
      $('row').style.transform = r >= 2 ? 'translateY(' + (-(r - 1) * ROW_PITCH) + 'px)' : '';
    } else if (zone === 'top') el = $('tools').children[topIdx];
    else if (zone === 'clean') el = document.querySelectorAll('[data-clean]')[cleanIdx];
    else if (zone === 'net') el = document.querySelectorAll('[data-net]')[netIdx];
    else if (zone === 'menu') el = $('mList').children[menu.idx];
    if (el) el.classList.add('f');
  }

  // ---- clock / weather
  function tick() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    $('time').textContent = p(d.getHours()) + ':' + p(d.getMinutes());
    $('date').textContent = d.toLocaleDateString(LOCALE[cfg.lang], { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function startClock() { stopClock(); tick(); clockTimer = setInterval(tick, 30000); }
  function stopClock() { if (clockTimer) clearInterval(clockTimer); clockTimer = 0; }

  // plain symbols only (no color emoji: TV fonts may lack them and they cost memory)
  function wxSym(c) {
    var s = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round">';
    if (c === 0) return s + '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>';
    if (c >= 71 && c <= 77) return s + '<path d="M12 2v20M3 7l18 10M21 7L3 17"/></svg>';
    var cloud = '<path d="M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18z"/>';
    return s + cloud + (c <= 3 ? '' : '<path d="M9 21l1-2M13 21l1-2"/>') + '</svg>';
  }
  function showWx(w) { var el = $('weather'); el.hidden = false; el.innerHTML = wxSym(w.c) + '<span>' + Math.round(+w.t || 0) + '°  ' + esc(CITY[cfg.lang] || '') + '</span>'; }   // city comes from local.js: escape it
  function weather() {
    if (!WX) { $('weather').hidden = true; return; }
    var cached = null; try { cached = JSON.parse(localStorage.getItem(WX_KEY) || 'null'); } catch (e) {}
    if (cached && Date.now() - cached.ts < 3600000) { showWx(cached); return; }
    if (wxAbort) wxAbort.abort();
    wxAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    fetch('https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(WX.lat) + '&longitude=' + encodeURIComponent(WX.lon) + '&current=temperature_2m,weather_code&timezone=' + encodeURIComponent(WX.tz || 'auto'),
      wxAbort ? { signal: wxAbort.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var w = { ts: Date.now(), t: j.current.temperature_2m, c: j.current.weather_code };
        try { localStorage.setItem(WX_KEY, JSON.stringify(w)); } catch (e) {}
        showWx(w);
      }).catch(function () { if (cached) showWx(cached); });
  }

  // ---- Idle screensaver: this app's own black screen with an analog clock and the date. It is NOT LG's system
  // screensaver and does not change it. The timeout is set in the Tools menu; any input only wakes it.
  var ss = { on: false, idleT: 0, clockT: 0 };
  function armIdle() {
    if (ss.idleT) clearTimeout(ss.idleT); ss.idleT = 0;
    if (ss.on || document.hidden || !cfg.ssMin) return;
    ss.idleT = setTimeout(ssStart, cfg.ssMin * 60000);
  }
  function ssClockUpdate() {
    if (ss.clockT) clearTimeout(ss.clockT); ss.clockT = 0;
    var d = new Date(), m = d.getMinutes(), h = d.getHours() % 12;
    $('ssM').style.transform = 'rotate(' + (m * 6) + 'deg)'; $('ssH').style.transform = 'rotate(' + (h * 30 + m / 2) + 'deg)';
    $('ssDate').textContent = d.toLocaleDateString(LOCALE[cfg.lang], { weekday: 'long', day: 'numeric', month: 'long' });
    if (ss.on) ss.clockT = setTimeout(ssClockUpdate, 60000 - (Date.now() % 60000) + 120);   // once a minute
  }
  function ssStart() {
    if (ss.on || document.hidden) return;
    ss.on = true; if (ss.idleT) clearTimeout(ss.idleT); ss.idleT = 0;
    videoStop(); setPhoto(false); stopClock(); if (wxAbort) wxAbort.abort();   // the wallpaper releases everything while the screensaver runs
    $('ss').hidden = false; $('ssA').className = 'ssScr on'; ssClockUpdate();
  }
  function ssHide() {
    ss.on = false; if (ss.clockT) clearTimeout(ss.clockT); ss.clockT = 0;
    $('ss').hidden = true; $('ssA').className = 'ssScr';
  }
  function ssStop() { if (!ss.on) return; ssHide(); applyBg(); startClock(); weather(); armIdle(); }
  function ensureBg() { if (!document.hidden && !ss.on && cfg.bgMode === 'live' && !vs.live && !vs.timer && !vs.why) applyBg(); }   // boot while hidden

  // ---- background: part of the launcher itself (never a separate full-screen layer).
  //      dark = nothing loaded; photo = one decoded still; live = local 1080p H.264 loop, muted, hardware decoded.
  //      The video is released whenever the launcher is not in front, and any sign of trouble falls back to the photo.
  var vs = { live: false, stall: 0, last: 0, timer: 0, watch: 0, why: '' };
  function setPhoto(on) { $('bgPhoto').style.backgroundImage = on ? 'url(' + BG_PHOTO + ')' : 'none'; }
  function videoStop() {
    if (vs.timer) clearTimeout(vs.timer); if (vs.watch) clearInterval(vs.watch);
    vs.timer = vs.watch = 0; vs.live = false; vs.stall = 0; vs.last = 0;
    var v = $('bgVideo'); v.onplaying = v.onerror = null; v.style.opacity = 0;
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}   // frees the decoder and its graphics memory
    v.hidden = true;
  }
  function videoFallback(why) { vs.why = why; videoStop(); setPhoto(true); }
  function videoStart() {
    var v = $('bgVideo'); v.hidden = false; v.muted = true; v.loop = true; v.style.opacity = 0;
    v.onplaying = function () {
      if (vs.timer) { clearTimeout(vs.timer); vs.timer = 0; }
      vs.live = true; vs.last = v.currentTime; v.style.opacity = 1;
      setTimeout(function () { if (vs.live) setPhoto(false); }, 2800);   // once faded in, drop the still to save memory
    };
    v.onerror = function () { videoFallback('error'); };
    v.src = BG_VIDEO;
    vs.timer = setTimeout(function () { vs.timer = 0; if (!vs.live) videoFallback('slow start'); }, 9000);
    var p = v.play(); if (p && p.catch) p.catch(function () { videoFallback('play rejected'); });
    // NOTE: getVideoPlaybackQuality() and requestVideoFrameCallback() report nothing for this TV's hardware video plane (measured on
    // the TV: both stay 0 while the media pipeline decodes), so they are NOT used. Every 5 s we require real playback progress.
    vs.watch = setInterval(function () {
      if (!vs.live) return;
      var t = v.currentTime, adv = t !== vs.last && !v.paused && v.readyState >= 3;   // a loop restart also changes the time
      vs.last = t;
      if (!adv) { if (++vs.stall >= 2) videoFallback('stalled'); } else vs.stall = 0;
    }, 5000);
  }
  function applyBg() {
    videoStop(); vs.why = '';
    $('shade').style.opacity = SHADE[cfg.bright - 1];
    setPhoto(cfg.bgMode !== 'dark');
    if (cfg.bgMode === 'live' && !document.hidden) videoStart();
  }

  // ---- Network diagnostics: strictly on demand, lightweight, no background monitoring. Talks only to cloudflare.com (small page; 10 MB test on request).
  var netAbort = null, netBusy = false;
  function openNet() { zone = 'net'; netIdx = 0; $('net').hidden = false; $('nStats').textContent = ''; paintFocus(); }
  function closeNet() { if (netAbort) netAbort.abort(); netAbort = null; netBusy = false; $('net').hidden = true; zone = 'top'; paintFocus(); }
  function med(a) { var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.floor(b.length / 2)]; }
  function netOut(t) { $('nStats').textContent = t; }
  function netStatus(cb) {   // supported webOS connection info if this app is allowed to read it; otherwise skipped
    luna('luna://com.webos.service.connectionmanager/getStatus', {}, function (r) {
      var w = r.wifi || {}, line = [];
      if (r.isInternetConnectionAvailable !== undefined) line.push('internet: ' + (r.isInternetConnectionAvailable ? 'yes' : 'no'));
      if (w.state) line.push('Wi-Fi: ' + w.state + (w.signalBars !== undefined ? ', bars ' + w.signalBars + '/5' : '') + (w.signalLevel !== undefined ? ', level ' + w.signalLevel : ''));
      if (r.wired && r.wired.state) line.push('wired: ' + r.wired.state);
      cb(line.join('   ') || 'connection info: (none reported)');
    }, function () { cb('connection info: not available to this app'); });
  }
  function netQuick() {
    if (netBusy) return; netBusy = true; netAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    netOut('...');
    netStatus(function (info) {
      var times = [], i = 0, fails = 0;
      (function next() {
        if (!netBusy) return;
        if (i >= 6) {
          netBusy = false; var cold = times[0], warm = times.slice(1), m = warm.length ? med(warm) : null;
          var jit = warm.length ? Math.max.apply(null, warm) - Math.min.apply(null, warm) : null;
          var verdict = fails >= 3 ? 'Internet unreachable or very unstable.' : m === null ? 'Not enough data.' : m < 80 && jit < 80 && !fails ? 'Latency looks healthy.' : 'Latency is high or uneven: check Wi-Fi signal/placement, other devices streaming, router.';
          netOut(info + '\n' + 'HTTPS round trips (ms): first ' + (cold === undefined ? '-' : cold) + ', then ' + (warm.join(', ') || '-') + '\n' +
            'median ' + (m === null ? '-' : m) + ' ms, spread ' + (jit === null ? '-' : jit) + ' ms, failures ' + fails + '/6\n' + verdict);
          return;
        }
        var t0 = performance.now(); i++;
        fetch('https://www.cloudflare.com/cdn-cgi/trace?_=' + Date.now(), { cache: 'no-store', signal: netAbort ? netAbort.signal : undefined })
          .then(function (r) { return r.text(); }).then(function () { times.push(Math.round(performance.now() - t0)); setTimeout(next, 150); })
          .catch(function () { fails++; setTimeout(next, 150); });
      })();
    });
  }
  function netSpeed() {
    if (netBusy) return; netBusy = true; netAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    netOut('Downloading about 10 MB ...');
    var t0 = performance.now(), got = 0;
    fetch('https://speed.cloudflare.com/__down?bytes=10000000', { cache: 'no-store', signal: netAbort ? netAbort.signal : undefined }).then(function (r) {
      var rd = r.body && r.body.getReader ? r.body.getReader() : null;
      if (!rd) return r.arrayBuffer().then(function (b) { got = b.byteLength; });
      return (function pump() { return rd.read().then(function (x) { if (x.done) return; got += x.value.length; return pump(); }); })();
    }).then(function () {
      netBusy = false; var s = (performance.now() - t0) / 1000, mbit = got * 8 / 1e6 / s;
      netOut('Downloaded ' + (got / 1e6).toFixed(1) + ' MB in ' + s.toFixed(1) + ' s = ' + mbit.toFixed(0) + ' Mbit/s\n' +
        (mbit < 25 ? 'Slow for HD/4K streaming. Compare with a phone/laptop next to the TV: if they are also slow it is the internet plan; if they are fast the TV link (signal/band) is the cause.' : mbit < 60 ? 'Enough for HD; 4K streams may buffer. Compare with another device on the same Wi-Fi.' : 'Fast enough for 4K streaming.'));
    }).catch(function () { netBusy = false; netOut('Speed test failed (offline, blocked or cancelled).'); });
  }
  function netAction(a) { if (a === 'quick') netQuick(); else if (a === 'speed') netSpeed(); else closeNet(); }

  // ---- Smart Clean: only real, verifiable operations
  function heapMB() { var m = window.performance && performance.memory; return m ? Math.round(m.usedJSHeapSize / 104857.6) / 10 : null; }
  function cacheBytes() { var n = 0, k = 0; for (var i = 0; i < localStorage.length; i++) { var key = localStorage.key(i); if (key.indexOf('cleanlg.cache.') === 0) { k++; n += (key.length + (localStorage.getItem(key) || '').length) * 2; } } return { n: k, b: n }; }
  function cleanStats() {
    var m = window.performance && performance.memory, cb = cacheBytes(), up = Math.round((Date.now() - t0) / 60000);
    $('cStats').textContent =
      S('s_heap') + ': ' + (m ? heapMB() + ' MB' : S('s_na')) + '\n' +
      S('s_limit') + ': ' + (m ? Math.round(m.jsHeapSizeLimit / 1048576) + ' MB' : S('s_na')) + '\n' +
      S('s_cache') + ': ' + cb.n + ' / ' + Math.round(cb.b / 1024) + ' KB\n' +
      S('s_uptime') + ': ' + up + ' min    ' + S('bg') + ': ' + S('bg_' + cfg.bgMode) + '\n' + S('s_pc');
  }
  function openClean() { zone = 'clean'; cleanIdx = 0; $('clean').hidden = false; $('cLog').textContent = ''; cleanStats(); paintFocus(); }
  function closeClean() { $('clean').hidden = true; zone = 'top'; paintFocus(); }
  function cleanAction(a) {
    if (a === 'release') {
      var before = heapMB(); if (wxAbort) wxAbort.abort();
      $('row').style.transform = ''; paintFocus();
      var after = heapMB();
      $('cLog').textContent = S('r_done', { a: before === null ? '-' : before, b: after === null ? '-' : after });
    } else if (a === 'cache') {
      var c = cacheBytes(), del = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('cleanlg.cache.') === 0) del.push(k); }
      del.forEach(function (k) { localStorage.removeItem(k); });
      $('cLog').textContent = S('r_cache', { n: c.n, k: Math.round(c.b / 1024) });
    } else if (a === 'guide') $('cLog').textContent = S('guide');
    else closeClean();
    cleanStats();
  }

  // ---- generic lightweight menu (tools, context menu, manage apps, hidden apps, app info)
  function openMenu(title, items, opts) {
    menu.title = title; menu.items = items; menu.onCancel = opts && opts.onCancel || null;
    menu.idx = Math.max(0, Math.min(items.length - 1, (opts && opts.idx) || 0));
    while (menu.idx < items.length - 1 && !items[menu.idx].act) menu.idx++;
    menuOpenAt = Date.now();
    $('mTitle').textContent = title;
    $('mList').innerHTML = items.map(function (it, i) {
      return '<li data-m="' + i + '" class="' + (it.act ? '' : 'info') + '"><span>' + esc(it.label) + '</span>' + (it.value ? '<em>' + esc(it.value) + '</em>' : '') + '</li>';
    }).join('');
    $('menu').hidden = false; zone = 'menu'; paintFocus();
  }
  function closeMenu() { $('menu').hidden = true; if (zone === 'menu') zone = 'row'; paintFocus(); }   // an action may have switched to move mode: keep that zone
  function menuMove(step) {
    var n = menu.items.length, i = menu.idx;
    for (var k = 0; k < n; k++) { i = (i + step + n) % n; if (menu.items[i].act) break; }
    menu.idx = i; paintFocus();
  }
  function menuActivate(i) {
    var it = menu.items[i]; if (!it || !it.act) return;
    var ref = menu.items, r = it.act();
    if (r !== 'keep' && menu.items === ref) closeMenu();   // an action that opens another menu replaces menu.items and stays open
  }
  function menuCancel() { var cb = menu.onCancel; if (cb) cb(); else closeMenu(); }

  // ---- tools menu (opened from the gear button): everything that used to sit in the bottom dock
  function openTools(keepIdx) {
    var bgModes = BG_MODES, ssSteps = [0, 1, 2, 5, 10, 15, 30];
    openMenu(S('tools'), [
      { label: S('c_title'), act: openClean },
      { label: S('net_title'), act: openNet },
      { label: S('mng_title'), act: function () { openManage(0); } },
      { label: S('bg'), value: S('bg_' + cfg.bgMode), act: function () { cfg.bgMode = bgModes[(bgModes.indexOf(cfg.bgMode) + 1) % bgModes.length]; cfg.bgChosen = true; save(); applyBg(); openTools(3); } },
      { label: S('bright'), value: cfg.bright + ' / 5', act: function () { cfg.bright = cfg.bright % 5 + 1; save(); applyBg(); openTools(4); } },
      { label: S('ss_title'), value: cfg.ssMin ? S('ss_min', { n: cfg.ssMin }) : S('ss_off'), act: function () { cfg.ssMin = ssSteps[(ssSteps.indexOf(cfg.ssMin) + 1) % ssSteps.length]; save(); armIdle(); openTools(5); } },
      { label: S('ss_preview'), act: function () { $('menu').hidden = true; zone = 'row'; paintFocus(); setTimeout(ssStart, 250); } },
      { label: S('lang'), value: cfg.lang.toUpperCase(), act: function () { cfg.lang = LANGS[(LANGS.indexOf(cfg.lang) + 1) % LANGS.length]; save(); applyLang(); tick(); weather(); renderRow(); openTools(7); } },
      { label: S('usb'), act: function () { launch(DOCK_APPS.usb, S('usb')); } },
      { label: S('settings'), act: function () { launch(DOCK_APPS.settings, S('settings')); } },
      { label: S('mng_close'), act: function () {} }
    ], { idx: keepIdx || 0 });
  }

  // ---- context menu on a tile (long press)
  function curApp() { return visibleApps()[idx]; }
  function openContext() {
    var a = curApp(); if (!a) return;
    openMenu(a.title, [
      { label: S('ctx_move'), act: startMove },
      { label: a.fav ? S('ctx_fav_remove') : S('ctx_fav_add'), act: function () { a.fav = !a.fav; save(); renderRow(); } },
      { label: S('ctx_hide'), act: function () { a.hidden = true; save(); renderRow(); toast(S('toast_hidden', { n: a.title })); } },
      { label: S('ctx_info'), act: function () { openInfo(a); } },
      { label: S('ctx_cancel'), act: function () {} }
    ]);
  }
  function openInfo(a) {
    function yn(b) { return b ? S('i_yes') : S('i_no'); }
    openMenu(S('info_title'), [
      { label: S('i_name'), value: a.title },
      { label: S('i_id'), value: a.id },
      { label: S('i_status'), value: a.hidden ? S('i_hidden') : S('i_visible') },
      { label: S('i_fav'), value: yn(a.fav) },
      { label: S('i_remov'), value: a.removable === undefined ? '?' : yn(a.removable) },
      { label: S('i_icon'), value: a.icon ? (a.lowres ? S('i_icon_low') : S('i_icon_hi')) : S('i_icon_none') },
      { label: S('mng_close'), act: function () {} }
    ], { idx: 6 });
  }

  // ---- move mode (arrow keys or pointer)
  function startMove() {
    if (query) { query = ''; $('search').value = ''; $('search').hidden = true; }
    var a = curApp(); if (!a) return;
    moveBackup = cfg.apps.map(function (x) { return x.id; }); moveId = a.id;
    idx = visibleApps().map(function (x) { return x.id; }).indexOf(moveId);
    zone = 'move'; $('moveHint').textContent = S('mv_hint'); $('moveHint').hidden = false; renderRow();
  }
  function moveStep(step) {
    var vis = visibleApps(), i = vis.map(function (x) { return x.id; }).indexOf(moveId), j = i + step;
    if (i < 0 || j < 0 || j >= vis.length) return;
    var from = cfg.apps.map(function (x) { return x.id; }).indexOf(moveId), to = cfg.apps.map(function (x) { return x.id; }).indexOf(vis[j].id);
    var item = cfg.apps.splice(from, 1)[0]; cfg.apps.splice(to, 0, item); idx = j; renderRow();
  }
  function moveTo(target) { var guard = 60; while (guard-- > 0 && idx !== target) moveStep(target > idx ? 1 : -1); }
  function endMove(saveIt) {
    if (saveIt) { cfg.customOrder = true; save(); toast(S('toast_saved')); }
    else if (moveBackup) { cfg.apps.sort(function (a, b) { return moveBackup.indexOf(a.id) - moveBackup.indexOf(b.id); }); }
    var keep = moveId; moveId = null; moveBackup = null; zone = 'row'; $('moveHint').hidden = true; renderRow();
    idx = Math.max(0, visibleApps().map(function (x) { return x.id; }).indexOf(keep)); paintFocus();
  }

  // ---- manage apps: hidden apps, reset order, refresh
  function openManage(idxKeep) {
    var hidden = cfg.apps.filter(function (a) { return a.hidden && !a.missing; });
    openMenu(S('mng_title'), [
      { label: S('mng_hidden'), value: String(hidden.length), act: function () { openHidden(0); } },
      { label: S('mng_reset'), act: resetOrder },
      { label: S('mng_refresh'), act: refreshApps },
      { label: S('mng_close'), act: function () {} }
    ], { idx: idxKeep || 0 });
  }
  function openHidden(keepIdx) {
    var hidden = cfg.apps.filter(function (a) { return a.hidden && !a.missing; });
    var items = hidden.length ? hidden.map(function (a) {
      return { label: a.title, value: S('mng_restore'), act: function () { a.hidden = false; save(); renderRow(); toast(S('toast_restored', { n: a.title })); openHidden(keepIdx); } };
    }) : [{ label: S('mng_none') }];
    items.push({ label: S('mng_back'), act: function () { openManage(0); } });
    openMenu(S('mng_hidden'), items, { idx: keepIdx, onCancel: function () { openManage(0); } });
  }
  function resetOrder() {
    cfg.customOrder = false;
    var pos = {}; DEFAULT_APPS.forEach(function (d, i) { pos[d.id] = i; });
    cfg.apps.sort(function (a, b) { return (pos[a.id] === undefined ? 1e6 : pos[a.id]) - (pos[b.id] === undefined ? 1e6 : pos[b.id]); });
    save(); idx = 0; renderRow(); toast(S('toast_reset'));
  }
  // Controlled refresh of newly installed apps WITHOUT touching the saved order: new apps are appended after the existing ones.
  function refreshApps() {
    luna('luna://com.webos.applicationManager/listLaunchPoints', {}, function (r) {
      var pts = (r && r.launchPoints) || [], present = {}, added = 0;
      pts.forEach(function (p) {
        if (!p || !p.id || p.hidden) return; present[p.id] = 1;
        if (p.id === 'com.cleanlg.ultimate' || p.id === 'com.webos.app.home') return;
        if (!cfg.apps.some(function (a) { return a.id === p.id; })) {
          cfg.apps.push(mk({ id: p.id, title: p.title || p.id, color: p.iconColor || p.bgColor || '#2a2a2a', custom: true }, null)); added++;
        }
      });
      if (pts.length) cfg.apps.forEach(function (a) { a.missing = !present[a.id]; });
      save(); renderRow(); toast(added ? S('toast_ref_ok', { n: added }) : S('toast_ref_none'));
    }, function () { toast(S('toast_ref_fail')); });
    return 'keep';
  }

  // ---- input
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3500); }
  function launchCurrent() { var a = curApp(); if (a) launch(a.id, a.title); }
  function topAction(i) {
    if (i === 0) openSearch();
    else if (i === 1) launch(DOCK_APPS.home, S('lghome'));
    else openTools(0);
  }
  function activate() {   // press of OK (non-row zones) or a completed short press on a tile
    if (zone === 'row') launchCurrent();
    else if (zone === 'move') endMove(true);
    else if (zone === 'menu') menuActivate(menu.idx);
    else if (zone === 'top') topAction(topIdx);
    else if (zone === 'clean') cleanAction(['release', 'cache', 'guide', 'close'][cleanIdx]);
    else if (zone === 'net') netAction(['quick', 'speed', 'close'][netIdx]);
  }
  function move(dx, dy) {
    var step = isRtl() ? -dx : dx;   // positive = toward later items (right in LTR, left in RTL)
    var n = visibleApps().length;
    if (zone === 'row') {
      if (dx) idx = Math.min(n - 1, Math.max(0, idx + step));
      else if (dy < 0) { if (idx >= COLS) idx -= COLS; else zone = 'top'; }
      else if (dy > 0) { var nx = idx + COLS; if (nx >= n && Math.floor(idx / COLS) < Math.floor((n - 1) / COLS)) nx = n - 1; if (nx < n) idx = nx; }
    } else if (zone === 'move') {
      if (dx) moveStep(step);
      else if (dy) { var t = Math.min(n - 1, Math.max(0, idx + dy * COLS)); if (t !== idx) moveTo(t); }
    } else if (zone === 'menu') { if (dy) menuMove(dy); }
    else if (zone === 'top') {
      if (dy > 0 && n) zone = 'row';
      else if (dx) topIdx = Math.min(2, Math.max(0, topIdx + step));
    } else if (zone === 'clean') { if (dx) cleanIdx = Math.min(3, Math.max(0, cleanIdx + step)); }   // panel buttons are laid out in reading order, so RTL mirrors them
    else if (zone === 'net') { if (dx) netIdx = Math.min(2, Math.max(0, netIdx + step)); }
    paintFocus();
  }
  function back() {   // Back never exits the launcher; at the grid it does nothing
    if (zone === 'menu') menuCancel();
    else if (zone === 'move') endMove(false);
    else if (zone === 'clean') closeClean();
    else if (zone === 'net') closeNet();
    else if (zone === 'top') { zone = 'row'; paintFocus(); }
  }
  function isBack(k) { return k === 461 || k === 27 || k === 8; }
  document.addEventListener('keydown', function (e) {
    if (ss.on) { ssStop(); e.preventDefault(); e.stopPropagation(); return; }   // wake only: the key does nothing else
    armIdle();
    if (document.activeElement === $('search')) {   // native LG keyboard is handling text; only intercept exit keys
      if (e.keyCode === 13 || e.keyCode === 40) { closeSearch(false); zone = 'row'; paintFocus(); e.preventDefault(); }
      else if (e.keyCode === 461 || e.keyCode === 27) { closeSearch(true); zone = 'top'; paintFocus(); e.preventDefault(); }
      return;
    }
    var k = e.keyCode;
    if (k === 13) {   // OK: tile = short press launches on RELEASE, long press opens the menu; elsewhere acts on press
      var now = Date.now();
      if (e.repeat || (okDown && now - okLast < 600)) { okLast = now; e.preventDefault(); return; }   // auto-repeat while held
      okDown = true; okLast = now; lpFired = false;
      if (zone === 'row') lpTimer = setTimeout(function () { lpTimer = 0; lpFired = true; openContext(); }, LONG_MS);
      else if (now - menuOpenAt > 350) activate();   // a menu that just opened ignores the still-held OK
      e.preventDefault(); return;
    }
    if (k === 37) move(-1, 0); else if (k === 39) move(1, 0); else if (k === 38) move(0, -1); else if (k === 40) move(0, 1);
    else if (isBack(k)) back();
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  document.addEventListener('keyup', function (e) {
    if (isBack(e.keyCode) && document.activeElement !== $('search')) { e.preventDefault(); e.stopPropagation(); return; }   // the system "exit app?" prompt can also fire on key-up
    if (e.keyCode !== 13) return;
    okDown = false;
    if (lpTimer) { clearTimeout(lpTimer); lpTimer = 0; if (!lpFired && zone === 'row') launchCurrent(); }   // short press
    lpFired = false;
  }, true);
  // belt and braces for the system Back handling: keep one history entry so a "back" never leaves the app
  try { history.pushState({ cl: 1 }, ''); window.addEventListener('popstate', function () { try { history.pushState({ cl: 1 }, ''); } catch (e) {} }); } catch (e) {}
  // clean fallback when an original icon file is missing/unreadable: show the app's initials on its color
  document.addEventListener('error', function (e) {
    var im = e.target; if (im && im.tagName === 'IMG' && im.parentNode) { im.parentNode.textContent = im.getAttribute('data-mark') || ''; }
  }, true);

  // pointer: long press on a tile = context menu; click = launch (or place/save while moving)
  function cancelPt() { if (ptTimer) { clearTimeout(ptTimer); ptTimer = 0; } }
  document.addEventListener('mousedown', function (e) {
    var tile = e.target.closest && e.target.closest('.tile'); if (!tile || zone === 'move' || zone === 'menu') return;
    var i = +tile.getAttribute('data-i');
    cancelPt(); ptTimer = setTimeout(function () { ptTimer = 0; idx = i; zone = 'row'; suppressClickUntil = Date.now() + 500; paintFocus(); openContext(); }, LONG_MS);
  });
  document.addEventListener('mouseup', cancelPt);
  ['mousedown', 'mouseup', 'click'].forEach(function (t) { document.addEventListener(t, function (e) { if (ss.on) { e.preventDefault(); e.stopPropagation(); if (t === 'mousedown') { suppressClickUntil = Date.now() + 600; ssStop(); } } }, true); });
  var lastMove = 0;
  document.addEventListener('mousemove', function () { var n = Date.now(); if (n - lastMove < 1000) return; lastMove = n; if (ss.on) { suppressClickUntil = n + 600; ssStop(); } else armIdle(); });
  document.addEventListener('click', function (e) {
    if (Date.now() < suppressClickUntil) return;   // the click that ends a long press must never launch anything
    var t = e.target, tile = t.closest && t.closest('.tile'), btn = t.closest && t.closest('button'), li = t.closest && t.closest('#mList li');
    if (zone === 'move') {   // pointer rearrangement: click another tile to place the app there, click it again (or the hint) to save
      if (tile) { var i = +tile.getAttribute('data-i'); if (i === idx) endMove(true); else { moveTo(i); } }
      else if (t.closest && t.closest('#moveHint')) endMove(true);
      return;
    }
    if (zone === 'menu' || li) { if (li) { menu.idx = +li.getAttribute('data-m'); paintFocus(); menuActivate(menu.idx); } else if (!t.closest('.mpanel')) menuCancel(); return; }
    if (tile) { idx = +tile.getAttribute('data-i'); zone = 'row'; paintFocus(); launchCurrent(); }
    else if (btn && btn.hasAttribute('data-top')) { zone = 'top'; topIdx = [].indexOf.call($('tools').children, btn); activate(); }
    else if (btn && btn.hasAttribute('data-net')) { zone = 'net'; netIdx = [].indexOf.call(document.querySelectorAll('[data-net]'), btn); activate(); }
    else if (btn && btn.hasAttribute('data-clean')) { zone = 'clean'; cleanIdx = [].indexOf.call(document.querySelectorAll('[data-clean]'), btn); activate(); }
  });

  // ---- lifecycle: release everything when another app is in front, restore on return
  function suspend() {
    stopClock(); cancelPt(); if (lpTimer) { clearTimeout(lpTimer); lpTimer = 0; } okDown = false;
    if (wxAbort) wxAbort.abort(); if (netAbort) netAbort.abort(); netBusy = false;
    ssHide(); if (ss.idleT) clearTimeout(ss.idleT); ss.idleT = 0;
    videoStop(); setPhoto(false);     // decoder, decoded still and timers are all released
    $('toast').hidden = true;
  }
  function resume() { startClock(); weather(); applyBg(); armIdle(); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) suspend(); else resume(); });
  // Home / relaunch: always land on the plain app grid (never on a stale overlay or menu). Launch parameters are NOT re-read:
  // webOS keeps the ORIGINAL launch parameters, so re-reading them would replay old requests.
  document.addEventListener('webOSRelaunch', function () {
    if (!$('clean').hidden) $('clean').hidden = true; if (!$('net').hidden) closeNet(); if (!$('menu').hidden) $('menu').hidden = true;
    if (moveId) endMove(false);
    if (query) { query = ''; $('search').value = ''; $('search').hidden = true; }
    ssStop(); zone = 'row'; idx = 0; renderRow(); if (!clockTimer) resume();
  });

  // ---- boot
  applyLang(); renderRow(); startClock(); weather(); applyBg(); armIdle(); setTimeout(ensureBg, 4000); window.addEventListener('focus', ensureBg);
  window.CleanLG = { cfg: cfg, heapMB: heapMB, video: vs, saver: { start: ssStart, stop: ssStop, on: function () { return ss.on; } } };   // handles for the automated tests
})();
