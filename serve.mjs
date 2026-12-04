// Tiny zero-dependency static file server for local play.  `npm start`  ->  http://localhost:8080
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 8080;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url.endsWith('/')) url += 'index.html';
  const file = path.normalize(path.join(root, url));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// If the chosen port is taken (e.g. a server is already running), step up to the next free one
// instead of crashing. Set PORT to force a specific port.
let attempt = port;
const maxPort = port + 15;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && !process.env.PORT && attempt < maxPort) {
    console.log(`Port ${attempt} is in use, trying ${attempt + 1}...`);
    attempt += 1;
    setTimeout(() => server.listen(attempt), 150);
  } else if (err.code === 'EADDRINUSE') {
    console.error(`Port ${attempt} is already in use. The game may already be running at http://localhost:${attempt} — open it, or stop the other server (or set PORT to a free port).`);
    process.exit(1);
  } else {
    throw err;
  }
});
server.listen(attempt, () => console.log(`The Extra Room running at http://localhost:${attempt}`));
