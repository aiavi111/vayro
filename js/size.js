/* ==========================================================================
   VAYRO — the size guide (#size, branch "sizeperf"). Loaded after js/site.js.
     · the "find my size" helper: a foot length in cm (20..32, step .1) picks the first row of the table whose
       data-cm covers it, fills that row black (.is-hit, aria-current) and writes "Your size: EU 42" (+ UK / US)
       into a polite live region. The table in index.html is the only data: edit the rows, the helper follows.
     · the phone menu (built by js/site.js) gets a "Size guide" link before "Good to know", in page order.
     · on phones the table scrolls sideways inside its own box: that box is made keyboard-focusable only while it
       actually overflows (on desktop the table fits and is not a tab stop).
     · reveal: the helper column and the table fade up like the rest of the page when the motion code is on
       (html.js-rv, js/site.js "motion"); nothing is hidden without it or with reduced motion.
   Classic script, no dependencies, no network; does nothing when the section is missing.
   Debug API: window.__size = { find(cm), set(cm) }.
   ========================================================================== */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var sec = doc.getElementById('size');
  var api = { find: function () { return null; }, set: function () {} };
  window.__size = api;
  if (!sec) { return; }

  var MIN = 20, MAX = 32;
  var HINT = 'Type your foot length above.';
  var RANGE = 'Enter a length from ' + MIN + ' to ' + MAX + ' cm.';

  function el(tag, cls, parent, text) {
    var e = doc.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = text; }
    if (parent) { parent.appendChild(e); }
    return e;
  }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }

  /* ---- the phone menu: one more link, in page order (the menu's own click / focus code finds it by delegation) ---- */
  (function menuLink() {
    var list = doc.querySelector('.mnav__links');
    if (!list || list.querySelector('a[href="#size"]')) { return; }
    var a = el('a', null, null, 'Size guide');
    a.href = '#size';
    list.insertBefore(a, list.querySelector('a[href="#faq"]'));     // null -> appended at the end
    var links = list.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) { links[i].style.setProperty('--i', String(i)); }   // the stagger order
  })();

  /* ---- the table ---- */
  var rows = [].slice.call(sec.querySelectorAll('.size__table tbody tr[data-cm]')).map(function (tr) {
    var c = tr.cells;
    return {
      tr: tr,
      eu: trim(tr.getAttribute('data-eu') || (c[0] && c[0].textContent)),
      cm: parseFloat(tr.getAttribute('data-cm')),
      uk: trim(c[1] && c[1].textContent),
      men: trim(c[2] && c[2].textContent),
      women: trim(c[3] && c[3].textContent)
    };
  }).filter(function (r) { return isFinite(r.cm) && r.eu; });
  rows.sort(function (a, b) { return a.cm - b.cm; });

  function find(cm) {
    if (typeof cm !== 'number' || !isFinite(cm) || cm < MIN || cm > MAX) { return null; }
    cm = Math.round(cm * 10) / 10;
    for (var i = 0; i < rows.length; i++) { if (cm <= rows[i].cm + 1e-9) { return rows[i]; } }
    return null;
  }
  api.find = function (cm) { var r = find(+cm); return r ? { eu: r.eu, uk: r.uk, men: r.men, women: r.women, cm: r.cm } : null; };

  /* ---- the scroll box: a tab stop only while it scrolls ---- */
  var box = sec.querySelector('.size__scroll');
  function checkBox() {
    if (!box) { return; }
    if (box.scrollWidth > box.clientWidth + 1) { box.setAttribute('tabindex', '0'); } else { box.removeAttribute('tabindex'); }
  }
  checkBox();
  window.addEventListener('resize', checkBox);
  window.addEventListener('load', checkBox);

  /* ---- the helper ---- */
  var tool = sec.querySelector('.size__tool');
  var input = sec.querySelector('.size__input');
  var out = sec.querySelector('.size__out');
  if (tool && input && out && rows.length) {
    while (out.firstChild) { out.removeChild(out.firstChild); }
    el('span', 'sec__label size__k', out, 'Your size');
    el('span', 'ix-vh', out, ': ');
    var euEl = el('span', 'size__eu', out, '—');
    el('span', 'ix-vh', out, '. ');
    var altEl = el('span', 'size__alt', out, HINT);
    tool.hidden = false;
    checkBox();

    var last = null;
    var render = function () {
      var raw = trim(input.value).replace(',', '.');
      var bad = !!(input.validity && input.validity.badInput);
      var n = raw === '' ? NaN : parseFloat(raw);
      var hit = null, eu = '—', alt = HINT, invalid = false;
      if (raw === '' && !bad) {
        alt = HINT;
      } else if (bad || !isFinite(n) || n < MIN || n > MAX) {
        alt = RANGE;
        invalid = true;
      } else {
        hit = find(n);
        if (hit) {
          eu = 'EU ' + hit.eu;
          alt = 'UK ' + hit.uk + ', US men ' + hit.men + ', US women ' + hit.women;
        } else {
          alt = 'Longer than ' + rows[rows.length - 1].cm.toFixed(1) + ' cm: EU ' + rows[rows.length - 1].eu + ' is the largest V-01.';
        }
      }
      if (invalid) { input.setAttribute('aria-invalid', 'true'); } else { input.removeAttribute('aria-invalid'); }
      if (hit !== last) {
        if (last) { last.tr.classList.remove('is-hit'); last.tr.removeAttribute('aria-current'); }
        if (hit) { hit.tr.classList.add('is-hit'); hit.tr.setAttribute('aria-current', 'true'); }
        last = hit;
      }
      if (hit) { out.classList.add('is-on'); } else { out.classList.remove('is-on'); }
      if (euEl.textContent !== eu) { euEl.textContent = eu; }
      if (altEl.textContent !== alt) { altEl.textContent = alt; }
    };
    // the answer is written 160 ms after the last keystroke, so a screen reader hears the length the visitor
    // stopped at, not every digit on the way (change / Enter write it at once)
    var timer = 0;
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(render, 160); });
    input.addEventListener('change', function () { clearTimeout(timer); render(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { clearTimeout(timer); render(); } });
    if (input.value) { render(); }                                    // a value restored by the browser (back / forward)
    api.set = function (cm) { input.value = cm == null ? '' : String(cm); clearTimeout(timer); render(); };
  }

  /* ---- reveal (only when the page's motion code has switched it on) ---- */
  var targets = [sec.querySelector('.size__intro'), box].filter(Boolean);
  if (root.classList.contains('js-rv') && 'IntersectionObserver' in window && targets.length) {
    var io = null;
    try {
      io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var en = entries[i];
          if (!(en.isIntersecting || en.intersectionRatio > 0)) { continue; }
          var t = en.target;
          io.unobserve(t);
          t.style.setProperty('--rvd', (t === box ? 120 : 0) + 'ms');
          t.classList.add('is-in');
          t.classList.add('is-anim');
          (function (tt) { setTimeout(function () { tt.classList.remove('is-anim'); }, 1400); })(t);
        }
      }, { rootMargin: '0px 0px 12% 0px', threshold: 0 });
    } catch (err) { io = null; }
    if (io) { targets.forEach(function (t) { t.classList.add('rv'); io.observe(t); }); }
  }
})();
