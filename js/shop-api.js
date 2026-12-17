/* ==========================================================================
   VAYRO: shop-api.js, the link between the frontend and the backend.

   index.html loads only this file. It:
     1. asks the server for the products:  GET /api/products  (server.py reads them from shop.db)
     2. writes their names, prices and sale prices into the page
     3. then starts the other scripts of the site (they read the prices from the page)
   If there is no server (for example on Vercel or when index.html is opened as a file), step 1 fails,
   the page keeps the products written in index.html, and step 3 still runs.

   It also gives two functions to the rest of the site:
     shopApi.register(name, email, password)  -> POST /api/register  (used by register.html)
     shopApi.saveOrder(order)                 -> POST /api/orders    (called by js/cart.js after PLACE ORDER)
   ========================================================================== */
(function () {
  'use strict';

  // the other scripts of the site, in the order they must run
  var SITE_SCRIPTS = ['js/hero.js', 'js/showcase.js', 'js/site.js', 'js/cart.js',
                      'js/topbar.js', 'js/quickview.js', 'js/size.js'];
  var USER_KEY = 'vayro.user';   // the registered user is remembered in localStorage

  /* ---------- 1. GET the products from the backend ---------- */
  function loadProducts() {
    var slow = new Promise(function (resolve, reject) {          // do not wait more than 3 seconds
      setTimeout(function () { reject(new Error('Too slow')); }, 3000);
    });
    var ask = fetch('/api/products')
      .then(function (res) {
        if (!res.ok) { throw new Error('No server'); }
        return res.json();
      });
    return Promise.race([ask, slow]);
  }

  /* ---------- 2. put every product on the page ---------- */
  function showProducts(products) {
    if (!Array.isArray(products)) { throw new Error('Wrong answer'); }
    products.forEach(function (p) {
      // the card in the NEW ARRIVALS / SALE grid
      var card = document.querySelector('.card[data-name="' + p.name + '"]');
      var priceEl = card && card.querySelector('.card__price');
      if (priceEl) {
        priceEl.textContent = '$' + p.price;
        if (p.sale_price) { card.setAttribute('data-sale', '$' + p.sale_price); }
        else { card.removeAttribute('data-sale'); }
      }
      // the slide in the V-01 carousel
      var slide = document.querySelector('.show__slide[data-name="' + p.name + '"]');
      if (slide) {
        slide.setAttribute('data-price', '$' + p.price);
        if (p.description) { slide.setAttribute('data-desc', p.description); }
      }
    });
    document.documentElement.setAttribute('data-products', 'database');
    console.log('VAYRO: ' + products.length + ' products loaded from the database');
  }

  /* ---------- a registered user sees "Hi, name" in the menus instead of "Register" ---------- */
  function showUser() {
    var me = currentUser();
    if (!me) { return; }
    var links = document.querySelectorAll('a[href="register.html"]');
    for (var i = 0; i < links.length; i++) {
      if (links[i].closest('.foot')) { continue; }   // the footer keeps "Create an account"
      links[i].textContent = 'Hi, ' + me.name.split(' ')[0];
    }
  }

  /* ---------- 3. start the rest of the site ---------- */
  function startSite() {
    var left = SITE_SCRIPTS.length;
    SITE_SCRIPTS.forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;                       // keep the order: hero.js first, size.js last
      s.onload = s.onerror = function () {
        left--;
        if (left === 0) { showUser(); }      // the phone menu is built by js/site.js: rename its link too
        // some scripts wait for the "load" event; if the page has already loaded, send it again for them
        if (left === 0 && document.readyState === 'complete') { window.dispatchEvent(new Event('load')); }
      };
      document.body.appendChild(s);
    });
  }

  if (document.getElementById('hero')) {     // only on the shop page (index.html), not on register.html
    showUser();

    loadProducts()
      .then(showProducts)
      .catch(function () { console.log('VAYRO: no server, using the products from index.html'); })
      .then(startSite);
  }

  /* ---------- helper: send JSON to the backend ---------- */
  var NO_SERVER = 'The server is not running. Start it with: python3 server.py';
  function postJSON(url, data) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).catch(function () { throw new Error(NO_SERVER); })        // no answer at all
      .then(function (res) {
        return res.json()
          .catch(function () { throw new Error(NO_SERVER); })      // the answer is not JSON: no backend here
          .then(function (body) {
            if (!res.ok) { throw new Error(body.error || 'Something went wrong'); }
            return body;
          });
      });
  }

  /* ---------- POST /api/register ---------- */
  function register(name, email, password) {
    return postJSON('/api/register', { name: name, email: email, password: password })
      .then(function (user) {
        try { localStorage.setItem(USER_KEY, JSON.stringify({ name: user.name, email: user.email })); }
        catch (e) { /* private mode: the account is saved, the browser just will not remember it */ }
        return user;
      });
  }

  /* ---------- POST /api/orders ---------- */
  // order = the totals object of js/cart.js: { no, addr: { email, ... }, lines: [{ k, size, qty }] }
  function saveOrder(order) {
    if (!order || !Array.isArray(order.lines)) { return Promise.resolve(); }   // never break the checkout
    var user = currentUser();
    var data = {
      order_no: order.no,
      email: user ? user.email : (order.addr && order.addr.email) || '',
      items: order.lines.map(function (l) { return { name: l.k, size: l.size, qty: l.qty }; })
    };
    return postJSON('/api/orders', data)
      .then(function (r) { console.log('VAYRO: order ' + r.order_no + ' saved in the database'); })
      .catch(function () { console.log('VAYRO: no server, the order was not saved'); });
  }

  /* ---------- the signed-in user (kept in localStorage) ---------- */
  function currentUser() {
    try {
      var u = JSON.parse(localStorage.getItem(USER_KEY));
      return u && typeof u.name === 'string' && typeof u.email === 'string' ? u : null;
    } catch (e) { return null; }
  }
  function logout() {
    try { localStorage.removeItem(USER_KEY); } catch (e) { /* nothing to remove */ }
  }

  window.shopApi = { register: register, saveOrder: saveOrder, currentUser: currentUser, logout: logout };
})();
