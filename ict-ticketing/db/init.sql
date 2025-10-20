PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  role TEXT NOT NULL CHECK(role IN ('admin','approver','user')),
  created_at INTEGER DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL,
  model TEXT,
  quantity INTEGER DEFAULT 1,
  status TEXT DEFAULT 'Available',
  created_at INTEGER DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  req_code TEXT UNIQUE NOT NULL,
  device_type TEXT NOT NULL,
  quantity INTEGER DEFAULT 1,
  duration TEXT,
  purpose TEXT,
  requester_id INTEGER,
  status TEXT DEFAULT 'pending',
  needed_by INTEGER,
  created_at INTEGER DEFAULT (strftime('%s','now')),
  reject_reason TEXT,
  FOREIGN KEY(requester_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  subject TEXT,
  message TEXT,
  created_at INTEGER DEFAULT (strftime('%s','now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL
);
