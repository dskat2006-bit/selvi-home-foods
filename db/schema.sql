PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS time_slots (
  id TEXT PRIMARY KEY,
  name_ta TEXT NOT NULL,
  name_en TEXT NOT NULL,
  timing_label TEXT NOT NULL,
  icon TEXT NOT NULL,
  banner_image TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_id TEXT NOT NULL REFERENCES time_slots(id),
  name_ta TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_ta TEXT NOT NULL,
  description_en TEXT NOT NULL,
  price INTEGER,
  unit_ta TEXT NOT NULL,
  unit_en TEXT NOT NULL,
  image_url TEXT NOT NULL,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_popular INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS kitchen_info (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phone TEXT NOT NULL,
  address_ta TEXT NOT NULL,
  address_en TEXT NOT NULL,
  pickup_note_ta TEXT NOT NULL,
  pickup_note_en TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment_ta TEXT,
  comment_en TEXT NOT NULL,
  favorite_item TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK(role IN ('admin', 'customer')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot_id TEXT,
  title_ta TEXT NOT NULL,
  title_en TEXT NOT NULL,
  message_ta TEXT NOT NULL,
  message_en TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'Selvi Kitchen',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (notification_id, user_id)
);
