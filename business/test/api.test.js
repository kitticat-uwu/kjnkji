import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApi } from '../server/api.js';
import { seedDemo } from '../server/seed.js';

const fresh = () => createApi(openDb(':memory:').db);

test('продажа списывает товар, отмена возвращает', () => {
  const api = fresh();
  const p = api.products.create({ name: 'Товар', price: 100, cost: 60, stock: 5, min_stock: 2 });
  const s = api.sales.create({ items: [{ product_id: p.id, qty: 2 }], discount: 20 });
  assert.equal(s.total, 180);
  assert.equal(s.cost_total, 120);
  assert.equal(api.products.get(p.id).stock, 3);
  api.sales.cancel(s.id);
  assert.equal(api.products.get(p.id).stock, 5);
  assert.throws(() => api.sales.cancel(s.id), /уже отменена/);
});

test('нельзя продать больше остатка', () => {
  const api = fresh();
  const p = api.products.create({ name: 'Товар', price: 100, stock: 1 });
  assert.throws(() => api.sales.create({ items: [{ product_id: p.id, qty: 2 }] }), /Недостаточно/);
  assert.equal(api.products.get(p.id).stock, 1);
});

test('низкий остаток и инвентаризация', () => {
  const api = fresh();
  const p = api.products.create({ name: 'Товар', price: 10, stock: 10, min_stock: 3 });
  assert.equal(api.products.list({ low: '1' }).length, 0);
  api.products.stock(p.id, { type: 'adjust', qty: 2 });
  assert.equal(api.products.list({ low: '1' }).length, 1);
  api.products.stock(p.id, { type: 'in', qty: 8, cost: 7 });
  const after = api.products.get(p.id);
  assert.equal(after.stock, 10);
  assert.equal(after.cost, 7);
  assert.equal(after.movements.length, 3);
});

test('предзаказ выдаётся только при наличии и создаёт продажу', () => {
  const api = fresh();
  const c = api.customers.create({ name: 'Иван' });
  const p = api.products.create({ name: 'Велосипед', price: 1000, stock: 0 });
  const o = api.preorders.create({ customer_id: c.id, product_id: p.id, qty: 1, deposit: 300 });
  assert.equal(o.can_fulfill, 0);
  assert.throws(() => api.preorders.fulfill(o.id), /Недостаточно/);
  assert.equal(api.preorders.get(o.id).status, 'new');
  api.products.stock(p.id, { type: 'in', qty: 1 });
  const done = api.preorders.fulfill(o.id);
  assert.equal(done.status, 'done');
  assert.ok(done.sale_id);
  assert.equal(api.products.get(p.id).stock, 0);
  assert.equal(api.customers.get(c.id).sales.length, 1);
  assert.equal(api.sales.get(done.sale_id).prepaid, 300);
});

test('демо-данные и дашборд', () => {
  const api = fresh();
  seedDemo(api);
  const d = api.dashboard({ days: 30 });
  assert.equal(d.series.length, 30);
  assert.ok(d.kpi.revenue > 0);
  assert.ok(d.top_products.length > 0);
  assert.equal(d.active_preorders.length, 3);
  assert.ok(d.kpi.expenses > 0);
  assert.equal(d.kpi.net_profit, Math.round((d.kpi.profit - d.kpi.expenses) * 100) / 100);
  console.log('low stock:', d.low_stock.map((p) => `${p.name}=${p.stock}/${p.min_stock}`), 'reorder:', d.reorder.map((r) => `${r.name}+${r.suggest}`));
  assert.ok(api.exportCsv('sales').startsWith('﻿№;Дата'));
});

test('закупка: черновик не меняет остаток, приёмка увеличивает и обновляет закупочную цену', () => {
  const api = fresh();
  const sup = api.suppliers.create({ name: 'Поставщик' });
  const p = api.products.create({ name: 'Товар', price: 100, cost: 50, stock: 1 });
  const pu = api.purchases.create({ supplier_id: sup.id, items: [{ product_id: p.id, qty: 10, cost: 55 }] });
  assert.equal(pu.status, 'draft');
  assert.equal(pu.total, 550);
  assert.equal(api.products.get(p.id).stock, 1);
  api.purchases.receive(pu.id);
  const after = api.products.get(p.id);
  assert.equal(after.stock, 11);
  assert.equal(after.cost, 55);
  assert.throws(() => api.purchases.receive(pu.id), /уже принята/);
  assert.equal(api.suppliers.list()[0].purchases_total, 550);
});

