/* ==========================================================================
   VAYRO — the sticky top bar. The hero's nav scrolls away with the hero (it reproduces the layout reference), so
   below the first screen there was no navigation and no bag. Once the hero's nav has left the screen, a slim white
   bar (Nike-style: 56 px) slides down from the top: the logo (back to the top), the four sections in the middle,
   and on the right a search pill (the same search as the hero's field: it dims the cards that do not match) and the
   bag icon with its count inside (the cart's floating .bagfab of js/cart.js, moved into the bar: one button, one
   count, the mini-cart drops under it). Phones: logo · bag · menu (window.__site.menu).
   At the top of the page the bar is hidden (visibility: hidden: no tab stops, nothing for screen readers) and the
   hero's own nav is used. Below the hero it behaves like Nike's header: it slides up out of sight while the page
   scrolls down and comes back as soon as it scrolls up (see "tucked" below).
   Load order: after js/site.js and js/cart.js. Classic script, no dependencies; does nothing without the hero's nav.
   Debug API: window.__topbar = { isOn(), isTucked(), show([el]) }.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var hero = doc.getElementById('hero');
  var nav = hero && (hero.querySelector('.stage > .nav') || hero.querySelector('.nav'));
  if (!nav || !doc.body) { return; }

  function el(tag, cls, parent) {
    var e = doc.createElement(tag);
    if (cls) { e.className = cls; }
    if (parent) { parent.appendChild(e); }
    return e;
  }

  /* ---- the bar ---- */
  var bar = el('div', 'topbar');
  var inner = el('div', 'topbar__in', bar);

  var logo = nav.querySelector('.nav__logo');
  if (logo) {
    var l = logo.cloneNode(true);
    l.className = 'topbar__logo';
    l.removeAttribute('id');
    l.setAttribute('aria-label', 'VAYRO, back to the top');
    inner.appendChild(l);
  }

  var links = nav.querySelector('.nav__links');
  if (links) {
    var sec = el('nav', 'topbar__links', inner);
    sec.setAttribute('aria-label', 'Sections');
    [].forEach.call(links.querySelectorAll('a'), function (a) {    // same targets (site.js handles data-tab by delegation)
      var c = a.cloneNode(true);
      c.removeAttribute('id');
      c.removeAttribute('class');
      sec.appendChild(c);
    });
  }

  var end = el('div', 'topbar__end', inner);

  /* the search pill: types into the site's search (js/site.js), so the hero's field and the grid follow */
  var heroInput = nav.querySelector('.nav__search input');
  var grid = doc.getElementById('arrivals');
  var input = null;
  if (heroInput) {
    var form = el('form', 'topbar__search', end);
    form.setAttribute('role', 'search');
    form.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L20 20"/></svg>';
    input = el('input', null, form);
    input.type = 'search';
    input.name = 'q';
    input.placeholder = 'Search';
    input.setAttribute('aria-label', 'Search the colourways');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    var reduced = function () { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); };
    var reveal = function (always) {                                 // bring the grid into view (under the bar) unless it is there
      if (!grid) { return; }
      var r = grid.getBoundingClientRect(), vh = window.innerHeight || doc.documentElement.clientHeight;
      if (!always && r.top < vh * 0.5 && r.bottom > bar.offsetHeight + vh * 0.35) { return; }
      var y = Math.max(0, (window.pageYOffset || doc.documentElement.scrollTop) + r.top - bar.offsetHeight);
      try { window.scrollTo({ top: y, behavior: reduced() ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, y); }
    };
    input.addEventListener('input', function () {
      var site = window.__site;
      if (site && typeof site.search === 'function') { site.search(input.value); }
      if (input.value) { reveal(false); }
    });
    input.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && input.value) {
        e.preventDefault();
        input.value = '';
        if (window.__site && window.__site.search) { window.__site.search(''); }
      }
    });
    form.addEventListener('submit', function (e) {                // like the hero's search: the focus goes to the results
      e.preventDefault();
      if (grid) {
        if (!grid.hasAttribute('tabindex')) { grid.setAttribute('tabindex', '-1'); }
        try { grid.focus({ preventScroll: true }); } catch (err) { grid.focus(); }
      } else { input.blur(); }
      reveal(true);
    });
    heroInput.addEventListener('input', function () {               // typed up in the hero (or cleared by the grid's "Clear")
      if (doc.activeElement !== input && input.value !== heroInput.value) { input.value = heroInput.value; }
    });
  }

  var fab = doc.querySelector('.bagfab');                             // the cart's floating bag button: dock it in the bar
  if (fab) { fab.classList.add('is-docked'); end.appendChild(fab); }

  var menuBtn = el('button', 'topbar__menu', end);                    // phones only (css)
  menuBtn.type = 'button';
  menuBtn.setAttribute('aria-label', 'Menu');
  menuBtn.setAttribute('aria-controls', 'mnav');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.innerHTML = '<svg viewBox="0 0 22 14" aria-hidden="true" focusable="false"><path d="M1 1H21M1 7H21M1 13H21"/></svg>';
  menuBtn.addEventListener('click', function () {
    var s = window.__site;
    if (s && s.menu && typeof s.menu.open === 'function') { s.menu.open(menuBtn); }   // closing it gives the focus back here
  });

  // in the DOM right after the hero: Tab order hero, bar, the sections
  if (hero.parentNode) { hero.parentNode.insertBefore(bar, hero.nextSibling); } else { doc.body.insertBefore(bar, doc.body.firstChild); }

  /* ---- show / hide with the hero's nav (the same element the cart watches for its floating button) ----
     on     = the hero's nav has left the screen: the bar is in use (else hidden: visibility hidden, the hero's nav works)
     tucked = in use but slid up out of sight, like Nike's header: scrolling down tucks it, any scroll up brings it
              back. A tucked bar stays focusable: a keyboard focus that lands in it brings it back at once.
     It stays out while: a keyboard focus is in it (search field included), the "Added to bag" panel is open (it
     hangs under the bar's bag icon), the bag / quick view / phone menu holds the page (their scroll lock).
     Nothing hides under it: the page keeps a scroll-padding of its height (the browser scrolls a focused control or
     an anchor's target clear of it), and a keyboard focus that still lands under it moves the page down a little. */
  var root = doc.documentElement;
  var on = false, tucked = false, dir = 0;                            // dir: the last clear scroll direction, 1 down / -1 up
  var DOWN = 10, UP = 6;                                              // px of steady scrolling before the bar reacts
  var mini = doc.getElementById('mini');
  function ringed(e) { try { return e.matches(':focus-visible'); } catch (err) { return true; } }
  function locked() { return /(^|\s)is-(bag|qv|menu)(\s|$)/.test(root.className); }
  function keyFocus() {                                               // a keyboard focus (focus ring) inside the bar
    var a = doc.activeElement;
    return !!(a && bar.contains(a) && ringed(a));
  }
  function miniOpen() { return !!(mini && mini.classList.contains('is-open')); }
  function held() { return keyFocus() || miniOpen(); }
  function tuck(v) {
    v = !!v && on && !held();
    if (v === tucked) { return; }
    tucked = v;
    bar.classList.toggle('is-tucked', tucked);
    root.classList.toggle('topbar-tucked', tucked);
  }
  function pad() { root.style.scrollPaddingTop = (bar.offsetHeight + 8) + 'px'; }   // always: an instant jump from the hero turns the bar on after it
  function set(v) {
    if (v === on) { return; }
    on = v;
    // arriving while the page scrolls down (a run not yet 10 px long, or a frame not yet counted): it stays tucked
    if (on) { tucked = false; tuck(dir > 0 || acc > 0 || scrollY() > lastY); } else { tuck(false); }
    bar.classList.toggle('is-on', on);
    root.classList.toggle('has-topbar', on);
    pad();
  }
  var target = nav.querySelector('.nav__bag') || nav;
  if (window.IntersectionObserver) {
    try {
      new IntersectionObserver(function (es) { set(!es[es.length - 1].isIntersecting); }).observe(target);
    } catch (e) { bar.parentNode.removeChild(bar); return; }
  } else {
    var check = function () { var r = target.getBoundingClientRect(); set(r.bottom <= 0); };
    window.addEventListener('scroll', check, { passive: true });
    check();
  }

  /* ---- the scroll direction ---- */
  function scrollY() {                                                // clamped: the rubber band at either end is not a scroll
    var y = window.pageYOffset || root.scrollTop || 0;
    var max = Math.max(0, (root.scrollHeight || 0) - (window.innerHeight || root.clientHeight || 0));
    return Math.min(Math.max(0, y), max);
  }
  var lastY = scrollY(), acc = 0, ticking = false;
  pad();
  function onFrame() {
    ticking = false;
    var y = scrollY(), d = y - lastY;
    lastY = y;
    if (!d) { return; }
    if (locked()) { acc = 0; return; }                                // the bag / quick view / menu holds the page
    var vh = window.innerHeight || root.clientHeight || 800;
    if (Math.abs(d) > Math.max(400, vh)) { acc = 0; dir = 0; return; }   // a jump (an anchor, a restored position): no direction
    if ((d > 0) !== (acc > 0)) { acc = 0; }                           // the direction turned: count again
    acc += d;
    if (acc >= DOWN) { dir = 1; tuck(true); }
    else if (acc <= -UP) { dir = -1; tuck(false); }
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; (window.requestAnimationFrame || window.setTimeout)(onFrame); }
  }, { passive: true });
  window.addEventListener('resize', function () { lastY = scrollY(); acc = 0; pad(); });

  /* ---- nothing hides under the bar ---- */
  function fixedUp(e) {                                               // in a fixed layer (the mini panel, a sheet): the page does not move
    for (var n = e; n && n.nodeType === 1 && n !== doc.body; n = n.parentNode) {
      var p = window.getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') { return true; }
    }
    return false;
  }
  function clear(e) {                                                 // e (on screen) under the shown bar: the page moves down to free it
    if (!on || tucked || !e || e === doc.body || e === root || !e.getBoundingClientRect || bar.contains(e) || locked()) { return; }
    var r = e.getBoundingClientRect(), h = bar.offsetHeight + 8, vh = window.innerHeight || root.clientHeight || 800;
    if ((!r.width && !r.height) || r.bottom <= 0 || r.top >= h || r.height > vh / 2 || fixedUp(e)) { return; }
    try { window.scrollBy({ top: r.top - h, left: 0, behavior: 'instant' }); } catch (err) { window.scrollBy(0, r.top - h); }   // up: the bar stays
  }
  // a keyboard focus that lands in the tucked bar (Tab from the hero, Shift+Tab from the page) brings it back;
  // one that lands under the shown bar is moved clear of it
  bar.addEventListener('focusin', function () { if (keyFocus()) { tuck(false); } });
  var keyAt = 0, pointerAt = 0;                                       // a focus that follows a key press, not a click or a tap
  doc.addEventListener('keydown', function () { keyAt = Date.now(); }, true);
  doc.addEventListener('pointerdown', function () { pointerAt = Date.now(); }, true);
  doc.addEventListener('focusin', function (e) {
    if (e.target && keyAt > pointerAt && Date.now() - keyAt < 1000 && ringed(e.target)) { clear(e.target); }
  });
  // the "Added to bag" panel (js/cart.js) hangs under the bar's bag icon: it brings the bar back (show), and the
  // button that added (a card's "+ BAG" near the top of the screen) is not left under the bar
  if (window.MutationObserver) {                                      // the phone menu opened from the bar: its button says so
    new MutationObserver(function () { menuBtn.setAttribute('aria-expanded', /(^|\s)is-menu(\s|$)/.test(root.className) ? 'true' : 'false'); })
      .observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  window.__topbar = {
    isOn: function () { return on; },                                 // the bar is in use (the hero's nav is off screen)
    isTucked: function () { return tucked; },                         // in use but slid up out of sight
    show: function (from) { tuck(false); clear(from || doc.activeElement); }
  };
})();
