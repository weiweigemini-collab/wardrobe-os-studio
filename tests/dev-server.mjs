// 本機測試伺服器：靜態檔案＋用記憶體模擬的 /api/sync（不會碰到 Netlify，不扣額度）
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { makeHandler } from '../netlify/functions/sync.mjs';
import { memoryStore } from './memory-store.mjs';
const root = new URL('..', import.meta.url).pathname, store = memoryStore(), sync = makeHandler(() => store);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/sync') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await sync(new Request(url, { method: req.method, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  const p = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname));
  try { const b = await readFile(p); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end('not found'); }
}).listen(process.env.PORT || 8766, () => console.log('dev server on', process.env.PORT || 8766));
