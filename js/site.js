/* ==========================================================================
   VAYRO — the page's interactions (everything except the hero swap and the showcase carousel):

     1. TABS    the grid heading "NEW ARRIVALS/SALE" becomes two tabs. SALE: the cards with data-sale take the
                first-row slots at the sale price (old price struck through), the others leave, the section shrinks.
                Links with data-tab="new|sale" (nav "Models" / "Sale", the phone menu) switch the tab on their way.
     2. CARDS   a product card selects its colourway in the showcase (window.__show.go) on its way to #next.
     3. SEARCH  the nav's search field filters the grid live: names + colour synonyms; cards that do not match are
                dimmed, a query without a match dims nothing and says so next to the heading; Enter goes to the grid.
     4. MENU    phones only (the layout of css/mobile.css): a menu button in the nav and a full-screen sheet.

   Progressive: without this file every link is still a plain anchor and the heading is a plain heading.
   Styles: css/ix.css, css/ix-mobile.css. Loaded after js/hero.js and js/showcase.js.
   Debug API: window.__site = { tab(), setTab(name), search(q), menu: { open(), close(), isOpen() } }.
   Classic script (no modules): works from http:// and file://.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var PHONE = '(max-width: 900px), (max-aspect-ratio: 11/10), (max-height: 500px) and (orientation: landscape) and (max-width: 1000px)';   // the media query of css/mobile.css (incl. landscape phones)
  var mqPhone = window.matchMedia ? window.matchMedia(PHONE) : null;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var HAS_WAAPI = typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

  /* ---- content that lives here (edit freely) ---------------------------------------------------------------- */
  // the phone menu: label, target, tab of the grid to switch to
  var MENU = [
    ['Home', '#hero'],
    ['Models', '#arrivals', 'new'],
    ['Sale', '#arrivals', 'sale'],
    ['Inside V-01', '#tech'],
    ['About', '#about'],
    ['Good to know', '#faq'],
    ['Register', 'register.html']
  ];
  // search: other words people use for a colourway (its name and the words of its card are matched anyway)
  var SYNONYMS = {
    rose: 'pink',
    noir: 'black',
    sky: 'blue white',
    volt: 'green lime neon white',
    racer: 'red',
    sand: 'beige tan',
    steel: 'grey gray silver',
    blush: 'pink'
  };

  /* ---- helpers ---------------------------------------------------------------------------------------------- */
  function el(tag, cls, parent) {
    var e = doc.createElement(tag);
    if (cls) { e.className = cls; }
    if (parent) { parent.appendChild(e); }
    return e;
  }
  function closest(node, sel) { return node && node.closest ? node.closest(sel) : null; }
  function focusQuiet(e) { if (!e) { return; } try { e.focus({ preventScroll: true }); } catch (err) { e.focus(); } }
  function reduced() { return !!(mqReduce && mqReduce.matches); }
  function plainClick(e) { return !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey; }
  function onChange(mq, fn) {
    if (!mq) { return; }
    if (mq.addEventListener) { mq.addEventListener('change', fn); } else if (mq.addListener) { mq.addListener(fn); }
  }

  var site = { tab: function () { return 'new'; }, setTab: function () {}, search: function () {}, menu: { open: function () {}, close: function () {}, isOpen: function () { return false; } } };
  window.__site = site;

  /* ==========================================================================
     1 · 2 · 3  THE GRID: tabs, cards, search
     ========================================================================== */
  (function grid() {
    var arrivals = doc.getElementById('arrivals');
    var title = arrivals ? arrivals.querySelector('.arrivals__title') : null;
    var list = arrivals ? arrivals.querySelector('.grid') : null;
    if (!arrivals || !title || !list) { return; }
    var cards = [].slice.call(list.querySelectorAll('.card'));
    if (!cards.length) { return; }

    function nameOf(card) {                                           // "noir"
      var n = card.getAttribute('data-name');
      if (!n) { var im = card.querySelector('img'); n = im ? (im.getAttribute('alt') || '').split(' ').pop() : ''; }
      return String(n || '').toLowerCase();
    }
    var names = cards.map(nameOf);
    var onSale = cards.map(function (c) { return c.hasAttribute('data-sale'); });
    var saleCards = cards.filter(function (c, i) { return onSale[i]; });

    /* ---- 1. tabs ---------------------------------------------------------------------------------------------- */
    var tab = 'new';
    var tabs = null;                                                  // { new: span, sale: span }
    var panel = null;

    // "NEW ARRIVALS/<span>SALE</span>"  ->  tablist > tab "/" tab. Inline spans only: same text, same shaping.
    (function buildTabs() {
      var saleEl = title.querySelector('span');
      var text = title.firstChild;
      if (!saleEl || !text || text.nodeType !== 3 || !saleCards.length) { return; }
      var m = /^(.*?)(\s*\/\s*)$/.exec(text.nodeValue);
      if (!m) { return; }
      var box = el('span', 'arrivals__tabs');
      box.setAttribute('role', 'tablist');
      box.setAttribute('aria-label', 'Collection');
      var a = el('span', 'arrivals__tab', box);
      a.textContent = m[1];
      var slash = el('span', 'arrivals__slash', box);
      slash.setAttribute('aria-hidden', 'true');
      slash.textContent = m[2];
      var b = el('span', 'arrivals__tab', box);
      b.textContent = saleEl.textContent;

      panel = el('div', 'arrivals__panel');
      panel.id = 'arrivals-panel';
      panel.setAttribute('role', 'tabpanel');
      list.parentNode.insertBefore(panel, list);
      panel.appendChild(list);

      tabs = { 'new': a, sale: b };
      ['new', 'sale'].forEach(function (k) {
        var t = tabs[k];
        t.id = 'arrivals-tab-' + k;
        t.setAttribute('role', 'tab');
        t.setAttribute('aria-controls', panel.id);
      });
      title.textContent = '';
      title.appendChild(box);

      box.addEventListener('click', function (e) {
        var t = closest(e.target, '.arrivals__tab');
        if (t) { setTab(t === tabs.sale ? 'sale' : 'new'); }
      });
      box.addEventListener('keydown', function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey) { return; }
        var t = closest(e.target, '.arrivals__tab');
        if (!t) { return; }
        var k = e.key, to = '';
        if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Left' || k === 'Right') { to = t === tabs.sale ? 'new' : 'sale'; }
        else if (k === 'Home') { to = 'new'; }
        else if (k === 'End') { to = 'sale'; }
        else if (k === 'Enter' || k === ' ' || k === 'Spacebar') { to = t === tabs.sale ? 'sale' : 'new'; }
        if (!to) { return; }
        e.preventDefault();
        setTab(to);
        focusQuiet(tabs[to]);
      });
    })();

    // the slots of the desktop grid are classes (.card--r1c1 ... .card--r2c4): in SALE the cards on sale borrow the
    // first slots, in document order
    var SLOT = /(^|\s)(card--r\d+c\d+)(?=\s|$)/;
    var slot0 = cards.map(function (c) { var m = SLOT.exec(c.className); return m ? m[2] : ''; });
    var price0 = cards.map(function (c) { var p = c.querySelector('.card__price'); return p ? p.textContent : ''; });
    function setSlot(card, slot) {
      var m = SLOT.exec(card.className);
      if (m && m[2] === slot) { return; }
      if (m) { card.classList.remove(m[2]); }
      if (slot) { card.classList.add(slot); }
    }
    function setPrice(card, was, now) {
      var p = card.querySelector('.card__price');
      if (!p) { return; }
      p.textContent = '';
      if (!now) { p.appendChild(doc.createTextNode(was)); return; }
      el('span', 'ix-vh', p).textContent = 'Sale price ';
      p.appendChild(doc.createTextNode(now));
      var s = el('s', 'card__was', p);
      el('span', 'ix-vh', s).textContent = 'was ';
      s.appendChild(doc.createTextNode(was));
    }

    function applyTab() {
      var sale = tab === 'sale';
      arrivals.classList.toggle('is-sale', sale);
      arrivals.style.setProperty('--sale-rows', String(Math.max(1, Math.ceil(saleCards.length / 4))));
      var k = 0;
      cards.forEach(function (c, i) {
        if (sale && onSale[i]) { setSlot(c, slot0[k] || slot0[i]); setPrice(c, price0[i], c.getAttribute('data-sale')); k++; }
        else { setSlot(c, slot0[i]); setPrice(c, price0[i], onSale[i] ? c.getAttribute('data-sale') : ''); }   // a sale colourway costs the sale price everywhere (carousel, quick view, bag): both tabs show it
      });
      if (tabs) {
        ['new', 'sale'].forEach(function (n) {
          var on = n === tab;
          tabs[n].setAttribute('aria-selected', on ? 'true' : 'false');
          tabs[n].tabIndex = on ? 0 : -1;
        });
        panel.setAttribute('aria-labelledby', tabs[tab].id);
      }
    }

    // the move itself: FLIP. Positions before and after the change are measured, the difference is played as a
    // transform (cards) and as a height (section); the layout is already final, so nothing can end up half-way.
    var anims = [], animSeq = 0;
    function snapshot() {
      return {
        h: arrivals.getBoundingClientRect().height,
        r: cards.map(function (c) { var b = c.getBoundingClientRect(); return (b.width || b.height) ? { x: b.left, y: b.top } : null; })
      };
    }
    function playFrom(first, wasHidden) {
      var i;
      for (i = 0; i < anims.length; i++) { try { anims[i].cancel(); } catch (e) { /* ignore */ } }
      anims = [];
      var seq = ++animSeq;
      if (reduced() || !HAS_WAAPI) { arrivals.classList.remove('is-anim'); return; }
      var opts = { duration: 700, easing: 'cubic-bezier(.25, 1, .5, 1)' };
      try {
        var h1 = arrivals.getBoundingClientRect().height;
        if (Math.abs(first.h - h1) > 0.5) { anims.push(arrivals.animate([{ height: first.h + 'px' }, { height: h1 + 'px' }], opts)); }
        cards.forEach(function (c, n) {
          var b = c.getBoundingClientRect();
          if (!(b.width || b.height)) { return; }                     // not rendered (phones: display none)
          if (wasHidden[n]) {                                         // comes back: fades in where it belongs
            anims.push(c.animate([{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.3 }], { duration: 520, easing: 'ease' }));   // -> its own opacity
            return;
          }
          var a = first.r[n];
          if (!a) { return; }
          var dx = a.x - b.left, dy = a.y - b.top;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
            anims.push(c.animate([{ transform: 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)' }, { transform: 'none' }], opts));
          }
        });
      } catch (e) { /* no animation: the final state is already there */ }
      if (!anims.length) { arrivals.classList.remove('is-anim'); return; }
      arrivals.classList.add('is-anim');
      setTimeout(function () { if (seq === animSeq) { arrivals.classList.remove('is-anim'); anims = []; } }, opts.duration + 60);
    }

    function setTab(name) {
      name = name === 'sale' && saleCards.length ? 'sale' : 'new';
      if (name === tab) { return; }
      var first = snapshot();
      var wasHidden = cards.map(function (c, i) { return tab === 'sale' && !onSale[i]; });
      tab = name;
      applyTab();
      filter(false);
      playFrom(first, wasHidden);
    }

    /* ---- 2. a card selects its colourway in the showcase (the link itself goes to #next) ---- */
    var slideNames = [].slice.call(doc.querySelectorAll('.show__slide')).map(function (s) { return (s.getAttribute('data-name') || '').toLowerCase(); });
    list.addEventListener('click', function (e) {
      if (!plainClick(e)) { return; }
      var card = closest(closest(e.target, '.card__link'), '.card');
      var i = card ? slideNames.indexOf(names[cards.indexOf(card)]) : -1;
      if (i >= 0 && window.__show && typeof window.__show.go === 'function') { window.__show.go(i); }
    });

    /* ---- 3. search ---- */
    var input = doc.querySelector('.nav__search input[name="q"]') || doc.querySelector('.nav__search input');
    var form = input ? closest(input, 'form') : null;
    var note = el('p', 'arrivals__note', arrivals);
    note.setAttribute('role', 'status');
    var noteText = el('span', null, note);
    var clearBtn = el('button', 'arrivals__clear', note);
    clearBtn.type = 'button';
    clearBtn.textContent = 'Clear';
    clearBtn.setAttribute('aria-label', 'Clear the search');

    function words(s) { return String(s).toLowerCase().replace(/[^a-z0-9\s\/]+/g, '').split(/[\s\/]+/).filter(Boolean); }
    var keys = cards.map(function (c, i) {                            // every word a card answers to
      var t = c.querySelector('.card__text');
      return words(names[i] + ' ' + (SYNONYMS[names[i]] || '') + ' ' + (t ? t.textContent.replace(/\$/g, ' ') : ''));
    });
    function matches(i, q) {
      for (var a = 0; a < q.length; a++) {
        var hit = false;
        for (var b = 0; b < keys[i].length; b++) { if (keys[i][b].indexOf(q[a]) === 0) { hit = true; break; } }
        if (!hit) { return false; }
      }
      return true;
    }
    function say(text) {
      noteText.textContent = text;
      note.classList.toggle('is-on', !!text);
      clearBtn.tabIndex = text ? 0 : -1;
    }
    var lastQuery = '';
    // typed = the query just changed (then a match that is not on sale brings the full grid back)
    function filter(typed) {
      var raw = input ? input.value.replace(/\s+/g, ' ').replace(/^ | $/g, '') : '';
      var q = words(raw);
      var i, hit = [], all = 0, shown = 0, total = 0;
      for (i = 0; i < cards.length; i++) { hit[i] = q.length ? matches(i, q) : true; if (hit[i]) { all++; } }
      if (typed && q.length && tab === 'sale' && all) {
        var inSale = false;
        for (i = 0; i < cards.length; i++) { if (hit[i] && onSale[i]) { inSale = true; } }
        if (!inSale) { lastQuery = raw; setTab('new'); return; }       // setTab runs filter(false)
      }
      for (i = 0; i < cards.length; i++) {
        if (tab === 'sale' && !onSale[i]) { continue; }
        total++;
        if (hit[i]) { shown++; }
      }
      var dim = q.length > 0 && shown > 0 && shown < total;
      for (i = 0; i < cards.length; i++) { cards[i].classList.toggle('is-dim', dim && !hit[i]); }
      var label = raw.length > 24 ? raw.slice(0, 24) + '…' : raw;
      if (!q.length) { say(''); }
      else if (!shown) { say('No ' + (tab === 'sale' && all ? 'colourway on sale' : 'colourway') + ' called “' + label + '”'); }
      else if (dim) { say(shown + ' of ' + total + ' match “' + label + '”'); }
      else { say(''); }
      lastQuery = raw;
    }
    function clearSearch() {
      if (!input || !input.value) { return; }
      input.value = '';
      var ev;
      try { ev = new Event('input', { bubbles: true }); } catch (e) { ev = doc.createEvent('Event'); ev.initEvent('input', true, false); }
      input.dispatchEvent(ev);                                        // js/hero.js mirrors the field on 'input'; so do we
    }
    function goToGrid() {
      if (!arrivals.hasAttribute('tabindex')) { arrivals.setAttribute('tabindex', '-1'); }
      focusQuiet(arrivals);                                           // closes the phone keyboard; Tab continues in the grid
      arrivals.scrollIntoView();
    }
    if (input) {
      input.addEventListener('input', function () { filter(true); });
      input.addEventListener('search', function () { if (input.value !== lastQuery) { filter(true); } });   // the field's own "clear"
      input.addEventListener('keydown', function (e) {
        if ((e.key === 'Escape' || e.key === 'Esc') && input.value) { e.preventDefault(); clearSearch(); }
      });
      if (form) { form.addEventListener('submit', function (e) { e.preventDefault(); filter(true); goToGrid(); }); }
      window.addEventListener('pageshow', function () { filter(false); });
    }
    clearBtn.addEventListener('click', function () {
      clearSearch();
      if (tabs) { focusQuiet(tabs[tab]); }
    });

    applyTab();
    filter(false);

    // links that also switch the tab (nav "Models" / "Sale", the phone menu); the link itself goes to #arrivals
    doc.addEventListener('click', function (e) {
      if (!plainClick(e)) { return; }
      var a = closest(e.target, 'a[data-tab]');
      if (a) { setTab(a.getAttribute('data-tab')); }
    });

    site.tab = function () { return tab; };
    site.setTab = setTab;
    site.search = function (q) { if (input) { input.value = q == null ? '' : String(q); input.dispatchEvent(new Event('input', { bubbles: true })); } };
  })();

  /* ==========================================================================
     4  THE PHONE MENU: a button in the nav + a full-screen sheet (both hidden by css/ix.css on desktop)
     ========================================================================== */
  (function menu() {
    var nav = doc.querySelector('.stage > .nav') || doc.querySelector('.nav');
    var main = doc.querySelector('main');
    if (!nav) { return; }

    var burger = el('button', 'nav__burger');
    burger.type = 'button';
    burger.setAttribute('aria-label', 'Menu');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-controls', 'mnav');
    burger.innerHTML = '<svg viewBox="0 0 18 10" aria-hidden="true" focusable="false"><path d="M1 2H17M1 8H17"/></svg>';
    nav.appendChild(burger);

    var sheet = el('div', 'mnav');
    sheet.id = 'mnav';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Menu');
    var bar = el('div', 'mnav__bar', sheet);
    var logo = el('a', 'mnav__logo', bar);
    logo.href = '#hero';
    logo.setAttribute('aria-label', 'VAYRO');
    var mark = nav.querySelector('.nav__logo svg');
    if (mark) { logo.appendChild(mark.cloneNode(true)); } else { logo.textContent = 'VAYRO'; }
    var closeBtn = el('button', 'mnav__close', bar);
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close menu');
    closeBtn.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M1 1L11 11M11 1L1 11"/></svg>';
    var links = el('nav', 'mnav__links', sheet);
    links.setAttribute('aria-label', 'Menu');
    MENU.forEach(function (item, i) {
      var a = el('a', null, links);
      a.href = item[1];
      a.textContent = item[0];
      a.style.setProperty('--i', String(i));
      if (item[2]) { a.setAttribute('data-tab', item[2]); }
    });
    el('p', 'mnav__foot', sheet).textContent = 'V-01 · Move different.';
    doc.body.appendChild(sheet);

    var open = false, opener = null;                                  // opener: another button that opened it (the top bar's)
    function focusables() { return [].slice.call(sheet.querySelectorAll('a[href], button')); }
    function openMenu(from) {
      if (open) { return; }
      open = true;
      opener = from && from !== burger && from.focus ? from : null;
      sheet.scrollTop = 0;
      sheet.classList.add('is-open');
      root.classList.add('is-menu');
      burger.setAttribute('aria-expanded', 'true');
      if (main) { main.setAttribute('inert', ''); }
      focusQuiet(closeBtn);
    }
    // back = give the focus back to the button (not when a link of the menu takes the visitor somewhere else)
    function closeMenu(back) {
      if (!open) { return; }
      open = false;
      sheet.classList.remove('is-open');
      root.classList.remove('is-menu');
      burger.setAttribute('aria-expanded', 'false');
      if (main) { main.removeAttribute('inert'); }
      var to = opener && doc.contains(opener) && opener.getClientRects().length ? opener : burger;
      opener = null;
      if (back) { focusQuiet(to); } else if (sheet.contains(doc.activeElement)) { doc.activeElement.blur(); }
    }
    burger.addEventListener('click', function () { if (open) { closeMenu(true); } else { openMenu(null); } });
    closeBtn.addEventListener('click', function () { closeMenu(true); });
    sheet.addEventListener('click', function (e) {                    // a link: close, then the anchor does its job
      if (closest(e.target, 'a[href]')) { closeMenu(false); }
    });
    doc.addEventListener('keydown', function (e) {
      if (!open) { return; }
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeMenu(true); return; }
      if (e.key !== 'Tab') { return; }
      var f = focusables(), first = f[0], last = f[f.length - 1], at = doc.activeElement;
      if (!sheet.contains(at)) { e.preventDefault(); focusQuiet(e.shiftKey ? last : first); }
      else if (e.shiftKey && at === first) { e.preventDefault(); focusQuiet(last); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); focusQuiet(first); }
    });
    onChange(mqPhone, function () { if (mqPhone && !mqPhone.matches) { closeMenu(false); } });   // rotated / resized to the desktop layout

    site.menu = { open: function (from) { openMenu(from); }, close: function () { closeMenu(true); }, isOpen: function () { return open; } };
  })();
})();

