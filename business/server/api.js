// REST API бизнес-системы. Все функции работают поверх одного подключения к SQLite.

import crypto from 'node:crypto';
import { writeXlsx, readTable } from './xlsx.js';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const num = (v, def = 0) => {
  if (v === '' || v === null || v === undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new HttpError(400, `Некорректное число: ${v}`);
  return n;
};
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const required = (v, field) => {
  const s = str(v);
  if (!s) throw new HttpError(400, `Поле «${field}» обязательно`);
  return s;
};
const round2 = (n) => Math.round(n * 100) / 100;

export function createApi(db) {
  const tx = (fn) => {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  const one = (sql, ...p) => db.prepare(sql).get(...p);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);

  const getProduct = (id) => {
    const p = one('SELECT * FROM products WHERE id = ?', id);
    if (!p) throw new HttpError(404, 'Товар не найден');
    return p;
  };
  const getCustomer = (id) => {
    const c = one('SELECT * FROM customers WHERE id = ?', id);
    if (!c) throw new HttpError(404, 'Клиент не найден');
    return c;
  };

  const moveStock = (productId, qty, type, note = '', refId = null, createdAt = null) => {
    run('UPDATE products SET stock = stock + ? WHERE id = ?', qty, productId);
    run(`INSERT INTO stock_movements (product_id, qty, type, note, ref_id, created_at)
      VALUES (?,?,?,?,?, COALESCE(?, datetime('now','localtime')))`, productId, qty, type, note, refId, createdAt);
  };

  // Сколько товара отложено: активные предзаказы + онлайн-заказы, которые ещё не выданы
  const RESERVED_SQL = `(COALESCE((SELECT SUM(qty) FROM preorders o WHERE o.product_id = p.id AND o.status IN ('new','ordered')), 0)
    + COALESCE((SELECT SUM(oi.qty) FROM order_items oi JOIN orders r ON r.id = oi.order_id
        WHERE oi.product_id = p.id AND r.status IN ('new','confirmed','ready','shipped')), 0))`;

  // ---------- Настройки ----------
  const SETTINGS_DEFAULTS = {
    business_name: 'Мой бизнес', currency: 'сум',
    shop_enabled: '1', shop_about: '', shop_phone: '', shop_address: '', shop_hours: '',
    delivery_enabled: '1', delivery_price: '0', free_delivery_from: '0',
    telegram_bot_token: '', telegram_chat_id: '',
  };
  const settings = {
    // secrets=false: токен Telegram не отдаём в браузер, только признак, что он задан
    get({ secrets = false } = {}) {
      const s = { ...SETTINGS_DEFAULTS };
      for (const r of all('SELECT key, value FROM settings')) s[r.key] = r.value;
      if (!secrets) { s.telegram_bot_token_set = Boolean(s.telegram_bot_token); delete s.telegram_bot_token; }
      return s;
    },
    update(body) {
      for (const key of Object.keys(SETTINGS_DEFAULTS)) {
        if (!(key in body)) continue;
        if (key === 'telegram_bot_token' && body[key] === '') continue; // пустое поле = не менять
        let v = str(body[key]);
        if (['delivery_price', 'free_delivery_from'].includes(key)) v = String(Math.max(0, num(v)));
        if (['shop_enabled', 'delivery_enabled'].includes(key)) v = v === '1' || v === 'true' ? '1' : '0';
        run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, v);
      }
      if (body.telegram_bot_token_clear) run("DELETE FROM settings WHERE key = 'telegram_bot_token'");
      return settings.get();
    },
  };

  // ---------- Клиенты ----------
  // Долг клиента = продажи «в долг» (минус предоплата) − внесённые оплаты
  const DEBT_SQL = `(COALESCE((SELECT SUM(total - prepaid) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done' AND s.payment = 'debt'), 0)
    - COALESCE((SELECT SUM(amount) FROM customer_payments cp WHERE cp.customer_id = c.id), 0))`;
  const customers = {
    list({ q = '', debtors = '' } = {}) {
      const like = `%${q}%`;
      return all(`
        SELECT c.*,
          COALESCE((SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done'), 0) AS sales_count,
          COALESCE((SELECT SUM(total) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done'), 0) AS total_spent,
          (SELECT MAX(created_at) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done') AS last_purchase,
          ${DEBT_SQL} AS debt
        FROM customers c
        WHERE (c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?) ${debtors === '1' ? `AND ${DEBT_SQL} > 0` : ''}
        ORDER BY c.name COLLATE NOCASE`, like, like, like);
    },
    // Найти клиента по телефону (сравниваются только цифры) или создать нового
    findOrCreateByPhone(name, phone) {
      const digits = String(phone).replace(/\D/g, '');
      if (digits.length >= 7) {
        const found = all("SELECT id, phone FROM customers WHERE phone <> ''").find((c) => c.phone.replace(/\D/g, '').endsWith(digits.slice(-9)));
        if (found) return found.id;
      }
      return Number(run("INSERT INTO customers (name, phone, notes) VALUES (?,?, 'Создан из интернет-магазина')", name, phone).lastInsertRowid);
    },
    addPayment(id, b) {
      getCustomer(id);
      const amount = num(b.amount);
      if (amount <= 0) throw new HttpError(400, 'Сумма должна быть больше нуля');
      const debt = one(`SELECT ${DEBT_SQL} AS d FROM customers c WHERE c.id = ?`, id).d;
      if (amount > debt + 0.001) throw new HttpError(400, `Сумма больше долга (${round2(debt)})`);
      run('INSERT INTO customer_payments (customer_id, amount, note) VALUES (?,?,?)', id, amount, str(b.note));
      return customers.get(id);
    },
    get(id) {
      getCustomer(id);
      const c = one(`SELECT c.*, ${DEBT_SQL} AS debt FROM customers c WHERE c.id = ?`, id);
      c.sales = all(`SELECT * FROM sales WHERE customer_id = ? ORDER BY created_at DESC`, id);
      c.payments = all('SELECT * FROM customer_payments WHERE customer_id = ? ORDER BY id DESC', id);
      c.orders = all('SELECT id, code, total, status, created_at FROM orders WHERE customer_id = ? ORDER BY id DESC', id);
      c.preorders = all(`
        SELECT p.*, pr.name AS product_name FROM preorders p
        LEFT JOIN products pr ON pr.id = p.product_id
        WHERE p.customer_id = ? ORDER BY p.created_at DESC`, id);
      return c;
    },
    create(b) {
      const r = run('INSERT INTO customers (name, phone, email, notes) VALUES (?,?,?,?)',
        required(b.name, 'Имя'), str(b.phone), str(b.email), str(b.notes));
      return getCustomer(r.lastInsertRowid);
    },
    update(id, b) {
      const c = getCustomer(id);
      run('UPDATE customers SET name=?, phone=?, email=?, notes=? WHERE id=?',
        required(b.name ?? c.name, 'Имя'), str(b.phone ?? c.phone), str(b.email ?? c.email), str(b.notes ?? c.notes), id);
      return getCustomer(id);
    },
    remove(id) { getCustomer(id); run('DELETE FROM customers WHERE id = ?', id); return { ok: true }; },
  };

  // ---------- Товары и склад ----------
  const products = {
    list({ q = '', low = '', archived = '0' } = {}) {
      const like = `%${q}%`;
      let sql = `SELECT p.*,
          ${RESERVED_SQL} AS reserved
        FROM products p
        WHERE (p.name LIKE ? OR p.sku LIKE ? OR p.category LIKE ? OR p.barcode = ?) AND p.archived = ?`;
      if (low === '1') sql += ' AND p.stock <= p.min_stock';
      sql += ' ORDER BY p.name COLLATE NOCASE';
      return all(sql, like, like, like, q, archived === '1' ? 1 : 0);
    },
    // Поиск по штрихкоду или артикулу (для сканера в кассе)
    byCode(code) {
      const c = str(code);
      if (!c) throw new HttpError(400, 'Пустой код');
      const p = one(`SELECT p.*, ${RESERVED_SQL} AS reserved FROM products p WHERE p.archived = 0 AND (p.barcode = ? OR p.sku = ? COLLATE NOCASE) LIMIT 1`, c, c);
      if (!p) throw new HttpError(404, `Товар с кодом «${c}» не найден`);
      return p;
    },
    setImage(id, url) {
      const p = getProduct(id);
      run('UPDATE products SET image = ? WHERE id = ?', url, id);
      return { old: p.image, product: getProduct(id) };
    },
    get(id) {
      const p = getProduct(id);
      p.movements = all('SELECT * FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 100', id);
      return p;
    },
    create(b) {
      return tx(() => {
        const stock = num(b.stock);
        const r = run(`INSERT INTO products (sku, name, category, unit, price, cost, stock, min_stock, description, barcode, online)
          VALUES (?,?,?,?,?,?,0,?,?,?,?)`,
          str(b.sku), required(b.name, 'Название'), str(b.category), str(b.unit) || 'шт',
          num(b.price), num(b.cost), num(b.min_stock), str(b.description), str(b.barcode), b.online === undefined ? 1 : (b.online && b.online !== '0' ? 1 : 0));
        const id = Number(r.lastInsertRowid);
        if (stock) moveStock(id, stock, 'in', 'Начальный остаток', null, str(b.created_at) || null);
        return getProduct(id);
      });
    },
    update(id, b) {
      const p = getProduct(id);
      const flag = (v, cur) => (v === undefined ? cur : (v && v !== '0' ? 1 : 0));
      run(`UPDATE products SET sku=?, name=?, category=?, unit=?, price=?, cost=?, min_stock=?, archived=?, description=?, barcode=?, online=? WHERE id=?`,
        str(b.sku ?? p.sku), required(b.name ?? p.name, 'Название'), str(b.category ?? p.category),
        str(b.unit ?? p.unit) || 'шт', num(b.price ?? p.price), num(b.cost ?? p.cost),
        num(b.min_stock ?? p.min_stock), flag(b.archived, p.archived),
        str(b.description ?? p.description), str(b.barcode ?? p.barcode), flag(b.online, p.online), id);
      return getProduct(id);
    },
    remove(id) {
      getProduct(id);
      const used = one('SELECT COUNT(*) AS n FROM sale_items WHERE product_id = ?', id).n;
      if (used) { run('UPDATE products SET archived = 1 WHERE id = ?', id); return { ok: true, archived: true }; }
      run('DELETE FROM products WHERE id = ?', id);
      return { ok: true };
    },
    // Приход / списание / инвентаризация
    stock(id, b) {
      const p = getProduct(id);
      const type = str(b.type) || 'in';
      return tx(() => {
        if (type === 'adjust') {
          const target = num(b.qty);
          if (target < 0) throw new HttpError(400, 'Остаток не может быть отрицательным');
          const diff = target - p.stock;
          if (diff) moveStock(id, diff, 'adjust', str(b.note) || 'Инвентаризация');
        } else if (type === 'in' || type === 'out') {
          const qty = num(b.qty);
          if (qty <= 0) throw new HttpError(400, 'Количество должно быть больше нуля');
          if (type === 'out' && qty > p.stock) throw new HttpError(400, `Недостаточно товара: на складе ${p.stock}`);
          moveStock(id, type === 'in' ? qty : -qty, type, str(b.note));
          if (type === 'in' && b.cost !== undefined && b.cost !== '') run('UPDATE products SET cost = ? WHERE id = ?', num(b.cost), id);
        } else throw new HttpError(400, 'Неизвестный тип операции');
        return products.get(id);
      });
    },
  };

  // ---------- Продажи ----------
  const sales = {
    list({ from = '', to = '', customer_id = '', channel = '', limit = 500 } = {}) {
      let sql = `SELECT s.*, c.name AS customer_name, u.name AS user_name,
          (SELECT GROUP_CONCAT(name || ' × ' || (CASE WHEN qty = CAST(qty AS INTEGER) THEN CAST(qty AS INTEGER) ELSE qty END), ', ') FROM sale_items i WHERE i.sale_id = s.id) AS items_text
        FROM sales s LEFT JOIN customers c ON c.id = s.customer_id LEFT JOIN users u ON u.id = s.user_id WHERE 1=1`;
      const p = [];
      if (from) { sql += ' AND date(s.created_at) >= date(?)'; p.push(from); }
      if (to) { sql += ' AND date(s.created_at) <= date(?)'; p.push(to); }
      if (customer_id) { sql += ' AND s.customer_id = ?'; p.push(num(customer_id)); }
      if (channel) { sql += ' AND s.channel = ?'; p.push(channel); }
      sql += ` ORDER BY s.created_at DESC, s.id DESC LIMIT ${Math.max(1, Math.min(100000, Math.floor(num(limit, 500))))}`;
      return all(sql, ...p);
    },
    get(id) {
      const s = one(`SELECT s.*, c.name AS customer_name, u.name AS user_name FROM sales s
        LEFT JOIN customers c ON c.id = s.customer_id LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`, id);
      if (!s) throw new HttpError(404, 'Продажа не найдена');
      s.items = all('SELECT * FROM sale_items WHERE sale_id = ?', id);
      return s;
    },
    // body: { customer_id?, items: [{product_id, qty, price?}], discount?, payment?, note?, created_at? }
    create(b, { inTx = false } = {}) {
      const doIt = () => {
        const items = Array.isArray(b.items) ? b.items : [];
        if (!items.length) throw new HttpError(400, 'Добавьте хотя бы один товар');
        const customerId = b.customer_id ? num(b.customer_id) : null;
        if (customerId) getCustomer(customerId);
        const payment = str(b.payment) || 'cash';
        if (!['cash', 'card', 'transfer', 'debt', 'online'].includes(payment)) throw new HttpError(400, 'Неизвестный способ оплаты');
        if (payment === 'debt' && !customerId) throw new HttpError(400, 'Для продажи в долг выберите клиента');
        const lines = items.map((it) => {
          const p = getProduct(num(it.product_id));
          const qty = num(it.qty, 1);
          if (qty <= 0) throw new HttpError(400, 'Количество должно быть больше нуля');
          if (qty > p.stock) throw new HttpError(400, `Недостаточно «${p.name}»: на складе ${p.stock} ${p.unit}`);
          const price = it.price === undefined || it.price === '' ? p.price : num(it.price);
          return { p, qty, price };
        });
        const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
        const discount = Math.min(num(b.discount), subtotal);
        const delivery = Math.max(0, num(b.delivery));
        const total = round2(subtotal - discount + delivery);
        const costTotal = round2(lines.reduce((s, l) => s + l.qty * l.p.cost, 0));
        const createdAt = str(b.created_at) || null;
        const prepaid = Math.min(Math.max(0, num(b.prepaid)), total);
        const r = run(`INSERT INTO sales (customer_id, user_id, total, cost_total, discount, prepaid, payment, note, channel, delivery, created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?, COALESCE(?, datetime('now','localtime')))`,
          customerId, b.user_id || null, total, costTotal, discount, prepaid, payment, str(b.note),
          b.channel === 'online' ? 'online' : 'store', delivery, createdAt);
        const saleId = Number(r.lastInsertRowid);
        for (const l of lines) {
          run('INSERT INTO sale_items (sale_id, product_id, name, qty, price, cost) VALUES (?,?,?,?,?,?)',
            saleId, l.p.id, l.p.name, l.qty, l.price, l.p.cost);
          moveStock(l.p.id, -l.qty, 'sale', `Продажа №${saleId}`, saleId, createdAt);
        }
        return sales.get(saleId);
      };
      return inTx ? doIt() : tx(doIt);
    },
    // Отмена продажи: товар возвращается на склад
    cancel(id) {
      const s = sales.get(id);
      if (s.status === 'cancelled') throw new HttpError(400, 'Продажа уже отменена');
      return tx(() => {
        for (const it of s.items) {
          if (it.product_id && one('SELECT id FROM products WHERE id = ?', it.product_id)) {
            moveStock(it.product_id, it.qty, 'return', `Отмена продажи №${id}`, id);
          }
        }
        run("UPDATE sales SET status = 'cancelled' WHERE id = ?", id);
        return sales.get(id);
      });
    },
  };

  // ---------- Предзаказы ----------
  const preorderSelect = `
    SELECT o.*, c.name AS customer_name, c.phone AS customer_phone,
      p.name AS product_name, p.stock AS product_stock, p.price AS product_price, p.unit AS product_unit,
      CASE WHEN o.status IN ('new','ordered') AND p.stock >= o.qty THEN 1 ELSE 0 END AS can_fulfill,
      CASE WHEN o.status IN ('new','ordered') AND o.due_date <> '' AND date(o.due_date) < date('now','localtime') THEN 1 ELSE 0 END AS overdue
    FROM preorders o
    LEFT JOIN customers c ON c.id = o.customer_id
    LEFT JOIN products p ON p.id = o.product_id`;
  const getPreorder = (id) => {
    const o = one(preorderSelect + ' WHERE o.id = ?', id);
    if (!o) throw new HttpError(404, 'Предзаказ не найден');
    return o;
  };
  const preorders = {
    list({ status = '' } = {}) {
      if (status === 'active') return all(preorderSelect + " WHERE o.status IN ('new','ordered') ORDER BY CASE WHEN o.due_date = '' THEN 1 ELSE 0 END, o.due_date, o.id");
      if (status) return all(preorderSelect + ' WHERE o.status = ? ORDER BY o.id DESC', status);
      return all(preorderSelect + ' ORDER BY o.id DESC');
    },
    get: getPreorder,
    create(b) {
      const customerId = num(required(b.customer_id, 'Клиент'));
      const productId = num(required(b.product_id, 'Товар'));
      getCustomer(customerId); getProduct(productId);
      const qty = num(b.qty, 1);
      if (qty <= 0) throw new HttpError(400, 'Количество должно быть больше нуля');
      const r = run('INSERT INTO preorders (customer_id, product_id, qty, deposit, due_date, note) VALUES (?,?,?,?,?,?)',
        customerId, productId, qty, num(b.deposit), str(b.due_date), str(b.note));
      return getPreorder(r.lastInsertRowid);
    },
    update(id, b) {
      const o = getPreorder(id);
      if (o.status === 'done') throw new HttpError(400, 'Выданный предзаказ нельзя изменить');
      const status = str(b.status ?? o.status);
      if (!['new', 'ordered', 'cancelled'].includes(status)) throw new HttpError(400, 'Некорректный статус');
      run('UPDATE preorders SET qty=?, deposit=?, due_date=?, note=?, status=? WHERE id=?',
        num(b.qty ?? o.qty), num(b.deposit ?? o.deposit), str(b.due_date ?? o.due_date), str(b.note ?? o.note), status, id);
      return getPreorder(id);
    },
    // Выдать предзаказ: создаёт продажу и списывает товар со склада
    fulfill(id, userId = null) {
      const o = getPreorder(id);
      if (!['new', 'ordered'].includes(o.status)) throw new HttpError(400, 'Предзаказ не активен');
      if (!o.product_id) throw new HttpError(400, 'Товар предзаказа удалён');
      return tx(() => {
        const sale = sales.create({
          customer_id: o.customer_id,
          items: [{ product_id: o.product_id, qty: o.qty }],
          prepaid: o.deposit, user_id: userId,
          note: `Выдача предзаказа №${id}`,
        }, { inTx: true });
        run("UPDATE preorders SET status = 'done', sale_id = ? WHERE id = ?", sale.id, id);
        return getPreorder(id);
      });
    },
    remove(id) { getPreorder(id); run('DELETE FROM preorders WHERE id = ?', id); return { ok: true }; },
  };

  // ---------- Поставщики ----------
  const getSupplier = (id) => {
    const x = one('SELECT * FROM suppliers WHERE id = ?', id);
    if (!x) throw new HttpError(404, 'Поставщик не найден');
    return x;
  };
  const suppliers = {
    list: () => all(`SELECT s.*,
        (SELECT COUNT(*) FROM purchases p WHERE p.supplier_id = s.id AND p.status = 'received') AS purchases_count,
        (SELECT COALESCE(SUM(total),0) FROM purchases p WHERE p.supplier_id = s.id AND p.status = 'received') AS purchases_total
      FROM suppliers s ORDER BY s.name COLLATE NOCASE`),
    create(b) {
      const r = run('INSERT INTO suppliers (name, phone, email, notes) VALUES (?,?,?,?)', required(b.name, 'Название'), str(b.phone), str(b.email), str(b.notes));
      return getSupplier(r.lastInsertRowid);
    },
    update(id, b) {
      const x = getSupplier(id);
      run('UPDATE suppliers SET name=?, phone=?, email=?, notes=? WHERE id=?',
        required(b.name ?? x.name, 'Название'), str(b.phone ?? x.phone), str(b.email ?? x.email), str(b.notes ?? x.notes), id);
      return getSupplier(id);
    },
    remove(id) { getSupplier(id); run('DELETE FROM suppliers WHERE id = ?', id); return { ok: true }; },
  };

  // ---------- Закупки ----------
  const purchases = {
    list({ status = '' } = {}) {
      let sql = `SELECT p.*, s.name AS supplier_name,
          (SELECT GROUP_CONCAT(name || ' × ' || (CASE WHEN qty = CAST(qty AS INTEGER) THEN CAST(qty AS INTEGER) ELSE qty END), ', ') FROM purchase_items i WHERE i.purchase_id = p.id) AS items_text
        FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id`;
      const prm = [];
      if (status) { sql += ' WHERE p.status = ?'; prm.push(status); }
      return all(sql + ' ORDER BY p.id DESC LIMIT 500', ...prm);
    },
    get(id) {
      const p = one('SELECT p.*, s.name AS supplier_name FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?', id);
      if (!p) throw new HttpError(404, 'Закупка не найдена');
      p.items = all('SELECT * FROM purchase_items WHERE purchase_id = ?', id);
      return p;
    },
    // Сохраняет позиции черновика (полная замена)
    _saveItems(id, items) {
      if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Добавьте хотя бы одну позицию');
      run('DELETE FROM purchase_items WHERE purchase_id = ?', id);
      let total = 0;
      for (const it of items) {
        const p = getProduct(num(it.product_id));
        const q = num(it.qty);
        if (q <= 0) throw new HttpError(400, 'Количество должно быть больше нуля');
        const cost = it.cost === undefined || it.cost === '' ? p.cost : num(it.cost);
        if (cost < 0) throw new HttpError(400, 'Цена не может быть отрицательной');
        run('INSERT INTO purchase_items (purchase_id, product_id, name, qty, cost) VALUES (?,?,?,?,?)', id, p.id, p.name, q, cost);
        total += q * cost;
      }
      run('UPDATE purchases SET total = ? WHERE id = ?', round2(total), id);
    },
    create(b) {
      return tx(() => {
        const supplierId = b.supplier_id ? num(b.supplier_id) : null;
        if (supplierId) getSupplier(supplierId);
        const r = run('INSERT INTO purchases (supplier_id, note) VALUES (?,?)', supplierId, str(b.note));
        const id = Number(r.lastInsertRowid);
        purchases._saveItems(id, b.items);
        if (b.receive) purchases._receive(id, b.created_at);
        return purchases.get(id);
      });
    },
    update(id, b) {
      const p = purchases.get(id);
      if (p.status !== 'draft') throw new HttpError(400, 'Изменять можно только черновик закупки');
      return tx(() => {
        const supplierId = b.supplier_id === undefined ? p.supplier_id : (b.supplier_id ? num(b.supplier_id) : null);
        if (supplierId) getSupplier(supplierId);
        run('UPDATE purchases SET supplier_id = ?, note = ? WHERE id = ?', supplierId, str(b.note ?? p.note), id);
        if (b.items) purchases._saveItems(id, b.items);
        return purchases.get(id);
      });
    },
    _receive(id, at = null) {
      const p = purchases.get(id);
      if (p.status !== 'draft') throw new HttpError(400, 'Закупка уже принята или отменена');
      const when = str(at) || null;
      for (const it of p.items) {
        if (!it.product_id || !one('SELECT id FROM products WHERE id = ?', it.product_id)) continue;
        moveStock(it.product_id, it.qty, 'in', `Закупка №${id}` + (p.supplier_name ? ` (${p.supplier_name})` : ''), id, when);
        run('UPDATE products SET cost = ? WHERE id = ?', it.cost, it.product_id);
      }
      run(`UPDATE purchases SET status = 'received', received_at = COALESCE(?, datetime('now','localtime')) WHERE id = ?`, when, id);
    },
    // Принять на склад: остатки увеличиваются, закупочная цена обновляется
    receive(id) { return tx(() => { purchases._receive(id); return purchases.get(id); }); },
    cancel(id) {
      const p = purchases.get(id);
      if (p.status !== 'draft') throw new HttpError(400, 'Отменить можно только черновик');
      run("UPDATE purchases SET status = 'cancelled' WHERE id = ?", id);
      return purchases.get(id);
    },
  };

  // ---------- Что дозаказать ----------
  // Скорость продаж за последние N дней → на сколько дней хватит остатка → сколько заказать на 30 дней вперёд
  const reorder = ({ days = 30, cover = 30 } = {}) => {
    const d = Math.max(7, Math.min(180, num(days, 30)));
    const coverDays = Math.max(7, Math.min(120, num(cover, 30)));
    const rows = all(`
      SELECT p.*,
        COALESCE((SELECT SUM(i.qty) FROM sale_items i JOIN sales s ON s.id = i.sale_id
          WHERE i.product_id = p.id AND s.status = 'done' AND date(s.created_at) >= date('now','localtime', ?)), 0) AS sold,
        ${RESERVED_SQL} AS reserved,
        COALESCE((SELECT SUM(i.qty) FROM purchase_items i JOIN purchases pu ON pu.id = i.purchase_id
          WHERE i.product_id = p.id AND pu.status = 'draft'), 0) AS on_order
      FROM products p WHERE p.archived = 0`, `-${d - 1} days`);
    return rows.map((p) => {
      const perDay = p.sold / d;
      const free = p.stock - p.reserved;
      const daysLeft = perDay > 0 ? Math.max(0, free) / perDay : null;
      const target = Math.max(p.min_stock, Math.ceil(perDay * coverDays));
      const suggest = Math.max(0, Math.ceil(target + p.reserved - p.stock - p.on_order));
      const urgent = free <= p.min_stock || (daysLeft !== null && daysLeft < 7);
      return { id: p.id, name: p.name, sku: p.sku, unit: p.unit, cost: p.cost, stock: p.stock, min_stock: p.min_stock,
        reserved: p.reserved, on_order: p.on_order, sold: p.sold, per_day: round2(perDay),
        days_left: daysLeft === null ? null : Math.floor(daysLeft), suggest, urgent };
    }).filter((r) => r.suggest > 0 && (r.urgent || (r.days_left !== null && r.days_left < 14)))
      .sort((a, b) => (b.urgent - a.urgent) || ((a.days_left ?? 9999) - (b.days_left ?? 9999)));
  };

  // ---------- Расходы ----------
  const EXPENSE_CATEGORIES = ['Аренда', 'Зарплата', 'Коммунальные услуги', 'Реклама', 'Доставка', 'Налоги', 'Прочее'];
  const expenses = {
    categories: () => {
      const used = all('SELECT DISTINCT category FROM expenses').map((r) => r.category);
      return [...new Set([...EXPENSE_CATEGORIES, ...used])];
    },
    list({ from = '', to = '' } = {}) {
      let sql = 'SELECT * FROM expenses WHERE 1=1';
      const prm = [];
      if (from) { sql += ' AND date >= ?'; prm.push(from); }
      if (to) { sql += ' AND date <= ?'; prm.push(to); }
      return all(sql + ' ORDER BY date DESC, id DESC LIMIT 1000', ...prm);
    },
    create(b) {
      const amount = num(b.amount);
      if (amount <= 0) throw new HttpError(400, 'Сумма должна быть больше нуля');
      const date = str(b.date) || one("SELECT date('now','localtime') AS d").d;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, 'Некорректная дата');
      const r = run('INSERT INTO expenses (date, category, amount, note) VALUES (?,?,?,?)', date, str(b.category) || 'Прочее', amount, str(b.note));
      return one('SELECT * FROM expenses WHERE id = ?', r.lastInsertRowid);
    },
    update(id, b) {
      const e = one('SELECT * FROM expenses WHERE id = ?', id);
      if (!e) throw new HttpError(404, 'Расход не найден');
      const amount = num(b.amount ?? e.amount);
      if (amount <= 0) throw new HttpError(400, 'Сумма должна быть больше нуля');
      run('UPDATE expenses SET date=?, category=?, amount=?, note=? WHERE id=?', str(b.date ?? e.date), str(b.category ?? e.category) || 'Прочее', amount, str(b.note ?? e.note), id);
      return one('SELECT * FROM expenses WHERE id = ?', id);
    },
    remove(id) {
      if (!one('SELECT id FROM expenses WHERE id = ?', id)) throw new HttpError(404, 'Расход не найден');
      run('DELETE FROM expenses WHERE id = ?', id);
      return { ok: true };
    },
  };

  // ---------- Интернет-магазин и онлайн-заказы ----------
  const ORDER_STATUSES = ['new', 'confirmed', 'ready', 'shipped', 'done', 'cancelled'];
  const ORDER_ACTIVE = ['new', 'confirmed', 'ready', 'shipped'];
  const newCode = () => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
      const code = Array.from(crypto.randomBytes(6), (b) => abc[b % abc.length]).join('');
      if (!one('SELECT id FROM orders WHERE code = ?', code)) return code;
    }
  };
  const shop = {
    // Публичная информация о магазине (без секретов и закупочных цен)
    info() {
      const s = settings.get();
      return {
        business_name: s.business_name, currency: s.currency, about: s.shop_about, phone: s.shop_phone,
        address: s.shop_address, hours: s.shop_hours, enabled: s.shop_enabled === '1',
        delivery_enabled: s.delivery_enabled === '1', delivery_price: num(s.delivery_price), free_delivery_from: num(s.free_delivery_from),
      };
    },
    products() {
      return all(`SELECT p.id, p.name, p.category, p.unit, p.price, p.description, p.image,
          MAX(0, p.stock - ${RESERVED_SQL}) AS available
        FROM products p WHERE p.archived = 0 AND p.online = 1
        ORDER BY CASE WHEN p.stock - ${RESERVED_SQL} > 0 THEN 0 ELSE 1 END, p.category, p.name COLLATE NOCASE`);
    },
    deliveryPrice(itemsTotal, delivery) {
      const s = settings.get();
      if (delivery !== 'delivery') return 0;
      const free = num(s.free_delivery_from);
      return free > 0 && itemsTotal >= free ? 0 : num(s.delivery_price);
    },
    // Оформление заказа покупателем: проверка наличия, резерв товара, клиент по телефону
    placeOrder(b) {
      const info = shop.info();
      if (!info.enabled) throw new HttpError(403, 'Интернет-магазин временно не принимает заказы');
      const name = required(b.name, 'Имя').slice(0, 100);
      const phone = required(b.phone, 'Телефон').slice(0, 30);
      if (String(phone).replace(/\D/g, '').length < 7) throw new HttpError(400, 'Укажите корректный номер телефона');
      const delivery = b.delivery === 'delivery' ? 'delivery' : 'pickup';
      if (delivery === 'delivery' && !info.delivery_enabled) throw new HttpError(400, 'Доставка сейчас недоступна, выберите самовывоз');
      const address = str(b.address).slice(0, 300);
      if (delivery === 'delivery' && !address) throw new HttpError(400, 'Укажите адрес доставки');
      const payment = ['cash', 'card', 'transfer'].includes(b.payment) ? b.payment : 'cash';
      const items = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
      if (!items.length) throw new HttpError(400, 'Корзина пуста');
      return tx(() => {
        const avail = new Map(shop.products().map((p) => [p.id, p]));
        const merged = new Map();
        for (const it of items) {
          const id = num(it.product_id); const q = num(it.qty, 1);
          if (!Number.isInteger(q) || q <= 0 || q > 1000) throw new HttpError(400, 'Некорректное количество');
          merged.set(id, (merged.get(id) || 0) + q);
        }
        const lines = [...merged].map(([id, q]) => {
          const p = avail.get(id);
          if (!p) throw new HttpError(400, 'Товар больше не продаётся, обновите страницу');
          if (q > p.available) throw new HttpError(400, p.available > 0 ? `«${p.name}»: в наличии только ${p.available} ${p.unit}` : `«${p.name}» закончился`);
          return { p, q };
        });
        const itemsTotal = round2(lines.reduce((s, l) => s + l.q * l.p.price, 0));
        const deliveryPrice = shop.deliveryPrice(itemsTotal, delivery);
        const customerId = customers.findOrCreateByPhone(name, phone);
        const code = newCode();
        const r = run(`INSERT INTO orders (code, customer_id, name, phone, address, delivery, delivery_price, payment, comment, items_total, total)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`, code, customerId, name, phone, address, delivery, deliveryPrice, payment,
          str(b.comment).slice(0, 500), itemsTotal, round2(itemsTotal + deliveryPrice));
        const id = Number(r.lastInsertRowid);
        for (const l of lines) run('INSERT INTO order_items (order_id, product_id, name, qty, price) VALUES (?,?,?,?,?)', id, l.p.id, l.p.name, l.q, l.p.price);
        return orders.get(id);
      });
    },
    // Статус заказа для покупателя: нужен номер заказа и телефон
    track(code, phone) {
      const o = one('SELECT * FROM orders WHERE code = ?', str(code).toUpperCase());
      const digits = (x) => String(x || '').replace(/\D/g, '');
      if (!o || digits(phone).length < 7 || !digits(o.phone).endsWith(digits(phone).slice(-9))) throw new HttpError(404, 'Заказ не найден. Проверьте номер заказа и телефон');
      const items = all('SELECT name, qty, price FROM order_items WHERE order_id = ?', o.id);
      return { code: o.code, status: o.status, created_at: o.created_at, updated_at: o.updated_at, delivery: o.delivery,
        delivery_price: o.delivery_price, items_total: o.items_total, total: o.total, payment: o.payment, items };
    },
  };

  const orders = {
    list({ status = '' } = {}) {
      let sql = `SELECT o.*, (SELECT GROUP_CONCAT(name || ' × ' || (CASE WHEN qty = CAST(qty AS INTEGER) THEN CAST(qty AS INTEGER) ELSE qty END), ', ') FROM order_items i WHERE i.order_id = o.id) AS items_text FROM orders o`;
      const prm = [];
      if (status === 'active') sql += ` WHERE o.status IN ('new','confirmed','ready','shipped')`;
      else if (status) { sql += ' WHERE o.status = ?'; prm.push(status); }
      return all(sql + ' ORDER BY o.id DESC LIMIT 500', ...prm);
    },
    get(id) {
      const o = one('SELECT * FROM orders WHERE id = ?', id);
      if (!o) throw new HttpError(404, 'Заказ не найден');
      o.items = all(`SELECT i.*, p.stock AS product_stock FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id = ?`, id);
      return o;
    },
    countNew: () => one("SELECT COUNT(*) AS n FROM orders WHERE status = 'new'").n,
    // Смена статуса. «done» = заказ выдан/доставлен: создаётся продажа и товар списывается со склада
    setStatus(id, status, userId = null) {
      const o = orders.get(id);
      if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, 'Некорректный статус');
      if (!ORDER_ACTIVE.includes(o.status)) throw new HttpError(400, 'Заказ уже закрыт');
      return tx(() => {
        if (status === 'done') {
          const items = o.items.filter((i) => i.product_id);
          if (items.length !== o.items.length) throw new HttpError(400, 'Часть товаров заказа удалена из каталога');
          const sale = sales.create({
            customer_id: o.customer_id, user_id: userId, channel: 'online', delivery: o.delivery_price,
            payment: o.payment === 'card' ? 'card' : o.payment === 'transfer' ? 'transfer' : 'cash',
            items: items.map((i) => ({ product_id: i.product_id, qty: i.qty, price: i.price })),
            note: `Онлайн-заказ ${o.code}`,
          }, { inTx: true });
          run("UPDATE orders SET status = 'done', sale_id = ?, updated_at = datetime('now','localtime') WHERE id = ?", sale.id, id);
        } else {
          run("UPDATE orders SET status = ?, updated_at = datetime('now','localtime') WHERE id = ?", status, id);
        }
        return orders.get(id);
      });
    },
  };

  // ---------- Аналитика ----------
  const dashboard = ({ days = 30 } = {}) => {
    const d = Math.max(1, Math.min(365, num(days, 30)));
    const period = `-${d - 1} days`;
    const prevFrom = `-${2 * d - 1} days`;
    const kpi = (fromMod, toMod) => one(`
      SELECT COUNT(*) AS count, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(total - cost_total),0) AS profit
      FROM sales WHERE status = 'done'
        AND date(created_at) >= date('now','localtime', ?) AND date(created_at) <= date('now','localtime', ?)`, fromMod, toMod);
    const cur = kpi(period, '+0 days');
    const prev = kpi(prevFrom, `-${d} days`);
    const today = kpi('+0 days', '+0 days');
    const expSum = (fromMod, toMod) => one(`SELECT COALESCE(SUM(amount),0) AS v FROM expenses
      WHERE date >= date('now','localtime', ?) AND date <= date('now','localtime', ?)`, fromMod, toMod).v;
    const expCur = expSum(period, '+0 days');
    const expPrev = expSum(prevFrom, `-${d} days`);
    const expenses_by_category = all(`SELECT category, SUM(amount) AS amount FROM expenses
      WHERE date >= date('now','localtime', ?) GROUP BY category ORDER BY amount DESC`, period);

    const byDayRows = all(`
      SELECT date(created_at) AS day, SUM(total) AS revenue, SUM(total - cost_total) AS profit, COUNT(*) AS count
      FROM sales WHERE status = 'done' AND date(created_at) >= date('now','localtime', ?)
      GROUP BY day ORDER BY day`, period);
    const map = new Map(byDayRows.map((r) => [r.day, r]));
    const days_series = [];
    for (let i = d - 1; i >= 0; i--) {
      const day = one(`SELECT date('now','localtime', ?) AS d`, `-${i} days`).d;
      const r = map.get(day);
      days_series.push({ day, revenue: r ? round2(r.revenue) : 0, profit: r ? round2(r.profit) : 0, count: r ? r.count : 0 });
    }

    const top_products = all(`
      SELECT i.product_id, i.name, SUM(i.qty) AS qty, SUM(i.qty * i.price) AS revenue, SUM(i.qty * (i.price - i.cost)) AS profit
      FROM sale_items i JOIN sales s ON s.id = i.sale_id
      WHERE s.status = 'done' AND date(s.created_at) >= date('now','localtime', ?)
      GROUP BY COALESCE(i.product_id, i.name) ORDER BY revenue DESC LIMIT 7`, period);
    const by_category = all(`
      SELECT COALESCE(NULLIF(p.category,''),'Без категории') AS category, SUM(i.qty * i.price) AS revenue
      FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN products p ON p.id = i.product_id
      WHERE s.status = 'done' AND date(s.created_at) >= date('now','localtime', ?)
      GROUP BY category ORDER BY revenue DESC`, period);
    const top_customers = all(`
      SELECT c.id, c.name, COUNT(*) AS count, SUM(s.total) AS revenue
      FROM sales s JOIN customers c ON c.id = s.customer_id
      WHERE s.status = 'done' AND date(s.created_at) >= date('now','localtime', ?)
      GROUP BY c.id ORDER BY revenue DESC LIMIT 5`, period);
    const low_stock = all(`SELECT * FROM products WHERE archived = 0 AND stock <= min_stock ORDER BY (stock - min_stock), name`);
    const stock_value = one('SELECT COALESCE(SUM(stock * cost),0) AS cost, COALESCE(SUM(stock * price),0) AS retail FROM products WHERE archived = 0');
    const active_preorders = preorders.list({ status: 'active' });
    // Товары без продаж за период при ненулевом остатке («залежавшиеся»)
    const slow_movers = all(`
      SELECT p.* FROM products p WHERE p.archived = 0 AND p.stock > 0 AND NOT EXISTS (
        SELECT 1 FROM sale_items i JOIN sales s ON s.id = i.sale_id
        WHERE i.product_id = p.id AND s.status = 'done' AND date(s.created_at) >= date('now','localtime', ?))
      ORDER BY p.stock * p.cost DESC LIMIT 5`, period);

    const by_channel = all(`SELECT channel, COUNT(*) AS count, SUM(total) AS revenue FROM sales
      WHERE status = 'done' AND date(created_at) >= date('now','localtime', ?) GROUP BY channel`, period);
    const debt_total = one(`SELECT COALESCE(SUM(d), 0) AS v FROM (SELECT ${DEBT_SQL} AS d FROM customers c) WHERE d > 0`).v;
    const new_orders = orders.list({ status: 'active' }).slice(0, 6);
    const change = (a, b) => (b ? round2(((a - b) / b) * 100) : null);
    return {
      days: d,
      kpi: {
        revenue: round2(cur.revenue), profit: round2(cur.profit), count: cur.count,
        avg_check: cur.count ? round2(cur.revenue / cur.count) : 0,
        margin: cur.revenue ? round2((cur.profit / cur.revenue) * 100) : 0,
        expenses: round2(expCur),
        net_profit: round2(cur.profit - expCur),
        net_profit_change: change(cur.profit - expCur, prev.profit - expPrev),
        revenue_change: change(cur.revenue, prev.revenue),
        count_change: change(cur.count, prev.count),
        today_revenue: round2(today.revenue), today_count: today.count,
        customers_total: one('SELECT COUNT(*) AS n FROM customers').n,
        stock_cost: round2(stock_value.cost), stock_retail: round2(stock_value.retail),
        debt_total: round2(debt_total), online_new: orders.countNew(),
      },
      series: days_series, top_products, by_category, top_customers,
      low_stock, active_preorders, slow_movers, expenses_by_category, by_channel, active_orders: new_orders,
      reorder: reorder({ days: 30 }).slice(0, 6),
    };
  };

  // ---------- Экспорт в CSV и Excel ----------
  const LABELS = {
    status: { done: 'Выполнен', cancelled: 'Отменён', new: 'Новый', ordered: 'Заказан', confirmed: 'Подтверждён', ready: 'Готов', shipped: 'Отправлен', draft: 'Ожидается', received: 'Принята' },
    payment: { cash: 'Наличные', card: 'Карта', transfer: 'Перевод', debt: 'В долг', online: 'Онлайн' },
    channel: { store: 'Магазин', online: 'Интернет-магазин' },
    delivery: { pickup: 'Самовывоз', delivery: 'Доставка' },
  };
  const label = (kind) => (r, k) => LABELS[kind][r[k]] ?? r[k];
  // [ключ, заголовок, тип для Excel, преобразование]
  const EXPORTS = {
    customers: { title: 'Клиенты', rows: () => customers.list(), cols: [['id', 'ID', 'number'], ['name', 'Имя'], ['phone', 'Телефон', 'text'], ['email', 'Email'], ['debt', 'Долг', 'money'], ['sales_count', 'Покупок', 'number'], ['total_spent', 'Сумма покупок', 'money'], ['last_purchase', 'Последняя покупка'], ['notes', 'Заметки']], totals: ['debt', 'total_spent'] },
    products: { title: 'Товары', rows: () => products.list(), cols: [['id', 'ID', 'number'], ['sku', 'Артикул', 'text'], ['name', 'Название'], ['category', 'Категория'], ['unit', 'Ед.'], ['price', 'Цена', 'money'], ['cost', 'Закупка', 'money'], ['stock', 'Остаток', 'number'], ['min_stock', 'Мин. остаток', 'number'], ['reserved', 'Отложено', 'number'], ['barcode', 'Штрихкод', 'text'], ['online', 'В магазине', 'text', (r) => (r.online ? 'да' : 'нет')], ['description', 'Описание']] },
    sales: { title: 'Продажи', rows: (q) => sales.list({ ...q, limit: 100000 }), cols: [['id', '№', 'number'], ['created_at', 'Дата'], ['channel', 'Канал', 'text', label('channel')], ['customer_name', 'Клиент'], ['items_text', 'Товары'], ['discount', 'Скидка', 'money'], ['delivery', 'Доставка', 'money'], ['total', 'Сумма', 'money'], ['cost_total', 'Себестоимость', 'money'], ['profit', 'Прибыль', 'money', (r) => round2(r.total - r.cost_total)], ['payment', 'Оплата', 'text', label('payment')], ['user_name', 'Продавец'], ['status', 'Статус', 'text', label('status')], ['note', 'Комментарий']], totals: ['discount', 'delivery', 'total', 'cost_total', 'profit'] },
    preorders: { title: 'Предзаказы', rows: () => preorders.list(), cols: [['id', '№', 'number'], ['created_at', 'Создан'], ['customer_name', 'Клиент'], ['customer_phone', 'Телефон', 'text'], ['product_name', 'Товар'], ['qty', 'Кол-во', 'number'], ['deposit', 'Предоплата', 'money'], ['due_date', 'Срок'], ['status', 'Статус', 'text', label('status')], ['note', 'Комментарий']], totals: ['deposit'] },
    orders: { title: 'Онлайн-заказы', rows: () => orders.list(), cols: [['code', 'Номер', 'text'], ['created_at', 'Создан'], ['name', 'Клиент'], ['phone', 'Телефон', 'text'], ['delivery', 'Получение', 'text', label('delivery')], ['address', 'Адрес'], ['items_text', 'Товары'], ['total', 'Сумма', 'money'], ['payment', 'Оплата', 'text', label('payment')], ['status', 'Статус', 'text', label('status')], ['comment', 'Комментарий']], totals: ['total'] },
    expenses: { title: 'Расходы', rows: (q) => expenses.list(q), cols: [['date', 'Дата'], ['category', 'Категория'], ['amount', 'Сумма', 'money'], ['note', 'Комментарий']], totals: ['amount'] },
    purchases: { title: 'Закупки', rows: () => purchases.list(), cols: [['id', '№', 'number'], ['created_at', 'Создана'], ['received_at', 'Принята'], ['supplier_name', 'Поставщик'], ['items_text', 'Товары'], ['total', 'Сумма', 'money'], ['status', 'Статус', 'text', label('status')], ['note', 'Комментарий']], totals: ['total'] },
  };
  const exportTable = (entity, q = {}) => {
    const e = EXPORTS[entity];
    if (!e) throw new HttpError(404, 'Неизвестный раздел для экспорта');
    const rows = e.rows(q).map((r) => {
      const o = { ...r };
      for (const [k, , , fn] of e.cols) if (fn) o[k] = fn(r, k);
      return o;
    });
    return { title: e.title, rows, cols: e.cols, totals: e.totals || [] };
  };
  const exportCsv = (entity, q) => {
    const { rows, cols } = exportTable(entity, q);
    const esc = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    // Разделитель «;» и BOM — чтобы файл корректно открывался в русском Excel
    return '﻿' + [cols.map((c) => esc(c[1])).join(';'), ...rows.map((r) => cols.map((c) => esc(r[c[0]])).join(';'))].join('\r\n');
  };
  const toSheet = ({ title, rows, cols, totals }) => ({
    name: title, rows,
    columns: cols.map(([key, header, type]) => ({ key, header, type })),
    totals: totals.length ? Object.fromEntries(totals.map((k) => [k, true])) : null,
  });
  const exportXlsx = (entity, q) => writeXlsx([toSheet(exportTable(entity, q))]);

  // Отчёт за период: сводка, продажи по дням, товары, категории, продажи и расходы
  const reportXlsx = ({ days = 30 } = {}) => {
    const d = dashboard({ days });
    const k = d.kpi;
    const cur = settings.get().currency;
    const from = d.series[0]?.day || '', to = d.series[d.series.length - 1]?.day || '';
    const ch = (v) => (v === null ? 'нет данных' : `${v > 0 ? '+' : ''}${v}%`);
    const summary = [
      ['Период', `${from} — ${to} (${d.days} дн.)`], ['Валюта', cur],
      ['Выручка', k.revenue], ['Изменение выручки к прошлому периоду', ch(k.revenue_change)],
      ['Валовая прибыль', k.profit], ['Маржа, %', k.margin],
      ['Расходы', k.expenses], ['Чистая прибыль', k.net_profit],
      ['Количество продаж', k.count], ['Средний чек', k.avg_check],
      ...d.by_channel.map((c) => [`Выручка: ${LABELS.channel[c.channel] || c.channel}`, round2(c.revenue)]),
      ['Склад по закупочным ценам', k.stock_cost], ['Склад по ценам продажи', k.stock_retail],
      ['Долги клиентов', k.debt_total], ['Клиентов в базе', k.customers_total],
    ].map(([name, value]) => ({ name, value }));
    const allProducts = all(`
      SELECT i.name, COALESCE(NULLIF(p.category,''),'Без категории') AS category, SUM(i.qty) AS qty,
        SUM(i.qty * i.price) AS revenue, SUM(i.qty * i.cost) AS cost, SUM(i.qty * (i.price - i.cost)) AS profit
      FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN products p ON p.id = i.product_id
      WHERE s.status = 'done' AND date(s.created_at) >= ?
      GROUP BY COALESCE(i.product_id, i.name) ORDER BY revenue DESC`, from).map((r) => ({ ...r, revenue: round2(r.revenue), cost: round2(r.cost), profit: round2(r.profit) }));
    const salesT = exportTable('sales', { from, to });
    salesT.rows = salesT.rows.filter((r) => r.status !== LABELS.status.cancelled);
    const expT = exportTable('expenses', { from, to });
    return writeXlsx([
      { name: 'Сводка', columns: [{ key: 'name', header: 'Показатель', width: 40 }, { key: 'value', header: 'Значение', type: 'money', width: 22 }], rows: summary },
      { name: 'По дням', columns: [{ key: 'day', header: 'Дата' }, { key: 'count', header: 'Продаж', type: 'number' }, { key: 'revenue', header: 'Выручка', type: 'money' }, { key: 'profit', header: 'Прибыль', type: 'money' }], rows: d.series, totals: { count: true, revenue: true, profit: true } },
      { name: 'Товары', columns: [{ key: 'name', header: 'Товар' }, { key: 'category', header: 'Категория' }, { key: 'qty', header: 'Продано', type: 'number' }, { key: 'revenue', header: 'Выручка', type: 'money' }, { key: 'cost', header: 'Себестоимость', type: 'money' }, { key: 'profit', header: 'Прибыль', type: 'money' }], rows: allProducts, totals: { qty: true, revenue: true, cost: true, profit: true } },
      { name: 'Категории', columns: [{ key: 'category', header: 'Категория' }, { key: 'revenue', header: 'Выручка', type: 'money' }], rows: d.by_category.map((c) => ({ ...c, revenue: round2(c.revenue) })), totals: { revenue: true } },
      toSheet({ ...salesT, title: 'Продажи' }),
      toSheet({ ...expT, title: 'Расходы' }),
    ]);
  };

  // ---------- Импорт из Excel / CSV ----------
  const norm = (h) => String(h ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, '');
  const IMPORT_FIELDS = {
    products: {
      id: ['id', 'ид'], sku: ['артикул', 'sku', 'код', 'кодтовара'], name: ['название', 'наименование', 'товар', 'name', 'наименованиетовара'],
      category: ['категория', 'группа', 'category'], unit: ['ед', 'единица', 'едизм', 'единицаизмерения', 'unit'],
      price: ['цена', 'ценапродажи', 'розничнаяцена', 'price'], cost: ['закупка', 'закупочнаяцена', 'себестоимость', 'cost', 'ценазакупки'],
      stock: ['остаток', 'количество', 'колво', 'stock', 'qty'], min_stock: ['минимальныйостаток', 'миностаток', 'мин', 'min', 'minstock'],
      barcode: ['штрихкод', 'barcode', 'ean'], online: ['вмагазине', 'онлайн', 'online', 'показыватьвмагазине'], description: ['описание', 'description'],
    },
    customers: {
      id: ['id', 'ид'], name: ['имя', 'клиент', 'фио', 'name', 'название', 'наименование'], phone: ['телефон', 'phone', 'тел', 'номер', 'номертелефона'],
      email: ['email', 'почта', 'емейл', 'электроннаяпочта', 'email'], notes: ['заметки', 'комментарий', 'примечание', 'notes'],
    },
  };
  const parseNum = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').replace(/[\s ]/g, '').replace(/[^\d,.-]/g, '');
    if (!s) return String(v ?? '').trim() ? NaN : null;
    const n = Number(s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : NaN;
  };
  const yes = (v) => !/^(0|нет|no|false|ложь|-)$/i.test(String(v).trim());

  const importTable = (entity, buf, { dryRun = true } = {}) => {
    const fields = IMPORT_FIELDS[entity];
    if (!fields) throw new HttpError(404, 'Неизвестный раздел для импорта');
    let table;
    try { table = readTable(buf); } catch (e) { throw new HttpError(400, e.message); }
    // Ищем строку заголовков среди первых 10 строк
    let headerRow = -1, map = {};
    for (let i = 0; i < Math.min(10, table.length); i++) {
      const m = {}; const usedCols = new Set();
      const heads = (table[i] || []).map(norm);
      // Сначала точные совпадения, затем начало заголовка («Цена, сум» → «цена»)
      for (const exact of [true, false]) heads.forEach((n, ci) => {
        if (!n || usedCols.has(ci)) return;
        for (const [f, syn] of Object.entries(fields)) {
          if (m[f] !== undefined) continue;
          if (syn.some((x) => (exact ? n === x : x.length >= 3 && n.startsWith(x)))) { m[f] = ci; usedCols.add(ci); break; }
        }
      });
      if (m.name !== undefined) { headerRow = i; map = m; break; }
    }
    if (headerRow < 0) throw new HttpError(400, `Не найдена строка заголовков. Нужна колонка «${entity === 'products' ? 'Название' : 'Имя'}»`);
    const columns = Object.keys(map);
    const result = { created: 0, updated: 0, unchanged: 0, skipped: 0, errors: [], preview: [], columns, total: 0 };
    const cell = (row, f) => (map[f] === undefined ? undefined : row[map[f]]);
    const has = (row, f) => { const v = cell(row, f); return v !== undefined && String(v).trim() !== ''; };

    db.exec('SAVEPOINT import');
    try {
      for (let i = headerRow + 1; i < table.length; i++) {
        const row = table[i] || [];
        if (!row.some((v) => String(v).trim() !== '')) continue;
        result.total++;
        const line = i + 1;
        try {
          if (!has(row, 'name')) throw new HttpError(400, 'пустое название');
          let action;
          if (entity === 'products') {
            const b = {};
            for (const f of ['sku', 'name', 'category', 'unit', 'barcode', 'description']) if (has(row, f)) b[f] = str(cell(row, f));
            for (const f of ['price', 'cost', 'min_stock', 'stock']) if (has(row, f)) {
              const n = parseNum(cell(row, f));
              if (Number.isNaN(n) || n < 0) throw new HttpError(400, `некорректное число в колонке «${f === 'price' ? 'Цена' : f === 'cost' ? 'Закупка' : f === 'stock' ? 'Остаток' : 'Мин. остаток'}»`);
              b[f] = n;
            }
            if (has(row, 'online')) b.online = yes(cell(row, 'online')) ? 1 : 0;
            const id = has(row, 'id') ? parseNum(cell(row, 'id')) : null;
            const existing = (id && one('SELECT * FROM products WHERE id = ?', id))
              || (b.sku && one('SELECT * FROM products WHERE sku = ? COLLATE NOCASE AND sku <> \'\'', b.sku))
              || (b.barcode && one('SELECT * FROM products WHERE barcode = ? AND barcode <> \'\'', b.barcode))
              || one('SELECT * FROM products WHERE name = ? COLLATE NOCASE', b.name);
            if (existing) {
              const { stock, ...rest } = b;
              const changed = Object.entries(rest).some(([k, v]) => String(existing[k] ?? '') !== String(v)) || existing.archived;
              const stockChanged = stock !== undefined && stock !== existing.stock;
              if (changed) products.update(existing.id, { ...rest, archived: 0 });
              if (stockChanged) moveStock(existing.id, stock - existing.stock, 'adjust', 'Импорт из Excel');
              action = changed || stockChanged ? 'updated' : 'unchanged';
              if (action !== 'unchanged') result.preview.length < 50 && result.preview.push({ line, action, name: b.name, details: stockChanged ? `остаток ${existing.stock} → ${stock}` : '' });
            } else {
              const id2 = Number(run(`INSERT INTO products (sku, name, category, unit, price, cost, stock, min_stock, description, barcode, online)
                VALUES (?,?,?,?,?,?,0,?,?,?,?)`, b.sku || '', b.name, b.category || '', b.unit || 'шт', b.price || 0, b.cost || 0, b.min_stock || 0, b.description || '', b.barcode || '', b.online ?? 1).lastInsertRowid);
              if (b.stock) moveStock(id2, b.stock, 'in', 'Импорт из Excel');
              action = 'created';
              result.preview.length < 50 && result.preview.push({ line, action, name: b.name, details: b.stock ? `остаток ${b.stock}` : '' });
            }
          } else {
            const b = {};
            for (const f of ['name', 'phone', 'email', 'notes']) if (has(row, f)) b[f] = str(cell(row, f));
            const id = has(row, 'id') ? parseNum(cell(row, 'id')) : null;
            const digits = (b.phone || '').replace(/\D/g, '');
            const existing = (id && one('SELECT * FROM customers WHERE id = ?', id))
              || (digits.length >= 7 && all("SELECT * FROM customers WHERE phone <> ''").find((c) => c.phone.replace(/\D/g, '').endsWith(digits.slice(-9))))
              || (!digits && one('SELECT * FROM customers WHERE name = ? COLLATE NOCASE', b.name));
            if (existing) {
              const changed = Object.entries(b).some(([k, v]) => String(existing[k] ?? '') !== v);
              if (changed) customers.update(existing.id, b);
              action = changed ? 'updated' : 'unchanged';
              if (changed) result.preview.length < 50 && result.preview.push({ line, action, name: b.name, details: b.phone || '' });
            } else {
              run('INSERT INTO customers (name, phone, email, notes) VALUES (?,?,?,?)', b.name, b.phone || '', b.email || '', b.notes || '');
              action = 'created';
              result.preview.length < 50 && result.preview.push({ line, action, name: b.name, details: b.phone || '' });
            }
          }
          result[action]++;
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
          result.skipped++;
          if (result.errors.length < 50) result.errors.push({ line, message: e.message });
        }
      }
      if (result.total > 5000) throw new HttpError(400, 'Слишком много строк: максимум 5000 за раз');
      db.exec(dryRun ? 'ROLLBACK TO import' : 'RELEASE import');
      if (dryRun) db.exec('RELEASE import');
    } catch (e) {
      db.exec('ROLLBACK TO import'); db.exec('RELEASE import');
      throw e;
    }
    result.dry_run = dryRun;
    return result;
  };

  // Шаблон для импорта
  const importTemplate = (entity) => {
    if (entity === 'products') return writeXlsx([{ name: 'Товары', columns: ['Артикул', 'Название', 'Категория', 'Ед.', 'Цена', 'Закупка', 'Остаток', 'Мин. остаток', 'Штрихкод', 'В магазине', 'Описание'].map((h, i) => ({ key: 'c' + i, header: h, type: [4, 5, 6, 7].includes(i) ? 'number' : 'text' })), rows: [{ c0: 'A-001', c1: 'Пример товара', c2: 'Категория', c3: 'шт', c4: 150000, c5: 100000, c6: 10, c7: 2, c8: '', c9: 'да', c10: 'Описание для интернет-магазина' }] }]);
    if (entity === 'customers') return writeXlsx([{ name: 'Клиенты', columns: ['Имя', 'Телефон', 'Email', 'Заметки'].map((h, i) => ({ key: 'c' + i, header: h, type: 'text' })), rows: [{ c0: 'Иван Петров', c1: '+998 90 123 45 67', c2: '', c3: 'Постоянный клиент' }] }]);
    throw new HttpError(404, 'Неизвестный шаблон');
  };

  return { db, settings, customers, products, sales, preorders, suppliers, purchases, reorder, expenses, shop, orders, dashboard, exportCsv, exportXlsx, reportXlsx, importTable, importTemplate };
}
