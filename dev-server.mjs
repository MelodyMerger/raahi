// Local run without an AWS account: same Lambda handler, in-memory storage.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { makeHandler } from './backend/handler.mjs';

const items = [];
const handler = makeHandler({
  put: async (r) => { items.unshift(r); },
  since: async (t) => items.filter((r) => r.at >= t),
});

const FILES = ['index.html', 'app.js', 'fog.js', 'route.js', 'weather.js', 'nearby.js', 'config.js', 'style.css', 'sw.js', 'manifest.webmanifest',
  'logo.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const port = process.env.PORT || 5173;

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/api/reports') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 2000) return res.writeHead(413).end();
    }
    const out = await handler({ requestContext: { http: { method: req.method } }, body });
    return res.writeHead(out.statusCode, out.headers).end(out.body);
  }
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!FILES.includes(name)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[extname(name)] + (name.endsWith('.png') ? '' : '; charset=utf-8') });
  res.end(await readFile(new URL(`./web/${name}`, import.meta.url)));
}).listen(port, '127.0.0.1', () => console.log(`Raahi: http://localhost:${port}`));