/* VAYRO — "Good to know" accordion (#faq) and the newsletter form (#join).
   Classic script, no dependencies, no network. Does nothing if the sections are not on the page. */
(function () {
  'use strict';

  /* ---------- accordion: every question toggles its own answer (state = aria-expanded + .is-open on the item) ---------- */
  var faq = document.getElementById('faq');
  var btns = faq ? faq.querySelectorAll('.faq__btn') : [];
  var i;

  function bind(btn) {
    var item = btn.parentNode && btn.parentNode.parentNode;          /* button < h3 < .faq__item */
    if (!item || !item.classList) return;
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) item.classList.add('is-open'); else item.classList.remove('is-open');
    });
  }
  for (i = 0; i < btns.length; i++) bind(btns[i]);

  /* ---------- newsletter: validate, then swap the form for a confirmation in place. Nothing is sent or stored. ---------- */
  var form = document.querySelector('.join__form');
  var slot = form && form.parentNode;
  var input = form && form.querySelector('.join__input');
  var msg = form && form.querySelector('.join__msg');
  var done = slot && slot.querySelector('.join__done');
  var mail = done && done.querySelector('.join__done-mail');
  if (!form || !input || !msg || !done || !mail) return;

  var RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function fail(text) {
    msg.textContent = text;
    input.setAttribute('aria-invalid', 'true');
    slot.classList.add('has-error');
    input.focus();
  }
  function clear() {
    if (!slot.classList.contains('has-error')) return;
    slot.classList.remove('has-error');
    input.removeAttribute('aria-invalid');
    msg.textContent = '';
  }

  input.addEventListener('input', clear);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var value = (input.value || '').replace(/^\s+|\s+$/g, '');
    if (!value) { fail('Enter your e-mail address first.'); return; }
    if (value.length > 254 || !RE.test(value)) { fail('That does not look like an e-mail address.'); return; }
    clear();
    mail.textContent = value;
    form.classList.add('is-off');
    done.classList.add('is-on');
    try { done.focus({ preventScroll: true }); } catch (err) { done.focus(); }
  });
})();

