#!/usr/bin/env node
// Proofrun demo shop: a tiny store with switchable bugs, for trying Proofrun.
// No dependencies. Run with `pnpm demo` (PORT=4173 by default).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = Number(process.env.PORT ?? 4173);

/** Demo account. Test data only. */
export const DEMO_USER = { email: 'demo@proofrun.test', password: 'proofrun-demo', name: 'Demo' };

export const PRODUCTS = [
  { id: 'tee-blue', name: 'Blue T-shirt', price: 25, blurb: 'Soft organic cotton, relaxed fit.' },
  { id: 'mug', name: 'Coffee Mug', price: 12, blurb: 'Stoneware, 350 ml, dishwasher safe.' },
  { id: 'tote', name: 'Canvas Tote', price: 18, blurb: 'Heavy canvas with an inside pocket.' },
  { id: 'stickers', name: 'Sticker Pack', price: 5, blurb: 'Six matte vinyl stickers.' },
];

export const BUGS = {
  'wrong-total': 'Cart total adds a hidden $2.50',
  'login-rejects': 'Valid logins are rejected',
  'add-wrong-item': '"Add to cart" on the Blue T-shirt adds a Coffee Mug',
  'promo-ignored': 'Promo code SAVE10 is accepted but not applied',
  'checkout-500': 'Placing an order fails with a server error',
  'console-error': 'The cart page throws a JavaScript error',
  'slow-products': 'Products take 3 seconds to load',
  'renamed-checkout': 'Not a bug: "Checkout" button is renamed (try self-healing)',
};

const bugs = new Set((process.env.BUGS ?? '').split(',').filter((b) => b in BUGS));
let orderNo = 1040;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
const readBody = (req) =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(s || '{}'));
      } catch {
        resolve({});
      }
    });
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function startDemo(port = PORT) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (url.pathname === '/api/bugs') {
        if (req.method === 'POST') {
          const { bug, on } = await readBody(req);
          if (bug === '*') bugs.clear();
          else if (bug in BUGS && on) bugs.add(bug);
          else bugs.delete(bug);
        }
        return json(res, 200, { bugs: [...bugs], all: BUGS });
      }
      if (url.pathname === '/api/products') {
        if (bugs.has('slow-products')) await sleep(3000);
        return json(res, 200, { products: PRODUCTS });
      }
      if (url.pathname === '/api/login' && req.method === 'POST') {
        const { email, password } = await readBody(req);
        const ok =
          String(email).trim().toLowerCase() === DEMO_USER.email && password === DEMO_USER.password;
        if (!ok || bugs.has('login-rejects'))
          return json(res, 401, { error: 'Invalid email or password.' });
        return json(res, 200, { name: DEMO_USER.name, email: DEMO_USER.email });
      }
      if (url.pathname === '/api/checkout' && req.method === 'POST') {
        const body = await readBody(req);
        if (bugs.has('checkout-500')) return json(res, 500, { error: 'Internal Server Error' });
        if (!body.items?.length) return json(res, 400, { error: 'Your cart is empty.' });
        return json(res, 200, { order: `PR-${++orderNo}` });
      }
      if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'Not found' });

      // Static files; everything else is the single-page app.
      const path = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
      const file = join(ROOT, path === '/' ? 'index.html' : path);
      const data = await readFile(file.startsWith(ROOT) ? file : join(ROOT, 'index.html')).catch(
        () => readFile(join(ROOT, 'index.html')),
      );
      const type = TYPES[extname(file)] ?? 'text/html; charset=utf-8';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      res.end(data);
    } catch (err) {
      json(res, 500, { error: String(err) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await startDemo();
  console.log(`\n  Proofrun demo shop  →  http://localhost:${PORT}\n`);
  console.log(`  Demo login: ${DEMO_USER.email} / ${DEMO_USER.password}`);
  console.log(
    `  Bug switches: http://localhost:${PORT}/bugs${bugs.size ? `  (on: ${[...bugs].join(', ')})` : ''}\n`,
  );
}
