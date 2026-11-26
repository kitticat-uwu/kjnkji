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
  return { db, isNew };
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

CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_items_sale ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_mov_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_pre_status ON preorders(status);
`;
