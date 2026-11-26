// База данных: встроенный в Node.js модуль SQLite (Node 22.5+), без внешних зависимостей.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function openDb(file) {
  const isNew = file === ':memory:' || !fs.existsSync(file);
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate(db);
  return { db, isNew };
}

// Добавляет колонки, которых нет в базах, созданных предыдущими версиями
function migrate(db) {
  const addColumn = (table, column, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  };
  addColumn('sales', 'user_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  addColumn('sales', 'prepaid', 'REAL NOT NULL DEFAULT 0');
  addColumn('sales', 'channel', "TEXT NOT NULL DEFAULT 'store'");
  addColumn('sales', 'delivery', 'REAL NOT NULL DEFAULT 0');
  addColumn('products', 'description', "TEXT DEFAULT ''");
  addColumn('products', 'image', "TEXT DEFAULT ''");
  addColumn('products', 'barcode', "TEXT DEFAULT ''");
  addColumn('products', 'online', 'INTEGER NOT NULL DEFAULT 1');
  db.exec('CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode)');
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  phone      TEXT DEFAULT '',
  email      TEXT DEFAULT '',
  notes      TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS products (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sku        TEXT DEFAULT '',
  name       TEXT NOT NULL,
  category   TEXT DEFAULT '',
  unit       TEXT DEFAULT 'шт',
  price      REAL NOT NULL DEFAULT 0,   -- цена продажи
  cost       REAL NOT NULL DEFAULT 0,   -- закупочная цена
  stock      REAL NOT NULL DEFAULT 0,   -- текущий остаток
  min_stock  REAL NOT NULL DEFAULT 0,   -- порог для уведомления о низком остатке
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Журнал движения товара: приход (+), продажа/списание (-), корректировка
CREATE TABLE IF NOT EXISTS stock_movements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  qty        REAL NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('in','out','sale','return','adjust')),
  note       TEXT DEFAULT '',
  ref_id     INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sales (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  total       REAL NOT NULL DEFAULT 0,
  cost_total  REAL NOT NULL DEFAULT 0,
  discount    REAL NOT NULL DEFAULT 0,
  payment     TEXT DEFAULT 'cash',
  status      TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','cancelled')),
  note        TEXT DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sale_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id    INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  qty        REAL NOT NULL,
  price      REAL NOT NULL,
  cost       REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS preorders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  product_id  INTEGER REFERENCES products(id) ON DELETE SET NULL,
  qty         REAL NOT NULL DEFAULT 1,
  deposit     REAL NOT NULL DEFAULT 0,
  due_date    TEXT DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','ordered','done','cancelled')),
  note        TEXT DEFAULT '',
  sale_id     INTEGER REFERENCES sales(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'seller' CHECK (role IN ('owner','seller')),
  password_hash TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  phone      TEXT DEFAULT '',
  email      TEXT DEFAULT '',
  notes      TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Закупки у поставщиков: черновик → принята на склад (или отменена)
CREATE TABLE IF NOT EXISTS purchases (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','received','cancelled')),
  total       REAL NOT NULL DEFAULT 0,
  note        TEXT DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  received_at TEXT
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id  INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  qty         REAL NOT NULL,
  cost        REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS expenses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  date       TEXT NOT NULL,
  category   TEXT NOT NULL DEFAULT 'Прочее',
  amount     REAL NOT NULL,
  note       TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Онлайн-заказы из интернет-магазина
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT NOT NULL UNIQUE,
  customer_id    INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  name           TEXT NOT NULL,
  phone          TEXT NOT NULL,
  address        TEXT DEFAULT '',
  delivery       TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery IN ('pickup','delivery')),
  delivery_price REAL NOT NULL DEFAULT 0,
  payment        TEXT NOT NULL DEFAULT 'cash',
  comment        TEXT DEFAULT '',
  items_total    REAL NOT NULL DEFAULT 0,
  total          REAL NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','confirmed','ready','shipped','done','cancelled')),
  sale_id        INTEGER REFERENCES sales(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  qty        REAL NOT NULL,
  price      REAL NOT NULL
);

-- Оплаты долгов клиентами (продажи «в долг» увеличивают долг, оплаты уменьшают)
CREATE TABLE IF NOT EXISTS customer_payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  amount      REAL NOT NULL,
  note        TEXT DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_items_sale ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_mov_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_pre_status ON preorders(status);
`;
