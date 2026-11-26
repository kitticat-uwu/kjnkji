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
});

test('демо-данные и дашборд', () => {
  const api = fresh();
  seedDemo(api);
  const d = api.dashboard({ days: 30 });
  assert.equal(d.series.length, 30);
  assert.ok(d.kpi.revenue > 0);
  assert.ok(d.top_products.length > 0);
  assert.equal(d.active_preorders.length, 3);
  console.log('low stock in demo:', d.low_stock.map((p) => `${p.name}=${p.stock}/${p.min_stock}`));
  assert.ok(api.exportCsv('sales').startsWith('﻿№;Дата'));
});
