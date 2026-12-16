-- 4 SQL queries for my VAYRO shop (run them on shop.db)

-- 1. All my sneakers, from the most expensive to the cheapest
SELECT name, price FROM products ORDER BY price DESC;

-- 2. Only the sneakers that are on sale, and how much you save
SELECT name, price, sale_price, price - sale_price AS you_save
FROM products
WHERE sale_price IS NOT NULL;

-- 3. Put the Sky colourway on sale for $129
UPDATE products SET sale_price = 129 WHERE name = 'Sky';

-- 4. Every order with the customer's name and the sneaker (JOIN of the 3 tables)
SELECT orders.order_no, users.name AS customer, products.name AS sneaker,
       orders.size, orders.quantity, orders.price * orders.quantity AS total
FROM orders
JOIN users    ON orders.user_id    = users.id
JOIN products ON orders.product_id = products.id;
