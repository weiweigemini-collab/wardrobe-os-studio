// 跨裝置同步：用「同步碼」把同一個衣櫃存在 Netlify Blobs。
// 不需要帳號；同步碼就是鑰匙（8 碼，約 8500 億種組合）。
// 照片另外存、用內容雜湊當名字，同一張照片只會上傳一次；
// 衣櫃文件本身不含照片，所以每次檢查更新只要傳很少的資料（省 Netlify 額度）。
import { getStore } from '@netlify/blobs';
import { CODE_ALPHABET, normalizeCode } from '../../shared/sync-merge.mjs';

export const config = { path: '/api/sync' };

const MAX_DOC = 3_000_000;   // 衣櫃文件（不含照片）
const MAX_IMG = 2_000_000;   // 單張照片（data URL）
const HASH_RE = /^[a-f0-9]{16,64}$/;

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function makeHandler(openStore) {
  return async (req) => {
    const store = openStore();
    const url = new URL(req.url);
    try {
      if (req.method === 'GET') {
        const code = normalizeCode(url.searchParams.get('code'));
        if (!code) return json(400, { error: '同步碼格式不對' });
        const img = url.searchParams.get('img');
        if (img) {
          if (!HASH_RE.test(img)) return json(400, { error: '照片代號不對' });
          const data = await store.get(`${code}/img/${img}`);
          if (data == null) return json(404, { error: '找不到這張照片' });
          return new Response(data, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, max-age=31536000, immutable' } });
        }
        const doc = await store.get(`${code}/doc`, { type: 'json' });
        if (!doc) return json(404, { error: '找不到這組同步碼，請確認有沒有打錯' });
        const since = url.searchParams.get('rev');
        if (since != null && Number(since) === doc.rev) return json(200, { same: true, rev: doc.rev });
        return json(200, doc);
      }
      if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
      const raw = await req.text();
      if (raw.length > MAX_DOC + 100_000) return json(413, { error: '資料太大了' });
      let body; try { body = JSON.parse(raw); } catch { return json(400, { error: '資料格式不對' }); }

      if (body.action === 'create') {
        let code; for (let i = 0; i < 5; i++) { code = newCode(); if (!(await store.get(`${code}/doc`))) break; }
        const doc = { rev: 0, entries: {}, meta: { upd: {}, del: {}, born: {} }, updatedAt: Date.now() };
        await store.setJSON(`${code}/doc`, doc);
        return json(200, { code, rev: 0 });
      }

      const code = normalizeCode(body.code);
      if (!code) return json(400, { error: '同步碼格式不對' });
      const doc = await store.get(`${code}/doc`, { type: 'json' });
      if (!doc) return json(404, { error: '找不到這組同步碼，請確認有沒有打錯' });

      if (body.action === 'missing') { // 回傳伺服器上還沒有的照片
        const hashes = (Array.isArray(body.hashes) ? body.hashes : []).filter((x) => HASH_RE.test(x)).slice(0, 500);
        const missing = [];
        for (const x of hashes) if ((await store.getMetadata(`${code}/img/${x}`)) == null) missing.push(x);
        return json(200, { missing });
      }
      if (body.action === 'img') {
        if (!HASH_RE.test(body.hash || '') || typeof body.data !== 'string' || !body.data.startsWith('data:image/')) return json(400, { error: '照片格式不對' });
        if (body.data.length > MAX_IMG) return json(413, { error: '照片太大了' });
        await store.set(`${code}/img/${body.hash}`, body.data);
        return json(200, { ok: true });
      }
      if (body.action === 'put') {
        if (typeof body.entries !== 'object' || !body.entries || typeof body.meta !== 'object') return json(400, { error: '資料格式不對' });
        if (Number(body.baseRev) !== doc.rev) return json(409, { conflict: true, ...doc }); // 別台裝置先更新了：請先合併
        const next = { rev: doc.rev + 1, entries: body.entries, meta: body.meta, updatedAt: Date.now() };
        if (JSON.stringify(next).length > MAX_DOC) return json(413, { error: '衣櫃資料太大了' });
        await store.setJSON(`${code}/doc`, next);
        return json(200, { rev: next.rev });
      }
      return json(400, { error: '不認得的動作' });
    } catch (e) {
      return json(500, { error: '同步伺服器出錯：' + (e?.message || e) });
    }
  };
}

export default makeHandler(() => getStore({ name: 'wardrobe-sync', consistency: 'strong' }));
