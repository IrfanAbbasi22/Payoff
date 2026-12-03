// Serves the static build in out/ the way a static host would (`npm run preview`).
//
//   npm run preview                 http://localhost:3000
//   npm run preview -- --port 4000  another port
//   npm run preview -- --lan        also reachable from phones on the same Wi-Fi
//
// A build made with PAYOFF_BASE_PATH=/Payoff is served under /Payoff/ when the
// same variable is set here.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const ROOT = join(process.cwd(), 'out');
const PORT = Number(option('--port', process.env.PORT ?? '3000'));
const HOST = flag('--lan') ? '0.0.0.0' : '127.0.0.1';
const BASE = (process.env.PAYOFF_BASE_PATH ?? '').replace(/\/$/, '');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error('No build found in out/. Run `npm run build` first.');
  process.exit(1);
}

function send(res, status, file, headers = {}) {
  res.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers });
  createReadStream(file).pipe(res);
}

createServer((req, res) => {
  let path;
  try {
    path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (BASE && path === BASE) {
    res.writeHead(308, { Location: `${BASE}/` }).end();
    return;
  }
  if (BASE && !path.startsWith(`${BASE}/`)) {
    send(res, 404, join(ROOT, '404.html'));
    return;
  }
  const rel = path.slice(BASE.length);
  let file = normalize(join(ROOT, rel));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!rel.endsWith('/')) {
      res.writeHead(308, { Location: `${BASE}${rel}/` }).end();
      return;
    }
    file = join(file, 'index.html');
  }
  if (!existsSync(file)) {
    send(res, 404, join(ROOT, '404.html'));
    return;
  }
  // The service worker decides what to cache; the browser should always check sw.js itself.
  send(res, 200, file, { 'Cache-Control': extname(file) === '.html' || file.endsWith(`${sep}sw.js`) ? 'no-cache' : 'public, max-age=0' });
}).listen(PORT, HOST, () => {
  console.log(`Payoff preview: http://localhost:${PORT}${BASE}/`);
  if (HOST === '0.0.0.0') {
    for (const nets of Object.values(networkInterfaces())) {
      for (const net of nets ?? []) {
        if (net.family === 'IPv4' && !net.internal) console.log(`On your network: http://${net.address}:${PORT}${BASE}/`);
      }
    }
  }
});
