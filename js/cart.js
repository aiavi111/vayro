/* ==========================================================================
   VAYRO — THE CART (branch "cart2"): the bag, its nav button, the "Added to bag" mini-cart, the bag sheet with its
   order summary, BUY NOW and the three-step demo checkout. One file, one state, one money function (cents).

     1. STATE      localStorage "vayro.bag.v1" = { v: 1, items: [{ k, size, qty, price }], promo,
                   saved: { k: { size, qty } } }, in memory when storage is blocked or throws (v8 bags and the older
                   saved form { k: size } load fine). A line = a colourway + an EU size (40..46), 1..10 pairs.
                   Prices always come from the page: the carousel slide's data-price, or the card's data-sale for a
                   colourway on sale (a sale colourway costs its sale price everywhere). "price" in storage is a note.
     2. NAV        desktop: an outlined "BAG" pill right of the search pill (same height and outline), the count in a
                   black disc that pulses on add; phones: a 40 m icon button (44 px target) with a count badge.
                   When the hero's nav has scrolled away, the same button floats at the top right (.bagfab), so the bag
                   is always one click away.
     3. MINI-CART  every add (grid "+ BAG", carousel ADD TO CART, quick view ADD TO BAG, "Move to bag", "+ ADD") shows
                   a panel under the BAG pill (phones: a bottom sheet): the pair, the bag's count and subtotal, the
                   free-delivery line, VIEW BAG (n) and CHECKOUT. Over the quick view it sits on the picture column;
                   inside the open bag it is compact (the pair + CHECKOUT) and sits at the foot of the lines column.
                   Non-modal: the focus stays where it is (Tab from the control that added moves into the panel and
                   through it), its live region announces the add; it closes on Esc, a click outside, its close
                   button, a swipe down (phones) or after 6 s (paused while hovered or focused), and it steps aside
                   when the keyboard focus lands under it.
     4. THE SHEET  #bag, a modal dialog. Desktop: a right-hand sheet 1000 bd wide, two columns: the lines (picture,
                   name, colourway line, EU size, quantity 1..10, unit and line price, Save for later, Remove + a 5 s
                   Undo bar), "Saved for later" (the wishlist of js/quickview.js), "You may also like" | the order
                   summary (subtotal, discount, standard shipping, free-delivery bar, promo code, total, CHECKOUT).
                   Phones: full screen, one column, the total and CHECKOUT in a bar at the bottom. Empty: the four
                   sale colourways. Scrim, scroll lock, the rest of the page inert, focus trap, Esc, focus return.
     5. CHECKOUT   in the same sheet: Delivery / Shipping / Review -> a VY-XXXXXX demo order (nothing is charged,
                   nothing is sent). Bag mode: the bag's lines and its promo code; "Back to bag" keeps everything;
                   PLACE ORDER empties the bag. Buy-now mode (BUY NOW in the carousel and in the quick view): that
                   one pair only (its size can be changed in Delivery), its own promo field in Review, the bag is
                   never touched. Every checkout starts with Standard shipping (the bag's estimate). Desktop: the
                   order summary (the one place for the money) stays in the right-hand column.
     Demo promo codes: MOVEDIFFERENT = 10% off; V01FRIENDS = $20 off orders over $100. Standard delivery is free
     from $150 after the discount, else $8; Express $18.

   Load order: after js/site.js (the nav's menu button exists: the bag button goes before it) and before
   js/quickview.js (which reads window.__bag when used, adds its own BUY NOW and owns the wishlist, window.__wish;
   it tells us about changes with the "vayro:wish" event).
   Styles: the "THE CART" blocks of css/style.css and css/mobile.css.
   Debug API: window.__bag = { get(), add(key, size[, qty]) (true when pairs went in; false for an unknown colourway or
              a size that already has 10 pairs), open(), close(), clear() (the code too), isOpen(), promo([code]),
              buyNow(key, size), mini: { isOpen(), close() } }; window.__checkout = { step(), mode(), totals(), order() }.
   Classic script (no modules, no network): works from http:// and file://; does nothing without the products.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  if (!doc.body) { return; }

  /* ---- rules (edit freely) ---------------------------------------------------------------------------------- */
  var KEY = 'vayro.bag.v1';
  var SIZES = [40, 41, 42, 43, 44, 45, 46];
  var SIZE0 = 42;                                                     // EU, the default of "+ BAG" and the tiles
  var QMAX = 10;                                                      // pairs per line
  var FREE_FROM = 15000;                                              // cents: standard delivery is free from $150 ...
  var STANDARD = 800;                                                 // ... after the discount, else $8
  var EXPRESS = 1800;
  var CODES = {                                                       // demo promo codes
    MOVEDIFFERENT: { pct: 10, note: '10% off' },
    V01FRIENDS: { off: 2000, over: 10000, note: '$20 off orders over $100' }
  };
  var MINI_MS = 6000;                                                 // the mini-cart closes after this (paused on hover / focus)
  var UNDO_MS = 5000;                                                 // the Undo bar after Remove / Save for later
  var PHONE = '(max-width: 900px), (max-aspect-ratio: 11/10), (max-height: 500px) and (orientation: landscape) and (max-width: 1000px)';   // = css/mobile.css
  var LAND = '(max-height: 500px) and (orientation: landscape) and (max-width: 1000px)';                // landscape phones (css/style.css)
  var DEMO = 'Demo store: nothing is charged or sent.';             // one sentence for every money screen ...
  var DEMO_DONE = 'Demo store: nothing was charged or sent.';       // ... and the confirmation
  var METHODS = {
    standard: { name: 'Standard', days: '3–5 days', note: '3–5 days. Free from $150.' },
    express: { name: 'Express', days: '1–2 days', note: '1–2 days, tracked.' }
  };
  var COUNTRIES = [
    ['', 'Choose a country'], ['US', 'United States'], ['CA', 'Canada'], ['GB', 'United Kingdom'], ['IE', 'Ireland'],
    ['DE', 'Germany'], ['FR', 'France'], ['NL', 'Netherlands'], ['ES', 'Spain'], ['PT', 'Portugal'], ['IT', 'Italy'],
    ['SE', 'Sweden']
  ];
  var CITY_FIRST = { US: 1, CA: 1, GB: 1, IE: 1 };                     // address line "City Postcode" (else "Postcode City")
  var RE_MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;                        // the newsletter's rule
  var RE_POST = /^[A-Za-z0-9][A-Za-z0-9 -]{1,8}[A-Za-z0-9]$/;           // 3..10 letters / digits, inner spaces or hyphens
  var FIELDS = [
    { id: 'email', label: 'E-mail', type: 'email', ac: 'email', im: 'email', max: 254, cap: 'off', spell: false,
      check: function (v) { return !v ? 'Enter your e-mail address.' : (v.length > 254 || !RE_MAIL.test(v) ? 'That does not look like an e-mail address.' : ''); } },
    { id: 'fullname', label: 'Full name', ac: 'name', max: 80, cap: 'words',
      check: function (v) { return !v ? 'Enter your full name.' : (v.length < 2 ? 'That name is too short.' : ''); } },
    { id: 'address1', label: 'Address', ac: 'address-line1', max: 120,
      check: function (v) { return !v ? 'Enter your street and house number.' : (v.length < 3 ? 'That address is too short.' : ''); } },
    { id: 'city', label: 'City', ac: 'address-level2', max: 60, cap: 'words', half: 'a',
      check: function (v) { return !v ? 'Enter your town or city.' : ''; } },
    { id: 'postcode', label: 'Postcode', ac: 'postal-code', max: 10, cap: 'characters', spell: false, half: 'b',
      check: function (v) { return !v ? 'Enter your postcode.' : (!RE_POST.test(v) ? 'That does not look like a postcode.' : ''); } },
    { id: 'country', label: 'Country', ac: 'country', options: COUNTRIES,
      check: function (v) { return !v ? 'Choose a country.' : ''; } }
  ];
  var STEPS = ['delivery', 'shipping', 'review', 'done'];
  var HEADS = ['Delivery', 'Shipping', 'Review', 'Order placed.'];
  var GO = ['CONTINUE TO SHIPPING', 'CONTINUE TO REVIEW', 'PLACE ORDER (DEMO)', 'BACK TO THE SHOP'];

  /* ---- helpers ---------------------------------------------------------------------------------------------- */
  var mqPhone = window.matchMedia ? window.matchMedia(PHONE) : null;
  var mqLand = window.matchMedia ? window.matchMedia(LAND) : null;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function el(tag, cls, parent, text) {
    var e = doc.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    if (parent) { parent.appendChild(e); }
    return e;
  }
  function button(cls, parent, text) { var b = el('button', cls, parent, text); b.type = 'button'; return b; }
  function closest(node, sel) { return node && node.closest ? node.closest(sel) : null; }
  function focusQuiet(e) { if (!e || !e.focus) { return; } try { e.focus({ preventScroll: true }); } catch (err) { try { e.focus(); } catch (e2) { /* ignore */ } } }
  function reduced() { return !!(mqReduce && mqReduce.matches); }
  function phone() { return !!(mqPhone && mqPhone.matches); }
  function land() { return !!(mqLand && mqLand.matches); }
  function hits(a, b) { return a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5; }
  function ringed(e) { try { return e.matches(':focus-visible'); } catch (err) { return true; } }   // a keyboard focus ring is showing
  function trim(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').replace(/^ | $/g, ''); }
  function cents(s) { var m = /(\d+(?:\.\d+)?)/.exec(String(s || '').replace(/,/g, '')); return m ? Math.round(parseFloat(m[1]) * 100) : NaN; }
  function money(c) {                                                 // 37100 -> "$371", 33390 -> "$333.90", -3710 -> "−$37.10"
    c = Math.round(c);
    var neg = c < 0, a = Math.abs(c), d = Math.floor(a / 100), r = a % 100;
    return (neg ? '−' : '') + '$' + String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (r ? '.' + (r < 10 ? '0' : '') + r : '');
  }
  function dollars(c) { return Math.round(c) / 100; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function svg(box, d, cls) { return '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="' + box + '" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>'; }
  var TICK = svg('0 0 12 12', 'M2.5 6.4l2.3 2.3 4.7-5.2');
  var CLOSE = svg('0 0 12 12', 'M1 1L11 11M11 1L1 11');
  var CHEV = svg('0 0 10 10', 'M2 3.5l3 3 3-3');
  var MINUS = svg('0 0 10 10', 'M1 5h8');
  var PLUS = svg('0 0 10 10', 'M1 5h8M5 1v8');
  var BAG_IC = '<svg class="nav__bag-ic" viewBox="0 0 16 17" aria-hidden="true" focusable="false"><path d="M2.6 5.6h10.8l.9 10H1.7z"/><path d="M5.4 5.6V4.2a2.6 2.6 0 0 1 5.2 0v1.4"/></svg>';
  function say(node, text) {                                          // cleared first: the same words are read again
    if (!node) { return; }
    node.textContent = '';
    clearTimeout(node._say);
    node._say = setTimeout(function () { node.textContent = text; }, 60);
  }
  function sizeSelect(parent, value, label, f) {                      // an outlined pill <select> "EU 42"
    var lab = el('label', 'pick', parent);
    el('span', 'ix-vh', lab, label + ' ');
    var s = el('select', 'pick__s', lab);
    SIZES.forEach(function (n) { var o = el('option', null, s, 'EU ' + n); o.value = String(n); if (n === value) { o.selected = true; } });
    lab.insertAdjacentHTML('beforeend', CHEV);
    if (f) { s.setAttribute('data-f', f); }
    return s;
  }

  /* ==========================================================================
     1  STATE
     ========================================================================== */
  /* ---- the catalogue: full price, colourway line and order from the carousel's slides; picture and sale price
          from the grid's cards (the build's single file keeps the 640 px picture in data-small) ---- */
  var cat = {}, keys = [];
  function entry(name) {
    var k = name.toLowerCase();
    if (!cat[k]) { cat[k] = { k: k, name: name, label: 'VAYRO V-01 ' + name.toUpperCase(), img: '', full: NaN, sale: NaN, desc: '' }; keys.push(k); }
    return cat[k];
  }
  [].forEach.call(doc.querySelectorAll('.show__slide[data-name]'), function (s) {
    var n = trim(s.getAttribute('data-name'));
    if (!n) { return; }
    var c = entry(n);
    c.full = cents(s.getAttribute('data-price'));
    c.desc = trim(s.getAttribute('data-desc'));
  });
  var cards = [].slice.call(doc.querySelectorAll('.card[data-name]'));
  cards.forEach(function (card) {
    var n = trim(card.getAttribute('data-name'));
    if (!n) { return; }
    var c = entry(n), im = card.querySelector('.card__img'), p = card.querySelector('.card__price');
    c.card = card;
    c.img = im ? (im.getAttribute('data-small') || im.getAttribute('src') || '') : '';
    c.sale = cents(card.getAttribute('data-sale'));
    if (!isFinite(c.full) && p) { c.full = cents(p.textContent); }
  });
  keys = keys.filter(function (k) { return isFinite(cat[k].full); });
  if (!keys.length) { return; }
  function priceOf(k) { var c = cat[k]; return isFinite(c.sale) && c.sale < c.full ? c.sale : c.full; }
  function onSale(k) { return priceOf(k) < cat[k].full; }
  var saleKeys = keys.filter(onSale);

  /* ---- the bag ---- */
  var items = [];                                                     // [{ k, size, qty }], in the order they were added
  var promo = '';                                                     // the bag's promo code ('' = none)
  var savedAt = {};                                                   // key -> [{ size, qty }, ...] saved with "Save for later" (one entry per EU size)
  function validSize(s) { return SIZES.indexOf(+s) >= 0; }
  function savedList_(k) { return savedAt[k] && savedAt[k].length ? savedAt[k] : null; }
  function savedCopy(k) { var l = savedList_(k); return l ? l.map(function (e) { return { size: e.size, qty: e.qty }; }) : null; }
  function savedPut(k, size, qty) {                                   // add pairs of one size to a colourway's saved entries (merge by size)
    var l = savedCopy(k) || [], j = -1;
    for (var n = 0; n < l.length; n++) { if (l[n].size === size) { j = n; break; } }
    if (j >= 0) { l[j].qty = Math.min(QMAX, l[j].qty + qty); } else { l.push({ size: size, qty: Math.min(QMAX, qty) }); }
    savedAt[k] = l;
  }
  function find(k, size) { for (var i = 0; i < items.length; i++) { if (items[i].k === k && items[i].size === size) { return i; } } return -1; }
  function count(list) { var n = 0; (list || items).forEach(function (it) { n += it.qty; }); return n; }
  function load() {
    items = []; promo = ''; savedAt = {};
    try {
      var raw = window.localStorage ? window.localStorage.getItem(KEY) : null;
      var o = raw ? JSON.parse(raw) : null;
      if (!o || typeof o !== 'object') { return; }
      [].forEach.call(o.items || [], function (it) {
        var k = it && String(it.k || '').toLowerCase();
        if (!k || !cat[k] || !validSize(it.size) || !(+it.qty > 0)) { return; }
        var size = +it.size, i = find(k, size), q = Math.max(1, Math.min(QMAX, Math.round(+it.qty)));
        if (i >= 0) { items[i].qty = Math.min(QMAX, items[i].qty + q); } else { items.push({ k: k, size: size, qty: q }); }
      });
      if (o.promo && CODES[String(o.promo).toUpperCase()]) { promo = String(o.promo).toUpperCase(); }
      var sv = o.saved && typeof o.saved === 'object' ? o.saved : {};
      for (var k2 in sv) {
        if (!sv.hasOwnProperty(k2) || !cat[k2]) { continue; }
        var raw2 = sv[k2], list2 = Array.isArray(raw2) ? raw2 : [raw2 && typeof raw2 === 'object' ? raw2 : { size: raw2, qty: 1 }];
        list2.forEach(function (o2) {                                  // [{ size, qty }] (or the older forms { size, qty } / size)
          if (o2 && validSize(o2.size)) { savedPut(k2, +o2.size, Math.max(1, Math.min(QMAX, Math.round(+o2.qty) || 1))); }
        });
      }
    } catch (e) { items = []; promo = ''; savedAt = {}; }            // storage blocked or garbage: an empty bag in memory
  }
  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ v: 1, items: items.map(function (it) { return { k: it.k, size: it.size, qty: it.qty, price: dollars(priceOf(it.k)) }; }), promo: promo, saved: savedAt }));
    } catch (e) { /* blocked or full: the bag lives in memory for this visit */ }
  }

  /* ---- money: one function for the bag, the mini-cart, the checkout and the confirmation ---- */
  function discountOf(code, sub) {
    var r = CODES[code];
    if (!r || sub <= 0) { return 0; }
    if (r.pct) { return Math.round(sub * r.pct / 100); }
    return r.over != null && sub <= r.over ? 0 : Math.min(sub, r.off);
  }
  function calc(list, code, method) {
    var lines = list.map(function (it) {
      var c = cat[it.k], p = priceOf(it.k);
      return { k: it.k, size: it.size, qty: it.qty, price: p, full: c.full, total: p * it.qty, label: c.label, img: c.img, desc: c.desc };
    });
    var sub = 0, n = 0;
    lines.forEach(function (l) { sub += l.total; n += l.qty; });
    code = CODES[code] ? code : '';
    var disc = discountOf(code, sub), merch = sub - disc;
    method = method === 'express' ? 'express' : 'standard';
    var ship = !n ? 0 : (method === 'express' ? EXPRESS : (merch >= FREE_FROM ? 0 : STANDARD));
    return { lines: lines, count: n, subtotal: sub, code: code, discount: disc, merch: merch, method: method, shipping: ship, total: merch + ship, toFree: Math.max(0, FREE_FROM - merch) };
  }
  function bagTotals() { return calc(items, promo, 'standard'); }

  /* ---- the wishlist of js/quickview.js (read when used: it loads after this file) ---- */
  function wish() { var w = window.__wish; return w && typeof w.get === 'function' && typeof w.set === 'function' ? w : null; }
  function wishKeys() { var w = wish(); return w ? w.get().filter(function (k) { return !!cat[k]; }) : []; }

  /* ---- shared pieces: a price (the grid's sale markup), a picture, the free-delivery bar, the promo box ---- */
  function priceInto(node, now, was, tail) {                          // "$111 ~~$139~~" + " each"
    node.textContent = '';
    var sale = isFinite(was) && was > now;
    if (sale) { el('span', 'ix-vh', node, 'Sale price '); }
    node.appendChild(doc.createTextNode(money(now)));
    if (sale) { var s = el('s', 'card__was', node); el('span', 'ix-vh', s, 'was '); s.appendChild(doc.createTextNode(money(was))); }
    if (tail) { el('span', 'price__tail', node, tail); }
  }
  function picInto(parent, k, cls) {
    var pic = el('span', cls || 'pic', parent);
    if (cat[k].img) {
      var im = el('img', null, pic);
      im.src = cat[k].img; im.alt = ''; im.width = 640; im.height = 348; im.decoding = 'async'; im.draggable = false;
    }
    return pic;
  }
  function shipBar(parent) {
    var w = el('div', 'ship', parent);
    var track = el('span', 'ship__track', w);
    track.setAttribute('aria-hidden', 'true');
    var fill = el('span', 'ship__fill', track);
    var txt = el('p', 'ship__t', w);
    return {
      el: w,
      render: function (t) {
        var p = t.count ? Math.min(1, t.merch / FREE_FROM) : 0;
        fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
        txt.textContent = !t.count ? 'Free standard delivery from $150.' : (t.toFree > 0 ? money(t.toFree) + ' to free delivery' : 'Free delivery unlocked');
        w.classList.toggle('is-free', !!t.count && !t.toFree);
      }
    };
  }
  var promoN = 0;
  // get() -> the current code; set(code) stores it ('' = none) and re-renders whatever shows the totals; total() -> the
  // total in cents after the change (it is announced). Label, then the field + APPLY, or (one code at a time) the code
  // as an outlined chip with its remove button. Errors show in red; "applied" is said, the chip and the discount row show it.
  function promoBox(parent, get, set, total) {
    var id = 'promo-' + (++promoN);
    var w = el('div', 'promo', parent);
    var lab = el('label', 'sec__label promo__label', w, 'Promo code');
    lab.htmlFor = id;
    var chip = el('p', 'promo__chip', w);
    var chipT = el('span', 'promo__code', chip);
    var chipX = button('promo__x', chip);
    chipX.innerHTML = CLOSE;
    var chipNote = el('p', 'promo__note', w);
    var row = el('div', 'promo__row', w);
    var input = el('input', 'promo__input', row);
    input.id = id;
    input.type = 'text';
    input.name = id;
    input.maxLength = 24;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'characters');
    input.spellcheck = false;
    var go = button('btn promo__go', row, 'APPLY');
    var msg = el('p', 'promo__msg', w);
    msg.id = id + '-msg';
    msg.setAttribute('role', 'status');
    msg.setAttribute('aria-live', 'polite');
    var hint = el('p', 'promo__hint', w, 'Demo codes: MOVEDIFFERENT (10% off), V01FRIENDS ($20 off orders over $100).');
    hint.id = id + '-hint';
    input.setAttribute('aria-describedby', msg.id + ' ' + hint.id);
    function tell(text, bad) {
      w.classList.toggle('is-bad', !!bad);
      msg.classList.toggle('ix-vh', !bad);                            // success: said, not shown (the chip shows it)
      if (bad) { input.setAttribute('aria-invalid', 'true'); } else { input.removeAttribute('aria-invalid'); }
      say(msg, text);
    }
    function apply() {
      var v = String(input.value || '').replace(/\s+/g, '').toUpperCase();
      if (!v) { tell('Enter a code first.', true); focusQuiet(input); return; }
      if (!CODES[v]) { tell('“' + v + '” is not a valid code.', true); focusQuiet(input); try { input.select(); } catch (e) { /* ignore */ } return; }
      input.value = '';
      set(v);
      tell(v + ' applied: ' + CODES[v].note + '. Total ' + money(total()) + '.', false);
      focusQuiet(chipX);                                               // the field is gone: the focus goes to the chip
      try { chip.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    }
    go.addEventListener('click', apply);
    input.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.keyCode === 13) && !e.isComposing) { e.preventDefault(); e.stopPropagation(); apply(); }
    });
    input.addEventListener('input', function () { if (w.classList.contains('is-bad')) { w.classList.remove('is-bad'); input.removeAttribute('aria-invalid'); msg.textContent = ''; } });
    chipX.addEventListener('click', function () {
      var was = get();
      set('');
      tell('Code ' + was + ' removed. Total ' + money(total()) + '.', false);
      focusQuiet(input);
    });
    return {
      render: function (t) {
        var code = get();
        w.classList.toggle('has-code', !!code);
        chipT.textContent = code;
        chipX.setAttribute('aria-label', 'Remove the code ' + code);
        chipNote.textContent = code && !t.discount && t.count ? 'Applies to orders over $100.' : '';
      },
      reset: function () { input.value = ''; w.classList.remove('is-bad'); input.removeAttribute('aria-invalid'); msg.textContent = ''; }
    };
  }

  /* ==========================================================================
     2  THE NAV BUTTON
     ========================================================================== */
  var nav = doc.querySelector('.stage > .nav') || doc.querySelector('.nav');
  var bagBtn = null, fab = null, navGone = false;
  function bagButton(cls) {                                          // the nav's BAG pill and its floating twin
    var b = button(cls);
    b.setAttribute('aria-controls', 'bag');
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-haspopup', 'dialog');
    b.innerHTML = BAG_IC + '<span class="nav__bag-t" aria-hidden="true">BAG</span>';
    var n = el('span', 'nav__bag-n', b);
    n.setAttribute('aria-hidden', 'true');
    n.addEventListener('animationend', function () { n.classList.remove('is-pulse'); });
    return b;
  }
  if (nav) {
    bagBtn = bagButton('nav__bag');
    nav.insertBefore(bagBtn, nav.querySelector('.nav__burger'));   // tab order: search, bag, menu button (phones)
    // once the hero's nav has scrolled away, the same button floats at the top right (where the nav's outermost
    // control was); in the DOM right after the hero, so the Tab order is hero, BAG, the sections
    if (window.IntersectionObserver) {
      fab = bagButton('bagfab');
      var hero = closest(nav, '.hero');
      if (hero && hero.parentNode) { hero.parentNode.insertBefore(fab, hero.nextSibling); } else { doc.body.insertBefore(fab, doc.body.firstChild); }
      try {
        new IntersectionObserver(function (es) {
          navGone = !es[es.length - 1].isIntersecting;
          if (navGone) { fabPlace(); }
          fab.classList.toggle('is-on', navGone);
        }).observe(bagBtn);
      } catch (err) { fab.parentNode.removeChild(fab); fab = null; }
      window.addEventListener('resize', function () { if (fab && navGone) { fabPlace(); } });
    }
  }
  function fabPlace() {                                              // right: the nav's outermost control; top: the nav pill's
    var ref = phone() ? (nav.querySelector('.nav__burger') || bagBtn) : bagBtn;
    var r = ref.getBoundingClientRect(), b = bagBtn.getBoundingClientRect(), n = nav.getBoundingClientRect();
    if (!r.width) { r = b; }
    fab.style.right = Math.max(13, Math.round((root.clientWidth || window.innerWidth) - r.right)) + 'px';
    fab.style.top = Math.max(8, Math.round(b.top - n.top)) + 'px';
  }
  function bagButtons() { return [bagBtn, fab].filter(Boolean); }
  function renderNav() {
    var n = count();
    bagButtons().forEach(function (b) {
      b.querySelector('.nav__bag-n').textContent = n > 99 ? '99+' : String(n);
      b.classList.toggle('has-n', n > 0);
      b.setAttribute('aria-label', n ? 'Bag, ' + plural(n, 'item') : 'Bag, empty');
    });
  }
  function pulse() {
    if (reduced()) { return; }
    bagButtons().forEach(function (b) {
      var c = b.querySelector('.nav__bag-n');
      c.classList.remove('is-pulse');
      void c.offsetWidth;                                            // restart the animation
      c.classList.add('is-pulse');
    });
  }

  /* ==========================================================================
     3  THE MINI-CART ("Added to bag")
     ========================================================================== */
  var ADDERS = '.card__add, .show__add, .qv__add, .saved__move, .tile__add';   // a press on these re-fills the panel, it does not close it
  var mini = (function () {
    var box = el('aside', 'mini');
    box.id = 'mini';
    box.setAttribute('aria-labelledby', 'mini-title');
    var top = el('div', 'mini__head', box);
    el('span', 'mini__tick', top).innerHTML = TICK;
    var title = el('p', 'mini__title', top, 'Added to bag');
    title.id = 'mini-title';
    var item = el('div', 'mini__item', box);
    var picSlot = el('div', 'mini__picslot', item);
    var info = el('div', 'mini__info', item);
    var nameEl = el('p', 'mini__name', info);
    var metaEl = el('p', 'mini__meta', info);
    var priceEl = el('p', 'mini__price', info);
    var sum = el('div', 'mini__sum', box);
    var row = el('p', 'mini__row', sum);
    var nEl = el('span', 'mini__n', row);
    var subEl = el('span', 'mini__sub', row);
    var row2 = el('p', 'mini__row mini__row--code', sum);           // with a promo code: what the free-delivery line counts
    var codeEl = el('span', null, row2);
    var afterEl = el('span', 'mini__sub', row2);
    var bar = shipBar(sum);
    var act = el('div', 'mini__act', box);
    var viewBtn = button('btn mini__view', act, 'VIEW BAG');
    var goBtn = button('btn btn--solid mini__go', act, 'CHECKOUT');
    el('p', 'mini__note', box, DEMO);
    var x = button('mini__close', box);                               // drawn top right; last in the Tab order (VIEW BAG first)
    x.setAttribute('aria-label', 'Close');
    x.innerHTML = CLOSE;
    var live = el('p', 'ix-vh', box);
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    doc.body.appendChild(box);

    var open = false, timer = 0, hovered = false, focused = false, trigger = null, last = null, flip = false, swiped = false, fresh = false;
    function qvOpen() { return !!(window.__qv && typeof window.__qv.isOpen === 'function' && window.__qv.isOpen()); }
    function setPos(p) {                                             // inline top / right / bottom / left ('' = the style sheet's)
      ['top', 'right', 'bottom', 'left'].forEach(function (k) { var v = p[k]; box.style[k] = v == null ? '' : (typeof v === 'number' ? v + 'px' : v); });
    }
    function place() {
      var vw = root.clientWidth || window.innerWidth, inSheet = sheetOpen();
      box.classList.toggle('is-compact', inSheet);                   // in the open bag: the pair + CHECKOUT (the summary is right there)
      if (inSheet && (!phone() || land())) {                         // the foot of the lines column (flipped: its top), clear of the summary
        var sd = sheet.querySelector('.bag__side'), sl = sd && sd.getClientRects().length ? sd.getBoundingClientRect().left : vw;
        var r = Math.max(0, Math.round(vw - sl + (land() ? 0 : 24)));
        if (flip) { setPos({ top: Math.round(sheet.querySelector('.bag__head').getBoundingClientRect().bottom + 12), right: r, bottom: 'auto', left: 'auto' }); }
        else { setPos({ top: 'auto', right: r, bottom: land() ? 0 : 24, left: 'auto' }); }
        return;
      }
      if (phone()) { setPos({}); return; }                           // phones: the bottom sheet of css/mobile.css
      var media = qvOpen() ? doc.querySelector('.qv__media') : null;
      if (media && media.getClientRects().length) {                  // over the quick view: on its picture, clear of its head and buttons
        var m = media.getBoundingClientRect();                       // (flipped: the picture's other corner)
        if (flip) { setPos({ top: Math.round(m.top + 16), right: Math.round(vw - m.right + 16), bottom: 'auto', left: 'auto' }); }
        else { setPos({ top: Math.round(m.top + 16), left: Math.round(m.left + 16), right: 'auto', bottom: 'auto' }); }
        return;
      }
      // the page: under the BAG pill, right edges aligned; the same place once the hero has gone (the floating BAG pill
      // appears where the nav's was), so the panel does not move while the page scrolls. Flipped: the bottom right.
      var t = 16, rr = 24;
      var tb = fab && fab.classList.contains('is-docked') && window.__topbar && window.__topbar.isOn() ? fab.parentNode : null;
      if (tb && tb.getClientRects().length) {                         // the sticky top bar (js/topbar.js): under its bag icon
        var fr = fab.getBoundingClientRect(), tbar = closest(fab, '.topbar');
        t = Math.round(tbar.offsetTop + tbar.offsetHeight + 8);       // its layout box: the bar may still be sliding back in
        // a fresh panel (opened / re-filled by an add, not a resize or a dodge): a tucked bar comes back, clear of the button
        if (fresh && window.__topbar.show) { window.__topbar.show(trigger || doc.activeElement); }
        rr = Math.max(13, Math.round(vw - fr.right));
      } else if (bagBtn && nav) {
        var b = bagBtn.getBoundingClientRect(), n = nav.getBoundingClientRect();
        if (b.width) { t = Math.max(16, Math.round(b.bottom - n.top + 10)); rr = Math.max(13, Math.round(vw - b.right)); }
      }
      if (flip) { setPos({ top: 'auto', right: rr, bottom: 16, left: 'auto' }); } else { setPos({ top: t, right: rr, bottom: 'auto', left: 'auto' }); }
    }
    function covers(e) { return !!(open && e && e !== doc.body && e.getBoundingClientRect && !box.contains(e) && hits(e.getBoundingClientRect(), box.getBoundingClientRect())); }
    function dodge(e) {                                              // the keyboard focus landed under the panel: move it aside, or close it
      if (!covers(e) || !ringed(e)) { return; }
      // in the open bag the panel only confirms (the new line glows, the summary is beside it, the add was spoken):
      // it closes instead of jumping over the bag's heading and first line
      if (!sheetOpen() && !phone()) { flip = !flip; place(); if (!covers(e)) { return; } }
      close(false);
    }
    function arm() {
      clearTimeout(timer);
      if (open && !hovered && !focused) { timer = setTimeout(function () { close(false); }, MINI_MS); }
    }
    function show(k, size, from, full) {
      var c = cat[k], i = find(k, size), qty = i >= 0 ? items[i].qty : 1, t = bagTotals();
      last = { k: k, size: size };
      title.textContent = full ? 'Bag limit reached' : 'Added to bag';
      box.classList.toggle('is-full', !!full);
      picSlot.textContent = '';
      picInto(picSlot, k, 'mini__pic');
      nameEl.textContent = c.label;
      metaEl.textContent = 'EU ' + size + (full ? ' · ' + QMAX + ' pairs is the most per size' : (qty > 1 ? ' · ' + qty + ' pairs in the bag' : ''));
      priceInto(priceEl, priceOf(k), c.full);
      sums(t);
      trigger = from && from !== doc.body && from.focus ? from : null;
      box.removeAttribute('inert');                                  // an open quick view made the page inert, us included
      flip = false;
      fresh = true;
      place();
      fresh = false;
      if (open) {                                                    // already open: a small nudge, the same place
        box.classList.remove('is-bump');
        void box.offsetWidth;
        if (!reduced()) { box.classList.add('is-bump'); }
      }
      open = true;
      box.classList.add('is-open');
      say(live, (full ? 'Bag limit reached: ' + c.label + ', EU ' + size + ' already has ' + QMAX + ' pairs, the most per size. '
                      : 'Added to bag: ' + c.label + ', EU ' + size + ', ' + money(priceOf(k)) + (qty > 1 ? ', ' + qty + ' pairs' : '') + '. ') +
        'Bag: ' + plural(t.count, 'item') + ', subtotal ' + money(t.subtotal) + (t.discount ? ', ' + money(t.merch) + ' with ' + t.code : '') + '. ' +
        (t.toFree > 0 ? money(t.toFree) + ' to free delivery.' : 'Free delivery unlocked.'));
      arm();
      setTimeout(function () { if (open) { dodge(doc.activeElement); } }, 0);   // the caller may move the focus after the add
    }
    function sums(t) {
      nEl.textContent = 'Bag: ' + plural(t.count, 'item');
      subEl.textContent = 'Subtotal ' + money(t.subtotal);
      row2.hidden = !t.discount;
      codeEl.textContent = t.discount ? 'With ' + t.code : '';
      afterEl.textContent = t.discount ? money(t.merch) : '';
      bar.render(t);
      viewBtn.textContent = 'VIEW BAG (' + t.count + ')';
    }
    function close(back) {
      if (!open) { return; }
      var had = box.contains(doc.activeElement);
      open = false;
      hovered = focused = false;
      clearTimeout(timer);
      box.classList.remove('is-open');
      box.classList.remove('is-bump');
      if (had) { if (back && trigger && doc.contains(trigger) && !closest(trigger, '[inert]')) { focusQuiet(trigger); } else { doc.activeElement.blur(); } }
    }
    function tabbables() {
      return [].slice.call(doc.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (e) {
        if (box.contains(e) || closest(e, '[inert]')) { return false; }
        if (!e.getClientRects().length) { return false; }
        var cs = window.getComputedStyle(e);
        return cs.visibility !== 'hidden' && e.tabIndex >= 0;
      });
    }
    function own() { return [].slice.call(box.querySelectorAll('button:not([disabled])')).filter(function (e) { return e.getClientRects().length > 0; }); }

    box.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hovered = true; arm(); } });
    box.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hovered = false; arm(); } });
    box.addEventListener('focusin', function () { focused = true; arm(); });
    box.addEventListener('focusout', function (e) { if (!box.contains(e.relatedTarget)) { focused = false; arm(); } });
    // phones: a swipe down closes the bottom sheet (touch-action: none in css/mobile.css: the page behind does not scroll)
    var y0 = null;
    box.addEventListener('pointerdown', function (e) { y0 = e.pointerType === 'mouse' ? null : e.clientY; });
    box.addEventListener('pointerup', function (e) {
      if (y0 != null && e.clientY - y0 > 40) { swiped = true; setTimeout(function () { swiped = false; }, 400); close(false); }
      y0 = null;
    });
    box.addEventListener('pointercancel', function () { y0 = null; });
    box.addEventListener('click', function (e) { if (swiped) { e.preventDefault(); e.stopPropagation(); } }, true);   // the swipe is not a press
    x.addEventListener('click', function () { close(true); });
    viewBtn.addEventListener('click', function () {
      var from = trigger, it = last;
      close(false);
      closeQv();
      if (sheetOpen()) { exitCheckout(null); revealLine(it); return; }
      openSheet(from || bagEntry());
      revealLine(it);
    });
    goBtn.addEventListener('click', function () {
      var from = trigger;
      close(false);
      closeQv();
      if (sheetOpen()) { if (co.cur < 0 || co.mode !== 'bag') { exitCheckout(null); enterCheckout('bag'); } return; }
      openSheet(from || bagEntry(), 'checkout');
    });
    // Esc and Tab first (capture), before the quick view's or the sheet's own keyboard handling: while the focus is in
    // the panel, every Tab is ours (a modal's focus trap underneath would pull the focus back into its window)
    doc.addEventListener('keydown', function (e) {
      if (!open) { return; }
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault(); e.stopPropagation();
        close(true);
        return;
      }
      if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) { return; }
      var at = doc.activeElement, mine = own();
      if (!mine.length) { return; }
      if (!box.contains(at)) {                                       // Tab from the control that added: into the panel
        if (!e.shiftKey && trigger && at === trigger) { e.preventDefault(); e.stopPropagation(); focusQuiet(mine[0]); }
        return;
      }
      var i = mine.indexOf(at);
      if (e.shiftKey && i <= 0) {                                    // back out: to the control that added
        if (!trigger || !doc.contains(trigger) || closest(trigger, '[inert]')) { return; }
        e.preventDefault(); e.stopPropagation();
        focusQuiet(trigger);
      } else if (!e.shiftKey && i === mine.length - 1) {             // past the panel: where Tab would have gone from the trigger
        e.preventDefault(); e.stopPropagation();
        var list = tabbables(), j = trigger ? list.indexOf(trigger) : -1;
        var next = j >= 0 ? list[j + 1] || list[0] : list[0];
        close(false);
        focusQuiet(next);
      } else {                                                       // inside: the next / previous button of the panel
        e.preventDefault(); e.stopPropagation();
        focusQuiet(mine[i < 0 ? 0 : i + (e.shiftKey ? -1 : 1)]);
      }
    }, true);
    // a click outside closes it; a keyboard focus under it moves it aside (or closes it)
    doc.addEventListener('pointerdown', function (e) {
      if (!open || box.contains(e.target) || closest(e.target, ADDERS)) { return; }
      close(false);
    }, true);
    doc.addEventListener('focusin', function (e) { if (open) { dodge(e.target); } });
    window.addEventListener('resize', function () { if (open) { place(); } });
    // another modal (the quick view, the phone menu) opens over the page: the panel goes
    if (window.MutationObserver) {
      var was = root.className;
      try {
        new MutationObserver(function () {
          var now = root.className;
          if (open && ((/\bis-qv\b/.test(now) && !/\bis-qv\b/.test(was)) || (/\bis-menu\b/.test(now) && !/\bis-menu\b/.test(was)))) { close(false); }
          was = now;
        }).observe(root, { attributes: true, attributeFilter: ['class'] });
      } catch (err) { /* ignore */ }
    }
    return {
      el: box,
      show: show,
      close: close,
      isOpen: function () { return open; },
      refresh: function () { if (open) { sums(bagTotals()); } },   // the bag changed while the panel is up (qty, remove, code)
      retarget: function (e) { if (open && e && e !== doc.body) { trigger = e; } }   // the control that added is gone: Tab / Esc use this one
    };
  })();
  function closeQv() { if (window.__qv && typeof window.__qv.isOpen === 'function' && window.__qv.isOpen()) { window.__qv.close(); } }

  /* ==========================================================================
     4  THE SHEET (#bag)
     ========================================================================== */
  var scrim = el('div', 'bag__scrim');
  scrim.setAttribute('aria-hidden', 'true');
  var sheet = el('div', 'bag');
  sheet.id = 'bag';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'bag-title');
  sheet.tabIndex = -1;

  // head: "BAG · 3 items" (checkout: "CHECKOUT DEMO" / "BUY NOW DEMO") + close
  var head = el('div', 'bag__head', sheet);
  var titleEl = el('h2', 'bag__title', head);
  titleEl.id = 'bag-title';
  var tBag = el('span', 'bag__tb', titleEl);
  el('span', 'sec__label bag__t', tBag, 'Bag');
  var countEl = el('span', 'bag__count', tBag);
  var tCo = el('span', 'bag__tco', titleEl);
  var tCoL = el('span', 'sec__label bag__t', tCo, 'Checkout');
  el('span', 'co__demo', tCo, 'Demo');
  var closeBtn = button('bag__close', head);
  closeBtn.setAttribute('aria-label', 'Close the bag');
  closeBtn.innerHTML = CLOSE;

  // the bag view, one scroll container in reading (and Tab) order: the lines, the order summary with the total and
  // CHECKOUT, saved for later, you may also like. Desktop: two columns (the summary sticks at the right); phones: one
  // column, the total + CHECKOUT bar sticks to the bottom.
  var mainEl = el('div', 'bag__main', sheet);
  var itemsSec = el('section', 'bag__items', mainEl);
  itemsSec.setAttribute('aria-labelledby', 'bag-items-h');
  var itemsH = el('h3', 'bag__h1', itemsSec, 'Your bag');
  itemsH.id = 'bag-items-h';
  var list = el('ul', 'bag__list', itemsSec);
  var empty = el('div', 'bag__empty', mainEl);
  var emptyH = el('p', 'bag__big', empty, 'Your bag is empty.');
  emptyH.tabIndex = -1;
  el('p', 'bag__lead', empty, 'Four colourways are on sale right now.');
  var emptyTiles = el('ul', 'tiles', empty);
  var shopLink = el('a', 'btn bag__shop', empty, 'SEE ALL COLOURWAYS');
  shopLink.href = '#next';

  var side = el('aside', 'bag__side', mainEl);
  side.setAttribute('aria-labelledby', 'bag-sum-h');
  var sumEl = el('div', 'bag__sum', side);
  var sumH = el('h3', 'sec__label bag__h', sumEl, 'Order summary');
  sumH.id = 'bag-sum-h';
  var rows = el('dl', 'rows', sumEl);
  function rowEl(parent, cls) { var d = el('div', 'rows__r' + (cls ? ' ' + cls : ''), parent); return { r: d, t: el('dt', null, d), v: el('dd', null, d) }; }
  var rSub = rowEl(rows), rDisc = rowEl(rows, 'is-disc'), rShip = rowEl(rows);
  var bagBar = shipBar(sumEl);
  var bagPromo = promoBox(sumEl, function () { return promo; }, function (c) { promo = c; changed(); }, function () { return bagTotals().total; });
  var foot = el('div', 'bag__foot', side);
  var totRow = el('p', 'bag__tot', foot);
  el('span', null, totRow, 'Total');
  var totV = el('span', 'bag__totv', totRow);
  var checkoutBtn = button('btn btn--solid bag__checkout', foot, 'CHECKOUT');
  el('p', 'bag__note', foot, DEMO);
  var keepShopping = button('lnk bag__keep', foot, 'Continue shopping');   // phones: a way out within thumb reach

  var savedSec = el('section', 'bag__sec bag__saved', mainEl);
  savedSec.setAttribute('aria-labelledby', 'bag-saved-h');
  var savedH = el('h3', 'sec__label bag__h', savedSec, 'Saved for later');
  savedH.id = 'bag-saved-h';
  savedH.tabIndex = -1;
  var savedList = el('ul', 'saved', savedSec);
  var alsoSec = el('section', 'bag__sec bag__also', mainEl);
  alsoSec.setAttribute('aria-labelledby', 'bag-also-h');
  var alsoH = el('h3', 'sec__label bag__h', alsoSec, 'You may also like');
  alsoH.id = 'bag-also-h';
  alsoH.tabIndex = -1;
  var alsoList = el('ul', 'tiles', alsoSec);

  // the Undo bar (Remove / Save for later) and the sheet's own announcements
  var undoEl = el('div', 'bag__undo', sheet);
  var undoT = el('p', 'bag__undo-t', undoEl);
  undoT.id = 'bag-undo-t';
  var undoBtn = button('bag__undo-b', undoEl, 'Undo');
  undoBtn.setAttribute('aria-describedby', undoT.id);
  var live = el('p', 'ix-vh', sheet);
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');

  doc.body.appendChild(scrim);
  doc.body.appendChild(sheet);

  /* ---- drawing ---- */
  function lineEl(l) {
    var key = l.k + ':' + l.size, who = l.label + ', EU ' + l.size;
    var li = el('li', 'line');
    li.setAttribute('data-key', key);
    picInto(li, l.k, 'line__pic');
    var m = el('div', 'line__main', li);
    var top = el('div', 'line__top', m);
    el('p', 'line__name', top, l.label);
    var tot = el('p', 'line__total', top);
    el('span', 'ix-vh', tot, 'Line total ');
    tot.appendChild(doc.createTextNode(money(l.total)));
    if (l.desc) { el('p', 'line__desc', m, l.desc); }
    priceInto(el('p', 'line__unit', m), l.price, l.full, ' each');
    var ctl = el('div', 'line__ctl', m);
    sizeSelect(ctl, l.size, 'Size, ' + l.label, 'size');
    var q = el('div', 'qty', ctl), nid = 'qty-' + l.k + '-' + l.size;
    q.setAttribute('role', 'group');
    q.setAttribute('aria-label', 'Quantity ' + l.qty + ', ' + who);  // the count is read with the group and with each button
    var minus = button('qty__b', q);
    minus.setAttribute('data-f', 'minus');
    minus.setAttribute('aria-label', 'One pair less');
    minus.setAttribute('aria-describedby', nid);
    minus.innerHTML = MINUS;
    minus.disabled = l.qty <= 1;
    el('span', 'qty__n', q, String(l.qty)).id = nid;
    var plus = button('qty__b', q);
    plus.setAttribute('data-f', 'plus');
    plus.setAttribute('aria-label', 'One pair more');
    plus.setAttribute('aria-describedby', nid);
    plus.innerHTML = PLUS;
    plus.disabled = l.qty >= QMAX;
    var acts = el('div', 'line__acts', m);
    if (wish()) {
      var sv = button('lnk', acts, 'Save for later');
      sv.setAttribute('data-f', 'save');
      sv.setAttribute('aria-label', 'Save for later: ' + who);
    }
    var rm = button('lnk', acts, 'Remove');
    rm.setAttribute('data-f', 'remove');
    rm.setAttribute('aria-label', 'Remove ' + who);
    return li;
  }
  function tileEl(k, ctx) {                                          // "You may also like" / the empty state's sale colourways
    var c = cat[k], li = el('li', 'tile');
    li.setAttribute('data-key', ctx + ':' + k);
    picInto(li, k, 'tile__pic');
    el('p', 'tile__name', li, c.label);
    priceInto(el('p', 'tile__price', li), priceOf(k), c.full);
    var r = el('div', 'tile__row', li);
    sizeSelect(r, SIZE0, 'Size, ' + c.label, 'size');
    var b = button('tile__add', r);
    b.setAttribute('data-f', 'add');
    b.setAttribute('aria-label', 'Add ' + c.label + ' to the bag');
    b.innerHTML = '<span aria-hidden="true">+ ADD</span>';
    return li;
  }
  function savedEl(k, sv, n) {                                        // n = the index of this size in savedAt[k] (-1: a heart without a size)
    var c = cat[k], li = el('li', 'saved__item');
    li.setAttribute('data-key', 'saved:' + k + ':' + n);
    picInto(li, k, 'saved__pic');
    var m = el('div', 'saved__main', li);
    el('p', 'saved__name', m, c.label);
    priceInto(el('p', 'saved__price', m), priceOf(k), c.full, sv.qty > 1 ? ' · ' + sv.qty + ' pairs' : '');
    var r = el('div', 'saved__row', m);
    sizeSelect(r, sv.size, 'Size, ' + c.label, 'size');
    var mv = button('saved__move', r, 'Move to bag');
    mv.setAttribute('data-f', 'move');
    mv.setAttribute('aria-label', 'Move ' + c.label + (sv.qty > 1 ? ', ' + sv.qty + ' pairs,' : '') + ' to the bag');
    var rm = button('lnk', r, 'Remove');
    rm.setAttribute('data-f', 'remove');
    rm.setAttribute('aria-label', 'Remove ' + c.label + ' from saved');
    return li;
  }
  function renderBag() {
    var t = bagTotals(), wk = wishKeys(), inBag = {};
    items.forEach(function (it) { inBag[it.k] = true; });
    countEl.textContent = t.count ? ' · ' + plural(t.count, 'item') : '';
    sheet.setAttribute('data-view', items.length ? 'list' : 'empty');
    list.textContent = '';
    t.lines.forEach(function (l) { list.appendChild(lineEl(l)); });
    emptyTiles.textContent = '';
    if (!items.length) { saleKeys.forEach(function (k) { emptyTiles.appendChild(tileEl(k, 'sale')); }); }
    savedList.textContent = '';
    var rows = 0;
    wk.forEach(function (k) {
      var l = savedList_(k);
      if (l) { l.forEach(function (sv, n) { savedList.appendChild(savedEl(k, sv, n)); rows++; }); }
      else { savedList.appendChild(savedEl(k, { size: SIZE0, qty: 1 }, -1)); rows++; }
    });
    savedH.textContent = 'Saved for later (' + rows + ')';
    savedSec.hidden = !wk.length;
    alsoList.textContent = '';
    var also = keys.filter(function (k) { return !inBag[k]; });
    if (items.length) { also.forEach(function (k) { alsoList.appendChild(tileEl(k, 'also')); }); }
    alsoSec.hidden = !items.length || !also.length;
    // the summary
    rSub.t.textContent = 'Subtotal';
    rSub.v.textContent = money(t.subtotal);
    rDisc.r.hidden = !t.code;
    rDisc.t.textContent = 'Discount' + (t.code ? ', ' + t.code : '');
    rDisc.v.textContent = t.discount ? money(-t.discount) : money(0);
    rShip.t.textContent = 'Standard shipping';
    rShip.v.textContent = t.shipping ? money(t.shipping) : 'Free';
    bagBar.render(t);
    bagPromo.render(t);
    totV.textContent = money(t.total);
    checkoutBtn.disabled = !items.length;
  }
  // re-draw, keeping the focus on the same control of the same line (or the nearest one)
  function redraw(fn) {
    var a = doc.activeElement, li = a && sheet.contains(a) ? closest(a, '[data-key]') : null;
    var key = li ? li.getAttribute('data-key') : '', f = a && a.getAttribute ? a.getAttribute('data-f') : '';
    var group = li ? li.parentNode : null, idx = li && group ? [].indexOf.call(group.children, li) : -1;
    (fn || renderBag)();
    if (!li || !doc.contains(group) || sheet.contains(a) && doc.contains(a)) { return; }
    var same = sheet.querySelector('[data-key="' + key + '"] [data-f="' + f + '"]');
    if (same && !same.disabled) { focusQuiet(same); return; }
    focusNear(group, idx, f);
  }
  function focusNear(group, idx, f) {                                // the control f of the line now at idx (or the one before)
    var kids = group.children, li = kids[Math.min(idx, kids.length - 1)];
    var e = li ? (li.querySelector('[data-f="' + f + '"]:not([disabled])') || li.querySelector('[data-f]:not([disabled])')) : null;
    if (e) { focusQuiet(e); return; }
    var sec = closest(group, '.bag__sec');
    if (sec && !sec.hidden) { focusQuiet(sec.querySelector('.bag__h')); return; }
    if (!items.length) { focusQuiet(emptyH); return; }
    focusQuiet(list.querySelector('[data-f]') || closeBtn);
  }
  function lineControl(key, f) { return list.querySelector('[data-key="' + key + '"] [data-f="' + (f || 'size') + '"]'); }
  function revealLine(it) {                                          // VIEW BAG from the mini-cart: the line it showed
    if (!it || !sheetOpen()) { return; }
    var e = lineControl(it.k + ':' + it.size, 'size');
    if (!e) { return; }
    var li = closest(e, '.line');
    try { li.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); } catch (err) { li.scrollIntoView(); }
    li.classList.remove('is-new');
    void li.offsetWidth;
    if (!reduced()) { li.classList.add('is-new'); }
    focusQuiet(e);
  }

  /* ---- every change of the bag goes through here ---- */
  function changed() {
    save();
    renderNav();
    mini.refresh();
    if (sheetOpen()) { redraw(); }
    coFollow();
  }

  /* ---- adding (the one entry point for every add): -> the pairs added (0: that size already has QMAX), false: unknown ---- */
  function add(k, size, qty, from) {
    k = String(k || '').toLowerCase();
    if (!cat[k]) { return false; }
    hideUndo(false);                                                 // the Undo bar is about the last removal only
    size = validSize(size) ? +size : SIZE0;
    qty = +qty > 0 ? Math.min(QMAX, Math.round(+qty)) : 1;
    var i = find(k, size), had = i >= 0 ? items[i].qty : 0, n = Math.min(qty, QMAX - had);
    if (i >= 0) { items[i].qty = had + n; } else { items.push({ k: k, size: size, qty: n }); }
    changed();
    if (n > 0) { pulse(); }
    mini.show(k, size, from && doc.contains(from) ? from : doc.activeElement, n <= 0);   // a pressed tile / saved line is gone by now
    return n;
  }
  function totalSaid() { return items.length ? ' Total ' + money(bagTotals().total) + '.' : ' Your bag is empty.'; }

  /* ---- the lines: quantity, size, Save for later, Remove (+ Undo) ---- */
  // the dark bar at the foot of the lines column: "Removed: ... Undo" (5 s), or a short note without Undo
  var undo = null, undoTimer = 0, undoHover = false, undoFocus = false;
  function undoArm() {
    clearTimeout(undoTimer);
    if (undo && !undoHover && !undoFocus) { undoTimer = setTimeout(function () { hideUndo(true); }, UNDO_MS); }
  }
  function showUndo(text, said, note) {
    undoT.textContent = text;
    undoBtn.hidden = !!note;
    // phones: above the bar with the total and CHECKOUT, when that bar runs under the lines (not beside them, as on desktop)
    var fr = foot.getBoundingClientRect(), mr = mainEl.getBoundingClientRect();
    var under = items.length && window.getComputedStyle(foot).position === 'sticky' && fr.width > 0 && fr.left <= mr.left + 1;
    undoEl.style.bottom = under ? foot.offsetHeight + 12 + 'px' : '';
    sheet.classList.add('has-undo');
    say(live, said);
    undoArm();
  }
  function showNote(text) { hideUndo(false); undo = { note: true }; showUndo(text, text, true); }
  function hideUndo(moveFocus) {
    var had = undoEl.contains(doc.activeElement);
    undo = null;
    undoHover = undoFocus = false;
    clearTimeout(undoTimer);
    sheet.classList.remove('has-undo');
    if (had && moveFocus) { focusQuiet(items.length ? list.querySelector('[data-f]') : emptyH); }
  }
  undoEl.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { undoHover = true; undoArm(); } });
  undoEl.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { undoHover = false; undoArm(); } });
  undoEl.addEventListener('focusin', function () { undoFocus = true; undoArm(); });
  undoEl.addEventListener('focusout', function (e) { if (!undoEl.contains(e.relatedTarget)) { undoFocus = false; undoArm(); } });
  // keyboard (Enter / Space on Remove): the focus goes to Undo, and the bar waits while it has the focus;
  // pointer: the focus goes to the nearest line and the bar leaves after 5 s (it waits while hovered).
  // The last pair out takes the promo code with it (the empty bag has no summary to show it); Undo brings both back.
  function takeOut(i, how, kb) {
    var it = items[i], c = cat[it.k], w = wish(), was = w ? w.has(it.k) : false, sv = savedCopy(it.k);
    items.splice(i, 1);
    if (how === 'save' && w) { savedPut(it.k, it.size, it.qty); w.set(it.k, true); }
    var code = !items.length ? promo : '';
    if (code) { promo = ''; }
    undo = { it: { k: it.k, size: it.size, qty: it.qty }, i: i, how: how, was: was, sv: sv, code: code };
    changed();
    var text = (how === 'save' ? 'Saved for later: ' : 'Removed: ') + c.label + ', EU ' + it.size + (it.qty > 1 ? ', ' + it.qty + ' pairs' : '') + '.';
    showUndo(text, text + totalSaid() + (code ? ' Code ' + code + ' removed.' : '') + ' Undo is available for 5 seconds.');
    if (kb) { focusQuiet(undoBtn); } else { focusNear(list, i, how); }
  }
  undoBtn.addEventListener('click', function () {
    var u = undo;
    if (!u || u.note) { return; }
    hideUndo(false);
    var j = find(u.it.k, u.it.size), lost = 0;
    if (j >= 0) { var room = QMAX - items[j].qty; lost = Math.max(0, u.it.qty - room); items[j].qty += u.it.qty - lost; }
    else { items.splice(Math.min(u.i, items.length), 0, u.it); }
    var w = wish();
    if (u.how === 'save') {
      if (u.sv) { savedAt[u.it.k] = u.sv; } else { delete savedAt[u.it.k]; }
      if (w && !u.was) { w.set(u.it.k, false); }
    }
    if (u.code && !promo) { promo = u.code; }
    changed();
    say(live, 'Back in the bag: ' + cat[u.it.k].label + ', EU ' + u.it.size + '.' + (u.code ? ' Code ' + u.code + ' applied again.' : '') +
      (lost ? ' ' + QMAX + ' pairs is the most per size: ' + plural(lost, 'pair') + ' could not go back.' : '') + totalSaid());
    focusQuiet(lineControl(u.it.k + ':' + u.it.size, 'size'));
  });
  function lineAt(e) {
    var li = closest(e.target, '.line');
    var key = li ? li.getAttribute('data-key') : '';
    for (var i = 0; key && i < items.length; i++) { if (items[i].k + ':' + items[i].size === key) { return i; } }
    return -1;
  }
  list.addEventListener('click', function (e) {
    var b = closest(e.target, 'button[data-f]'), i = lineAt(e);
    if (!b || i < 0 || b.disabled) { return; }
    var f = b.getAttribute('data-f'), it = items[i], key = it.k + ':' + it.size;
    if (f === 'minus' || f === 'plus') {
      hideUndo(false);
      it.qty = Math.max(1, Math.min(QMAX, it.qty + (f === 'plus' ? 1 : -1)));
      changed();
      var again = lineControl(key, f);
      focusQuiet(again && !again.disabled ? again : lineControl(key, f === 'plus' ? 'minus' : 'plus'));
      say(live, 'Quantity ' + it.qty + ', ' + cat[it.k].label + ', EU ' + it.size + '.' + totalSaid());
    } else if (f === 'remove' || f === 'save') { takeOut(i, f, e.detail === 0); }
  });
  // a new size: the line moves; if that size is already in the bag the two lines become one, up to QMAX pairs (the
  // rest stays in the old size, and a note says so); a size that already has QMAX pairs is refused
  list.addEventListener('change', function (e) {
    var s = closest(e.target, 'select[data-f="size"]'), i = lineAt(e);
    if (!s || i < 0) { return; }
    var it = items[i], size = +s.value, from = it.size, label = cat[it.k].label;
    if (!validSize(size) || size === from) { return; }
    hideUndo(false);
    var j = find(it.k, size);
    if (j >= 0 && items[j].qty >= QMAX) {
      s.value = String(from);
      showNote('EU ' + size + ' already has ' + QMAX + ' pairs, the most per size. ' + label + ' stays in EU ' + from + '.');
      return;
    }
    var moved = it.qty;
    if (j >= 0) {
      moved = Math.min(it.qty, QMAX - items[j].qty);
      items[j].qty += moved;
      it.qty -= moved;
      if (!it.qty) { items.splice(i, 1); }
    } else { it.size = size; }
    changed();
    focusQuiet(lineControl(it.k + ':' + size, 'size'));
    if (j >= 0 && it.qty) {
      showNote(plural(moved, 'pair') + ' moved to EU ' + size + ' (' + QMAX + ' is the most per size); ' + plural(it.qty, 'pair') + ' stay in EU ' + from + '.');
    } else {
      say(live, label + ' is now EU ' + size + (j >= 0 ? ', ' + plural(items[find(it.k, size)].qty, 'pair') : '') + '.' + totalSaid());
    }
  });

  /* ---- saved for later, you may also like, the empty state's tiles ---- */
  savedList.addEventListener('change', function (e) {
    var s = closest(e.target, 'select[data-f="size"]'), li = closest(e.target, '.saved__item');
    if (!s || !li) { return; }
    var key = li.getAttribute('data-key').split(':'), k = key[1], n = +key[2], size = +s.value;
    var l = savedCopy(k);
    if (!l || n < 0 || !l[n]) { savedPut(k, size, 1); save(); renderBag(); return; }   // a heart without a size: remember the one chosen
    var same = -1;
    for (var m = 0; m < l.length; m++) { if (m !== n && l[m].size === size) { same = m; break; } }
    if (same < 0) { l[n].size = size; savedAt[k] = l; save(); return; }                // the row keeps its place (and its index)
    l[same].qty = Math.min(QMAX, l[same].qty + l[n].qty);              // that size is saved already: the two rows become one
    l.splice(n, 1);
    savedAt[k] = l;
    save();
    renderBag();
    focusQuiet(savedList.querySelector('[data-key="saved:' + k + ':' + (same > n ? same - 1 : same) + '"] select'));
    say(live, cat[k].label + ', EU ' + size + ': ' + plural(l[same > n ? same - 1 : same].qty, 'pair') + ' saved.');
  });
  // Move to bag: the saved pairs (in the chosen size) go into the bag, as many as fit (QMAX per size); the colourway
  // leaves "Saved for later" only when all of them went
  savedList.addEventListener('click', function (e) {
    var b = closest(e.target, 'button[data-f]'), li = closest(e.target, '.saved__item'), w = wish();
    if (!b || !li || !w) { return; }
    var key = li.getAttribute('data-key').split(':'), k = key[1], row = +key[2], idx = [].indexOf.call(savedList.children, li), f = b.getAttribute('data-f');
    var s = li.querySelector('select'), size = s ? +s.value : SIZE0, l = savedCopy(k) || [], ent = row >= 0 ? l[row] : null;
    function drop() {                                                   // this row leaves "Saved for later"; the colourway too when it was the last
      if (ent) { l.splice(row, 1); }
      if (l.length) { savedAt[k] = l; save(); renderBag(); } else { delete savedAt[k]; w.set(k, false); }   // w.set fires "vayro:wish": drawn again
    }
    if (f === 'move') {
      var want = ent ? ent.qty : 1, j = find(k, size), n = Math.min(want, QMAX - (j >= 0 ? items[j].qty : 0));
      if (n > 0 && n === want) { drop(); }
      else if (n > 0) { l[row] = { size: size, qty: want - n }; savedAt[k] = l; }
      add(k, size, Math.max(1, n), n > 0 ? null : b);                // n = 0: the bag says "Bag limit reached", nothing moves
      if (savedList.children.length) { focusNear(savedList, Math.min(idx, savedList.children.length - 1), 'move'); } else { focusQuiet(lineControl(k + ':' + size, 'size')); }
      mini.retarget(doc.activeElement);
    } else if (f === 'remove') {
      drop();
      focusNear(savedList, idx, 'remove');
      say(live, 'Removed from saved: ' + cat[k].label + '.');
    }
  });
  function tilesClick(e) {
    var b = closest(e.target, 'button[data-f="add"]'), li = closest(e.target, '.tile');
    if (!b || !li) { return; }
    var group = li.parentNode, idx = [].indexOf.call(group.children, li), k = li.getAttribute('data-key').split(':')[1];
    var s = li.querySelector('select');
    add(k, s ? +s.value : SIZE0, 1, b);
    if (group === emptyTiles) { focusQuiet(list.querySelector('[data-f="size"]') || closeBtn); } else { focusNear(group, idx, 'add'); }
  }
  alsoList.addEventListener('click', tilesClick);
  emptyTiles.addEventListener('click', tilesClick);
  doc.addEventListener('vayro:wish', function () { if (sheetOpen() && co.cur < 0) { redraw(); } });

  /* ---- open / close: scrim, scroll lock, the rest of the page inert, focus trap, Esc, focus return ---- */
  var open = false, opener = null, inerted = [], outTimer = 0;
  function sheetOpen() { return open; }
  function bagEntry() { return navGone && fab ? fab : bagBtn; }      // the BAG button on screen
  function setInert(on) {
    if (on) {
      inerted = [].slice.call(doc.body.children).filter(function (c) {
        return c !== sheet && c !== scrim && c !== mini.el && c.tagName !== 'SCRIPT' && !c.hasAttribute('inert');
      });
      inerted.forEach(function (c) { c.setAttribute('inert', ''); });
    } else {
      inerted.forEach(function (c) { c.removeAttribute('inert'); });
      inerted = [];
    }
  }
  function expanded(on) { bagButtons().forEach(function (b) { b.setAttribute('aria-expanded', on ? 'true' : 'false'); }); }
  function openSheet(from, then) {
    if (!open) {
      clearTimeout(outTimer);
      if (!from || !doc.contains(from) || closest(from, '.qv') || closest(from, '[inert]')) { from = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : bagEntry(); }
      opener = from;
      open = true;
      if (co.cur >= 0) { exitCheckout(null); }
      renderBag();
      mainEl.scrollTop = 0;
      side.scrollTop = 0;
      scrim.classList.add('is-open');
      sheet.classList.add('is-open');
      root.classList.add('is-bag');
      expanded(true);
      setInert(true);
    }
    if (then === 'checkout') { enterCheckout('bag'); }
    else if (then === 'buy') { enterCheckout('buy'); }
    else { focusQuiet(closeBtn); }
  }
  function closeSheet(back) {                                        // back = the focus goes back to what opened the sheet
    if (!open) { return; }
    open = false;
    hideUndo(false);
    scrim.classList.remove('is-open');
    sheet.classList.remove('is-open');
    root.classList.remove('is-bag');
    expanded(false);
    setInert(false);
    if (back && opener && doc.contains(opener)) { focusQuiet(opener === bagBtn || opener === fab ? bagEntry() : opener); }
    else if (sheet.contains(doc.activeElement)) { doc.activeElement.blur(); }
    opener = null;
    // the checkout stays on screen while the sheet slides out, then the sheet is the bag again
    if (co.cur >= 0) { outTimer = setTimeout(function () { if (!open) { exitCheckout(null); } }, reduced() ? 0 : 600); }
  }
  function focusables() {
    return [].slice.call(sheet.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')).filter(function (e) {
      if (!(e.offsetWidth || e.offsetHeight || e.getClientRects().length)) { return false; }
      return window.getComputedStyle(e).visibility !== 'hidden';
    });
  }
  bagButtons().forEach(function (b) { b.addEventListener('click', function () { if (open) { closeSheet(true); } else { openSheet(b); } }); });
  closeBtn.addEventListener('click', function () { closeSheet(true); });
  keepShopping.addEventListener('click', function () { closeSheet(true); });
  scrim.addEventListener('click', function () { closeSheet(true); });
  shopLink.addEventListener('click', function () { closeSheet(false); });   // then the anchor goes to the carousel
  checkoutBtn.addEventListener('click', function () { if (items.length) { hideUndo(false); enterCheckout('bag'); } });
  doc.addEventListener('keydown', function (e) {
    if (!open) { return; }
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeSheet(true); return; }
    if (e.key !== 'Tab') { return; }
    var f = focusables(), first = f[0], last = f[f.length - 1], at = doc.activeElement;
    if (at && closest(at, '#mini')) { return; }                      // the "Added to bag" panel over the sheet handles its own Tab
    if (!f.length) { e.preventDefault(); focusQuiet(sheet); return; }
    if (!sheet.contains(at) || at === sheet) { e.preventDefault(); focusQuiet(e.shiftKey ? last : first); }
    else if (e.shiftKey && at === first) { e.preventDefault(); focusQuiet(last); }
    else if (!e.shiftKey && at === last) { e.preventDefault(); focusQuiet(first); }
  });
  window.addEventListener('storage', function (e) {                 // another tab changed the bag
    if (e.key !== KEY && e.key !== null) { return; }
    load();
    renderNav();
    if (open && co.cur < 0) { redraw(); }
    coFollow();
  });

  /* ==========================================================================
     5  CHECKOUT (DEMO): bag mode or buy-now mode, in the sheet
     ========================================================================== */
  var co = { mode: 'bag', cur: -1, method: 'standard', editing: false, tried: false, order: null, buy: null, buyPromo: '' };
  function coList() { return co.mode === 'buy' ? (co.buy ? [co.buy] : []) : items; }
  function coCode() { return co.mode === 'buy' ? co.buyPromo : promo; }
  function coNow() { return co.order || calc(coList(), coCode(), co.method); }
  function countryName(code) {
    for (var i = 1; i < COUNTRIES.length; i++) { if (COUNTRIES[i][0] === code) { return COUNTRIES[i][1]; } }
    return code || '';
  }
  function orderNo() {                                               // VY- + 6 of 0-9 A-Z without I and O
    var A = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ', s = '', r = null, i;
    try { if (window.crypto && window.crypto.getRandomValues) { r = new Uint8Array(6); window.crypto.getRandomValues(r); } } catch (e) { r = null; }
    for (i = 0; i < 6; i++) { s += A.charAt((r ? r[i] : Math.floor(Math.random() * 256)) % A.length); }
    return 'VY-' + s;
  }

  // the form: left the steps bar, one panel per step, the foot (total, button, back); right (desktop) the summary
  var form = el('form', 'co');
  form.setAttribute('novalidate', '');
  form.setAttribute('aria-labelledby', 'bag-title');
  form.innerHTML =
    '<div class="co__col">' +
      '<div class="co__progress">' +
        '<ol class="co__steps" aria-label="Checkout steps">' +
          '<li class="co__step"><span class="co__step-n">1</span>Delivery<span class="ix-vh co__step-s"></span></li>' +
          '<li class="co__step"><span class="co__step-n">2</span>Shipping<span class="ix-vh co__step-s"></span></li>' +
          '<li class="co__step"><span class="co__step-n">3</span>Review<span class="ix-vh co__step-s"></span></li>' +
        '</ol>' +
        '<div class="co__track" aria-hidden="true"><span class="co__fill"></span></div>' +
      '</div>' +
      '<div class="co__body">' +
        '<div class="co__panel" hidden>' +
          '<h3 class="co__h" id="co-h-0" tabindex="-1"><span class="ix-vh">Step 1 of 3: </span>' + HEADS[0] + '</h3>' +
          '<p class="co__for"></p>' +
          '<div class="co__fields"></div>' +
        '</div>' +
        '<div class="co__panel" hidden>' +
          '<h3 class="co__h" id="co-h-1" tabindex="-1"><span class="ix-vh">Step 2 of 3: </span>' + HEADS[1] + '</h3>' +
          '<fieldset class="co__ship"><legend class="ix-vh">Shipping method</legend></fieldset>' +
        '</div>' +
        '<div class="co__panel" hidden>' +
          '<h3 class="co__h" id="co-h-2" tabindex="-1"><span class="ix-vh">Step 3 of 3: </span>' + HEADS[2] + '</h3>' +
          '<div class="co__review">' +
            '<div class="co__items"></div>' +
            '<div class="co__sec co__promo"></div>' +
            '<div class="co__more"></div>' +
          '</div>' +
        '</div>' +
        '<div class="co__panel co__done" hidden>' +
          '<span class="bag__tick">' + TICK + '</span>' +
          '<h3 class="co__h co__h--done" id="co-h-3" tabindex="-1">' + HEADS[3] + '</h3>' +
          '<p class="co__ordno"><span class="sec__label">Demo order</span><span class="co__ordno-v"></span></p>' +
          '<p class="sec__text co__fine">' + DEMO_DONE + '</p>' +
          '<div class="co__summary"></div>' +
        '</div>' +
      '</div>' +
      '<p class="ix-vh co__live" aria-live="polite" aria-atomic="true"></p>' +
      '<div class="co__foot">' +
        '<p class="bag__tot co__sum"><span class="co__sum-l"></span><span class="co__total"></span></p>' +
        '<p class="co__note"></p>' +
        '<button class="btn btn--solid co__go" type="submit"></button>' +
        '<button class="lnk co__back" type="button"></button>' +
      '</div>' +
    '</div>' +
    '<aside class="co__side" aria-labelledby="co-side-h">' +
      '<div class="co__sec-h co__side-h"><h3 class="sec__label bag__h" id="co-side-h">Order summary</h3>' +
        '<button class="lnk co__edit co__side-edit" type="button" aria-label="Edit the bag">Edit bag</button></div>' +
      '<ul class="co__lines co__side-lines"></ul>' +
      '<dl class="rows co__side-rows"></dl>' +
    '</aside>';
  sheet.insertBefore(form, undoEl);

  var q = function (sel) { return form.querySelector(sel); };
  var stepEls = [].slice.call(form.querySelectorAll('.co__step'));
  var fillEl = q('.co__fill');
  var coBody = q('.co__body');
  var panels = [].slice.call(form.querySelectorAll('.co__panel'));
  var heads = panels.map(function (p) { return p.querySelector('.co__h'); });
  var forEl = q('.co__for');
  var fieldsEl = q('.co__fields');
  var shipEl = q('.co__ship');
  var reviewEl = q('.co__review');
  var revItems = q('.co__items');
  var revPromo = q('.co__promo');
  var revMore = q('.co__more');
  var ordNoEl = q('.co__ordno-v');
  var summaryEl = q('.co__summary');
  var coLive = q('.co__live');
  var sumL = q('.co__sum-l'), sumV = q('.co__total'), noteEl = q('.co__note');
  var sumNote = el('span', 'co__note-sum', noteEl), demoNote = el('span', 'co__note-demo', noteEl);
  var goBtn = q('.co__go'), backBtn = q('.co__back');
  var sideLines = q('.co__side-lines'), sideRows = q('.co__side-rows'), sideEdit = q('.co__side-edit');
  var coPromo = promoBox(revPromo, coCode, function (c) {
    if (co.mode === 'buy') { co.buyPromo = c; coRefresh(); } else { promo = c; changed(); }
  }, function () { return calc(coList(), coCode(), co.method).total; });
  sideEdit.addEventListener('click', function () { exitCheckout(checkoutBtn); });

  /* ---- step 1: the fields ---- */
  var fields = FIELDS.map(function (f) {
    var wrap = el('div', 'co__field' + (f.half ? ' co__field--' + f.half : ''), fieldsEl);
    var lab = el('label', 'sec__label co__label', wrap, f.label);
    lab.htmlFor = 'co-' + f.id;
    var input;
    if (f.options) {
      var sw = el('span', 'co__sel', wrap);
      input = el('select', 'co__input co__select', sw);
      f.options.forEach(function (o) { var op = el('option', null, input, o[1]); op.value = o[0]; });
      sw.insertAdjacentHTML('beforeend', CHEV);
    } else {
      input = el('input', 'co__input', wrap);
      input.type = f.type || 'text';
      input.maxLength = f.max;
      if (f.im) { input.setAttribute('inputmode', f.im); }
      if (f.cap) { input.setAttribute('autocapitalize', f.cap); }
      if (f.spell === false) { input.spellcheck = false; }
    }
    input.id = 'co-' + f.id;
    input.name = f.id;
    input.required = true;
    input.setAttribute('autocomplete', f.ac);
    var err = el('p', 'co__err', wrap);
    err.id = 'co-' + f.id + '-err';
    input.setAttribute('aria-describedby', err.id);
    return { id: f.id, label: f.label, check: f.check, wrap: wrap, input: input, err: err };
  });
  function val(f) { return trim(f.input.value); }
  function showErr(f, m) {
    if (f.err.textContent !== m) { f.err.textContent = m; }
    if (m) { f.input.setAttribute('aria-invalid', 'true'); } else { f.input.removeAttribute('aria-invalid'); }
    f.wrap.classList.toggle('is-bad', !!m);
  }
  fields.forEach(function (f) {
    f.input.addEventListener('input', function () { if (f.err.textContent && !f.check(val(f))) { showErr(f, ''); } });   // fixed: the message goes at once
    f.input.addEventListener('change', function () {                  // leaving an edited field (or choosing): check it
      var v = val(f), m = f.check(v);
      if (!m) { showErr(f, ''); } else if (v || co.tried) { showErr(f, m); }
    });
  });
  function data() { var o = {}; fields.forEach(function (f) { o[f.id] = val(f); }); return o; }

  /* ---- step 2: the two radio cards ---- */
  var opts = ['standard', 'express'].map(function (m) {
    var lab = el('label', 'co__opt', shipEl);
    var r = el('input', 'co__radio', lab);
    r.type = 'radio';
    r.name = 'co-ship';
    r.value = m;
    r.id = 'co-ship-' + m;
    r.checked = m === co.method;
    el('span', 'co__dot', lab).setAttribute('aria-hidden', 'true');
    var main = el('span', 'co__opt-main', lab);
    el('span', 'co__opt-name', main, METHODS[m].name);
    el('span', 'co__opt-note', main, METHODS[m].note);
    var price = el('span', 'co__opt-price', lab);
    return { m: m, label: lab, input: r, price: price };
  });
  function renderOpts() {
    opts.forEach(function (o) {
      var c = calc(coList(), coCode(), o.m).shipping;
      o.price.textContent = c ? money(c) : 'Free';
      o.label.classList.toggle('is-on', o.input.checked);
    });
  }
  shipEl.addEventListener('change', function (e) {
    var r = closest(e.target, '.co__radio');
    if (!r || !METHODS[r.value]) { return; }
    co.method = r.value;
    renderOpts();
    renderFoot();
  });

  /* ---- review, confirmation, summary: built from the same totals ---- */
  function sec(parent, label, editTo, editName) {
    var s = el('div', 'co__sec', parent);
    var h = el('div', 'co__sec-h', s);
    el('h4', 'sec__label co__sec-t', h, label);
    if (editTo != null) {
      var b = button('lnk co__edit', h, 'Edit');
      b.setAttribute('data-edit', String(editTo));
      b.setAttribute('aria-label', 'Edit ' + editName);
    }
    return s;
  }
  function coLine(l, ul) {
    var li = el('li', 'co__line', ul);
    picInto(li, l.k, 'co__pic');
    var info = el('div', 'co__linfo', li);
    el('p', 'co__lname', info, l.label);
    el('p', 'co__lmeta', info, 'EU ' + l.size + ' · Qty ' + l.qty + (l.qty > 1 ? ' × ' + money(l.price) : ''));
    var pr = el('p', 'co__lprice', li);
    var sale = l.full > l.price;
    if (sale) { el('span', 'ix-vh', pr, 'Sale price '); }
    pr.appendChild(doc.createTextNode(money(l.total)));
    if (sale) { var s = el('s', 'co__was', pr); el('span', 'ix-vh', s, 'was '); s.appendChild(doc.createTextNode(money(l.full * l.qty))); }
  }
  function rowsInto(dl, t) {
    dl.textContent = '';
    function row(a, b, cls) { var d = el('div', 'rows__r' + (cls ? ' ' + cls : ''), dl); el('dt', null, d, a); el('dd', null, d, b); }
    row('Subtotal', money(t.subtotal));
    if (t.code) { row('Discount, ' + t.code, money(-t.discount), 'is-disc'); }
    row(METHODS[t.method].name + ' shipping', t.shipping ? money(t.shipping) : 'Free');
    row('Total', money(t.total), 'is-total');
  }
  function itemsInto(parent, t, editable) {
    var s = sec(parent, 'Items (' + t.count + ')', editable && co.mode === 'bag' ? 'bag' : null, 'the bag');
    var ul = el('ul', 'co__lines', s);
    t.lines.forEach(function (l) { coLine(l, ul); });
    rowsInto(el('dl', 'rows co__rows', s), t);
  }
  function addrInto(parent, d) {
    var a = el('address', 'co__addr', parent);
    var town = CITY_FIRST[d.country] ? d.city + ' ' + d.postcode : d.postcode + ' ' + d.city;
    [d.fullname, d.address1, town, countryName(d.country)].forEach(function (x) { el('span', null, a, x); });
    el('span', 'co__muted', a, d.email);
  }
  function shipLine(t) { return METHODS[t.method].name + ', ' + METHODS[t.method].days + ' · ' + (t.shipping ? money(t.shipping) : 'Free'); }
  function renderReviewItems() {
    var t = calc(coList(), coCode(), co.method);
    revItems.textContent = '';
    itemsInto(revItems, t, true);
    coPromo.render(t);
  }
  function renderReview() {
    renderReviewItems();
    revMore.textContent = '';
    var t = coNow();
    addrInto(sec(revMore, 'Delivery', 0, 'the delivery details'), data());
    el('p', 'co__val', sec(revMore, 'Shipping', 1, 'the shipping method'), shipLine(t));
    el('p', 'co__val co__muted', sec(revMore, 'Payment'), 'None: a demo order.');
  }
  function renderDone() {
    var o = co.order;
    if (!o) { return; }
    ordNoEl.textContent = o.no;
    summaryEl.textContent = '';
    itemsInto(summaryEl, o, false);
    var s = sec(summaryEl, 'Ships to');
    addrInto(s, o.addr);
    el('p', 'co__val co__ship-l', s, shipLine(o));
    if (o.mode === 'buy') { el('p', 'co__val co__muted co__bagnote', summaryEl, 'Your bag is as you left it.'); }
  }
  function renderSide() {
    var t = coNow();
    sideLines.textContent = '';
    t.lines.forEach(function (l) { coLine(l, sideLines); });
    rowsInto(sideRows, t);
  }
  reviewEl.addEventListener('click', function (e) {
    var b = closest(e.target, '.co__edit');
    if (!b) { return; }
    var to = b.getAttribute('data-edit');
    if (to === 'bag') { exitCheckout(checkoutBtn); return; }
    co.editing = true;
    go(+to);
  });

  /* ---- the bar, the foot ---- */
  function renderSteps() {
    stepEls.forEach(function (li, k) {
      var on = k === co.cur, done = k < co.cur;
      li.classList.toggle('is-on', on);
      li.classList.toggle('is-done', done);
      if (on) { li.setAttribute('aria-current', 'step'); } else { li.removeAttribute('aria-current'); }
      var s = li.querySelector('.co__step-s');
      if (s) { s.textContent = done ? ', done' : (on ? ', current step' : ''); }
    });
    fillEl.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (co.cur + 1) / 3)) + ')';
  }
  // the foot: TOTAL (the same number as the bag's and the summary's TOTAL: step 1 counts Standard shipping, as the bag
  // does) and, on phones (no summary column), how it is made up; on desktop the summary column is the one place for
  // the money, so the foot keeps only the demo note, the button and Back
  function renderFoot() {
    var t = coNow(), c = co.cur;
    if (c >= 0 && c <= 2) {
      sumL.textContent = 'Total'; sumV.textContent = money(t.total);
      sumNote.textContent = c === 2 ? '' : 'Subtotal ' + money(t.subtotal) + (t.discount ? ', ' + t.code + ' ' + money(-t.discount) : '') + ', ' +
        METHODS[t.method].name.toLowerCase() + ' shipping ' + (t.shipping ? money(t.shipping) : 'free') + '. ';
      demoNote.textContent = (c === 0 ? 'Use any address. ' : '') + DEMO;
    }
    goBtn.textContent = co.editing && c < 2 ? 'SAVE AND REVIEW' : (GO[c] || '');
    var back = c === 0 ? (co.mode === 'buy' ? 'Cancel' : 'Back to bag') : (c === 1 || c === 2 ? 'Back' : '');
    backBtn.textContent = back;
    backBtn.hidden = !back;
    renderSide();
  }
  function coRefresh() {                                             // the lines or the code changed while a step is open
    if (co.cur < 0 || co.cur > 2) { return; }
    renderOpts();
    if (co.cur === 2) { renderReviewItems(); }
    renderFoot();
  }
  function coFollow() {                                              // the bag changed (promo, another tab, the API)
    if (co.cur < 0 || co.cur > 2 || co.mode !== 'bag') { return; }
    if (!items.length) { exitCheckout(open ? closeBtn : null); return; }
    coRefresh();
  }

  /* ---- moving between steps ---- */
  function go(i) {
    co.cur = i;
    sheet.setAttribute('data-co', STEPS[i]);
    panels.forEach(function (p, k) { p.hidden = k !== i; });
    if (i === 1) { renderOpts(); }
    if (i === 2) { co.editing = false; renderReview(); }
    if (i === 3) { co.editing = false; renderDone(); }
    renderSteps();
    renderFoot();
    coLive.textContent = '';
    coBody.scrollTop = 0;
    coBody.parentNode.scrollTop = 0;                                 // landscape phones: the whole column scrolls
    focusQuiet(heads[i]);
  }
  function enterCheckout(mode) {
    co.mode = mode === 'buy' ? 'buy' : 'bag';
    if (!coList().length) { return; }
    co.order = null;
    co.editing = false;
    co.method = 'standard';                                          // every checkout starts with the bag's estimate (Standard)
    opts.forEach(function (o) { o.input.checked = o.m === 'standard'; });
    hideUndo(false);
    coPromo.reset();
    forEl.textContent = '';
    if (co.mode === 'buy') {                                         // "Buy now: VAYRO V-01 RACER in [EU 43]. Your bag stays as it is."
      var t = coList()[0];
      forEl.appendChild(doc.createTextNode('Buy now: ' + cat[t.k].label + ' in'));
      sizeSelect(forEl, t.size, 'Size, ' + cat[t.k].label, 'buysize');
      forEl.appendChild(doc.createTextNode('. Your bag stays as it is.'));
    }
    sideEdit.hidden = co.mode === 'buy';
    tCoL.textContent = co.mode === 'buy' ? 'Buy now' : 'Checkout';
    sheet.setAttribute('data-mode', co.mode);
    sheet.classList.remove('co-back');
    sheet.classList.add('is-co');
    go(0);
  }
  var backTimer = 0;
  function exitCheckout(focusEl) {                                   // back to the bag's own view
    if (co.cur < 0) { return; }
    if (co.cur === 3) { resetForm(); }
    co.cur = -1;
    co.editing = false;
    coLive.textContent = '';
    sheet.classList.remove('is-co');
    sheet.removeAttribute('data-co');
    sheet.removeAttribute('data-mode');
    panels.forEach(function (p) { p.hidden = true; });
    if (focusEl && open) {
      renderBag();
      if (!reduced()) {                                              // the bag's columns fade back in (opacity only)
        sheet.classList.add('co-back');
        clearTimeout(backTimer);
        backTimer = setTimeout(function () { sheet.classList.remove('co-back'); }, 450);
      }
      focusQuiet(focusEl);
    }
  }
  function resetForm() {                                             // after an order: a clean form for the next one
    co.order = null;
    co.tried = false;
    co.editing = false;
    co.method = 'standard';
    fields.forEach(function (f) { f.input.value = ''; showErr(f, ''); });
    opts.forEach(function (o) { o.input.checked = o.m === co.method; });
  }
  function place() {
    var t = calc(coList(), coCode(), co.method);
    if (!t.lines.length) { exitCheckout(closeBtn); return; }
    t.no = orderNo();
    t.addr = data();
    t.mode = co.mode;
    co.order = t;
    if (window.shopApi) { window.shopApi.saveOrder(t); }            // js/shop-api.js: save the order in the database
    co.cur = 3;                                                      // first: the bag's re-render below is ignored by the checkout
    if (co.mode === 'bag') { items = []; promo = ''; changed(); }    // the order was placed: the bag and its code are used up
    else { co.buyPromo = ''; }                                       // buy now: the bag stays exactly as it was
    go(3);
  }
  function announce(m) { say(coLive, m); }
  function submit() {
    if (co.cur === 0) {
      co.tried = true;
      var bad = [];
      fields.forEach(function (f) { var m = f.check(val(f)); showErr(f, m); if (m) { bad.push(f); } });
      if (bad.length) {
        announce((bad.length === 1 ? '1 field needs' : bad.length + ' fields need') + ' a fix: ' + bad.map(function (f) { return f.label; }).join(', ') + '.');
        try { bad[0].input.focus(); } catch (e) { /* ignore */ }      // scrolls the body to it
        return;
      }
      go(co.editing ? 2 : 1);
    } else if (co.cur === 1) { go(2); }
    else if (co.cur === 2) { place(); }
    else if (co.cur === 3) { closeSheet(true); }
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
  form.addEventListener('keydown', function (e) {                    // Enter in a field (radios, selects too) submits the step
    if ((e.key !== 'Enter' && e.keyCode !== 13) || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) { return; }
    var t = e.target;
    if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'SELECT') || closest(t, '.promo')) { return; }
    e.preventDefault();
    submit();
  });
  forEl.addEventListener('change', function (e) {                   // buy now: another size for that pair
    var s = closest(e.target, 'select[data-f="buysize"]');
    if (!s || !co.buy || !validSize(s.value)) { return; }
    co.buy.size = +s.value;
    coRefresh();
    say(coLive, 'Buy now: ' + cat[co.buy.k].label + ', EU ' + co.buy.size + '.');
  });
  backBtn.addEventListener('click', function () {
    if (co.cur === 0) { if (co.mode === 'buy') { closeSheet(true); } else { exitCheckout(checkoutBtn); } }
    else if (co.cur === 1 || co.cur === 2) { go(co.cur - 1); }
  });

  /* ==========================================================================
     6  THE TRIGGERS: "+ BAG" on the cards, the carousel's ADD TO CART and BUY NOW
     ========================================================================== */
  function buyNow(k, size, from) {
    k = String(k || '').toLowerCase();
    if (!cat[k]) { return false; }
    size = validSize(size) ? +size : SIZE0;
    mini.close(false);
    co.buy = { k: k, size: size, qty: 1 };
    co.buyPromo = '';
    if (open) { exitCheckout(null); enterCheckout('buy'); } else { openSheet(from && doc.contains(from) ? from : doc.activeElement, 'buy'); }
    return true;
  }
  cards.forEach(function (card) {
    var k = trim(card.getAttribute('data-name')).toLowerCase();
    if (!cat[k]) { return; }
    var b = button('card__add', card);
    b.setAttribute('aria-label', 'Add ' + cat[k].label + ' to the bag, EU ' + SIZE0);
    b.innerHTML = '<span aria-hidden="true">+ BAG</span>';
    b.addEventListener('click', function () { add(k, SIZE0, 1, b); });
  });
  var showEl = doc.getElementById('show');
  var showAdd = showEl ? showEl.querySelector('.show__add') : null;   // js/showcase.js runs its own handler first (ADDED)
  var showNow = showEl ? showEl.querySelector('.show__now') : null;
  function showPick() {                                              // the carousel's colourway + the size of its product panel
    var s = window.__show && typeof window.__show.get === 'function' ? window.__show.get() : null;
    var k = s && s.name ? String(s.name).toLowerCase() : '', sz = showAdd ? parseInt(showAdd.getAttribute('data-size'), 10) : NaN;
    return cat[k] ? { k: k, size: validSize(sz) ? sz : SIZE0 } : null;
  }
  if (showAdd) { showAdd.addEventListener('click', function () { var p = showPick(); if (p) { add(p.k, p.size, 1, showAdd); } }); }
  if (showNow) {
    showNow.addEventListener('click', function () { var p = showPick(); if (p) { buyNow(p.k, p.size, showNow); } });
    // "BUY NOW · EU 42": the size it will use is on the button (the size row can be below the fold)
    var nowEu = el('span', 'show__now-eu', showNow);
    var nowLabel = function () { var sz = showAdd ? parseInt(showAdd.getAttribute('data-size'), 10) : NaN; nowEu.innerHTML = '<span aria-hidden="true">&nbsp;·&nbsp;</span>EU ' + (validSize(sz) ? sz : SIZE0); };
    nowLabel();
    if (showAdd && window.MutationObserver) { try { new MutationObserver(nowLabel).observe(showAdd, { attributes: true, attributeFilter: ['data-size'] }); } catch (err) { /* ignore */ } }
  }

  /* ---- go ---- */
  load();
  renderNav();
  renderBag();
  renderOpts();

  window.__bag = {
    get: function () {
      var t = bagTotals();
      return {
        items: t.lines.map(function (l) { return { k: l.k, size: l.size, qty: l.qty, price: dollars(l.price), total: dollars(l.total) }; }),
        count: t.count, subtotal: dollars(t.subtotal), code: t.code, discount: dollars(t.discount), shipping: dollars(t.shipping),
        total: dollars(t.total), toFree: dollars(t.toFree), open: open,
        view: !open ? 'closed' : (co.cur >= 0 ? 'checkout' : (items.length ? 'list' : 'empty')),
        saved: wishKeys()
      };
    },
    add: function (k, size, qty) { return add(k, size, typeof qty === 'number' && qty >= 1 && qty <= QMAX ? qty : 1, null) > 0; },
    open: function () { openSheet(bagEntry()); },
    close: function () { closeSheet(true); },
    clear: function () { items = []; promo = ''; changed(); },
    isOpen: function () { return open; },
    promo: function (code) {
      if (code === undefined) { return promo; }
      code = String(code || '').replace(/\s+/g, '').toUpperCase();
      if (code && !CODES[code]) { return false; }
      promo = code;
      changed();
      return true;
    },
    buyNow: function (k, size) { return buyNow(k, size, null); },
    mini: { isOpen: function () { return mini.isOpen(); }, close: function () { mini.close(false); } }
  };
  window.__checkout = {
    step: function () { return co.cur < 0 ? 'bag' : STEPS[co.cur]; },
    mode: function () { return co.cur < 0 ? '' : co.mode; },
    totals: function () {
      var t = co.cur < 0 ? bagTotals() : coNow();
      return {
        step: co.cur < 0 ? 'bag' : STEPS[co.cur], mode: co.cur < 0 ? '' : co.mode, count: t.count, subtotal: dollars(t.subtotal),
        code: t.code, discount: dollars(t.discount), method: t.method, shipping: dollars(t.shipping), total: dollars(t.total),
        items: t.lines.map(function (l) { return { k: l.k, size: l.size, qty: l.qty, price: dollars(l.price), total: dollars(l.total) }; })
      };
    },
    order: function () { return co.order ? co.order.no : ''; }
  };
})();
