// HTTP-сервер: отдаёт сайт (папка public) и REST API по адресу /api/*.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApi, HttpError } from './api.js';
import { seedDemo } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'business.db');

export function createServer(dbFile = DB_FILE, { demo = process.env.DEMO !== '0' } = {}) {
  const { db, isNew } = openDb(dbFile);
  const api = createApi(db);
  if (isNew && demo) seedDemo(api);

  // Таблица маршрутов: [метод, шаблон, обработчик(params, query, body)]
  const routes = [
    ['GET', '/api/settings', () => api.settings.get()],
    ['PUT', '/api/settings', (_, __, b) => api.settings.update(b)],
    ['GET', '/api/dashboard', (_, q) => api.dashboard(q)],

    ['GET', '/api/customers', (_, q) => api.customers.list(q)],
    ['POST', '/api/customers', (_, __, b) => api.customers.create(b)],
    ['GET', '/api/customers/:id', (p) => api.customers.get(p.id)],
    ['PUT', '/api/customers/:id', (p, _, b) => api.customers.update(p.id, b)],
    ['DELETE', '/api/customers/:id', (p) => api.customers.remove(p.id)],

    ['GET', '/api/products', (_, q) => api.products.list(q)],
    ['POST', '/api/products', (_, __, b) => api.products.create(b)],
    ['GET', '/api/products/:id', (p) => api.products.get(p.id)],
    ['PUT', '/api/products/:id', (p, _, b) => api.products.update(p.id, b)],
    ['DELETE', '/api/products/:id', (p) => api.products.remove(p.id)],
    ['POST', '/api/products/:id/stock', (p, _, b) => api.products.stock(p.id, b)],

    ['GET', '/api/sales', (_, q) => api.sales.list(q)],
    ['POST', '/api/sales', (_, __, b) => api.sales.create(b)],
    ['GET', '/api/sales/:id', (p) => api.sales.get(p.id)],
    ['POST', '/api/sales/:id/cancel', (p) => api.sales.cancel(p.id)],

    ['GET', '/api/preorders', (_, q) => api.preorders.list(q)],
    ['POST', '/api/preorders', (_, __, b) => api.preorders.create(b)],
    ['GET', '/api/preorders/:id', (p) => api.preorders.get(p.id)],
    ['PUT', '/api/preorders/:id', (p, _, b) => api.preorders.update(p.id, b)],
    ['DELETE', '/api/preorders/:id', (p) => api.preorders.remove(p.id)],
    ['POST', '/api/preorders/:id/fulfill', (p) => api.preorders.fulfill(p.id)],
  ].map(([method, pattern, handler]) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '(\\d+)'; }) + '$');
    return { method, re, keys, handler };
  });

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

  const send = (res, status, data, type = 'application/json; charset=utf-8', extra = {}) => {
    const body = typeof data === 'string' ? data : JSON.stringify(data);
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
    res.end(body);
  };

  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(new HttpError(413, 'Слишком большой запрос')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Некорректный JSON')); }
    });
    req.on('error', reject);
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        const exp = url.pathname.match(/^\/api\/export\/(\w+)\.csv$/);
        if (exp && req.method === 'GET') {
          return send(res, 200, api.exportCsv(exp[1]), 'text/csv; charset=utf-8',
            { 'Content-Disposition': `attachment; filename="${exp[1]}.csv"` });
        }
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = url.pathname.match(r.re);
          if (!m) continue;
          const params = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
          const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
          const result = r.handler(params, Object.fromEntries(url.searchParams), body);
          return send(res, req.method === 'POST' ? 201 : 200, result);
        }
        throw new HttpError(404, 'Метод API не найден');
      }

      // Статические файлы сайта
      let file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(url.pathname)));
      if (!file.startsWith(PUBLIC_DIR)) throw new HttpError(403, 'Доступ запрещён');
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      send(res, status, { error: status === 500 ? 'Внутренняя ошибка сервера' : e.message });
    }
  });
  server.db = db;
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer().listen(PORT, () => {
    console.log(`Бизнес-система запущена: http://localhost:${PORT}`);
    console.log(`База данных: ${DB_FILE}`);
  });
}
