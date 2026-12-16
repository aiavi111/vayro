-- VAYRO shop database (SQLite)
-- 3 tables: products, users, orders.
-- server.py runs this file once, when shop.db does not exist yet.

-- 1. PRODUCTS: the 8 colourways of the VAYRO V-01 sneaker
CREATE TABLE products (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,  -- primary key: a unique number for every product
    name        TEXT    NOT NULL UNIQUE,            -- colourway name, for example "Rose"
    price       INTEGER NOT NULL,                   -- full price in dollars
    sale_price  INTEGER,                            -- sale price in dollars, NULL = not on sale
    image       TEXT    NOT NULL,                   -- picture file in assets/shoes/
    description TEXT
);

-- 2. USERS: people who registered on register.html
CREATE TABLE users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,             -- one account per e-mail
    password_hash TEXT NOT NULL,                    -- we never keep the real password
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. ORDERS: one row = one product in one order
CREATE TABLE orders (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no   TEXT    NOT NULL,                    -- the number the customer sees, for example VY-7K2QXA
    user_id    INTEGER REFERENCES users(id),         -- foreign key -> users.id (NULL = guest)
    product_id INTEGER NOT NULL REFERENCES products(id), -- foreign key -> products.id
    size       INTEGER NOT NULL,                    -- EU size 40..46
    quantity   INTEGER NOT NULL DEFAULT 1,
    price      INTEGER NOT NULL,                    -- price of one pair at the moment of the order
    created_at TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- My products
INSERT INTO products (name, price, sale_price, image, description) VALUES
('Rose',  139, NULL, 'assets/shoes/rose.webp',  'Dusty rose shell, tonal mesh, clear air. The launch colour.'),
('Noir',  139, 111,  'assets/shoes/noir.webp',  'Matte black shell, tonal mesh, smoked air units.'),
('Sky',   149, NULL, 'assets/shoes/sky.webp',   'Powder-blue shell, white mesh, clear air. Light on the eye.'),
('Volt',  149, 119,  'assets/shoes/volt.webp',  'Lime shell on white mesh, clear air. Built to be seen.'),
('Racer', 159, 127,  'assets/shoes/racer.webp', 'Deep red shell, black mesh, smoked air. The track colour.'),
('Sand',  159, NULL, 'assets/shoes/sand.webp',  'Sand shell on oat mesh, amber-tinted air. Goes with everything.'),
('Steel', 169, 135,  'assets/shoes/steel.webp', 'Steel-grey shell, silver mesh, clear air. The quiet one.'),
('Blush', 169, NULL, 'assets/shoes/blush.webp', 'Blush shell on rose mesh, tinted air. Warmer than Rose.');
