// Демо-данные для первого запуска (на примере веломагазина из репозитория).
// Отключить: DEMO=0 npm start. Своя база создаётся заново, если удалить файл data/business.db.

export function seedDemo(api) {
  let s = 42;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  const day = (d) => stamp(d).slice(0, 10);
  const now = new Date();
  const ago = (days, h = 9) => { const d = new Date(now); d.setDate(d.getDate() - days); d.setHours(h, 0, 0, 0); return d; };

  api.settings.update({
    business_name: 'Веломагазин «Педаль»', currency: 'сум',
    shop_about: 'Велосипеды, аксессуары и запчасти с гарантией. Соберём и настроим велосипед перед выдачей.',
    shop_phone: '+998 90 123-45-67', shop_address: 'Ташкент, ул. Примерная, 1', shop_hours: 'Ежедневно 10:00–20:00',
    delivery_enabled: '1', delivery_price: '30000', free_delivery_from: '1000000',
  });
  const descriptions = {
    'BK-001': 'Горный хардтейл на колёсах 29". Гидравлические дисковые тормоза, трансмиссия 2×9, воздушная вилка.',
    'BK-002': 'Городской гибрид для поездок по городу и паркам. Дисковые тормоза, удобная посадка.',
    'BK-003': 'Гравийный велосипед на группе Shimano GRX 600. Для дальних поездок по асфальту и грунту.',
    'BK-004': 'Надёжный горный велосипед для начинающих: 29", алюминиевая рама, дисковые тормоза.',
    'AC-010': 'Шлем с системой MIPS для защиты от вращательных ударов. Регулировка размера.',
    'AC-011': 'Яркий передний фонарь 800 люмен, зарядка по USB-C, 5 режимов.',
    'AC-012': 'Прочный U-образный замок с ключом и креплением на раму.',
    'AC-013': 'Лёгкий алюминиевый флягодержатель, подходит для стандартных фляг.',
    'PT-020': 'Велокамера 29" с ниппелем Presta.',
    'PT-021': 'Универсальная MTB-покрышка с отличным сцеплением на грунте.',
    'PT-022': 'Цепь для 11-скоростных трансмиссий Shimano.',
  };

  // Цены в сумах: [артикул, название, категория, цена, закупка, начальная поставка, мин. остаток]
  const productsData = [
    ['BK-001', 'Trek Marlin 7 29" 2022', 'Велосипеды', 16100000, 11500000, 30, 2],
    ['BK-002', 'Trek Verve 2 Disc 2022', 'Велосипеды', 12500000, 8960000, 30, 2],
    ['BK-003', 'Bianchi ARCADEX GRX600 2022', 'Велосипеды', 49260000, 36400000, 6, 1],
    ['BK-004', 'Merida Big.Nine 100 2023', 'Велосипеды', 10150000, 7140000, 14, 3],
    ['AC-010', 'Шлем Giro Fixture MIPS', 'Аксессуары', 966000, 546000, 20, 5],
    ['AC-011', 'Фонарь передний 800 лм', 'Аксессуары', 343000, 168000, 45, 10],
    ['AC-012', 'Замок U-Lock Kryptonite', 'Аксессуары', 728000, 434000, 40, 5],
    ['AC-013', 'Флягодержатель алюминиевый', 'Аксессуары', 91000, 34000, 100, 15],
    ['PT-020', 'Камера 29" Schwalbe', 'Запчасти', 111000, 53000, 120, 20],
    ['PT-021', 'Покрышка Maxxis Ardent 29x2.25', 'Запчасти', 602000, 364000, 50, 8],
    ['PT-022', 'Цепь Shimano CN-HG601 11 ск.', 'Запчасти', 441000, 266000, 22, 6],
  ];
  const products = productsData.map(([sku, name, category, price, cost, , min_stock]) =>
    api.products.create({ sku, name, category, price, cost, stock: 0, min_stock, unit: 'шт',
      description: descriptions[sku], barcode: `478000${sku.replace(/\D/g, '').padStart(7, '0')}` }));

  const velo = api.suppliers.create({ name: 'ООО «VeloOpt»', phone: '+998 71 200-10-10', email: 'sales@velo-opt.example', notes: 'Велосипеды, оплата по факту' });
  const parts = api.suppliers.create({ name: 'ИП «Запчасти Сервис»', phone: '+998 90 123-45-67', notes: 'Запчасти и аксессуары, доставка 2–3 дня' });

  // Начальная поставка 90 дней назад
  api.purchases.create({ supplier_id: velo.id, note: 'Стартовая поставка велосипедов', receive: true, created_at: stamp(ago(91)),
    items: products.slice(0, 4).map((p, i) => ({ product_id: p.id, qty: productsData[i][5], cost: p.cost })) });
  api.purchases.create({ supplier_id: parts.id, note: 'Стартовая поставка', receive: true, created_at: stamp(ago(91)),
    items: products.slice(4).map((p, i) => ({ product_id: p.id, qty: productsData[i + 4][5], cost: p.cost })) });

  const names = ['Азиз Каримов', 'Мадина Юсупова', 'Дмитрий Ким', 'Нигора Рахимова', 'Тимур Алиев', 'Анна Лебедева',
    'Жасур Тошматов', 'Ольга Новикова', 'Шерзод Ахмедов', 'Дилноза Насырова', 'Артём Фёдоров', 'Гульнора Исмаилова'];
  const customers = names.map((name, i) => api.customers.create({
    name, phone: `+998 9${i % 10} ${100 + i * 37}-${pad(10 + i * 3)}-${pad(20 + i * 5)}`,
    email: i % 3 === 0 ? '' : `client${i + 1}@example.com`,
    notes: i === 0 ? 'Постоянный клиент, скидка 5%' : '',
  }));

  // ~3 месяца продаж: чаще аксессуары и запчасти, реже велосипеды
  const weights = [3, 3, 1, 3, 6, 8, 5, 9, 12, 6, 5];
  const pool = weights.flatMap((w, i) => Array(w).fill(products[i]));
  for (let daysAgo = 89; daysAgo >= 0; daysAgo--) {
    const n = Math.floor(rnd() * 4) + (daysAgo % 7 < 2 ? 2 : 0);
    for (let k = 0; k < n; k++) {
      const d = ago(daysAgo, 10 + Math.floor(rnd() * 9)); d.setMinutes(Math.floor(rnd() * 60));
      const lines = new Map();
      const count = 1 + Math.floor(rnd() * 2.2);
      for (let j = 0; j < count; j++) { const p = pick(pool); lines.set(p.id, (lines.get(p.id) || 0) + 1); }
      const online = rnd() < 0.2;
      try {
        api.sales.create({
          customer_id: online || rnd() < 0.6 ? pick(customers).id : null,
          items: [...lines].map(([product_id, qty]) => ({ product_id, qty })),
          payment: pick(['card', 'card', 'cash', 'transfer']), created_at: stamp(d),
          channel: online ? 'online' : 'store', note: online ? 'Онлайн-заказ' : '',
        });
      } catch { /* закончился товар — пропускаем */ }
    }
    if (daysAgo === 45) {
      api.purchases.create({ supplier_id: parts.id, note: 'Пополнение аксессуаров', receive: true, created_at: stamp(ago(45, 11)),
        items: [{ product_id: products[4].id, qty: 10 }, { product_id: products[7].id, qty: 30 }, { product_id: products[8].id, qty: 40 }] });
    }
  }

  // Черновик закупки — ждёт поставки
  api.purchases.create({ supplier_id: parts.id, note: 'Заказано по телефону, ждём в пятницу',
    items: [{ product_id: products[9].id, qty: 10 }, { product_id: products[10].id, qty: 12 }] });

  // Расходы за 3 месяца
  for (const m of [2, 1, 0]) {
    const base = ago(m * 30 + 1);
    api.expenses.create({ date: day(base), category: 'Аренда', amount: 6000000, note: 'Аренда магазина' });
    api.expenses.create({ date: day(base), category: 'Зарплата', amount: 8500000, note: 'Продавец и механик' });
    api.expenses.create({ date: day(ago(m * 30 + 5)), category: 'Коммунальные услуги', amount: 650000 + m * 40000, note: 'Свет, вода, интернет' });
    api.expenses.create({ date: day(ago(m * 30 + 12)), category: 'Реклама', amount: 1200000, note: 'Instagram, таргет' });
  }
  api.expenses.create({ date: day(ago(20)), category: 'Доставка', amount: 350000, note: 'Доставка поставки' });

  // Продажа в долг и частичная оплата
  api.sales.create({ customer_id: customers[6].id, items: [{ product_id: products[9].id, qty: 2 }, { product_id: products[8].id, qty: 2 }], payment: 'debt', note: 'Отдаст до конца месяца', created_at: stamp(ago(6, 15)) });
  api.customers.addPayment(customers[6].id, { amount: 500000, note: 'Частичная оплата наличными' });

  // Онлайн-заказы из интернет-магазина
  api.shop.placeOrder({ name: 'Бобур Рашидов', phone: '+998 93 555-12-34', delivery: 'delivery', address: 'Ташкент, Юнусабад, 4-й квартал, дом 12, кв. 5', payment: 'cash',
    items: [{ product_id: products[5].id, qty: 1 }, { product_id: products[6].id, qty: 1 }], comment: 'Позвоните за час до доставки' });
  const o2 = api.shop.placeOrder({ name: 'Мадина Юсупова', phone: customers[1].phone, delivery: 'pickup', payment: 'card', items: [{ product_id: products[7].id, qty: 2 }] });
  api.orders.setStatus(o2.id, 'ready');

  // Предзаказы
  const due = (days) => { const d = new Date(now); d.setDate(d.getDate() + days); return day(d); };
  api.preorders.create({ customer_id: customers[1].id, product_id: products[2].id, qty: 1, deposit: 7000000, due_date: due(10), note: 'Размер рамы 54, синий' });
  api.preorders.create({ customer_id: customers[4].id, product_id: products[0].id, qty: 1, deposit: 1500000, due_date: due(3), note: 'Размер L' });
  const o = api.preorders.create({ customer_id: customers[7].id, product_id: products[9].id, qty: 2, deposit: 0, due_date: due(-2), note: 'Позвонить при поступлении' });
  api.preorders.update(o.id, { status: 'ordered' });
}
