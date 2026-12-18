-- VAYRO shop database (SQLite)
-- server.py runs this file once, when shop.db does not exist yet.

-- Table 1: my products (sneakers)
CREATE TABLE products (
    id          INTEGER PRIMARY KEY,   -- unique number of the product
    name        TEXT NOT NULL UNIQUE,  -- colourway, e.g. "Rose"
    price       INTEGER NOT NULL,      -- price in dollars
    sale_price  INTEGER,               -- sale price, empty (NULL) = no sale
    image       TEXT NOT NULL,         -- picture file
    description TEXT                   -- short text about the colour
);

-- Table 2: users who registered
CREATE TABLE users (
    id            INTEGER PRIMARY KEY,   -- unique number of the user
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,  -- one account per e-mail
    password_hash TEXT NOT NULL          -- the password is saved as a hash, never as plain text
);

-- Table 3: orders (one row = one sneaker in an order)
CREATE TABLE orders (
    id         INTEGER PRIMARY KEY,   -- unique number of the row
    order_no   TEXT NOT NULL,         -- order number the customer sees, e.g. VY-7K2QXA
    user_id    INTEGER,               -- who bought it (empty = guest)
    product_id INTEGER NOT NULL,      -- which sneaker
    size       INTEGER NOT NULL,      -- EU size 40-46
    quantity   INTEGER NOT NULL,      -- how many pairs
    price      INTEGER NOT NULL,      -- price of one pair when it was bought
    FOREIGN KEY (user_id)    REFERENCES users(id),     -- link: orders -> users
    FOREIGN KEY (product_id) REFERENCES products(id)   -- link: orders -> products
);

-- My 8 products
INSERT INTO products (name, price, sale_price, image, description) VALUES
('Rose',  129, NULL, 'assets/shoes/rose.webp',  'Dusty rose shell, tonal mesh, clear air. The launch colour.'),
('Noir',  129, 103,  'assets/shoes/noir.webp',  'Matte black shell, tonal mesh, smoked air units.'),
('Sky',   139, NULL, 'assets/shoes/sky.webp',   'Powder-blue shell, white mesh, clear air. Light on the eye.'),
('Volt',  139, 111,  'assets/shoes/volt.webp',  'Lime shell on white mesh, clear air. Built to be seen.'),
('Racer', 149, 119,  'assets/shoes/racer.webp', 'Deep red shell, black mesh, smoked air. The track colour.'),
('Sand',  149, NULL, 'assets/shoes/sand.webp',  'Sand shell on oat mesh, amber-tinted air. Goes with everything.'),
('Steel', 159, 127,  'assets/shoes/steel.webp', 'Steel-grey shell, silver mesh, clear air. The quiet one.'),
('Blush', 159, NULL, 'assets/shoes/blush.webp', 'Blush shell on rose mesh, tinted air. Warmer than Rose.');
