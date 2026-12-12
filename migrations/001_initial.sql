CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, mobile TEXT NOT NULL, email TEXT);
CREATE TABLE IF NOT EXISTS cinema_locations (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auditoriums (id TEXT PRIMARY KEY, cinema_id TEXT NOT NULL REFERENCES cinema_locations(id), number TEXT NOT NULL, UNIQUE(cinema_id,number));
CREATE TABLE IF NOT EXISTS seats (auditorium_id TEXT NOT NULL REFERENCES auditoriums(id), number TEXT NOT NULL, PRIMARY KEY(auditorium_id,number));
CREATE TABLE IF NOT EXISTS menu_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_order INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS menu_items (
 id TEXT PRIMARY KEY, category_id TEXT NOT NULL REFERENCES menu_categories(id), name TEXT NOT NULL,
 description TEXT NOT NULL, price INTEGER NOT NULL CHECK(price >= 0), vegetarian INTEGER NOT NULL,
 available INTEGER NOT NULL, image TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS product_variants (
 id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES menu_items(id), name TEXT NOT NULL,
 price_delta INTEGER NOT NULL CHECK(price_delta >= 0), available INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, access_hash TEXT NOT NULL, request_hash TEXT NOT NULL, customer_id TEXT NOT NULL REFERENCES customers(id),
 customer_name TEXT NOT NULL, customer_mobile TEXT NOT NULL, cinema_id TEXT NOT NULL REFERENCES cinema_locations(id),
 auditorium_id TEXT NOT NULL REFERENCES auditoriums(id), cinema_name TEXT NOT NULL, screen TEXT NOT NULL, seat TEXT NOT NULL,
 subtotal INTEGER NOT NULL, tax INTEGER NOT NULL, service INTEGER NOT NULL, total INTEGER NOT NULL,
 method TEXT NOT NULL CHECK(method IN ('cash','upi','demo')), status TEXT NOT NULL, instructions TEXT,
 eta TEXT, reason TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_items (
 order_id TEXT NOT NULL REFERENCES orders(id), item_id TEXT NOT NULL, variant_id TEXT, name TEXT NOT NULL,
 variant_name TEXT, quantity INTEGER NOT NULL CHECK(quantity > 0), price INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), provider_order_id TEXT UNIQUE, provider_payment_id TEXT UNIQUE,
 state TEXT NOT NULL CHECK(state IN ('pending','paid','demo','failed')), updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_status_history (
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), status TEXT NOT NULL,
 note TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_status_created ON orders(status,created_at);