/* VAYRO — the product panel of the carousel (#next): the details under the price line change with the colourway.
   js/showcase.js announces every change with its "vayro:show" event (detail: { cur, name }); the current colourway is
   also window.__show.get().
     · the colourway's line: data-desc on its <li class="show__slide">, faded like the price line
     · the size row (EU 40..46): toggle buttons (aria-pressed), one pressed; Left / Right / Home / End move the choice;
       the chosen size is exposed as data-size on the ADD TO CART button (a cart reads it there, nothing else changes)
     · "Size guide" / "Delivery and returns": the anchor goes to #faq, we open the question named in data-faq
     · the price line gets the grid's sale logic: a colourway whose card has data-sale shows the sale price with the old
       one struck through, in the grid's own markup (.ix-vh + .card__was); re-applied whenever showcase.js rewrites it
   Classic script, no dependencies, no network. Does nothing without the carousel. */
(function () {
  'use strict';

  var show = document.getElementById('show');
  if (!show) { return; }
  var slides = [].slice.call(show.querySelectorAll('.show__slide'));
  var cards = [].slice.call(document.querySelectorAll('.card'));
  var desc = show.querySelector('.show__desc');
  var sizesEl = show.querySelector('.show__sizes');
  var sizes = sizesEl ? [].slice.call(sizesEl.querySelectorAll('.show__size')) : [];
  var addBtn = show.querySelector('.show__add');
  var meta = show.querySelector('.show__meta');
  var links = [].slice.call(show.querySelectorAll('.show__link[data-faq]'));
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var i;

  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function reduced() { return !!(mqReduce && mqReduce.matches); }
  function focusQuiet(e) { if (!e) { return; } try { e.focus({ preventScroll: true }); } catch (err) { e.focus(); } }
  function current() {                                               // index of the selected colourway
    var s = window.__show && typeof window.__show.get === 'function' ? window.__show.get() : null;
    return s && typeof s.cur === 'number' ? s.cur : 0;
  }
  function cardOf(k) {                                               // the grid card of slide k (the sale lives there)
    var n = slides[k] ? trim(slides[k].getAttribute('data-name')).toLowerCase() : '';
    for (var j = 0; n && j < cards.length; j++) { if (trim(cards[j].getAttribute('data-name')).toLowerCase() === n) { return cards[j]; } }
    return null;
  }

  /* ---- the colourway's line ---- */
  var descTimer = 0;
  function setDesc(k, now) {
    if (!desc) { return; }
    var text = (slides[k] && slides[k].getAttribute('data-desc')) || '';
    clearTimeout(descTimer);
    if (now || reduced()) { desc.textContent = text; desc.classList.remove('is-swap'); return; }
    desc.classList.add('is-swap');                                   // same fade as the price line (css: .is-swap)
    descTimer = setTimeout(function () { desc.textContent = text; desc.classList.remove('is-swap'); }, 190);
  }

  /* ---- the sale price in the line "VAYRO V-01 NOIR | $139" -> "... | $111 ~~$139~~" ---- */
  function patchMeta() {
    if (!meta || meta.querySelector('.card__was')) { return; }        // nothing, or already done
    var k = current(), card = cardOf(k);
    var sale = card ? trim(card.getAttribute('data-sale')) : '';
    var price = slides[k] ? trim(slides[k].getAttribute('data-price')) : '';
    if (!sale || !price) { return; }
    var node = meta.lastChild;                                       // the price is the line's last text node
    while (node && !(node.nodeType === 3 && trim(node.nodeValue) === price)) { node = node.previousSibling; }
    if (!node) { return; }
    var frag = document.createDocumentFragment();
    var vh = document.createElement('span'); vh.className = 'ix-vh'; vh.textContent = 'Sale price '; frag.appendChild(vh);
    frag.appendChild(document.createTextNode(sale));
    var was = document.createElement('s'); was.className = 'card__was';
    var vh2 = document.createElement('span'); vh2.className = 'ix-vh'; vh2.textContent = 'was '; was.appendChild(vh2);
    was.appendChild(document.createTextNode(price));
    frag.appendChild(was);
    meta.replaceChild(frag, node);
  }
  var observed = false;
  if (meta && window.MutationObserver) {                             // showcase.js rewrites the line 190 ms into a turn
    try { new MutationObserver(function () { patchMeta(); }).observe(meta, { childList: true }); observed = true; } catch (err) { observed = false; }
  }

  /* ---- the size row ---- */
  var size = '';
  function setSize(k, focus) {
    if (!sizes.length) { return; }
    k = Math.max(0, Math.min(sizes.length - 1, k));
    for (var j = 0; j < sizes.length; j++) {
      var on = j === k;
      sizes[j].setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) { size = trim(sizes[j].getAttribute('data-size') || sizes[j].textContent); }
    }
    if (addBtn) { addBtn.setAttribute('data-size', size); }
    if (focus) { focusQuiet(sizes[k]); }
    var row = sizes[k].parentNode;                                   // phones: the row scrolls; keep the choice in view
    if (row && row.scrollWidth > row.clientWidth + 2) {
      var b = sizes[k].getBoundingClientRect(), r = row.getBoundingClientRect();
      var x = row.scrollLeft + (b.left - r.left) - (r.width - b.width) / 2;
      try { row.scrollTo({ left: x, behavior: reduced() ? 'auto' : 'smooth' }); } catch (err) { row.scrollLeft = x; }
    }
  }
  if (sizesEl && sizes.length) {
    sizesEl.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.show__size') : null;
      var k = b ? sizes.indexOf(b) : -1;
      if (k >= 0) { setSize(k, false); }
    });
    sizesEl.addEventListener('keydown', function (e) {               // arrows move the choice (and do not turn the carousel)
      if (e.altKey || e.ctrlKey || e.metaKey) { return; }
      var b = e.target && e.target.closest ? e.target.closest('.show__size') : null;
      if (!b) { return; }
      var k = sizes.indexOf(b), key = e.key, to;
      if (key === 'ArrowLeft' || key === 'Left') { to = k - 1; }
      else if (key === 'ArrowRight' || key === 'Right') { to = k + 1; }
      else if (key === 'Home') { to = 0; }
      else if (key === 'End') { to = sizes.length - 1; }
      else { return; }
      e.preventDefault();
      e.stopPropagation();
      setSize(to, true);                                             // setSize clamps to the row
    });
    var k0 = 0;
    for (i = 0; i < sizes.length; i++) { if (sizes[i].getAttribute('aria-pressed') === 'true') { k0 = i; break; } }
    setSize(k0, false);
  }

  /* ---- "Size guide" / "Delivery and returns": open that question; the anchor itself scrolls to #faq ---- */
  function openFaq(id) {
    var btn = id ? document.getElementById(id) : null;
    if (!btn) { return; }
    if (btn.getAttribute('aria-expanded') !== 'true') { btn.click(); }
    focusQuiet(btn);                                                 // keyboard users continue from the question
  }
  for (i = 0; i < links.length; i++) {
    (function (a) { a.addEventListener('click', function () { openFaq(a.getAttribute('data-faq')); }); })(links[i]);
  }

  /* ---- follow the carousel ---- */
  document.addEventListener('vayro:show', function (e) {
    var k = e && e.detail && typeof e.detail.cur === 'number' ? e.detail.cur : current();
    setDesc(k, false);
    if (!observed) { setTimeout(patchMeta, 230); }
  });
  setDesc(current(), true);
  patchMeta();
})();

