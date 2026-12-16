"""VAYRO shop backend.

Run:   python3 server.py
Open:  http://127.0.0.1:8000

It does two jobs:
1. Serves the website files (index.html, css/, js/, assets/ ...).
2. Answers the API that js/shop-api.js calls:
     GET  /api/products   -> all products from the database (JSON)
     POST /api/register   -> saves a new user in the users table
     POST /api/orders     -> saves an order in the orders table
Only the Python standard library is used, so nothing has to be installed.
"""

import hashlib
import json
import os
import secrets
import sqlite3
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(HERE, "shop.db")
SQL_FILE = os.path.join(HERE, "database.sql")
PORT = 8000


def get_db():
    """Opens the database. The first time, it creates it from database.sql."""
    is_new = not os.path.exists(DB_FILE)
    db = sqlite3.connect(DB_FILE)
    db.row_factory = sqlite3.Row          # rows work like dictionaries: row["name"]
    db.execute("PRAGMA foreign_keys = ON")  # check the links between the tables
    if is_new:
        with open(SQL_FILE, encoding="utf-8") as f:
            db.executescript(f.read())
        print("Created shop.db from database.sql")
    return db


def hash_password(password):
    """Turns a password into salt$hash. The real password is never saved."""
    salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    return salt + "$" + digest


class ShopHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    # ---------- helpers ----------
    def send_json(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return {}

    # ---------- GET ----------
    def do_GET(self):
        if self.path == "/api/products":
            db = get_db()
            rows = db.execute("SELECT * FROM products ORDER BY id").fetchall()
            db.close()
            self.send_json([dict(row) for row in rows])
            return
        # do not give away the database file or the source code
        if self.path.split("?")[0] in ("/shop.db", "/server.py"):
            self.send_error(404)
            return
        super().do_GET()  # any other path: a normal file of the website

    # ---------- POST ----------
    def do_POST(self):
        if self.path == "/api/register":
            self.register()
        elif self.path == "/api/orders":
            self.save_order()
        else:
            self.send_json({"error": "Not found"}, 404)

    def register(self):
        data = self.read_json()
        name = str(data.get("name", "")).strip()
        email = str(data.get("email", "")).strip().lower()
        password = str(data.get("password", ""))

        if not name or "@" not in email:
            self.send_json({"error": "Please enter your name and a real e-mail."}, 400)
            return
        if len(password) < 6:
            self.send_json({"error": "The password needs at least 6 characters."}, 400)
            return

        db = get_db()
        try:
            db.execute(
                "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
                (name, email, hash_password(password)),
            )
            db.commit()
        except sqlite3.IntegrityError:  # UNIQUE email: this e-mail is already in the table
            self.send_json({"error": "This e-mail is already registered."}, 409)
            return
        finally:
            db.close()
        self.send_json({"ok": True, "name": name, "email": email}, 201)

    def save_order(self):
        data = self.read_json()
        items = data.get("items") or []
        order_no = str(data.get("order_no", "")).strip()
        email = str(data.get("email", "")).strip().lower()
        if not items or not order_no:
            self.send_json({"error": "The order is empty."}, 400)
            return

        db = get_db()
        user = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        user_id = user["id"] if user else None  # not registered -> guest order
        saved = 0
        for item in items:
            product = db.execute(
                "SELECT id, price, sale_price FROM products WHERE lower(name) = lower(?)",
                (str(item.get("name", "")),),
            ).fetchone()
            if not product:
                continue
            price = product["sale_price"] or product["price"]  # the price comes from the database, not from the browser
            db.execute(
                "INSERT INTO orders (order_no, user_id, product_id, size, quantity, price) VALUES (?, ?, ?, ?, ?, ?)",
                (order_no, user_id, product["id"], int(item.get("size", 42)), int(item.get("qty", 1)), price),
            )
            saved += 1
        db.commit()
        db.close()
        self.send_json({"ok": True, "order_no": order_no, "lines": saved}, 201)


if __name__ == "__main__":
    get_db().close()  # make sure shop.db exists before the first visitor
    print(f"VAYRO shop: http://127.0.0.1:{PORT}  (Ctrl+C to stop)")
    ThreadingHTTPServer(("127.0.0.1", PORT), ShopHandler).serve_forever()