test('подсказка дозаказа учитывает скорость продаж, резерв и заказанное', () => {
  const api = fresh();
  const c = api.customers.create({ name: 'Клиент' });
  const p = api.products.create({ name: 'Ходовой', price: 10, cost: 5, stock: 40, min_stock: 2 });
  api.products.create({ name: 'Неходовой', price: 10, cost: 5, stock: 40, min_stock: 2 });
  for (let i = 0; i < 30; i++) api.sales.create({ items: [{ product_id: p.id, qty: 1 }] }); // 30 шт за 30 дней → 1 шт/день
  api.preorders.create({ customer_id: c.id, product_id: p.id, qty: 2 });
  let r = api.reorder();
  assert.equal(r.length, 1);
  assert.equal(r[0].name, 'Ходовой');
  assert.equal(r[0].suggest, 30 + 2 - 10); // цель 30 дней + резерв − остаток
  api.purchases.create({ items: [{ product_id: p.id, qty: 22 }] });
  r = api.reorder();
  assert.equal(r.length, 0);
});

test('расходы уменьшают чистую прибыль', () => {
  const api = fresh();
  const p = api.products.create({ name: 'Товар', price: 1000, cost: 600, stock: 5 });
  api.sales.create({ items: [{ product_id: p.id, qty: 2 }] });
  api.expenses.create({ category: 'Аренда', amount: 300 });
  const k = api.dashboard({ days: 30 }).kpi;
  assert.equal(k.profit, 800);
  assert.equal(k.expenses, 300);
  assert.equal(k.net_profit, 500);
  assert.throws(() => api.expenses.create({ amount: 0 }), /больше нуля/);
});

test('онлайн-заказ: резерв, клиент по телефону, выдача создаёт продажу', () => {
  const api = fresh();
  api.settings.update({ delivery_price: 20000, free_delivery_from: 0 });
  const c = api.customers.create({ name: 'Иван', phone: '+998 90 111-22-33' });
  const p = api.products.create({ name: 'Шлем', price: 100000, cost: 60000, stock: 3 });
  assert.equal(api.shop.products()[0].available, 3);
  assert.throws(() => api.shop.placeOrder({ name: 'И', phone: '901112233', items: [{ product_id: p.id, qty: 4 }] }), /только 3/);
  const o = api.shop.placeOrder({ name: 'Иван', phone: '90 111 22 33', delivery: 'delivery', address: 'ул. 1', items: [{ product_id: p.id, qty: 2 }] });
  assert.equal(o.customer_id, c.id, 'клиент найден по последним цифрам телефона');
  assert.equal(o.total, 220000);
  assert.equal(api.shop.products()[0].available, 1, 'товар отложен');
  assert.equal(api.products.list()[0].reserved, 2);
  assert.equal(api.products.get(p.id).stock, 3, 'склад не списан до выдачи');
  assert.equal(api.shop.track(o.code, '+998901112233').status, 'new');
  assert.throws(() => api.shop.track(o.code, '+998900000000'), /не найден/);
  api.orders.setStatus(o.id, 'confirmed');
  const done = api.orders.setStatus(o.id, 'shipped') && api.orders.setStatus(o.id, 'done');
  assert.ok(done.sale_id);
  const sale = api.sales.get(done.sale_id);
  assert.equal(sale.channel, 'online');
  assert.equal(sale.total, 220000);
  assert.equal(sale.delivery, 20000);
  assert.equal(api.products.get(p.id).stock, 1);
  assert.equal(api.shop.products()[0].available, 1);
  assert.throws(() => api.orders.setStatus(o.id, 'cancelled'), /закрыт/);
});

test('отменённый заказ освобождает товар; магазин можно выключить', () => {
  const api = fresh();
  const p = api.products.create({ name: 'Фонарь', price: 50, stock: 1 });
  const o = api.shop.placeOrder({ name: 'А', phone: '+998 91 000 00 01', items: [{ product_id: p.id, qty: 1 }] });
  assert.equal(api.shop.products()[0].available, 0);
  api.orders.setStatus(o.id, 'cancelled');
  assert.equal(api.shop.products()[0].available, 1);
  api.settings.update({ shop_enabled: '0' });
  assert.throws(() => api.shop.placeOrder({ name: 'А', phone: '+998 91 000 00 01', items: [{ product_id: p.id, qty: 1 }] }), /не принимает/);
});

