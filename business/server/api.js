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
      const s = { business_name: 'Мой бизнес', currency: '₽' };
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
      let sql = `SELECT s.*, c.name AS customer_name,
          (SELECT GROUP_CONCAT(name || ' × ' || qty, ', ') FROM sale_items i WHERE i.sale_id = s.id) AS items_text
        FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE 1=1`;
      const p = [];
      if (from) { sql += ' AND date(s.created_at) >= date(?)'; p.push(from); }
      if (to) { sql += ' AND date(s.created_at) <= date(?)'; p.push(to); }
      if (customer_id) { sql += ' AND s.customer_id = ?'; p.push(num(customer_id)); }
      sql += ' ORDER BY s.created_at DESC, s.id DESC LIMIT 500';
      return all(sql, ...p);
    },
    get(id) {
      const s = one('SELECT s.*, c.name AS customer_name FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?', id);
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
        const r = createdAt
          ? run('INSERT INTO sales (customer_id, total, cost_total, discount, payment, note, created_at) VALUES (?,?,?,?,?,?,?)',
              customerId, total, costTotal, discount, str(b.payment) || 'cash', str(b.note), createdAt)
          : run('INSERT INTO sales (customer_id, total, cost_total, discount, payment, note) VALUES (?,?,?,?,?,?)',
              customerId, total, costTotal, discount, str(b.payment) || 'cash', str(b.note));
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
    fulfill(id) {
      const o = getPreorder(id);
      if (!['new', 'ordered'].includes(o.status)) throw new HttpError(400, 'Предзаказ не активен');
      if (!o.product_id) throw new HttpError(400, 'Товар предзаказа удалён');
      return tx(() => {
        const sale = sales.create({
          customer_id: o.customer_id,
          items: [{ product_id: o.product_id, qty: o.qty }],
          note: `Выдача предзаказа №${id}` + (o.deposit ? `, предоплата ${o.deposit}` : ''),
        }, { inTx: true });
        run("UPDATE preorders SET status = 'done', sale_id = ? WHERE id = ?", sale.id, id);
        return getPreorder(id);
      });
    },
    remove(id) { getPreorder(id); run('DELETE FROM preorders WHERE id = ?', id); return { ok: true }; },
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
        revenue_change: change(cur.revenue, prev.revenue),
        count_change: change(cur.count, prev.count),
        today_revenue: round2(today.revenue), today_count: today.count,
        customers_total: one('SELECT COUNT(*) AS n FROM customers').n,
        stock_cost: round2(stock_value.cost), stock_retail: round2(stock_value.retail),
      },
      series: days_series, top_products, by_category, top_customers,
      low_stock, active_preorders, slow_movers,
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
      case 'sales': return csv(sales.list(), [['id', '№'], ['created_at', 'Дата'], ['customer_name', 'Клиент'], ['items_text', 'Товары'], ['discount', 'Скидка'], ['total', 'Сумма'], ['cost_total', 'Себестоимость'], ['payment', 'Оплата'], ['status', 'Статус'], ['note', 'Комментарий']]);
      case 'preorders': return csv(preorders.list(), [['id', '№'], ['created_at', 'Создан'], ['customer_name', 'Клиент'], ['customer_phone', 'Телефон'], ['product_name', 'Товар'], ['qty', 'Кол-во'], ['deposit', 'Предоплата'], ['due_date', 'Срок'], ['status', 'Статус'], ['note', 'Комментарий']]);
      default: throw new HttpError(404, 'Неизвестный раздел для экспорта');
    }
  };

  return { settings, customers, products, sales, preorders, dashboard, exportCsv };
}
