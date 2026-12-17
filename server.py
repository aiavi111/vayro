"""VAYRO shop backend.

Run:   python3 server.py
Open:  http://127.0.0.1:8000

It does two jobs:
1. Serves the website files (index.html, register.html, css/, js/, assets/, images/).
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
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(HERE, "shop.db")
SQL_FILE = os.path.join(HERE, "database.sql")
PORT = 8000

# the only files the server gives to the browser (never shop.db, server.py or .git)
PUBLIC = ("/index.html", "/register.html", "/css/", "/js/", "/assets/", "/images/")


def get_db():
    """Opens the database. The first time, it creates it from database.sql."""
    is_new = not os.path.exists(DB_FILE)
    db = sqlite3.connect(DB_FILE)
    db.row_factory = sqlite3.Row            # rows work like dictionaries: row["name"]
    db.execute("PRAGMA foreign_keys = ON")  # check the links between the tables
    if is_new:
        try:
            with open(SQL_FILE, encoding="utf-8") as f:
                db.executescript(f.read())
        except Exception:
            db.close()
            os.remove(DB_FILE)              # do not keep a half-made database
            raise
        print("Created shop.db from database.sql")
    return db


def hash_password(password):
    """Turns a password into salt$hash. The real password is never saved."""
    salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    return salt + "$" + digest


def whole_number(value, low, high):
    """Returns value as a whole number between low and high, or None if it is not one."""
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if low <= number <= high else None


class ShopHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def list_directory(self, path):         # no lists of files, only the files themselves
        self.send_error(404)

    # ---------- helpers ----------
    def route(self):
        """The path without ?query, decoded: '/api/products?x=1' -> '/api/products'."""
        return unquote(urlparse(self.path).path)

    def send_json(self, data, status=200):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        """The JSON the browser sent, always as a dictionary ({} if it is broken)."""
        try:
            length = min(int(self.headers.get("Content-Length") or 0), 100_000)
            data = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return {}
        return data if isinstance(data, dict) else {}

    # ---------- GET ----------
    def do_GET(self):
        path = self.route()
        if path == "/api/products":
            db = get_db()
            rows = db.execute("SELECT * FROM products ORDER BY id").fetchall()
            db.close()
            self.send_json([dict(row) for row in rows])
        elif path == "/" or (path.startswith(PUBLIC) and ".." not in path):
            super().do_GET()                # a normal file of the website
        else:
            self.send_error(404)

    # ---------- POST ----------
    def do_POST(self):
        path = self.route()
        if path == "/api/register":
            self.register()
        elif path == "/api/orders":
            self.save_order()
        else:
            self.send_json({"error": "Not found"}, 404)

    def register(self):
        data = self.read_json()
        name = str(data.get("name", "")).strip()
        email = str(data.get("email", "")).strip().lower()
        password = str(data.get("password", ""))

        if not name or len(name) > 60:
            self.send_json({"error": "Please enter your name (up to 60 letters)."}, 400)
            return
        if "@" not in email or "." not in email.split("@")[-1] or len(email) > 100:
            self.send_json({"error": "Please enter a real e-mail."}, 400)
            return
        if not 6 <= len(password) <= 100:
            self.send_json({"error": "The password needs at least 6 characters."}, 400)
            return

        db = get_db()
        try:
            db.execute(
                "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
                (name, email, hash_password(password)),
            )
            db.commit()
        except sqlite3.IntegrityError:      # UNIQUE email: this e-mail is already in the table
            self.send_json({"error": "This e-mail is already registered."}, 409)
            return
        finally:
            db.close()
        self.send_json({"ok": True, "name": name, "email": email}, 201)

    def save_order(self):
        data = self.read_json()
        order_no = str(data.get("order_no", "")).strip()[:20]
        email = str(data.get("email", "")).strip().lower()
        items = data.get("items")
        if not order_no or not isinstance(items, list) or not items:
            self.send_json({"error": "The order is empty."}, 400)
            return

        db = get_db()
        user = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        user_id = user["id"] if user else None  # not registered -> guest order
        rows = []
        for item in items:
            if not isinstance(item, dict):
                continue
            product = db.execute(
                "SELECT id, price, sale_price FROM products WHERE lower(name) = lower(?)",
                (str(item.get("name", "")),),
            ).fetchone()
            size = whole_number(item.get("size"), 40, 46)
            quantity = whole_number(item.get("qty"), 1, 10)
            if not product or size is None or quantity is None:
                continue                    # skip a wrong line, keep the good ones
            price = product["sale_price"] or product["price"]  # the price comes from the database, not from the browser
            rows.append((order_no, user_id, product["id"], size, quantity, price))

        if not rows:
            db.close()
            self.send_json({"error": "No valid products in the order."}, 400)
            return
        db.executemany(
            "INSERT INTO orders (order_no, user_id, product_id, size, quantity, price) VALUES (?, ?, ?, ?, ?, ?)",
            rows,
        )
        db.commit()
        db.close()
        self.send_json({"ok": True, "order_no": order_no, "lines": len(rows)}, 201)


if __name__ == "__main__":
    get_db().close()                        # make sure shop.db exists before the first visitor
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), ShopHandler)
    except OSError:
        sys.exit(f"Port {PORT} is busy: the shop is probably already running in another Terminal window.\n"
                 f"Open http://127.0.0.1:{PORT} or stop the other one with Ctrl+C.")
    print(f"VAYRO shop: http://127.0.0.1:{PORT}  (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
