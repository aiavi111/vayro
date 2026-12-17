# VAYRO — my online sneaker shop

**Live site:** https://vayro-two.vercel.app/
**Code:** https://github.com/aiavi111/vayro

---

## 1. My shop

VAYRO is my online shop for one sneaker, the **VAYRO V-01**, in **8 colourways**:

| # | Colourway | Price | Sale price |
|---|---|---|---|
| 1 | Rose  | $139 | — |
| 2 | Noir  | $139 | $111 |
| 3 | Sky   | $149 | — |
| 4 | Volt  | $149 | $119 |
| 5 | Racer | $159 | $127 |
| 6 | Sand  | $159 | — |
| 7 | Steel | $169 | $135 |
| 8 | Blush | $169 | — |

On the page you can change the colour of the big sneaker, look at all the products in the **New arrivals / Sale** grid,
search, open a quick view, pick your size, put pairs in the bag and go through a demo checkout.
You can also **create an account** on `register.html`.

**My extra feature: the size finder.** In the *Size guide* section you type the length of your foot in cm
and the page tells you your EU size (`js/size.js`).

### Files

| File | What it does |
|---|---|
| `index.html` | the shop page |
| `register.html` | the sign-up form |
| `css/style.css` | my design (desktop), `css/mobile.css` is for phones |
| `js/shop-api.js` | the link to the backend: gets the products, sends registrations and orders |
| `js/cart.js`, `js/site.js`, ... | the bag, checkout, search, carousel and other parts of the page |
| `server.py` | the backend (Python) |
| `database.sql` | the 3 tables and my 8 products |
| `queries.sql` | my 4 SQL queries |
| `images/diagram.png`, `images/database.png` | my diagrams (made on excalidraw.com and dbdiagram.io) |

### How to run it

```bash
python3 server.py
```

Then open http://127.0.0.1:8000. The first time, `server.py` creates `shop.db` from `database.sql`.
If you change `database.sql`, delete `shop.db` and start the server again to make a new database.
No libraries need to be installed: only Python.

---

## 2. How it works: Frontend → Backend → Database

![Frontend, backend and database](images/diagram.png)

The **frontend** (the pages in the browser) asks the **backend** (`server.py`) for data with `fetch()`, for example `GET /api/products`.
The backend gets the data from the **database** (`shop.db`) with SQL and sends it back as JSON, so the prices on my page come from the database.

| Frontend asks | Backend does | Database |
|---|---|---|
| `GET /api/products` (when the page opens) | `SELECT * FROM products` | gives the 8 products |
| `POST /api/register` (Create account button) | `INSERT INTO users ...` | saves a new user |
| `POST /api/orders` (Place order button) | `INSERT INTO orders ...` | saves the order |

---

## 3. Database

![VAYRO database](images/database.png)

The tables are in `database.sql`. The same schema for dbdiagram.io is in `docs/database.dbml` (paste it on the site to see the picture).

- **products**: my 8 sneakers (name, price, sale price, picture, description)
- **users**: people who registered (name, e-mail, password hash)
- **orders**: what was bought: which user, which sneaker, size, quantity, price

**Why do I need 3 tables and not 1?**
Every table keeps one kind of thing. A product is written only once in `products`. If 100 people buy Noir,
I don't copy the name and price 100 times: every order just keeps `product_id = 2`.

**What is a primary key in my database?**
It is the `id` column in every table. It is a unique number for every row, for example the Rose sneaker is `products.id = 1`,
so two rows can never be mixed up, even if two users have the same name.

**How are my tables linked?**
`orders` has two foreign keys: `orders.user_id → users.id` and `orders.product_id → products.id`.
It is one-to-many: one user can make many orders, and one sneaker can be in many orders.

---

## 4. SQL

These are my 4 queries (also in `queries.sql`). I tested them on `shop.db`.

**1. All my sneakers, from the most expensive to the cheapest**
```sql
SELECT name, price FROM products ORDER BY price DESC;
```

**2. Only the sneakers on sale, and how much you save**
```sql
SELECT name, price, sale_price, price - sale_price AS you_save
FROM products
WHERE sale_price IS NOT NULL;
```
Result: Noir saves $28, Volt $30, Racer $32, Steel $34.

**3. Put the Sky colourway on sale for $129**
```sql
UPDATE products SET sale_price = 129 WHERE name = 'Sky';
```
After this, reload the page: Sky shows $129 in the Sale tab, because the page gets the prices from the database.

**4. Every order with the customer and the sneaker (JOIN)**
```sql
SELECT orders.order_no, users.name AS customer, products.name AS sneaker,
       orders.size, orders.quantity, orders.price * orders.quantity AS total
FROM orders
JOIN users    ON orders.user_id    = users.id
JOIN products ON orders.product_id = products.id;
```

---

## 5. In my words

**1. What is the frontend in my project?**
It is everything the customer sees and clicks in the browser: `index.html`, `register.html`, my CSS and the JavaScript.
For example, the colour change of the big sneaker and the bag are frontend.

**2. What is the backend in my project?**
It is `server.py`. It runs on the computer, not in the browser. It sends the website files and answers the requests
`/api/products`, `/api/register` and `/api/orders`. The customer never sees it.

**3. Why does my shop need a database?**
Without a database the products are only written in the HTML, and new users and orders are lost when you close the page.
The database keeps them. If I change a price in the database, the price on the site changes too, without editing the HTML.

**4. What happens when I click "Create account"?**
`register.html` checks the form. Then `shop-api.js` sends the name, e-mail and password to `POST /api/register`.
`server.py` makes a hash of the password and runs `INSERT INTO users`. If the e-mail is already in the table, it answers
"This e-mail is already registered", because `email` is `UNIQUE`.

**5. What was the hardest part, and what did I learn?**
The hardest part was to connect the page to the server: the page must get the prices first and start the other scripts after that.
I learned how the frontend, the backend and the database talk to each other with requests, JSON and SQL.

---

### Bonus

- The server runs, and the products come from the database (`python3 server.py`, then change a price in `shop.db`).
- Registration works and saves users in the `users` table.
- Orders from the checkout are saved in the `orders` table.
- My extra feature: the size finder in the Size guide (`js/size.js`).
