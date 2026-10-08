/* ==========================================================================
   VAYRO hero — a click on the circle plays the swap; scrolling is just scrolling.

   The hero is a normal (unpinned) block. The circle in the bottom-right corner shows the NEXT colourway; clicking it (or
   Enter / Space on it) plays one swap, which the browser's compositor runs (Web Animations API, transform and opacity
   only, so it survives main-thread jank):

     · ONE master trajectory m(t) (position of the display, in colourways) per swap: easeOutQuart, DUR ms, full speed in
       the first frame (the motion reference clip). Every sub-motion is a pure function of m(t), sampled into keyframes:
       the outgoing shoe leaves up-left and shrinks, the incoming shoe flies from the circle to the slot on a straight
       line (scale locked to position), the next colourway grows inside the circle, the colours cross-fade on the lagging
       curve k = e^4.27 (1 + 2.86 (1 - e)).
     · Interruptible: a click during a swap starts the next trajectory from the CURRENT displayed state (position and
       velocity, read from the master animation's clock), so nothing snaps. Rapid clicks play through (backlog cap 3).
     · Pixels: each shoe is drawn once into a <canvas> (after img.decode()) that is shown only while the shoe moves; at
       rest the plain <img> is shown. No filter, no clip, no rotation on a moving layer; panel colours are cross-faded by
       opacity layers and repainted only at rest.
     · All visibility / z-index / aria changes happen at rest (applyRest).

   Debug API: window.__hero = { get(), setProgress(p), go(k), shoes, stats, cfg }.
   Classic script (no modules): works from http:// and file://.
   ========================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('hero');
  if (!root) { return; }

  var doc = document.documentElement;
  var qs = (window.location.search || '');
  var STATIC = /(^|[?&])static(=|&|$)/.test(qs);          // ?static -> colourway 0 at rest (pixel comparison)
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var REDUCED = !!(mqReduce && mqReduce.matches);
  var HAS_WAAPI = typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

  /* ---- tuning ---------------------------------------------------------- */
  var DUR = 850;              // ms, one step
  var IMPULSE = 3;            // start speed of a swap in units of (distance / DUR): 4 = easeOutQuart (hard start), 3 = easeOutCubic (softer start), 2 = gentler
  var CAP = 3;                // max swaps in flight (backlog)
  var SKIP = 4;               // target this many steps (or more) away: show the destination, do not replay
  var SETTLE_MS = 140;        // a far jump (only through go(k)): show the destination after this quiet time
  var EXIT_X = -0.30;         // outgoing shoe: travel, x slot widths ...
  var EXIT_Y = -1.45;         // ... and y slot heights (up and to the left)
  var EXIT_S = 0.10;          // outgoing shoe: final scale
  var GROW_S = 0.40;          // next colourway in the circle: scale it grows from
  var LAG_P = 4.27;           // colour lag curve  k = e^P (1 + Q (1 - e))
  var LAG_Q = 2.86;
  var INK = 0.98604;          // ink width of a shoe / width of its slot (data-adj equalises all colourways)
  var LUM_FLIP = 0.186;       // nav ink on the panel flips black <-> white at this relative luminance

  var stage = root.querySelector('.stage');
  var slotEl = root.querySelector('.hero__slot');
  var thumbEl = root.querySelector('.hero__thumb');
  var nextBtn = root.querySelector('.hero__next');
  var shoes = [].slice.call(root.querySelectorAll('.hero__shoe'));
  var N = shoes.length;
  if (!N || !stage || !slotEl || !thumbEl) { return; }

  if (STATIC) { root.classList.add('hero--static'); }

  /* ---- helpers ---------------------------------------------------------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mod(v, n) { return ((v % n) + n) % n; }
  function hex(h) {
    h = String(h).replace('#', '');
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function rgb(c) { return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'; }
  function lin(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function relLum(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }   // WCAG relative luminance
  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (parent) { parent.appendChild(e); }
    return e;
  }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  /* ---- palette + per-shoe optical adjustment (data-adj: scale, ink centre offset) ---- */
  var imgs = shoes.map(function (w) { return w.querySelector('img'); });
  var pal = shoes.map(function (w) {
    var a = (w.getAttribute('data-adj') || '1,0,0').split(',');
    var c = hex(w.getAttribute('data-c') || 'ec9eb2');
    return {
      c: c,
      t: hex(w.getAttribute('data-t') || 'f6d8de'),
      name: w.getAttribute('data-name') || '',
      s: parseFloat(a[0]) || 1,         // scale that equalises the ink width of all colourways
      ox: parseFloat(a[1]) || 0,        // ink centre offset from the image centre (x slot width)
      oy: parseFloat(a[2]) || 0,        // (x slot height)
      lum: relLum(c)
    };
  });

  /* ---- extra DOM: canvases, the circle, colour layers, nav ink copies (all aria-hidden) ---- */
  var cv = shoes.map(function (w) {
    var c = el('canvas', 'hero__shoe-cv', w);
    c.setAttribute('aria-hidden', 'true');
    return c;
  });

  function colourLayers(parent, cls) {
    return pal.map(function (p) {
      var e = el('div', cls, parent);
      e.style.setProperty('--c', rgb(p.c));
      e.style.setProperty('--t', rgb(p.t));
      return e;
    });
  }

  var circle = el('div', 'hero__circle');
  circle.setAttribute('aria-hidden', 'true');
  var discs = colourLayers(circle, 'hero__disc');
  var peeks = pal.map(function () { return el('canvas', 'hero__peek', circle); });
  var chip = el('span', 'hero__chip', circle);
  chip.innerHTML =
    '<svg class="is-next" viewBox="0 0 12 12" focusable="false"><path d="M9 9L3 3M3 7.8V3H7.8"/></svg>' +
    '<svg class="is-restart" viewBox="0 0 12 12" focusable="false"><path d="M2.3 6.2a3.7 3.7 0 1 0 1.1-2.9M2 1.6v2.3h2.3"/></svg>';
  var navEl = stage.querySelector('.nav');
  stage.insertBefore(circle, navEl || stage.firstChild);

  var panel1 = stage.querySelector('.panel--1');
  var panel2 = stage.querySelector('.panel--2');
  var ov1 = panel1 ? colourLayers(panel1, 'panel__c') : [];
  var ov2 = panel2 ? colourLayers(panel2, 'panel__c') : [];
  var ovN = [];                                  // nav background layers (inside .nav-over)
  var navOver = null;
  var inkD = null, inkL = null;                  // black-ink and white-ink copies of the nav (inside .nav-over)

  var masterEl = el('div', null, stage);         // clock of a swap (its opacity animation is never visible)
  masterEl.setAttribute('aria-hidden', 'true');
  masterEl.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none';

  /* ---- scrollbar width (classic scrollbars take room from 100vw) --------- */
  function setScrollbarWidth() {
    var w = Math.max(0, window.innerWidth - doc.clientWidth);
    doc.style.setProperty('--sbw', w + 'px');
  }

  /* ---- geometry (measured from the DOM so every layout works) ------------ */
  var geo = { dpr: 1, slotW: 1, slotH: 1, dx0: 0, dy0: 0, s0: 0.3, ex: 0, ey: 0, thCx: 0, thCy: 0 };
  var peekDim = [];
  function measure() {
    var st = stage.getBoundingClientRect();
    var sl = slotEl.getBoundingClientRect();
    var th = thumbEl.getBoundingClientRect();
    geo.dpr = window.devicePixelRatio || 1;
    geo.slotW = sl.width; geo.slotH = sl.height;
    geo.dx0 = (th.left + th.width / 2) - (sl.left + sl.width / 2);       // circle (ink centre) relative to the slot centre
    geo.dy0 = (th.top + th.height / 2) - (sl.top + sl.height / 2);
    geo.s0 = sl.width ? th.width / (INK * sl.width) : 0.3;               // scale of the big shoe that matches the circle's sneaker
    geo.ex = EXIT_X * sl.width; geo.ey = EXIT_Y * sl.height;
    geo.thCx = th.left + th.width / 2 - st.left; geo.thCy = th.top + th.height / 2 - st.top;
  }

  /* static layout that depends on the geometry: optical adjustment of the shoes, boxes of the circle's sneakers */
  function layoutStatic() {
    var dpr = geo.dpr;
    for (var i = 0; i < N; i++) {
      var a = pal[i];
      var S = 1 * a.s;
      var tf = 'translate3d(' + (0 - S * a.ox * geo.slotW).toFixed(2) + 'px,' + (0 - S * a.oy * geo.slotH).toFixed(2) + 'px,0) rotate(0.00deg) scale(' + S.toFixed(4) + ')';
      imgs[i].style.transform = tf;
      cv[i].style.transform = tf;
      // the circle's sneaker: same ink box as the big shoe at scale s0 (so the hand-over is exact), crisp 1:1 on the device grid
      var s2 = a.s * geo.s0, w = geo.slotW * s2, h = geo.slotH * s2;
      var cx = geo.thCx - s2 * a.ox * geo.slotW, cy = geo.thCy - s2 * a.oy * geo.slotH;
      var bw = Math.max(2, Math.round(w * dpr)), bh = Math.max(2, Math.round(h * dpr));
      var pk = peeks[i];
      pk.style.width = (bw / dpr).toFixed(3) + 'px';
      pk.style.height = (bh / dpr).toFixed(3) + 'px';
      pk.style.left = (Math.round((cx - w / 2) * dpr) / dpr).toFixed(3) + 'px';
      pk.style.top = (Math.round((cy - h / 2) * dpr) / dpr).toFixed(3) + 'px';
      peekDim[i] = { bw: bw, bh: bh };
    }
  }

  /* ---- pixels: draw every shoe once into its canvases after decode -------------------- */
  var ready = [];            // image decoded and both canvases drawn
  function drawShoe(i) {
    var im = imgs[i];
    if (!im.naturalWidth) { return false; }
    var c = cv[i];
    var bw = Math.min(im.naturalWidth, Math.max(2, Math.ceil(geo.slotW * pal[i].s * geo.dpr)));
    var bh = Math.max(2, Math.round(bw * im.naturalHeight / im.naturalWidth));
    c.width = bw; c.height = bh;
    var x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(im, 0, 0, bw, bh);
    var p = peeks[i], d = peekDim[i];
    p.width = d.bw; p.height = d.bh;
    var y = p.getContext('2d');
    y.imageSmoothingEnabled = true; y.imageSmoothingQuality = 'high';
    y.drawImage(im, 0, 0, d.bw, d.bh);
    return true;
  }
  var queue = [], drawing = false;
  function pump() {
    if (drawing || !queue.length) { return; }
    drawing = true;
    var i = queue.shift();
    var im = imgs[i];
    var go = function () {
      var done = function () {
        if (im.naturalWidth && drawShoe(i)) {
          var first = !ready[i];
          ready[i] = true;
          if (first && !traj && i === mod(Kt + 1, N)) { fadeInPeek(i); }
        }
        drawing = false;
        if (queue.length) { setTimeout(pump, 24); } else { setTimeout(warmUp, 300); }
      };
      if (im.decode) { im.decode().then(done, done); } else { done(); }
    };
    if (im.complete && im.naturalWidth) { go(); } else { im.addEventListener('load', go, { once: true }); im.addEventListener('error', function () { drawing = false; pump(); }, { once: true }); }
  }
  function schedulePrepare(order) {
    queue = order.slice();
    pump();
  }
  function fadeInPeek(i) {                                 // late arrival of the first "next" sneaker: a short fade, once
    var p = peeks[i];
    p.style.visibility = 'visible';
    p.style.opacity = '1';
    if (HAS_WAAPI && !REDUCED) { try { p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); } catch (e) { /* ignore */ } }
  }
  /* once everything is drawn: run two swaps' worth of JS (no frame is rendered in between) so that the first real swap
     does not pay for cold code (8 ms -> 2 ms of main thread at the start of a swap) */
  var warmed = false;
  function warmUp() {
    if (warmed || traj || pending || REDUCED || !HAS_WAAPI || queue.length) { return; }
    warmed = true;
    var k = Kt, sw = stats.swaps;
    try { for (var r = 0; r < 2; r++) { play(k, 0, k, k + 1, false); applyRest(k); } } catch (e) { /* ignore */ }
    stats.swaps = sw; stats.warm = true;
  }
  function redrawAll() {
    ready = [];
    var order = [];
    for (var i = 0; i < N; i++) { order.push(mod(Kt + 1 + i, N)); }
    order.unshift(order.pop());                            // the current shoe's canvas right after the circle's sneaker
    order = order.filter(function (v, k) { return order.indexOf(v) === k; });
    schedulePrepare(order);
  }

  /* ---- pose model: everything is a function of the display position m (virtual, continues past N-1 for the wrap) ---- */
  // f = m - j: -2 .. -1 the shoe is two steps ahead (only its small sprite grows in the circle), -1 .. 0 it flies in,
  // 0 .. 1 it leaves, beyond that it is parked. At f = -1 exactly the big shoe is already out of the circle.
  function relIndex(m, j) { return mod(m - j + 2, N) - 2; }

  // At f = -1 exactly (rest states, and the two ends of a swap) the circle's sneaker is drawn either by the big shoe
  // (a swap starts forward / ends backward: it is flying out of / has just arrived in the circle) or by its small
  // sprite (a swap ends forward / starts backward); `flip` says which. Both look the same: it is a hand-over.
  function edge(f, flip) { return Math.abs(f + 1) < 1e-9 ? (flip ? -1 + 1e-6 : -1 - 1e-6) : f; }
  function shoePose(j, m, out, flip) {
    var f = edge(relIndex(m, j), flip);
    var x, y, s, o;
    if (f < -1) { x = geo.dx0; y = geo.dy0; s = geo.s0; o = 0; }
    else if (f < 0) { var e = f + 1; x = geo.dx0 * (1 - e); y = geo.dy0 * (1 - e); s = geo.s0 + (1 - geo.s0) * e; o = 1; }
    else if (f < 1) { x = geo.ex * f; y = geo.ey * f; s = 1 - (1 - EXIT_S) * f; o = 1 - f; }
    else { x = geo.ex; y = geo.ey; s = EXIT_S; o = 0; }
    out[0] = x; out[1] = y; out[2] = s; out[3] = o;
  }
  function peekPose(j, m, out, flip) {                     // small sprite in the circle
    var f = edge(relIndex(m, j), flip);
    if (f > -2 && f < -1) { var e = f + 2; out[0] = GROW_S + (1 - GROW_S) * e; out[1] = e; }
    else { out[0] = f <= -2 ? GROW_S : 1; out[1] = 0; }
  }
  function layerOp(j, c) {                                 // colour layer j when the colour position is c (layer floor(c) = 1, the next one = fraction)
    var b = Math.floor(c + 1e-9), fr = c - b;
    var jb = mod(b, N);
    if (j === jb) { return 1; }
    if (j === (jb + 1) % N) { return fr; }
    return 0;
  }
  function lag(p) {                                        // colour follows the motion with a delay (clip: k = e^4.27 (1 + 2.86 (1 - e)))
    p = clamp(p, 0, 1);
    return clamp(Math.pow(p, LAG_P) * (1 + LAG_Q * (1 - p)), 0, 1);
  }
  function inkWhite(c) {                                   // 1 = white nav ink on panel 1 at colour position c
    var b = Math.floor(c + 1e-9), fr = c - b;
    var jb = mod(b, N), jn = (jb + 1) % N;
    return relLum(mix(pal[jb].c, pal[jn].c, fr)) < LUM_FLIP ? 1 : 0;
  }

  /* ---- the rest state (the only place where visibility / z-index / aria / panel paint change) -------------------- */
  var traj = null;           // the swap that is playing (null = at rest)
  var Kt = 0;                // target colourway (0 .. N-1): what the scroll asked for
  var mRest = 0;             // colourway at rest (0 .. N-1)
  var pending = false;       // a far jump (go(k) only): waiting to show the destination
  var settleTimer = 0;
  var stats = { swaps: 0, retargets: 0, skips: 0, jumps: 0, noCanvas: 0 };

  function cancelAnims() {
    if (!traj) { return; }
    for (var i = 0; i < traj.anims.length; i++) { try { traj.anims[i].cancel(); } catch (e) { /* ignore */ } }
    traj.anims = [];
    traj = null;
  }

  function setBase(k) {                                    // panel paint: written at rest only, on the three small subtrees that use it
    var p = pal[k], c = rgb(p.c);
    if (panel1) { panel1.style.setProperty('--p1', c); }
    if (navOver) { navOver.style.setProperty('--p1', c); }
    if (panel2) { panel2.style.setProperty('--p2a', rgb(p.t)); panel2.style.setProperty('--p2b', c); }
  }
  function zForOffset(o) { return 5 + o; }                 // o in -4 .. 3

  function applyRest(k) {
    if (!isFinite(k)) { k = 0; }
    cancelAnims();
    k = mod(Math.round(k), N);
    Kt = k; mRest = k;
    var pk = (k + 1) % N;
    var j;
    for (j = 0; j < N; j++) {
      var w = shoes[j], on = (j === k);
      w.style.visibility = on ? 'visible' : 'hidden';
      w.style.opacity = on ? '1' : '0';
      w.style.transform = 'none';
      w.style.zIndex = on ? '3' : '2';
      imgs[j].style.visibility = '';
      cv[j].style.visibility = 'hidden';
      var pe = peeks[j], onp = (j === pk);
      pe.style.visibility = onp ? 'visible' : 'hidden';
      pe.style.opacity = (onp && ready[j]) ? '1' : '0';
      pe.style.transform = 'none';
      var o = mod(j - pk + 4, N) - 4;                      // -4 .. 3 relative to the circle's colourway
      var d = discs[j];
      d.style.visibility = onp ? 'visible' : 'hidden';
      d.style.opacity = onp ? '1' : '0';
      d.style.zIndex = String(zForOffset(o));
      var o2 = mod(j - k + 4, N) - 4;
      var z2 = String(zForOffset(o2));
      if (ov1[j]) { ov1[j].style.visibility = 'hidden'; ov1[j].style.opacity = '0'; ov1[j].style.zIndex = z2; }
      if (ov2[j]) { ov2[j].style.visibility = 'hidden'; ov2[j].style.opacity = '0'; ov2[j].style.zIndex = z2; }
      if (ovN[j]) { ovN[j].style.visibility = 'hidden'; ovN[j].style.opacity = '0'; ovN[j].style.zIndex = z2; }
    }
    setBase(k);
    if (inkD) {
      var white = pal[k].lum < LUM_FLIP;
      inkD.box.style.visibility = white ? 'hidden' : 'visible'; inkD.box.style.opacity = white ? '0' : '1';
      inkL.box.style.visibility = white ? 'visible' : 'hidden'; inkL.box.style.opacity = white ? '1' : '0';
    }
    updateButton(k);
  }

  function updateButton(k) {
    var pk = (k + 1) % N;
    var last = (k === N - 1);
    if (nextBtn) {
      nextBtn.setAttribute('aria-label', 'Next colourway: ' + pal[pk].name + (last ? ' (back to the start)' : ''));
    }
    circle.classList.toggle('is-last', last);
  }

  /* ---- trajectory: x(tau) = T - D (1-tau)^4 + c tau (1-tau)^3,  x(0)=m0, x'(0)=a/Dur, x(1)=T, x'(1)=0 ----------------
     c = 0 (a = 4 delta) is exactly easeOutQuart; c != 0 starts with the speed the display had when the swap was
     interrupted (continuous velocity). */
  function trajX(tr, tau) {
    var q = 1 - tau;
    return tr.T - tr.delta * q * q * q * q + tr.c * tau * q * q * q;
  }
  function trajV(tr, tau) {                                // d m / d t, in colourways per ms
    var q = 1 - tau;
    return (q * q * (tr.a * (1 - 4 * tau) + 12 * tr.delta * tau)) / tr.D;
  }
  function trajColour(tr, m) {
    var d = tr.T - tr.mc0;
    var p = tr.delta !== 0 ? (m - tr.m0) / tr.delta : 1;
    return tr.mc0 + d * lag(p);
  }
  function trajState(tr, t) {
    var tau = clamp(t / tr.D, 0, 1);
    var m = trajX(tr, tau);
    return { m: m, v: trajV(tr, tau), mc: trajColour(tr, m) };
  }
  function trajElapsed(tr) {                               // ms since the swap started on the animation clock, now
    var st = tr.master.startTime;
    return clamp(st == null ? 0 : now() - st, 0, tr.D);
  }
  function shownElapsed(tr) { return clamp(+tr.master.currentTime || 0, 0, tr.D); }   // clock of the last frame: what is on screen

  function allEqual(a) { for (var i = 1; i < a.length; i++) { if (a[i] !== a[0]) { return false; } } return true; }
  function tfString(x, y, s) { return 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + s.toFixed(4) + ')'; }
  function inRange(j, a, b) {                              // does some virtual index in [a, b] map to colourway j?
    for (var v = a; v <= b; v++) { if (mod(v, N) === j) { return true; } }
    return false;
  }
  function hideEl(e) { e.style.visibility = 'hidden'; e.style.opacity = '0'; }
  function indexes(n, count) {                             // sample indexes 0 .. n, about `count` of them
    var k = Math.max(1, Math.ceil(n / count)), out = [], i;
    for (i = 0; i < n; i += k) { out.push(i); }
    out.push(n);
    return out;
  }
  // opacity keyframes at the given sample indexes; a jump between two samples (a layer swaps in / out) stays a jump
  function opFrames(vals, idx, n, step) {
    var kf = [], prev = -1;
    for (var q = 0; q < idx.length; q++) {
      var i = idx[q], v = vals[i];
      if (q > 0 && (step ? v !== vals[idx[q - 1]] : Math.abs(v - vals[idx[q - 1]]) > 0.5)) {
        var o = (i + idx[q - 1]) / (2 * n);
        kf.push({ opacity: step ? vals[idx[q - 1]] : +vals[idx[q - 1]].toFixed(3), offset: o });
        kf.push({ opacity: step ? v : +v.toFixed(3), offset: Math.min(1, o + 1e-4) });
      } else { kf.push({ opacity: step ? v : +v.toFixed(3), offset: i / n }); }
    }
    return kf;
  }

  function play(m0, v0, mc0, T, moving) {
    var tp0 = now();
    var delta = T - m0, ad = Math.abs(delta), sg = delta < 0 ? -1 : 1;
    var D = DUR * (ad <= 1 ? 0.5 + 0.5 * ad : Math.pow(ad, 0.6));
    var a = IMPULSE * delta;                               // start speed: IMPULSE 4 = the reference's easeOutQuart, 3 = easeOutCubic
    if (moving) {
      var vD = v0 * D;                                     // speed of the interrupted swap, in colourways per swap
      if (vD * sg >= 0) { a = sg * Math.min(4 * ad, Math.max(vD * sg, 0.55 * IMPULSE * ad)); }   // same way: keep the speed, never start below 55 % of the impulse
      else { a = vD; }                                     // other way: turn around smoothly instead of a snap
    }
    var tr = { id: (traj ? traj.id : 0) + 1, m0: m0, T: T, delta: delta, a: a, c: a - 4 * delta, D: D, mc0: mc0, anims: [], master: null, dir: sg };
    var old = traj;
    cancelAnims();                                         // same task as the new animations: no frame in between

    var n = clamp(Math.round(D / 12), 12, 160);            // 12 ms between samples: the motion of the shoes
    var ms = new Array(n + 1), mcs = new Array(n + 1);
    var i, j, q;
    for (i = 0; i <= n; i++) { ms[i] = trajX(tr, i / n); mcs[i] = trajColour(tr, ms[i]); }
    var idxS = indexes(n, 84), idxO = indexes(n, 36);      // fine for the moving shoes, coarser for the smooth fades

    var lo = Math.min(m0, T), hi = Math.max(m0, T);
    var vLo = Math.floor(lo - 0.3), vHi = Math.ceil(hi + 0.3);
    var cLo = Math.floor(Math.min(mc0, T) - 1e-6), cHi = Math.floor(Math.max(mc0, T) + 1e-6);
    var pose = [0, 0, 0, 0], pp = [0, 0];
    var base = Math.floor(lo);

    // the big shoes
    for (j = 0; j < N; j++) {
      var w = shoes[j];
      if (!inRange(j, vLo - 1, vHi + 1)) { hideEl(w); w.style.transform = 'none'; imgs[j].style.visibility = ''; cv[j].style.visibility = 'hidden'; continue; }
      var tfs = new Array(n + 1), op = new Array(n + 1), vis = false;
      for (i = 0; i <= n; i++) { shoePose(j, ms[i], pose, (i === 0 && sg > 0) || (i === n && sg < 0)); tfs[i] = tfString(pose[0], pose[1], pose[2]); op[i] = pose[3]; if (pose[3] > 0.0005) { vis = true; } }
      if (!vis) { hideEl(w); w.style.transform = 'none'; imgs[j].style.visibility = ''; cv[j].style.visibility = 'hidden'; continue; }
      var useCv = !!ready[j];
      if (!useCv) { stats.noCanvas++; }
      imgs[j].style.visibility = useCv ? 'hidden' : '';
      cv[j].style.visibility = useCv ? 'visible' : 'hidden';
      var o3 = mod(j - base + 2, N);                       // later colourways above earlier ones when moving forward, the other way when moving back
      w.style.zIndex = String(5 + (sg > 0 ? o3 : N - o3));
      w.style.visibility = 'visible';
      w.style.opacity = op[0].toFixed(3);
      w.style.transform = tfs[0];
      var kf = [];
      for (q = 0; q < idxS.length; q++) {
        i = idxS[q];
        if (q > 0 && Math.abs(op[i] - op[idxS[q - 1]]) > 0.5) {   // the big shoe takes over from the circle's sprite: a hard step, not a blend
          var i0 = idxS[q - 1], os = (i + i0) / (2 * n);
          kf.push({ transform: tfs[i0], opacity: +op[i0].toFixed(3), offset: os });
          kf.push({ transform: tfs[i], opacity: +op[i].toFixed(3), offset: Math.min(1, os + 1e-4) });
        } else { kf.push({ transform: tfs[i], opacity: +op[i].toFixed(3), offset: i / n }); }
      }
      tr.anims.push(w.animate(kf, { duration: D, easing: 'linear', fill: 'both' }));
    }
    // the small sprites and the discs in the circle
    for (j = 0; j < N; j++) {
      var pe = peeks[j], d = discs[j];
      if (!inRange(j, vLo + 1, vHi + 2)) { hideEl(pe); pe.style.transform = 'none'; }
      else {
        var sc = new Array(n + 1), so = new Array(n + 1), visP = false;
        for (i = 0; i <= n; i++) { peekPose(j, ms[i], pp, (i === 0 && sg > 0) || (i === n && sg < 0)); sc[i] = pp[0]; so[i] = pp[1]; if (pp[1] > 0.0005) { visP = true; } }
        if (!visP) { hideEl(pe); pe.style.transform = 'none'; }
        else {
          pe.style.visibility = ready[j] ? 'visible' : 'hidden';
          pe.style.opacity = so[0].toFixed(3);
          var kfp = [];
          for (q = 0; q < idxO.length; q++) {
            i = idxO[q];
            if (q > 0 && Math.abs(so[i] - so[idxO[q - 1]]) > 0.5) {
              var ip = idxO[q - 1], op2 = (i + ip) / (2 * n);
              kfp.push({ transform: 'scale(' + sc[ip].toFixed(4) + ')', opacity: +so[ip].toFixed(3), offset: op2 });
              kfp.push({ transform: 'scale(' + sc[i].toFixed(4) + ')', opacity: +so[i].toFixed(3), offset: Math.min(1, op2 + 1e-4) });
            } else { kfp.push({ transform: 'scale(' + sc[i].toFixed(4) + ')', opacity: +so[i].toFixed(3), offset: i / n }); }
          }
          tr.anims.push(pe.animate(kfp, { duration: D, easing: 'linear', fill: 'both' }));
        }
      }
      if (!inRange(j, cLo + 1, cHi + 2)) { hideEl(d); }
      else {
        var dop = new Array(n + 1), visD = false;
        for (i = 0; i <= n; i++) { dop[i] = layerOp(j, mcs[i] + 1); if (dop[i] > 0.0005) { visD = true; } }
        if (!visD) { hideEl(d); }
        else {
          d.style.visibility = 'visible';
          d.style.opacity = dop[0].toFixed(3);
          if (!allEqual(dop)) { tr.anims.push(d.animate(opFrames(dop, idxO, n, false), { duration: D, easing: 'linear', fill: 'both' })); }
        }
      }
    }
    // the panel colour layers (panel 1, panel 2, nav background) and the nav ink
    var fams = [ov1, ov2, ovN];
    for (var fi = 0; fi < fams.length; fi++) {
      var fam = fams[fi];
      for (j = 0; j < fam.length; j++) {
        var e2 = fam[j];
        if (!inRange(j, cLo, cHi + 1)) { hideEl(e2); continue; }
        var lop = new Array(n + 1), visL = false;
        for (i = 0; i <= n; i++) { lop[i] = layerOp(j, mcs[i]); if (lop[i] > 0.0005) { visL = true; } }
        if (!visL) { hideEl(e2); continue; }
        e2.style.visibility = 'visible';
        e2.style.opacity = lop[0].toFixed(3);
        if (!allEqual(lop)) { tr.anims.push(e2.animate(opFrames(lop, idxO, n, false), { duration: D, easing: 'linear', fill: 'both' })); }
      }
    }
    if (inkD) {
      var wv = new Array(n + 1), bv = new Array(n + 1);
      for (i = 0; i <= n; i++) { var wh = inkWhite(mcs[i]); wv[i] = wh; bv[i] = 1 - wh; }
      inkD.box.style.visibility = 'visible'; inkL.box.style.visibility = 'visible';
      inkD.box.style.opacity = String(bv[0]); inkL.box.style.opacity = String(wv[0]);
      if (!allEqual(wv)) {
        tr.anims.push(inkL.box.animate(opFrames(wv, idxS, n, true), { duration: D, easing: 'linear', fill: 'both' }));
        tr.anims.push(inkD.box.animate(opFrames(bv, idxS, n, true), { duration: D, easing: 'linear', fill: 'both' }));
      }
    }
    // the clock
    var master = masterEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: D, easing: 'linear', fill: 'both' });
    tr.master = master;
    tr.anims.push(master);
    master.onfinish = function () { if (traj === tr) { applyRest(Kt); } };
    traj = tr;
    stats.swaps++;
    if (old) { stats.retargets++; }
    stats.lastPlayMs = +(now() - tp0).toFixed(2);
    stats.anims = tr.anims.length;
  }

  /* ---- go to a colourway (the only entry: the circle, tests) ------------------------------------ */
  function goTarget(Kn, defer) {
    if (!isFinite(Kn)) { return; }
    Kn = mod(Math.round(Kn), N);
    if (Kn === Kt && !traj && !pending) { return; }
    Kt = Kn;
    if (REDUCED || !HAS_WAAPI) { applyRest(Kn); return; }
    var m, v = 0, mc, moving = false;
    if (traj) {
      var st = trajState(traj, trajElapsed(traj));
      m = st.m; v = st.v; mc = st.mc; moving = true;
    } else { m = mRest; mc = mRest; }
    var T = Kn, best = Math.abs(Kn - m);
    if (Math.abs(Kn + N - m) < best) { T = Kn + N; best = Math.abs(T - m); }
    if (Math.abs(Kn - N - m) < best) { T = Kn - N; best = Math.abs(T - m); }
    if (best >= SKIP || defer) {                            // too far away: do not replay, show the destination after a short quiet time
      stats.skips++;
      pending = true;
      armSettle();
      return;
    }
    if (pending) { pending = false; clearTimeout(settleTimer); }
    if (best > CAP) { m = T - (T > m ? CAP : -CAP); v = 0; mc = m; moving = false; }     // backlog cap: drop the oldest steps
    if (Math.abs(T - m) < 1e-4) { applyRest(Kn); return; }
    play(m, v, mc, T, moving);
  }
  function armSettle() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(function () { pending = false; stats.jumps++; applyRest(Kt); }, SETTLE_MS);
  }

  /* ---- sync (load, resize, pageshow, tab visible): measure, then show the colourway at rest -------------------------- */
  var geoKey = '';
  function syncNow(hard) {
    setScrollbarWidth();
    measure();
    var key = [geo.slotW.toFixed(2), geo.slotH.toFixed(2), geo.dx0.toFixed(2), geo.dy0.toFixed(2), geo.s0.toFixed(4), geo.dpr].join('|');
    var changed = key !== geoKey;
    // load / fonts events must not cut a swap short; a real change of geometry (resize, zoom, rotation) shows the rest state
    if (!changed && !hard && (traj || pending)) { return; }
    geoKey = key;
    layoutStatic();
    clearTimeout(settleTimer); pending = false;
    applyRest(STATIC ? 0 : Kt);
    if (changed) { redrawAll(); }
  }
  function syncHard() { syncNow(true); }
  function syncSoft() { syncNow(false); }

  /* ---- nav ink on the panel: clipped copies of the nav (black ink / white ink) --------------------------------------- */
  (function buildNavOver() {
    var nav = navEl;
    if (!nav) { return; }
    var over = el('div', 'nav-over');
    navOver = over;
    over.setAttribute('aria-hidden', 'true');
    ovN = colourLayers(over, 'nav-over__c');
    var realLinks = [].slice.call(nav.querySelectorAll('.nav__links a'));
    var real = nav.querySelector('input');
    var realForm = nav.querySelector('form');
    function makeInk(cls) {
      var box = el('div', 'nav-over__ink ' + cls, over);
      var clone = nav.cloneNode(true);
      var cloneLinks = [].slice.call(clone.querySelectorAll('.nav__links a')).map(function (a) {   // links -> inert spans
        var s = document.createElement('span');
        s.innerHTML = a.innerHTML;
        a.parentNode.replaceChild(s, a);
        return s;
      });
      var inp = clone.querySelector('input');
      if (inp) { inp.tabIndex = -1; inp.setAttribute('readonly', ''); inp.removeAttribute('name'); inp.removeAttribute('aria-label'); }
      var form = clone.querySelector('form');
      if (form) { form.removeAttribute('role'); form.removeAttribute('onsubmit'); }
      box.appendChild(clone);
      el('div', 'nav-over__line', box);
      return { box: box, links: cloneLinks, input: inp, form: form };
    }
    inkD = makeInk('nav-over__ink--dark');
    inkL = makeInk('nav-over__ink--light');
    stage.appendChild(over);

    // the copies cover the real link / field, so mirror focus onto them (the real focus ring is painted underneath)
    realLinks.forEach(function (a, i) {
      a.addEventListener('focus', function () { if (a.matches(':focus-visible')) { inkD.links[i].classList.add('is-focus'); inkL.links[i].classList.add('is-focus'); } });
      a.addEventListener('blur', function () { inkD.links[i].classList.remove('is-focus'); inkL.links[i].classList.remove('is-focus'); });
    });
    if (real) {
      var mirror = function () { [inkD, inkL].forEach(function (k) { if (k.input) { k.input.value = real.value; } }); };
      real.addEventListener('input', mirror);
      real.addEventListener('change', mirror);
      window.addEventListener('pageshow', mirror);
      mirror();
      if (realForm) {
        real.addEventListener('focus', function () { [inkD, inkL].forEach(function (k) { if (k.form) { k.form.classList.add('is-focus'); } }); });
        real.addEventListener('blur', function () { [inkD, inkL].forEach(function (k) { if (k.form) { k.form.classList.remove('is-focus'); } }); });
      }
    }
  })();

  /* ---- the circle: next colourway (after the last one: back to the start) ------------------------------------------------ */
  if (nextBtn) {
    nextBtn.addEventListener('click', function () {
      var Kn = mod(Kt + 1, N);
      var m = traj ? trajState(traj, trajElapsed(traj)).m : mRest;
      var T = Kn, best = Math.abs(Kn - m);
      if (Math.abs(Kn + N - m) < best) { T = Kn + N; best = Math.abs(T - m); }
      if (best > CAP) { return; }                           // backlog full: ignore the click, the circle keeps showing the same sneaker
      goTarget(Kn);
    });
  }

  /* placeholder links ("#") must not throw the page to the top while the hero is on screen */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href="#"]') : null;
    if (a) { e.preventDefault(); }
  });

  /* ---- go --------------------------------------------------------------------------------------------------------------- */
  window.addEventListener('resize', syncHard);
  window.addEventListener('orientationchange', syncHard);
  window.addEventListener('pageshow', syncHard);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { if (traj) { applyRest(Kt); } else { syncSoft(); } } });
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(syncSoft); }
  window.addEventListener('load', syncSoft);
  if (mqReduce && mqReduce.addEventListener) { mqReduce.addEventListener('change', function (e) { REDUCED = e.matches; if (REDUCED && traj) { applyRest(Kt); } }); }

  syncHard();

  window.__hero = {
    get: function () {
      var m = mRest, moving = false;
      if (traj) { m = trajState(traj, shownElapsed(traj)).m; moving = true; }
      var mm = m;                                           // 0 .. N (the wrap swap runs from N-1 to N, which is colourway 0 again)
      return { p: Kt / (N - 1), m: mm, c: Math.floor(mm), tau: mm - Math.floor(mm), cur: mm / (N - 1), target: Kt, moving: moving, pending: pending };
    },
    setProgress: function (p) { applyRest(Math.round(clamp(p, 0, 1) * (N - 1))); },    // debug / tests: jump, no animation
    go: function (k) { goTarget(k); },                                                   // debug / tests: play a swap to colourway k
    shoes: shoes,
    stats: stats,
    cfg: { DUR: DUR, IMPULSE: IMPULSE, CAP: CAP, SKIP: SKIP, EXIT_X: EXIT_X, EXIT_Y: EXIT_Y, EXIT_S: EXIT_S }
  };
})();
