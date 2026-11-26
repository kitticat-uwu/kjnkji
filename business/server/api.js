// REST API бизнес-системы. Все функции работают поверх одного подключения к SQLite.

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

  // ---------- Настройки ----------
  const settings = {
    get() {
      const rows = all('SELECT key, value FROM settings');
      const s = { business_name: 'Мой бизнес', currency: 'сум' };
      for (const r of rows) s[r.key] = r.value;
      return s;
    },
    update(body) {
      for (const key of ['business_name', 'currency']) {
        if (key in body) run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, str(body[key]));
      }
      return settings.get();
    },
  };

  // ---------- Клиенты ----------
  const customers = {
    list({ q = '' } = {}) {
      const like = `%${q}%`;
      return all(`
        SELECT c.*,
          COALESCE((SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done'), 0) AS sales_count,
          COALESCE((SELECT SUM(total) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done'), 0) AS total_spent,
          (SELECT MAX(created_at) FROM sales s WHERE s.customer_id = c.id AND s.status = 'done') AS last_purchase
        FROM customers c
        WHERE c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?
        ORDER BY c.name COLLATE NOCASE`, like, like, like);
    },
    get(id) {
      const c = getCustomer(id);
      c.sales = all(`SELECT * FROM sales WHERE customer_id = ? ORDER BY created_at DESC`, id);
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
          COALESCE((SELECT SUM(qty) FROM preorders o WHERE o.product_id = p.id AND o.status IN ('new','ordered')), 0) AS reserved
        FROM products p
        WHERE (p.name LIKE ? OR p.sku LIKE ? OR p.category LIKE ?) AND p.archived = ?`;
      if (low === '1') sql += ' AND p.stock <= p.min_stock';
      sql += ' ORDER BY p.name COLLATE NOCASE';
      return all(sql, like, like, like, archived === '1' ? 1 : 0);
    },
    get(id) {
      const p = getProduct(id);
      p.movements = all('SELECT * FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 100', id);
      return p;
    },
    create(b) {
      return tx(() => {
        const stock = num(b.stock);
        const r = run(`INSERT INTO products (sku, name, category, unit, price, cost, stock, min_stock)
          VALUES (?,?,?,?,?,?,0,?)`,
          str(b.sku), required(b.name, 'Название'), str(b.category), str(b.unit) || 'шт',
          num(b.price), num(b.cost), num(b.min_stock));
        const id = Number(r.lastInsertRowid);
        if (stock) moveStock(id, stock, 'in', 'Начальный остаток', null, str(b.created_at) || null);
        return getProduct(id);
      });
    },
    update(id, b) {
      const p = getProduct(id);
      run(`UPDATE products SET sku=?, name=?, category=?, unit=?, price=?, cost=?, min_stock=?, archived=? WHERE id=?`,
        str(b.sku ?? p.sku), required(b.name ?? p.name, 'Название'), str(b.category ?? p.category),
        str(b.unit ?? p.unit) || 'шт', num(b.price ?? p.price), num(b.cost ?? p.cost),
        num(b.min_stock ?? p.min_stock), b.archived === undefined ? p.archived : (b.archived ? 1 : 0), id);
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
    list({ from = '', to = '', customer_id = '' } = {}) {
      let sql = `SELECT s.*, c.name AS customer_name, u.name AS user_name,
          (SELECT GROUP_CONCAT(name || ' × ' || qty, ', ') FROM sale_items i WHERE i.sale_id = s.id) AS items_text
        FROM sales s LEFT JOIN customers c ON c.id = s.customer_id LEFT JOIN users u ON u.id = s.user_id WHERE 1=1`;
      const p = [];
      if (from) { sql += ' AND date(s.created_at) >= date(?)'; p.push(from); }
      if (to) { sql += ' AND date(s.created_at) <= date(?)'; p.push(to); }
      if (customer_id) { sql += ' AND s.customer_id = ?'; p.push(num(customer_id)); }
      sql += ' ORDER BY s.created_at DESC, s.id DESC LIMIT 500';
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
        const total = round2(subtotal - discount);
        const costTotal = round2(lines.reduce((s, l) => s + l.qty * l.p.cost, 0));
        const createdAt = str(b.created_at) || null;
        const prepaid = Math.min(Math.max(0, num(b.prepaid)), total);
        const r = run(`INSERT INTO sales (customer_id, user_id, total, cost_total, discount, prepaid, payment, note, created_at)
          VALUES (?,?,?,?,?,?,?,?, COALESCE(?, datetime('now','localtime')))`,
          customerId, b.user_id || null, total, costTotal, discount, prepaid, str(b.payment) || 'cash', str(b.note), createdAt);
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
          (SELECT GROUP_CONCAT(name || ' × ' || qty, ', ') FROM purchase_items i WHERE i.purchase_id = p.id) AS items_text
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
        COALESCE((SELECT SUM(qty) FROM preorders o WHERE o.product_id = p.id AND o.status IN ('new','ordered')), 0) AS reserved,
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
      },
      series: days_series, top_products, by_category, top_customers,
      low_stock, active_preorders, slow_movers, expenses_by_category,
      reorder: reorder({ days: 30 }).slice(0, 6),
    };
  };

  // ---------- Экспорт CSV ----------
  const csv = (rows, cols) => {
    const esc = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    // Разделитель «;» и BOM — чтобы файл корректно открывался в русском Excel
    return '﻿' + [cols.map((c) => esc(c[1])).join(';'), ...rows.map((r) => cols.map((c) => esc(r[c[0]])).join(';'))].join('\r\n');
  };
  const exportCsv = (entity) => {
    switch (entity) {
      case 'customers': return csv(customers.list(), [['id', 'ID'], ['name', 'Имя'], ['phone', 'Телефон'], ['email', 'Email'], ['sales_count', 'Покупок'], ['total_spent', 'Сумма покупок'], ['last_purchase', 'Последняя покупка'], ['notes', 'Заметки']]);
      case 'products': return csv(products.list(), [['id', 'ID'], ['sku', 'Артикул'], ['name', 'Название'], ['category', 'Категория'], ['unit', 'Ед.'], ['price', 'Цена'], ['cost', 'Закупка'], ['stock', 'Остаток'], ['min_stock', 'Мин. остаток'], ['reserved', 'В предзаказах']]);
      case 'sales': return csv(sales.list(), [['id', '№'], ['created_at', 'Дата'], ['customer_name', 'Клиент'], ['items_text', 'Товары'], ['discount', 'Скидка'], ['total', 'Сумма'], ['cost_total', 'Себестоимость'], ['payment', 'Оплата'], ['user_name', 'Продавец'], ['status', 'Статус'], ['note', 'Комментарий']]);
      case 'preorders': return csv(preorders.list(), [['id', '№'], ['created_at', 'Создан'], ['customer_name', 'Клиент'], ['customer_phone', 'Телефон'], ['product_name', 'Товар'], ['qty', 'Кол-во'], ['deposit', 'Предоплата'], ['due_date', 'Срок'], ['status', 'Статус'], ['note', 'Комментарий']]);
      case 'expenses': return csv(expenses.list(), [['date', 'Дата'], ['category', 'Категория'], ['amount', 'Сумма'], ['note', 'Комментарий']]);
      case 'purchases': return csv(purchases.list(), [['id', '№'], ['created_at', 'Создана'], ['received_at', 'Принята'], ['supplier_name', 'Поставщик'], ['items_text', 'Товары'], ['total', 'Сумма'], ['status', 'Статус'], ['note', 'Комментарий']]);
      default: throw new HttpError(404, 'Неизвестный раздел для экспорта');
    }
  };

  return { db, settings, customers, products, sales, preorders, suppliers, purchases, reorder, expenses, dashboard, exportCsv };
}
