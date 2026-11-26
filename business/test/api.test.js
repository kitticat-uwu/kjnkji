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
