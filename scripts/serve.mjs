// Tiny static server for local testing: `npm run serve` then open http://localhost:8080
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const rel = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
  if (rel.includes('..')) { res.writeHead(403).end(); return; }
  try {
    const data = await readFile(join(root, rel));
    res.writeHead(200, { 'Content-Type': types[extname(rel)] || 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(8080, () => console.log('DREADVEIL on http://localhost:8080'));