/* ==========================================================================
   VAYRO — motion: reveal on first scroll into view, the giant words' scroll drift, and the two hover details that
   need a hand from script (the hero circle's scale, the nav underline mirrored onto the nav's clones in .nav-over).
   Styles: the MOTION block at the end of css/style.css (phones: css/mobile.css).
   Everything is visible at rest without this code: the hidden state exists only under html.js-rv, set here when
   IntersectionObserver is available and prefers-reduced-motion is off (a later switch to reduced motion shows
   everything at once). Transform + opacity only; reads batched before writes; passive listeners; will-change only
   while something moves. Classic script, works from file://.
   Debug API: window.__motion = { total(), revealed(), drift() }.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqHover = window.matchMedia ? window.matchMedia('(hover: hover)') : null;
  function reduced() { return !!(mqReduce && mqReduce.matches); }
  function onChange(mq, fn) {
    if (!mq) { return; }
    if (mq.addEventListener) { mq.addEventListener('change', fn); } else if (mq.addListener) { mq.addListener(fn); }
  }
  function q(sel, ctx) { return [].slice.call((ctx || doc).querySelectorAll(sel)); }
  var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
  var passive = false;
  try {
    window.addEventListener('m-test', null, Object.defineProperty({}, 'passive', { get: function () { passive = { passive: true }; return true; } }));
  } catch (e) { passive = false; }

  var api = { total: function () { return 0; }, revealed: function () { return 0; }, drift: function () { return []; } };
  window.__motion = api;

  var HAS_IO = 'IntersectionObserver' in window && 'IntersectionObserverEntry' in window;
  if (!HAS_IO || reduced()) { hoverBits(); return; }

  /* ==========================================================================
     1  REVEAL. Each target gets .rv (hidden under html.js-rv) and reveals once, with a delay --rvd:
        - a plain target is observed itself; targets that share a key and arrive in the same observer batch are
          staggered in reading order (grid tiles, FAQ items, the family, footer columns);
        - a group is one observed root that reveals a fixed list of elements with fixed delays (the carousel, the
          tech callouts: dot pops, leader draws, text fades, callout after callout; the join panel and its sneaker).
     ========================================================================== */
  var targets = [];
  var revealedN = 0;
  var io = null;

  function mark(el, cls, cfg) {
    if (!el || el._rv) { return; }
    el.classList.add('rv');
    if (cls) { el.classList.add(cls); }
    el._rv = cfg || {};
    targets.push(el);
  }
  function reveal(el, delay) {
    var c = el._rv;
    if (!c || c.done) { return; }
    c.done = true;
    revealedN++;
    delay = Math.max(0, Math.round(delay || 0));
    el.style.setProperty('--rvd', delay + 'ms');
    el.classList.add('is-in');
    el.classList.add('is-anim');
    setTimeout(function () { el.classList.remove('is-anim'); }, delay + 1200);
  }
  function group(rootEl, items) {                                   // items: [[el, delay, cls], ...]
    if (!rootEl || !items.length) { return; }
    var list = [];
    items.forEach(function (it) { if (it[0]) { mark(it[0], it[2] || '', {}); list.push(it); } });
    if (!list.length) { return; }
    rootEl._rvGroup = list;
    if (io) { io.observe(rootEl); }
  }
  function single(sel, key, stagger, cls) {
    q(sel).forEach(function (el) { mark(el, cls || '', { key: key || '', stagger: stagger || 0 }); if (io) { io.observe(el); } });
  }

  function onEntries(entries) {
    var batch = [], i, en;
    for (i = 0; i < entries.length; i++) {
      en = entries[i];
      if (en.isIntersecting || en.intersectionRatio > 0) { batch.push(en); }
    }
    if (!batch.length) { return; }
    batch.sort(function (a, b) {                                    // reading order: top, then left (rects come with the entries: no layout read)
      var ra = a.boundingClientRect, rb = b.boundingClientRect;
      return (ra.top - rb.top) || (ra.left - rb.left);
    });
    var count = {};
    for (i = 0; i < batch.length; i++) {
      var t = batch[i].target;
      io.unobserve(t);
      if (t._rvGroup) {
        var g = t._rvGroup;
        t._rvGroup = null;
        for (var k = 0; k < g.length; k++) { reveal(g[k][0], g[k][1]); }
      } else if (t._rv) {
        var key = t._rv.key || '', n = count[key] || 0;
        count[key] = n + 1;
        reveal(t, Math.min(n, 8) * (t._rv.stagger || 0));
      }
    }
  }

  try {
    io = new IntersectionObserver(onEntries, { rootMargin: '0px 0px 12% 0px', threshold: 0 });   // fires a little before the element enters
  } catch (e) { io = null; }

  if (io) {
    /* headings */
    single('.arrivals__title, .next__title, .sec__title', 'head', 0);
    /* the product grid: the tiles, staggered */
    single('.card__link', 'grid', 70);
    /* the carousel: its stage, then the name / price / button / dots */
    var show = doc.getElementById('show');
    if (show) { group(show, [[show.querySelector('.show__stage'), 0], [show.querySelector('.show__info'), 120]]); }
    /* the tech callouts, in sequence: dot pops, leader draws from the dot, text fades up; then the spec row */
    var stage = doc.querySelector('.tech__stage');
    if (stage) {
      var items = [], n;
      for (n = 1; n <= 4; n++) {
        var t0 = (n - 1) * 120;
        items.push([stage.querySelector('.tech__dot--' + n), t0, 'rv--pop']);
        items.push([stage.querySelector('.tech__lead--' + n), t0 + 100, n === 1 ? 'rv--sy' : 'rv--sx']);
        items.push([stage.querySelector('.tech__item--' + n), t0 + 320, '']);
      }
      group(stage, items);
    }
    single('.tech__spec', 'spec', 80);
    single('.tech__more', 'more', 0);
    /* about: the lead line by line, the copy, the family one by one */
    single('.about__lead > span', 'lead', 90);
    single('.about__copy', 'copy', 0);
    single('.about__item', 'family', 60);
    /* FAQ */
    single('.faq__intro', 'faq-intro', 0);
    single('.faq__item', 'faq', 70);
    /* join: the panel rises, the sneaker glides in from the right and settles */
    var panel = doc.querySelector('.join__panel');
    if (panel) { group(panel, [[panel, 0, ''], [panel.querySelector('.join__shoe'), 150, 'rv--x']]); }
    /* footer columns */
    single('.foot__brand, .foot__col', 'foot', 80);
  }

  if (io && targets.length) { root.classList.add('js-rv'); }

  api.total = function () { return targets.length; };
  api.revealed = function () { return revealedN; };

  /* ==========================================================================
     2  DRIFT: the giant words (BOUGHT IT, WORE IT IN, VAYRO) slide sideways with the scroll, from one end of their
        range to the other while their band crosses the viewport. The range is 3 % of the word's width, but never
        more than the word's bleed past the screen edge, so both ends stay cut by the screen.
        scroll -> one rAF per frame: the bands' rects are read first, the three transforms written after.
     ========================================================================== */
  var words = q('.bought__word, .wore__word, .foot__word .giant').map(function (w) {
    w.classList.add('m-drift');
    return { el: w, band: w.parentNode, lo: 0, hi: 0, on: false, x: 0 };
  });
  var ticking = false;

  function measureWords() {                                       // on load / resize: the range of each word (one layout)
    var vw = root.clientWidth, i, w, r;
    for (i = 0; i < words.length; i++) { words[i].el.style.transform = ''; }
    for (i = 0; i < words.length; i++) {
      w = words[i];
      r = w.el.getBoundingClientRect();
      var amp = r.width * 0.03;
      w.lo = -Math.max(0, Math.min(amp, (r.right - vw) - 1));    // slides left: the right end must stay past the edge
      w.hi = Math.max(0, Math.min(amp, (-r.left) - 1));           // slides right: the left end must stay past the edge
    }
  }
  function updateWords() {
    ticking = false;
    var vh = window.innerHeight || root.clientHeight, i, w, rects = [];
    for (i = 0; i < words.length; i++) { w = words[i]; rects[i] = w.on ? w.band.getBoundingClientRect() : null; }   // reads
    for (i = 0; i < words.length; i++) {                                                                               // writes
      w = words[i];
      if (!rects[i]) { continue; }
      var p = (vh - rects[i].top) / (vh + rects[i].height);
      p = p < 0 ? 0 : (p > 1 ? 1 : p);
      var x = w.lo + p * (w.hi - w.lo);
      if (Math.abs(x - w.x) < 0.05) { continue; }
      w.x = x;
      w.el.style.transform = 'translate3d(' + x.toFixed(2) + 'px, 0, 0)';
    }
  }
  function tick() { if (!ticking) { ticking = true; raf(updateWords); } }
  var bandIo = null;
  if (words.length) {
    try {
      bandIo = new IntersectionObserver(function (entries) {        // on screen: promoted and driven; off screen: left alone
        for (var i = 0; i < entries.length; i++) {
          var en = entries[i];
          for (var k = 0; k < words.length; k++) {
            if (words[k].band === en.target) {
              words[k].on = en.isIntersecting || en.intersectionRatio > 0;
              words[k].el.classList.toggle('is-drift', words[k].on);
            }
          }
        }
        tick();
      }, { rootMargin: '20px 0px', threshold: 0 });
      words.forEach(function (w) { bandIo.observe(w.band); });
    } catch (e) { bandIo = null; }
    if (bandIo) {
      measureWords();
      window.addEventListener('scroll', tick, passive);
      window.addEventListener('resize', function () { measureWords(); tick(); });
      window.addEventListener('load', function () { measureWords(); tick(); });
      tick();
    }
  }
  api.drift = function () { return words.map(function (w) { return { lo: +w.lo.toFixed(1), hi: +w.hi.toFixed(1), x: +w.x.toFixed(1), on: w.on }; }); };

  /* reduced motion switched on while the page is open: everything visible, the words at rest */
  onChange(mqReduce, function (e) {
    if (!e.matches) { return; }
    root.classList.remove('js-rv');
    if (io) { io.disconnect(); }
    if (bandIo) { bandIo.disconnect(); }
    words.forEach(function (w) { w.on = false; w.el.classList.remove('is-drift'); w.el.style.transform = ''; });
  });

  hoverBits();

  /* ==========================================================================
     3  HOVER (real pointers only; the CSS lives under @media (hover: hover)):
        - the hero circle scales by 1.03 while the mouse is on its button (released at once on a press, so the swap
          flies from the circle's true place);
        - the nav underline: the nav's clones over the panel (.nav-over, js/hero.js) cover the real links, so the
          hovered link's state is mirrored onto them.
     ========================================================================== */
  function hoverBits() {
    if (!mqHover || !mqHover.matches || !window.PointerEvent) { return; }
    var btn = doc.querySelector('.hero__next');
    var circle = doc.querySelector('.hero__circle');
    var outTimer = 0;
    if (btn && circle) {
      btn.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse' || reduced()) { return; }
        clearTimeout(outTimer);
        circle.classList.remove('is-snap'); circle.classList.remove('is-out');
        circle.classList.add('is-hover');
      });
      btn.addEventListener('pointerleave', function () {
        if (!circle.classList.contains('is-hover')) { return; }
        circle.classList.remove('is-hover');
        circle.classList.add('is-out');
        clearTimeout(outTimer);
        outTimer = setTimeout(function () { circle.classList.remove('is-out'); circle.classList.remove('is-snap'); }, 500);
      });
      btn.addEventListener('pointerdown', function () {
        circle.classList.add('is-snap');
        circle.classList.remove('is-hover');
        circle.classList.remove('is-out');
      });
    }
    var real = q('.stage > .nav .nav__links a');
    var clones = q('.nav-over .nav__links span');                 // two copies (black ink, white ink), same order
    var n = real.length;
    if (n && clones.length === 2 * n) {
      real.forEach(function (a, i) {
        var pair = [clones[i], clones[i + n]];
        a.addEventListener('pointerenter', function () { pair[0].classList.add('is-hover'); pair[1].classList.add('is-hover'); });
        a.addEventListener('pointerleave', function () { pair[0].classList.remove('is-hover'); pair[1].classList.remove('is-hover'); });
      });
    }
  }
})();

/* ==========================================================================
   SAME-PAGE LINKS: a link to the section that is already in the address bar (#faq, then #faq again) does not
   scroll in browsers, so "Models" after "Sale", or the second FAQ link, would do nothing. Scroll to it ourselves.
   Runs after every other click handler (menus close, tabs switch first) and only for a plain, not-cancelled click.
   ========================================================================== */
(function () {
  'use strict';
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
    var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) { return; }
    var href = a.getAttribute('href');
    if (href.length < 2 || href !== window.location.hash) { return; }
    var t = document.getElementById(href.slice(1));
    if (!t) { return; }
    e.preventDefault();
    try { t.scrollIntoView({ behavior: mq && mq.matches ? 'auto' : 'smooth', block: 'start' }); } catch (err) { t.scrollIntoView(); }
  });
})();
