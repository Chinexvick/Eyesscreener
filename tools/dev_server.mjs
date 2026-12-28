// Local dev server: static files + /api (PGlite in memory). Usage: node tools/dev_server.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { setTestDb } from '../lib/db.js';
import { handler } from '../lib/router.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pg = new PGlite();
setTestDb({ query: (t, p) => pg.query(t, p) });
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/t/')) req.url = '/api/share/' + url.pathname.slice(3);
  if (req.url.startsWith('/api/')) return handler(req, res);
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index';
  let file = path.join(root, p);
  if (!file.startsWith(root) || /node_modules|\/lib\/|\/test\//.test(file)) { res.statusCode = 403; return res.end('no'); }
  if (!path.extname(file)) file += '.html';
  fs.readFile(file, (err, buf) => {
    if (err) { res.statusCode = 404; return fs.readFile(path.join(root, '404.html'), (e, b) => res.end(b || 'not found')); }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(buf);
  });
}).listen(Number(process.argv[2] || 3000), () => console.log('dev server on', process.argv[2] || 3000));
