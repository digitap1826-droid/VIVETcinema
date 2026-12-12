CREATE TABLE IF NOT EXISTS admin_profiles (
 email TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('manager','staff')), cinema_id TEXT REFERENCES cinema_locations(id)
);
CREATE TABLE IF NOT EXISTS admin_sessions (
 token_hash TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES admin_profiles(email), expires TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cinema_settings (
 cinema_id TEXT PRIMARY KEY REFERENCES cinema_locations(id), location TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auditorium_settings (
 auditorium_id TEXT PRIMARY KEY REFERENCES auditoriums(id), enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
);
CREATE TABLE IF NOT EXISTS inventory (
 item_id TEXT PRIMARY KEY REFERENCES menu_items(id), quantity INTEGER NOT NULL CHECK(quantity>=0), threshold INTEGER NOT NULL CHECK(threshold>=0)
);
CREATE TABLE IF NOT EXISTS inventory_transactions (
 id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES menu_items(id), order_id TEXT REFERENCES orders(id),
 delta INTEGER NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS inventory_order ON inventory_transactions(order_id,kind);
CREATE TABLE IF NOT EXISTS payment_refunds (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), provider_refund_id TEXT UNIQUE,
 status TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_item_categories (
 order_id TEXT NOT NULL REFERENCES orders(id), item_id TEXT NOT NULL, category TEXT NOT NULL,
 PRIMARY KEY(order_id,item_id)
);
