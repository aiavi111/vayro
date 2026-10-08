# VAYRO — V-01 sneaker store

**Live:** https://aiavi111.github.io/vayro/

A one-page store for the VAYRO V-01 sneaker in eight colourways. Plain HTML, CSS and JavaScript: no framework, no build step, no CDN, no network requests. It works from a web server and straight from `file://`.

## Run it

```bash
python3 -m http.server 8765
```

Then open http://127.0.0.1:8765/. Double-clicking `index.html` works too.

## What is on the page

- **Hero.** Click the circle in the bottom-right corner (it shows the next colourway) and the sneaker swaps with a short animation. Scrolling just scrolls.
- **Top bar.** Once the hero has scrolled away, a slim bar with the logo, the sections, search and the bag icon takes over. It slides away while the page scrolls down and comes back on any scroll up.
- **New arrivals / Sale.** A grid of the eight colourways with a sale tab, live search, a quick view, a wishlist heart and "+ BAG" on every card.
- **The V-01 carousel.** The selected colourway with its neighbours, colour dots (thumbnails on phones), swipe and keyboard control, sizes, BUY NOW and ADD TO CART.
- **Technology, About, Size guide, FAQ and newsletter** sections, plus the footer.
- **Demo shop.** A full bag (sizes, quantities, save for later, undo, "You may also like"), promo codes, free-delivery progress, BUY NOW for a single pair, and a three-step checkout that ends with a demo order number. Nothing is charged and nothing is sent.
- **Phones.** A separate layout with a menu, bottom sheets and 44 px touch targets.

Demo promo codes: `MOVEDIFFERENT` (10 % off) and `V01FRIENDS` ($20 off orders over $100).

## Files

| path | what |
|---|---|
| `index.html` | markup and all copy: hero text, product names, prices |
| `css/styles.css` | desktop layout, on a 1440 px design grid |
| `css/mobile.css` | phone, portrait and landscape-phone layout |
| `js/hero.js` | the hero's click-to-swap animation (Web Animations API) |
| `js/showcase.js` | the colourway carousel |
| `js/site.js` | grid tabs, search, phone menu, FAQ, newsletter, product panel, reveal motion |
| `js/cart.js` | the bag, "Added to bag" panel, promo codes, BUY NOW, checkout |
| `js/topbar.js` | the sticky top bar that hides on scroll down |
| `js/quickview.js` | quick view and wishlist |
| `js/size.js` | the size guide's foot-length helper |
| `assets/shoes/` | the sneaker images (full size, 640 px grid copies, blurred copies for the carousel) |
| `assets/logo/` | logo, mark and favicon |
| `assets/fonts/` | Inter, Inter Tight and Montserrat, self-hosted, with their OFL licences |
| `tools/build_site.py` | optional: builds a single self-contained HTML file into `dist/` |

## Single-file build

```bash
python3 tools/build_site.py
```

This writes `dist/vayro-site.html` (everything inlined) and `dist/vayro-site.zip`. Pillow is optional: with it, the hero images are re-encoded a little smaller.

## Common edits

- **Names, prices, copy.** `index.html`. A sale price lives in the card's `data-sale`.
- **Promo codes, free-delivery threshold, shipping prices.** The constants at the top of `js/cart.js`.
- **Hero swap speed.** `DUR` at the top of `js/hero.js`.
- **Top bar hide sensitivity.** `DOWN` and `UP` (pixels of steady scrolling) in `js/topbar.js`.
- The desktop grid is laid out for exactly eight products (`.card--r1c1` … `.card--r2c4` in `css/styles.css`).

## Notes

- The cart keeps its state in `localStorage` (`vayro.bag.v1`). When storage is blocked it works in memory for the visit.
- Tested in Chrome on desktop and in phone emulation. Not yet tested on real Safari, Firefox or a real phone.
- Test hooks are left in for QA: `window.__bag`, `window.__checkout`, `window.__topbar`, `window.__hero`, `window.__show`, `window.__site`.
