// Демо-данные для первого запуска (на примере веломагазина из репозитория).
// Отключить: DEMO=0 npm start. Своя база создаётся заново, если удалить файл data/business.db.

export function seedDemo(api) {
  let s = 42;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  api.settings.update({ business_name: 'Веломагазин «Педаль»', currency: '₽' });

  const productsData = [
    ['BK-001', 'Trek Marlin 7 29" 2022', 'Велосипеды', 115000, 82000, 30, 2],
    ['BK-002', 'Trek Verve 2 Disc 2022', 'Велосипеды', 89300, 64000, 30, 2],
    ['BK-003', 'Bianchi ARCADEX GRX600 2022', 'Велосипеды', 351890, 260000, 6, 1],
    ['BK-004', 'Merida Big.Nine 100 2023', 'Велосипеды', 72500, 51000, 14, 3],
    ['AC-010', 'Шлем Giro Fixture MIPS', 'Аксессуары', 6900, 3900, 20, 5],
    ['AC-011', 'Фонарь передний 800 лм', 'Аксессуары', 2450, 1200, 45, 10],
    ['AC-012', 'Замок U-Lock Kryptonite', 'Аксессуары', 5200, 3100, 40, 5],
    ['AC-013', 'Флягодержатель алюминиевый', 'Аксессуары', 650, 240, 100, 15],
    ['PT-020', 'Камера 29" Schwalbe', 'Запчасти', 790, 380, 120, 20],
    ['PT-021', 'Покрышка Maxxis Ardent 29x2.25', 'Запчасти', 4300, 2600, 50, 8],
    ['PT-022', 'Цепь Shimano CN-HG601 11 ск.', 'Запчасти', 3150, 1900, 22, 6],
  ];
  const start = new Date(); start.setDate(start.getDate() - 91);
  const startStr = start.toISOString().slice(0, 10) + ' 09:00:00';
  const products = productsData.map(([sku, name, category, price, cost, stock, min_stock]) =>
    api.products.create({ sku, name, category, price, cost, stock, min_stock, unit: 'шт', created_at: startStr }));

  const names = ['Алексей Смирнов', 'Мария Иванова', 'Дмитрий Кузнецов', 'Екатерина Попова', 'Игорь Соколов', 'Анна Лебедева',
    'Сергей Козлов', 'Ольга Новикова', 'Павел Морозов', 'Наталья Волкова', 'Артём Фёдоров', 'Юлия Михайлова'];
  const customers = names.map((name, i) => api.customers.create({
    name, phone: `+7 9${String(10 + i * 7).padStart(2, '0')} ${String(100 + i * 37).slice(0, 3)}-${String(10 + i * 3).padStart(2, '0')}-${String(20 + i * 5).padStart(2, '0')}`,
    email: i % 3 === 0 ? '' : `client${i + 1}@example.com`,
    notes: i === 0 ? 'Постоянный клиент, скидка 5%' : '',
  }));

  // ~3 месяца продаж: чаще аксессуары и запчасти, реже велосипеды
  const weights = [3, 3, 1, 3, 6, 8, 5, 9, 12, 6, 5];
  const pool = weights.flatMap((w, i) => Array(w).fill(products[i]));
  const now = new Date();
  for (let daysAgo = 89; daysAgo >= 0; daysAgo--) {
    const n = Math.floor(rnd() * 4) + (daysAgo % 7 < 2 ? 2 : 0);
    for (let k = 0; k < n; k++) {
      const d = new Date(now); d.setDate(d.getDate() - daysAgo);
      d.setHours(10 + Math.floor(rnd() * 9), Math.floor(rnd() * 60), 0, 0);
      const created_at = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
      const lines = new Map();
      const count = 1 + Math.floor(rnd() * 2.2);
      for (let j = 0; j < count; j++) { const p = pick(pool); lines.set(p.id, (lines.get(p.id) || 0) + 1); }
      const items = [...lines].map(([product_id, qty]) => ({ product_id, qty }));
      try {
        api.sales.create({
          customer_id: rnd() < 0.6 ? pick(customers).id : null,
          items, payment: rnd() < 0.65 ? 'card' : 'cash', created_at,
        });
      } catch { /* закончился товар — пропускаем */ }
    }
  }

  // Поставка, чтобы был пример прихода
  api.products.stock(products[4].id, { type: 'in', qty: 10, note: 'Поставка от ООО «ВелоОпт»' });

  // Предзаказы
  const due = (days) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
  api.preorders.create({ customer_id: customers[1].id, product_id: products[2].id, qty: 1, deposit: 50000, due_date: due(10), note: 'Размер рамы 54, синий' });
  api.preorders.create({ customer_id: customers[4].id, product_id: products[0].id, qty: 1, deposit: 10000, due_date: due(3), note: 'Размер L' });
  const o = api.preorders.create({ customer_id: customers[7].id, product_id: products[9].id, qty: 2, deposit: 0, due_date: due(-2), note: 'Позвонить при поступлении' });
  api.preorders.update(o.id, { status: 'ordered' });
}
