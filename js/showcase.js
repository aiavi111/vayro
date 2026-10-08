/* ==========================================================================
   VAYRO showcase — the carousel of colourways under the "Vayro V-01" heading.

   One <li class="show__slide"> per colourway (same order as the hero). Each slide gets a role:
     c  = the selected sneaker (centre, sharp)      l / r   = the neighbours (small, out of focus)
     fl / fr = parked off to the left / right (invisible)
   Roles are plain attributes; the movement itself is CSS transitions on transform and opacity (css/styles.css,
   search "V-01 SHOWCASE"), so the browser's compositor runs it. This file only decides who gets which role, and
   builds the small parts that derive from the slides: colour discs, the big name, the dots / thumbnails.

   Controls: arrows, a click on a neighbour, a dot / thumbnail, a sideways swipe or drag, Left / Right keys.
   Debug API: window.__show = { get(), go(k) }.   Classic script (no modules): works from http:// and file://.
   ========================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('show');
  if (!root) { return; }
  var slides = [].slice.call(root.querySelectorAll('.show__slide'));
  var N = slides.length;
  var track = root.querySelector('.show__track');
  var discsEl = root.querySelector('.show__discs');
  var nameEl = root.querySelector('.show__name');
  var metaEl = root.querySelector('.show__meta');
  var dotsEl = root.querySelector('.show__dots');
  var addBtn = root.querySelector('.show__add');
  var prevBtn = root.querySelector('.show__arrow--prev');
  var nextBtn = root.querySelector('.show__arrow--next');
  if (N < 3 || !track || !discsEl || !nameEl || !dotsEl) { return; }

  var HALF = Math.floor(N / 2);
  function mod(v) { return ((v % N) + N) % N; }
  function relTo(i, c) { return mod(i - c + HALF) - HALF; }        // signed distance on the ring: -4 .. 3 for 8
  function visibleRole(d) { return d === 0 ? 'c' : (d === -1 ? 'l' : (d === 1 ? 'r' : '')); }
  function reflow(el) { return el.offsetWidth; }                    // flush styles so a "no transition" state sticks

  /* ---- data: from the slides; pixels and optical adjustment from the hero's sneakers ---- */
  var heroShoes = [].slice.call(document.querySelectorAll('.hero__shoe'));
  var cardImgs = [].slice.call(document.querySelectorAll('.card__img'));
  var data = slides.map(function (s, i) {
    var name = s.getAttribute('data-name') || '';
    var key = name.toLowerCase();
    var hero = null, j;
    for (j = 0; j < heroShoes.length; j++) { if ((heroShoes[j].getAttribute('data-name') || '') === name) { hero = heroShoes[j]; break; } }
    hero = hero || heroShoes[i] || null;
    var heroImg = hero ? hero.querySelector('img') : null;
    var small = '';
    for (j = 0; j < cardImgs.length; j++) {                          // the small image of the product grid (thumbnails)
      var ci = cardImgs[j], src = ci.getAttribute('src') || '';
      if (ci.getAttribute('data-k') === key || src.indexOf('/' + key + '-640.') !== -1) { small = ci.getAttribute('data-small') || src; break; }
    }
    return {
      name: name,
      price: s.getAttribute('data-price') || '',
      c: s.getAttribute('data-c') || '#dddddd',
      t: s.getAttribute('data-t') || '#eeeeee',
      adj: ((hero && hero.getAttribute('data-adj')) || '1,0,0').split(','),
      full: heroImg ? (heroImg.currentSrc || heroImg.src || '') : '',
      small: small
    };
  });

  slides.forEach(function (s, i) {
    var d = data[i];
    s.style.setProperty('--as', parseFloat(d.adj[0]) || 1);
    s.style.setProperty('--ax', parseFloat(d.adj[1]) || 0);
    s.style.setProperty('--ay', parseFloat(d.adj[2]) || 0);
    var sharp = s.querySelector('.show__sharp');
    if (sharp && d.full && !sharp.getAttribute('src')) { sharp.src = d.full; }
  });

  /* ---- derived parts ---- */
  var discs = data.map(function (d) {
    var e = document.createElement('span');
    e.className = 'show__disc';
    e.style.setProperty('--c', d.c);
    e.style.setProperty('--t', d.t);
    discsEl.appendChild(e);
    return e;
  });
  var names = data.map(function (d) {
    var e = document.createElement('span');
    e.textContent = d.name;
    nameEl.appendChild(e);
    return e;
  });
  var dots = data.map(function (d, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'show__dot';
    b.setAttribute('aria-label', d.name);
    b.setAttribute('aria-pressed', 'false');
    b.style.setProperty('--c', d.c);
    var im = document.createElement('img');
    im.className = 'show__thumb';
    im.alt = '';
    im.decoding = 'async';
    im.setAttribute('loading', 'lazy');
    im.draggable = false;
    if (d.small || d.full) { im.src = d.small || d.full; }
    b.appendChild(im);
    b.addEventListener('click', function () { go(i); });
    dotsEl.appendChild(b);
    return b;
  });

  /* ---- state ---- */
  var cur = 0;
  var discTimer = 0, metaTimer = 0, addTimer = 0;

  function setMeta() {
    var d = data[cur];
    metaEl.textContent = '';
    metaEl.appendChild(document.createTextNode('VAYRO V-01 ' + d.name.toUpperCase()));
    if (d.price) {
      var bar = document.createElement('span');
      bar.setAttribute('aria-hidden', 'true');
      bar.textContent = '|';
      metaEl.appendChild(bar);
      metaEl.appendChild(document.createTextNode(d.price));
    }
  }

  /* who is where. dir: +1 = the carousel turns towards the next colourway (new sneakers arrive from the right) */
  function setRoles(c, dir) {
    var i, s, old, role, nr, jumped = false;
    for (i = 0; i < N; i++) {                                        // 1) arrivals start on the side they come from
      s = slides[i];
      old = s.getAttribute('data-role') || '';
      if (visibleRole(relTo(i, c)) && old !== 'c' && old !== 'l' && old !== 'r') {
        var from = dir >= 0 ? 'fr' : 'fl';
        if (old !== from) { s.classList.add('is-jump'); s.setAttribute('data-role', from); jumped = true; }
      }
    }
    if (jumped) {
      reflow(root);
      for (i = 0; i < N; i++) { slides[i].classList.remove('is-jump'); }
    }
    for (i = 0; i < N; i++) {                                        // 2) final roles
      s = slides[i];
      old = s.getAttribute('data-role') || '';
      nr = relTo(i, c);
      role = visibleRole(nr);
      if (!role) {
        if (old === 'c' || old === 'l' || old === 'r') { role = dir >= 0 ? 'fl' : 'fr'; }      // leaves on the far side
        else { role = old || (nr < 0 ? 'fl' : 'fr'); }
      }
      if (role !== old) { s.setAttribute('data-role', role); }
      s.setAttribute('aria-hidden', nr === 0 ? 'false' : 'true');
    }
  }

  function markDots() {
    for (var i = 0; i < N; i++) { dots[i].setAttribute('aria-pressed', i === cur ? 'true' : 'false'); }
    if (dotsEl.scrollWidth > dotsEl.clientWidth + 2) {               // phones: keep the selected thumbnail in view
      var b = dots[cur];
      var x = b.offsetLeft - (dotsEl.clientWidth - b.offsetWidth) / 2;
      try { dotsEl.scrollTo({ left: x, behavior: 'smooth' }); } catch (e) { dotsEl.scrollLeft = x; }
    }
  }

  function go(k, dirHint) {
    k = mod(Math.round(k));
    if (k === cur) { return; }
    var d = relTo(k, cur);
    var dir = dirHint || (d >= 0 ? 1 : -1);
    var prev = cur;
    cur = k;

    setRoles(cur, dir);

    // discs: the new colour fades in over the old one, which is removed once it is covered
    var inc = discs[cur];
    inc.classList.add('is-jump'); inc.classList.remove('is-on', 'is-under'); reflow(inc); inc.classList.remove('is-jump');
    discs[prev].classList.remove('is-on'); discs[prev].classList.add('is-under');
    inc.classList.add('is-on');
    clearTimeout(discTimer);
    discTimer = setTimeout(function () { for (var i = 0; i < N; i++) { if (i !== cur) { discs[i].classList.remove('is-under'); } } }, 900);

    // name: the old one leaves upwards (next) or downwards (previous), the new one arrives from the other side
    nameEl.style.setProperty('--dir', dir);
    for (var i = 0; i < N; i++) { if (i !== prev && i !== cur) { names[i].classList.remove('is-on', 'is-out'); } }
    var nn = names[cur];
    nn.classList.add('is-jump'); nn.classList.remove('is-on', 'is-out'); reflow(nn); nn.classList.remove('is-jump');
    names[prev].classList.remove('is-on'); names[prev].classList.add('is-out');
    nn.classList.add('is-on');

    // the line under the name
    metaEl.classList.add('is-swap');
    clearTimeout(metaTimer);
    metaTimer = setTimeout(function () { setMeta(); metaEl.classList.remove('is-swap'); }, 190);

    markDots();
    if (addBtn) { addBtn.classList.remove('is-done'); }
    var ev;                                                          // tell the page (js/site.js: the product details)
    try { ev = new CustomEvent('vayro:show', { bubbles: true, detail: { cur: cur, name: data[cur].name } }); }
    catch (err) { ev = document.createEvent('CustomEvent'); ev.initCustomEvent('vayro:show', true, false, { cur: cur, name: data[cur].name }); }
    root.dispatchEvent(ev);
  }
  function step(dir) { go(cur + dir, dir); }

  /* ---- first state (no transitions) ---- */
  root.classList.add('is-init');
  setRoles(0, 1);
  discs[0].classList.add('is-on');
  names[0].classList.add('is-on');
  setMeta();
  markDots();
  reflow(root);
  (window.requestAnimationFrame || window.setTimeout)(function () { root.classList.remove('is-init'); });

  /* ---- controls ---- */
  if (prevBtn) { prevBtn.addEventListener('click', function () { step(-1); }); }
  if (nextBtn) { nextBtn.addEventListener('click', function () { step(1); }); }

  var swipedAt = 0;
  track.addEventListener('click', function (e) {                    // a neighbour comes to the centre
    if (Date.now() - swipedAt < 400) { return; }
    var s = e.target && e.target.closest ? e.target.closest('.show__slide') : null;
    if (!s) { return; }
    var role = s.getAttribute('data-role');
    if (role === 'l') { step(-1); } else if (role === 'r') { step(1); }
  });

  root.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) { return; }
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
  });

  // sideways swipe (touch) or drag (mouse) on the sneakers
  var drag = null;
  if (window.PointerEvent) {
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) { return; }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointerup', function (e) {
      if (!drag || e.pointerId !== drag.id) { return; }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) { swipedAt = Date.now(); step(dx < 0 ? 1 : -1); }
    });
    window.addEventListener('pointercancel', function () { drag = null; });
  }

  // "add to cart": the button confirms (ADDED); js/cart.js adds the pair and shows its "Added to bag" panel
  if (addBtn) {
    addBtn.addEventListener('click', function () {
      addBtn.classList.add('is-done');
      clearTimeout(addTimer);
      addTimer = setTimeout(function () { addBtn.classList.remove('is-done'); }, 1500);
    });
  }

  window.__show = {
    get: function () { return { cur: cur, name: data[cur].name, roles: slides.map(function (s) { return s.getAttribute('data-role'); }) }; },
    go: go
  };
})();