test('продажа в долг и оплата долга', () => {
  const api = fresh();
  const c = api.customers.create({ name: 'Должник' });
  const p = api.products.create({ name: 'Камера', price: 1000, stock: 5 });
  assert.throws(() => api.sales.create({ items: [{ product_id: p.id, qty: 1 }], payment: 'debt' }), /выберите клиента/);
  api.sales.create({ customer_id: c.id, items: [{ product_id: p.id, qty: 3 }], payment: 'debt' });
  assert.equal(api.customers.get(c.id).debt, 3000);
  api.customers.addPayment(c.id, { amount: 1200 });
  assert.equal(api.customers.get(c.id).debt, 1800);
  assert.equal(api.customers.list({ debtors: '1' }).length, 1);
  assert.equal(api.dashboard({ days: 30 }).kpi.debt_total, 1800);
});

test('поиск по штрихкоду и токен Telegram не отдаётся', () => {
  const api = fresh();
  api.products.create({ name: 'Цепь', price: 10, stock: 1, barcode: '4780000000022', sku: 'PT-22' });
  assert.equal(api.products.byCode('4780000000022').name, 'Цепь');
  assert.equal(api.products.byCode('pt-22').name, 'Цепь');
  assert.throws(() => api.products.byCode('000'), /не найден/);
  api.settings.update({ telegram_bot_token: '123:secret', telegram_chat_id: '42' });
  const s = api.settings.get();
  assert.equal(s.telegram_bot_token, undefined);
  assert.equal(s.telegram_bot_token_set, true);
  api.settings.update({ telegram_bot_token: '' });
  assert.equal(api.settings.get({ secrets: true }).telegram_bot_token, '123:secret', 'пустое поле не стирает токен');
});

test('Excel: экспорт читается обратно, импорт обновляет и добавляет', async () => {
  const { readXlsx, writeXlsx } = await import('../server/xlsx.js');
  const api = fresh();
  const p = api.products.create({ name: 'Шлем', sku: 'H-1', price: 100, cost: 60, stock: 5 });
  const rows = readXlsx(api.exportXlsx('products'));
  assert.equal(rows[0][2], 'Название');
  assert.equal(rows[1][2], 'Шлем');
  assert.equal(rows[1][5], 100);

  const file = writeXlsx([{ name: 'Лист', columns: ['Артикул', 'Наименование', 'Цена, сум', 'Кол-во'].map((header, i) => ({ key: 'c' + i, header })), rows: [
    { c0: 'H-1', c1: 'Шлем', c2: '120 000', c3: 8 },
    { c0: '', c1: 'Замок & <цепь>', c2: 50, c3: 2 },
    { c0: '', c1: 'Плохой', c2: 'абв', c3: 1 },
  ] }]);
  const dry = api.importTable('products', file, { dryRun: true });
  assert.deepEqual([dry.created, dry.updated, dry.skipped], [1, 1, 1]);
  assert.equal(api.products.list().length, 1, 'пробный импорт ничего не меняет');

  const res = api.importTable('products', file, { dryRun: false });
  assert.equal(res.created, 1);
  const after = api.products.get(p.id);
  assert.equal(after.price, 120000);
  assert.equal(after.stock, 8);
  assert.equal(after.movements[0].type, 'adjust');
  assert.ok(api.products.list().find((x) => x.name === 'Замок & <цепь>'));

  const csv = Buffer.from('﻿Имя;Телефон\r\nАли;+998 90 111 22 33\r\n"Иванов; Пётр";\r\n');
  assert.equal(api.importTable('customers', csv, { dryRun: false }).created, 2);
  assert.equal(api.importTable('customers', Buffer.from('Имя,Телефон\nАли Обновлён,90 111 22 33\n'), { dryRun: false }).updated, 1);
  assert.equal(api.customers.list().length, 2);
  assert.ok(readXlsx(api.reportXlsx({ days: 7 })).length > 5);
});
