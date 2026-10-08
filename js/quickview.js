/* ==========================================================================
   VAYRO — QUICK VIEW and WISHLIST (branch "quickview"). Loaded after js/cart.js (it uses window.__bag and
   window.__show when they are there; the "+ BAG" pill of js/cart.js is already on every card).

   1. CARDS     every product card gets two more controls in its white tile, beside the "+ BAG" pill of the bag:
                a heart in the top-left corner (save the colourway) and a "VIEW" pill left of "+ BAG". Desktop: both
                appear on hover / focus like "+ BAG" (a saved heart stays, filled); touch screens: always there.
   2. QUICK VIEW  a dialog in the bag drawer's language. Desktop: a centred panel; left, the sneaker on a disc in its
                colour (the hero's panel material), breaking out of it: the pointer over the sneaker shows a 2x view of
                that spot in the same frame (transform scale + transform-origin = the pointer); touch: a tap toggles 2x
                at the tapped point; keyboard: the sneaker is a toggle button (2x at its centre). Right: the name,
                the price the card shows (a sale colourway: its sale price), the colourway's line (data-desc of the
                carousel's slide), EU sizes 40..46, BUY NOW (closes, then window.__bag.buyNow: the checkout for that
                pair only) and ADD TO BAG (window.__bag.add with the chosen size: js/cart.js shows its "Added to bag"
                panel and announces it), a wishlist heart, "See all colourways" (closes, selects the colourway in the
                carousel, goes to #next). Arrows and Left / Right move through the 8 colourways in the grid's order.
                Phones: a full-screen sheet; sneaker on top, details below, BUY NOW / ADD TO BAG sticky at the bottom.
                Mechanics copied from the bag: scrim, html.is-qv scroll lock, the rest of the page inert, focus trap,
                Esc, a click on the scrim, focus back to the VIEW pill.
   3. WISHLIST  localStorage "vayro.wish.v1" = { v: 1, items: [keys, newest first] } (in memory when storage is
                blocked). No counter in the nav (it reproduces the reference). The list is shown in the bag sheet of
                js/cart.js, under "Saved for later" (Move to bag / Remove there); every change dispatches the
                "vayro:wish" event on the document so the sheet can follow.
   Styles: the "QUICK VIEW" blocks at the end of css/styles.css and css/mobile.css.
   Debug API: window.__qv = { open(key | i), close(), isOpen(), get(), zoom(x, y) },
              window.__wish = { get(), has(k), set(k, on), toggle(k), clear() }.
   Classic script (no modules, no network): works from http:// and file://; does nothing without the product grid.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var WKEY = 'vayro.wish.v1';
  var SIZES = [40, 41, 42, 43, 44, 45, 46];
  var SIZE0 = 42;                                                   // the default size (EU), as in the bag
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* ---- helpers ---------------------------------------------------------------------------------------------- */
  function el(tag, cls, parent) {
    var e = doc.createElement(tag);
    if (cls) { e.className = cls; }
    if (parent) { parent.appendChild(e); }
    return e;
  }
  function btn(cls, parent) { var b = el('button', cls, parent); b.type = 'button'; return b; }
  function closest(node, sel) { return node && node.closest ? node.closest(sel) : null; }
  function focusQuiet(e) { if (!e) { return; } try { e.focus({ preventScroll: true }); } catch (err) { try { e.focus(); } catch (e2) { /* ignore */ } } }
  function reduced() { return !!(mqReduce && mqReduce.matches); }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function attr(e, a) { return e ? trim(e.getAttribute(a)) : ''; }
  function parsePrice(s) { var m = /(\d+(?:\.\d+)?)/.exec(String(s || '').replace(/,/g, '')); return m ? parseFloat(m[1]) : NaN; }
  function money(n) { return '$' + (Math.round(n * 100) / 100); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function reflow(e) { return e.offsetWidth; }
  function svg(box, d, cls) {
    return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="' + box + '" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>';
  }
  var HEART = svg('0 0 16 15', 'M8 13.4C5.1 11.3 1.5 8.7 1.5 5.2c0-1.9 1.4-3.3 3.2-3.3 1.4 0 2.6.8 3.3 2 .7-1.2 1.9-2 3.3-2 1.8 0 3.2 1.4 3.2 3.3 0 3.5-3.6 6.1-6.5 8.2z', 'qv-heart');
  var CLOSE = svg('0 0 12 12', 'M1 1L11 11M11 1L1 11');
  var PREV = svg('0 0 12 12', 'M7.5 2.5L4 6l3.5 3.5');
  var NEXT = svg('0 0 12 12', 'M4.5 2.5L8 6 4.5 9.5');
  var ARROW = svg('0 0 12 12', 'M3 9L9 3M4.2 3H9V7.8');

  /* ---- the catalogue, in the grid's order: name and price from the cards, colours and line from the carousel's
          slides, the sharp picture and its optical adjustment from the hero's sneakers (as js/showcase.js does) ---- */
  var arrivals = doc.getElementById('arrivals');
  var cards = [].slice.call(doc.querySelectorAll('.card[data-name]'));
  if (!cards.length || !doc.body) { return; }
  var slides = [].slice.call(doc.querySelectorAll('.show__slide[data-name]'));
  var heroes = [].slice.call(doc.querySelectorAll('.hero__shoe[data-name]'));
  function named(list, k) {
    for (var i = 0; i < list.length; i++) { if (attr(list[i], 'data-name').toLowerCase() === k) { return list[i]; } }
    return null;
  }
  var items = [], byKey = {};
  cards.forEach(function (card) {
    var name = attr(card, 'data-name'), k = name.toLowerCase();
    if (!k || byKey[k]) { return; }
    var slide = named(slides, k), hero = named(heroes, k);
    var adj = (attr(hero, 'data-adj') || '1,0,0').split(',');
    var it = {
      k: k,
      name: name,
      label: 'VAYRO V-01 ' + name.toUpperCase(),
      card: card,
      c: attr(slide, 'data-c') || attr(hero, 'data-c') || '#d7d7d7',
      t: attr(slide, 'data-t') || attr(hero, 'data-t') || '#eeeeee',
      desc: attr(slide, 'data-desc'),
      list: attr(slide, 'data-price'),
      slide: slide ? slides.indexOf(slide) : -1,
      heroImg: hero ? hero.querySelector('img') : null,
      cardImg: card.querySelector('.card__img'),
      adj: [parseFloat(adj[0]) || 1, parseFloat(adj[1]) || 0, parseFloat(adj[2]) || 0]
    };
    byKey[k] = it;
    items.push(it);
  });
  var N = items.length;
  if (!N) { return; }
  function small(it) { var i = it.cardImg; return i ? (i.getAttribute('data-small') || i.getAttribute('src') || '') : ''; }
  function big(it) { var i = it.heroImg; return (i && (i.currentSrc || i.src)) || (it.cardImg && (it.cardImg.currentSrc || it.cardImg.src)) || small(it); }
  function textOf(node) { var t = '', n; for (n = node.firstChild; n; n = n.nextSibling) { if (n.nodeType === 3) { t += n.nodeValue; } } return t; }
  // the price the card shows now: { now, was } (was = NaN when the card shows no sale)
  function priceOf(it) {
    var p = it.card.querySelector('.card__price');
    var w = p ? p.querySelector('.card__was') : null;
    var now = p ? parsePrice(textOf(p)) : NaN, was = w ? parsePrice(textOf(w)) : NaN;
    if (!isFinite(now)) { now = parsePrice(it.list); was = NaN; }
    return { now: now, was: was };
  }
  function sale(pr) { return isFinite(pr.was) && pr.was !== pr.now; }
  function priceInto(node, pr) {                                    // the grid's own sale markup (.ix-vh + .card__was)
    node.textContent = '';
    if (!isFinite(pr.now)) { return; }
    if (!sale(pr)) { node.appendChild(doc.createTextNode(money(pr.now))); return; }
    el('span', 'ix-vh', node).textContent = 'Sale price ';
    node.appendChild(doc.createTextNode(money(pr.now)));
    var s = el('s', 'card__was', node);
    el('span', 'ix-vh', s).textContent = 'was ';
    s.appendChild(doc.createTextNode(money(pr.was)));
  }
  function priceSay(pr) { return isFinite(pr.now) ? money(pr.now) + (sale(pr) ? ', sale price, was ' + money(pr.was) : '') : ''; }
  function bag() { return window.__bag && typeof window.__bag.add === 'function' ? window.__bag : null; }

  /* ==========================================================================
     3  THE WISHLIST (state)
     ========================================================================== */
  var wish = [];
  function wload() {
    wish = [];
    try {
      var raw = window.localStorage ? window.localStorage.getItem(WKEY) : null;
      var o = raw ? JSON.parse(raw) : null;
      var a = o && o.items && o.items.length ? o.items : [];
      for (var i = 0; i < a.length; i++) {
        var k = String(a[i]).toLowerCase();
        if (byKey.hasOwnProperty(k) && wish.indexOf(k) < 0) { wish.push(k); }
      }
    } catch (e) { wish = []; }                                      // storage blocked or garbage: an empty list
  }
  function wsave() { try { window.localStorage.setItem(WKEY, JSON.stringify({ v: 1, items: wish })); } catch (e) { /* blocked or full: in memory */ } }
  function has(k) { return wish.indexOf(k) >= 0; }
  function setWish(k, on) {
    k = String(k || '').toLowerCase();
    if (!byKey.hasOwnProperty(k) || has(k) === !!on) { return false; }
    if (on) { wish.unshift(k); } else { wish.splice(wish.indexOf(k), 1); }
    wsave();
    changed();
    return true;
  }
  var onChange = [];
  function changed() {
    for (var i = 0; i < onChange.length; i++) { onChange[i](); }
    var ev;                                                         // js/cart.js redraws its "Saved for later"
    try { ev = new CustomEvent('vayro:wish', { detail: { items: wish.slice() } }); }
    catch (e) { ev = doc.createEvent('CustomEvent'); ev.initCustomEvent('vayro:wish', false, false, { items: wish.slice() }); }
    doc.dispatchEvent(ev);
  }

  /* ==========================================================================
     1  THE CARDS: heart + VIEW
     ========================================================================== */
  var addProbe = null;
  items.forEach(function (it, i) {
    var card = it.card, add = card.querySelector('.card__add');
    if (add && !addProbe) { addProbe = add; }
    var heart = btn('card__wish');
    heart.setAttribute('aria-label', 'Wishlist, ' + it.label);
    heart.setAttribute('aria-pressed', 'false');
    heart.innerHTML = HEART;
    var view = btn('card__view');
    view.setAttribute('aria-label', 'Quick view, ' + it.label);
    view.setAttribute('aria-haspopup', 'dialog');
    view.innerHTML = '<span aria-hidden="true">VIEW</span>';
    card.insertBefore(heart, add);                                  // reading order: link, heart, VIEW, + BAG (add may be null: appended)
    card.insertBefore(view, add);
    heart.addEventListener('click', function () { setWish(it.k, !has(it.k)); });
    view.addEventListener('click', function () { openQv(i, view); });
    it.heart = heart;
  });
  onChange.push(function () {
    items.forEach(function (it) { it.heart.setAttribute('aria-pressed', has(it.k) ? 'true' : 'false'); });
  });

  // VIEW sits left of "+ BAG": its right offset is that pill's width (it depends on the font and the unit)
  function measure() {
    if (!arrivals) { return; }
    if (!addProbe) { arrivals.style.setProperty('--qv-addw', '0px'); arrivals.style.setProperty('--qv-gap', '0px'); return; }
    var w = addProbe.offsetWidth;
    if (w) { arrivals.style.setProperty('--qv-addw', w + 'px'); }
  }
  measure();
  if (addProbe && window.ResizeObserver) {
    try { new ResizeObserver(measure).observe(addProbe); } catch (e) { window.addEventListener('resize', measure); }
  } else { window.addEventListener('resize', measure); }
  if (doc.fonts && doc.fonts.ready) { doc.fonts.ready.then(measure, function () {}); }
  window.addEventListener('load', measure);

  /* ==========================================================================
     2  THE QUICK VIEW
     ========================================================================== */
  var scrim = el('div', 'qv__scrim');
  scrim.setAttribute('aria-hidden', 'true');
  var dlg = el('div', 'qv');
  dlg.id = 'qv';
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-labelledby', 'qv-title');
  dlg.tabIndex = -1;

  // head: label + close (desktop: top of the right column; phones: the sheet's top bar)
  var head = el('div', 'qv__head', dlg);
  el('p', 'sec__label qv__t', head).textContent = 'Quick view';
  var closeBtn = btn('qv__close', head);
  closeBtn.setAttribute('aria-label', 'Close quick view');
  closeBtn.innerHTML = CLOSE;

  // media: the frame (disc + sneaker, zoomed as one layer) and the arrows
  var media = el('div', 'qv__media', dlg);
  var frame = el('div', 'qv__frame', media);
  var zoomLayer = el('div', 'qv__zoom', frame);
  var discs = [el('span', 'qv__disc', zoomLayer), el('span', 'qv__disc', zoomLayer)];
  var shoes = [0, 1].map(function () {
    var s = el('span', 'qv__shoe', zoomLayer);
    var a = el('span', 'qv__adj', s);
    var im = el('img', 'qv__img', a);
    im.alt = '';
    im.width = 1546; im.height = 840;
    im.decoding = 'async';
    im.draggable = false;
    return { el: s, adj: a, img: im };
  });
  var lens = btn('qv__lens', frame);                                // the sneaker's resting box: hover / tap / Enter = zoom
  lens.setAttribute('aria-pressed', 'false');
  var hint = el('p', 'qv__hint', frame);
  hint.setAttribute('aria-hidden', 'true');
  hint.innerHTML = '<span class="qv__hint-h">Hover to zoom</span><span class="qv__hint-t">Tap to zoom</span>';
  var nav = el('div', 'qv__nav', media);
  var prevBtn = btn('qv__arrow qv__arrow--prev', nav);
  prevBtn.setAttribute('aria-label', 'Previous colourway');
  prevBtn.innerHTML = PREV;
  var count = el('p', 'qv__count', nav);
  count.setAttribute('aria-hidden', 'true');
  var countN = el('span', 'qv__count-n', count);
  el('span', 'qv__count-of', count).textContent = ' / ' + pad(N);
  var nextBtn = btn('qv__arrow qv__arrow--next', nav);
  nextBtn.setAttribute('aria-label', 'Next colourway');
  nextBtn.innerHTML = NEXT;

  // info: name, price, line, sizes
  var info = el('div', 'qv__info', dlg);
  var title = el('h2', 'qv__title', info);
  title.id = 'qv-title';
  el('span', 'qv__brand', title).textContent = 'VAYRO V-01';
  title.appendChild(doc.createTextNode(' '));
  var nameEl = el('span', 'qv__name', title);
  var priceEl = el('p', 'qv__price', info);
  var descEl = el('p', 'qv__desc', info);
  var sizesEl = el('div', 'qv__sizes', info);
  sizesEl.setAttribute('role', 'group');
  sizesEl.setAttribute('aria-labelledby', 'qv-size-label');
  var sizeLabel = el('span', 'qv__size-label', sizesEl);
  sizeLabel.id = 'qv-size-label';
  sizeLabel.textContent = 'EU size';
  var sizeRow = el('div', 'qv__size-row', sizesEl);
  var sizeBtns = SIZES.map(function (s) {
    var b = btn('qv__size', sizeRow);
    b.textContent = String(s);
    b.setAttribute('aria-pressed', 'false');
    return b;
  });

  // actions: BUY NOW + ADD TO BAG + the heart (phones: the sticky bar, BUY NOW on its own row first)
  var act = el('div', 'qv__act', dlg);
  var nowBtn = btn('btn btn--solid qv__now', act);
  nowBtn.textContent = 'BUY NOW';
  var addBtn = btn('btn qv__add', act);
  addBtn.innerHTML = '<span class="qv__add-a">ADD TO BAG</span><span class="qv__add-b" aria-hidden="true">ADDED</span>';
  var wishBtn = btn('qv__wish', act);
  wishBtn.setAttribute('aria-label', 'Wishlist');
  wishBtn.setAttribute('aria-pressed', 'false');
  wishBtn.innerHTML = HEART;
  if (!bag()) { act.classList.add('is-nobag'); }                    // no bag on the page: only the heart (CSS hides both buttons)

  var more = el('p', 'qv__more', dlg);
  var moreLink = el('a', 'qv__link', more);
  moreLink.href = '#next';
  moreLink.innerHTML = 'See all colourways' + ARROW;
  if (!doc.getElementById('next')) { more.classList.add('is-off'); }

  var status = el('p', 'ix-vh qv__status', dlg);                    // the page behind is inert: announcements live here
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  doc.body.appendChild(scrim);
  doc.body.appendChild(dlg);

  var open = false, opener = null, cur = 0, size = SIZE0, front = 0, discTimer = 0, doneTimer = 0, sayTimer = 0;
  function say(text) {                                              // re-set the text so the same words are announced again
    status.textContent = '';
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () { status.textContent = text; }, 60);
  }

  /* ---- the sizes ---- */
  function setSize(s, focus) {
    var k = SIZES.indexOf(+s);
    if (k < 0) { return; }
    size = SIZES[k];
    for (var j = 0; j < sizeBtns.length; j++) { sizeBtns[j].setAttribute('aria-pressed', j === k ? 'true' : 'false'); }
    if (focus) { focusQuiet(sizeBtns[k]); }
    if (sizeRow.scrollWidth > sizeRow.clientWidth + 2) {            // phones: the row scrolls; keep the choice in view
      var b = sizeBtns[k].getBoundingClientRect(), r = sizeRow.getBoundingClientRect();
      var x = sizeRow.scrollLeft + (b.left - r.left) - (r.width - b.width) / 2;
      try { sizeRow.scrollTo({ left: x, behavior: reduced() ? 'auto' : 'smooth' }); } catch (err) { sizeRow.scrollLeft = x; }
    }
  }
  sizeRow.addEventListener('click', function (e) {
    var b = closest(e.target, '.qv__size');
    if (b) { setSize(+b.textContent, false); }
  });
  sizeRow.addEventListener('keydown', function (e) {                // arrows move the choice (and do not change the colourway)
    if (e.altKey || e.ctrlKey || e.metaKey) { return; }
    var b = closest(e.target, '.qv__size');
    if (!b) { return; }
    var k = sizeBtns.indexOf(b), key = e.key, to;
    if (key === 'ArrowLeft' || key === 'Left') { to = k - 1; }
    else if (key === 'ArrowRight' || key === 'Right') { to = k + 1; }
    else if (key === 'Home') { to = 0; }
    else if (key === 'End') { to = SIZES.length - 1; }
    else { return; }
    e.preventDefault();
    e.stopPropagation();
    setSize(SIZES[Math.max(0, Math.min(SIZES.length - 1, to))], true);
  });
  setSize(SIZE0, false);

  /* ---- zoom: one layer (disc + sneaker) scaled x2 around a point of the frame ---- */
  var zoomed = false, pinned = false, lastType = '';
  // the hover zoom waits for a real move of the mouse after the dialog opens: a pointer that happens to rest where the
  // sneaker appears (the browser sends it a move when the layout changes) must not open on a zoomed picture
  var armed = false, armAt = null;
  function arm(e) {
    if (armed || e.pointerType !== 'mouse') { return; }
    if (!armAt) { armAt = { x: e.clientX, y: e.clientY }; return; }
    if (Math.abs(e.clientX - armAt.x) + Math.abs(e.clientY - armAt.y) > 3) { armed = true; }
  }
  function local(e) { var r = frame.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function origin(p) { zoomLayer.style.transformOrigin = p.x.toFixed(1) + 'px ' + p.y.toFixed(1) + 'px'; }
  function lensCentre() {
    var f = frame.getBoundingClientRect(), l = lens.getBoundingClientRect();
    return { x: l.left - f.left + l.width / 2, y: l.top - f.top + l.height / 2 };
  }
  function zoomTo(p, pin) {
    origin(p);
    zoomed = true;
    pinned = !!pin;
    frame.classList.add('is-zoom');
    frame.classList.toggle('is-pinned', pinned);
    lens.setAttribute('aria-pressed', 'true');
  }
  function unzoom(now) {
    if (now) { frame.classList.add('is-jump'); }
    zoomed = false;
    pinned = false;
    frame.classList.remove('is-zoom');
    frame.classList.remove('is-pinned');
    lens.setAttribute('aria-pressed', 'false');
    if (now) { reflow(frame); frame.classList.remove('is-jump'); }
  }
  if (window.PointerEvent) {
    dlg.addEventListener('pointermove', arm);
    lens.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && armed && !pinned) { zoomTo(local(e), false); } });
    lens.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || !armed || pinned) { return; }
      if (zoomed) { origin(local(e)); } else { zoomTo(local(e), false); }
    });
    lens.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !pinned) { unzoom(false); } });
    lens.addEventListener('pointerdown', function (e) { lastType = e.pointerType || ''; });
  } else {
    lens.addEventListener('mouseenter', function (e) { lastType = 'mouse'; if (!pinned) { zoomTo(local(e), false); } });
    lens.addEventListener('mousemove', function (e) { lastType = 'mouse'; if (!pinned) { if (zoomed) { origin(local(e)); } else { zoomTo(local(e), false); } } });
    lens.addEventListener('mouseleave', function () { if (!pinned) { unzoom(false); } });
  }
  lens.addEventListener('click', function (e) {
    if (e.detail === 0) {                                           // keyboard (Enter / Space): x2 at the sneaker's centre, again = back
      if (zoomed) { unzoom(false); } else { zoomTo(lensCentre(), true); }
      return;
    }
    if (lastType === 'mouse') { if (pinned) { unzoom(false); } return; }   // a mouse zooms by hovering
    if (zoomed) { unzoom(false); } else { zoomTo(local(e), true); }       // touch / pen: a tap toggles x2 at the tapped point
  });

  /* ---- one colourway on screen ---- */
  function paint(layer, it) {
    var src = big(it);
    if (layer.img.getAttribute('src') !== src) { layer.img.src = src; }
    layer.img.alt = it.label;
    layer.adj.style.setProperty('--as', String(it.adj[0]));
    layer.adj.style.setProperty('--ax', String(it.adj[1]));
    layer.adj.style.setProperty('--ay', String(it.adj[2]));
  }
  function jump(e, add, remove) {                                   // change classes without a transition
    e.classList.add('is-jump');
    for (var i = 0; i < remove.length; i++) { e.classList.remove(remove[i]); }
    for (i = 0; i < add.length; i++) { e.classList.add(add[i]); }
    reflow(e);
    e.classList.remove('is-jump');
  }
  function syncQv() {
    var on = has(items[cur].k);
    wishBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  onChange.push(function () { syncQv(); });
  function addDone(on) {
    clearTimeout(doneTimer);
    addBtn.classList.toggle('is-done', !!on);
    if (on) { doneTimer = setTimeout(function () { addBtn.classList.remove('is-done'); }, 1600); }
  }

  function show(i, dir, instant) {
    i = ((i % N) + N) % N;
    var it = items[i];
    cur = i;
    unzoom(true);
    addDone(false);
    var pr = priceOf(it);
    nameEl.textContent = it.name.toUpperCase();
    priceInto(priceEl, pr);
    descEl.textContent = it.desc;
    countN.textContent = pad(i + 1);
    dlg.style.setProperty('--c', it.c);
    dlg.style.setProperty('--t', it.t);
    syncQv();

    var inS = shoes[1 - front], outS = shoes[front], inD = discs[1 - front], outD = discs[front];
    paint(inS, it);
    inD.style.setProperty('--c', it.c);
    inD.style.setProperty('--t', it.t);
    instant = instant || reduced() || !open;
    clearTimeout(discTimer);
    if (instant) {
      jump(inS.el, ['is-on'], ['is-out']);
      jump(outS.el, [], ['is-on', 'is-out']);
      jump(inD, ['is-on'], ['is-under']);
      jump(outD, [], ['is-on', 'is-under']);
    } else {
      inS.el.style.setProperty('--dir', String(dir));
      outS.el.style.setProperty('--dir', String(dir));
      jump(inS.el, [], ['is-on', 'is-out']);                         // enters from the side it is coming from ...
      outS.el.classList.remove('is-on');
      outS.el.classList.add('is-out');                               // ... the other one leaves to the opposite side
      inS.el.classList.add('is-on');
      jump(inD, [], ['is-on', 'is-under']);                          // the new colour fades in over the old one
      outD.classList.remove('is-on');
      outD.classList.add('is-under');
      inD.classList.add('is-on');
      discTimer = setTimeout(function () { outD.classList.remove('is-under'); }, 600);
      info.classList.remove('is-fresh');                             // the text block rises in again
      reflow(info);
      info.classList.add('is-fresh');
      say(it.label + ', ' + priceSay(pr) + '. ' + (i + 1) + ' of ' + N + '.');
    }
    front = 1 - front;
  }
  function step(d) { show(cur + d, d, false); }

  /* ---- open / close (the bag's pattern: scrim, scroll lock, inert page, focus trap, Esc, focus return) ---- */
  var inerted = [];
  function setInert(on) {
    if (on) {
      inerted = [].slice.call(doc.body.children).filter(function (c) {
        return c !== dlg && c !== scrim && c.tagName !== 'SCRIPT' && !c.hasAttribute('inert');
      });
      inerted.forEach(function (c) { c.setAttribute('inert', ''); });
    } else {
      inerted.forEach(function (c) { c.removeAttribute('inert'); });
      inerted = [];
    }
  }
  function indexOf(x) {
    if (typeof x === 'number') { return x >= 0 && x < N ? Math.floor(x) : -1; }
    var k = String(x || '').toLowerCase();
    for (var i = 0; i < N; i++) { if (items[i].k === k) { return i; } }
    return -1;
  }
  function openQv(x, from) {
    var i = indexOf(x);
    if (i < 0) { return false; }
    if (open) { if (i !== cur) { show(i, i > cur ? 1 : -1, false); } return true; }
    if (bag()) { act.classList.remove('is-nobag'); }
    opener = from && from.focus ? from : doc.activeElement;
    armed = !window.PointerEvent;
    armAt = null;
    show(i, 1, true);
    info.classList.remove('is-fresh');
    status.textContent = '';
    open = true;
    dlg.scrollTop = 0;
    scrim.classList.add('is-open');
    dlg.classList.add('is-open');
    root.classList.add('is-qv');
    setInert(true);
    focusQuiet(closeBtn);
    return true;
  }
  function closeQv(back) {                                          // back = give the focus back to what opened it
    if (!open) { return; }
    open = false;
    unzoom(true);
    scrim.classList.remove('is-open');
    dlg.classList.remove('is-open');
    root.classList.remove('is-qv');
    setInert(false);
    if (back && opener && doc.contains(opener)) { focusQuiet(opener); } else if (dlg.contains(doc.activeElement)) { doc.activeElement.blur(); }
    opener = null;
  }
  function focusables() {
    return [].slice.call(dlg.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"]')).filter(function (e) {
      return !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
    });
  }

  closeBtn.addEventListener('click', function () { closeQv(true); });
  scrim.addEventListener('click', function () { closeQv(true); });
  prevBtn.addEventListener('click', function () { step(-1); });
  nextBtn.addEventListener('click', function () { step(1); });
  wishBtn.addEventListener('click', function () {
    var it = items[cur], on = !has(it.k);
    setWish(it.k, on);
    say(on ? 'Saved: ' + it.label + '. It is in the bag, under Saved for later.' : 'Removed from saved: ' + it.label);
  });
  addBtn.addEventListener('click', function () {                   // js/cart.js prices the pair, shows and announces "Added to bag"
    var b = bag(), it = items[cur];
    if (!b || b.add(it.k, size) === false) { return; }
    addDone(true);
  });
  nowBtn.addEventListener('click', function () {                   // the checkout for this pair only; the bag is not touched
    var b = bag(), it = items[cur];
    if (!b || typeof b.buyNow !== 'function') { return; }
    closeQv(true);                                                  // the focus is back on the VIEW pill: the checkout returns it there
    b.buyNow(it.k, size);
  });
  moreLink.addEventListener('click', function (e) {               // the anchor itself scrolls to #next once we are closed
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
    var it = items[cur];
    if (it.slide >= 0 && window.__show && typeof window.__show.go === 'function') { window.__show.go(it.slide); }
    closeQv(false);
  });
  doc.addEventListener('keydown', function (e) {
    if (!open) { return; }
    var key = e.key;
    if (key === 'Escape' || key === 'Esc') { e.preventDefault(); closeQv(true); return; }
    if (key === 'Tab') {
      var f = focusables(), first = f[0], last = f[f.length - 1], at = doc.activeElement;
      if (at && at.closest && at.closest('#mini')) { return; }      // js/cart.js's "Added to bag" panel over us handles its own Tab
      if (!f.length) { e.preventDefault(); focusQuiet(dlg); return; }
      if (!dlg.contains(at) || at === dlg) { e.preventDefault(); focusQuiet(e.shiftKey ? last : first); }
      else if (e.shiftKey && at === first) { e.preventDefault(); focusQuiet(last); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); focusQuiet(first); }
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) { return; }
    if (!dlg.contains(e.target) && e.target !== doc.body) { return; }   // the arrows are ours only (not the "Added to bag" panel's)
    if (key === 'ArrowLeft' || key === 'Left') { e.preventDefault(); step(-1); }
    else if (key === 'ArrowRight' || key === 'Right') { e.preventDefault(); step(1); }
  });
  window.addEventListener('resize', function () { if (zoomed) { unzoom(true); } });

  /* ---- go ---- */
  wload();
  changed();
  window.addEventListener('storage', function (e) {                 // another tab changed the list
    if (e.key === WKEY || e.key === null) { wload(); changed(); }
  });

  window.__qv = {
    open: function (x) { return openQv(x, null); },
    close: function () { closeQv(true); },
    isOpen: function () { return open; },
    get: function () { return { open: open, cur: cur, key: items[cur].k, size: size, price: priceOf(items[cur]).now, zoomed: zoomed, pinned: pinned, keys: items.map(function (it) { return it.k; }) }; },
    zoom: function (x, y) { if (open) { if (x == null) { unzoom(false); } else { zoomTo({ x: +x, y: +y }, true); } } }
  };
  window.__wish = {
    get: function () { return wish.slice(); },
    has: function (k) { return has(String(k || '').toLowerCase()); },
    set: setWish,
    toggle: function (k) { k = String(k || '').toLowerCase(); return setWish(k, !has(k)); },
    clear: function () { wish = []; wsave(); changed(); }
  };
})();
