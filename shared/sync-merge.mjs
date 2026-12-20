// 跨裝置同步的資料合併規則（前端和測試共用）。
//
// 把整個衣櫃資料攤平成很多個「條目」，每個條目各自記錄最後修改時間：
//   u:<id>  自己新增的衣物      e:<id>  示範衣物的修改
//   h:<id>  被移除的示範衣物    l:<id>  造型卡
//   c:<日期> 日曆安排           w:<id>  穿著紀錄
// 兩台裝置合併時，每個條目各自取「比較新」的那一邊；刪除也記錄時間，
// 所以在手機刪掉的東西，不會被電腦上的舊資料救回來。

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 拿掉容易看錯的 I、L、O、0、1
export const CODE_RE = /^[A-HJKMNP-Z2-9]{4}-?[A-HJKMNP-Z2-9]{4}$/;
export const normalizeCode = (s) => {
  const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length === 8 && CODE_RE.test(c) ? `${c.slice(0, 4)}-${c.slice(4)}` : null;
};

export function flatten(db) {
  const out = {};
  for (const it of db.userItems || []) out['u:' + it.id] = it;
  for (const [id, v] of Object.entries(db.edits || {})) out['e:' + id] = v;
  for (const id of db.hidden || []) out['h:' + id] = true;
  for (const l of db.looks || []) out['l:' + l.id] = l;
  for (const [d, v] of Object.entries(db.calendar || {})) out['c:' + d] = v;
  for (const [id, v] of Object.entries(db.wear || {})) if (v?.length) out['w:' + id] = v;
  return out;
}

/** 依 born（第一次出現的時間）排順序：衣物舊的在前，造型卡新的在前。 */
export function unflatten(entries, born = {}) {
  const db = { userItems: [], edits: {}, hidden: [], looks: [], calendar: {}, wear: {} };
  const keys = Object.keys(entries).sort((a, b) => (born[a] || 0) - (born[b] || 0) || a.localeCompare(b));
  for (const k of keys) {
    const v = entries[k], p = k.indexOf(':'), t = k.slice(0, p), id = k.slice(p + 1);
    if (t === 'u') db.userItems.push(v);
    else if (t === 'e') db.edits[id] = v;
    else if (t === 'h') db.hidden.push(id);
    else if (t === 'l') db.looks.unshift(v);
    else if (t === 'c') db.calendar[id] = v;
    else if (t === 'w') db.wear[id] = v;
  }
  return db;
}

export const emptyMeta = () => ({ upd: {}, del: {}, born: {} });

/** 比對上一份快照，幫有變動的條目蓋上時間戳。回傳是否有變動。 */
export function stamp(prev, next, meta, now = Date.now()) {
  let changed = false;
  for (const [k, v] of Object.entries(next)) {
    if (!(k in prev) || JSON.stringify(prev[k]) !== JSON.stringify(v)) {
      meta.upd[k] = now; delete meta.del[k]; meta.born[k] ??= now; changed = true;
    }
  }
  for (const k of Object.keys(prev)) if (!(k in next)) { meta.del[k] = now; delete meta.upd[k]; changed = true; }
  return changed;
}

const ts = (meta, k) => Math.max(meta.upd?.[k] || 0, meta.del?.[k] || 0);

/** 合併兩邊 { entries, meta }，每個條目取比較新的一邊。 */
export function merge(a, b) {
  const entries = {}, meta = emptyMeta();
  const keys = new Set([...Object.keys(a.entries), ...Object.keys(b.entries), ...Object.keys(a.meta.del || {}), ...Object.keys(b.meta.del || {})]);
  for (const k of keys) {
    const ta = ts(a.meta, k), tb = ts(b.meta, k);
    const win = ta >= tb ? a : b;
    const born = Math.min(a.meta.born?.[k] ?? Infinity, b.meta.born?.[k] ?? Infinity);
    if (Number.isFinite(born)) meta.born[k] = born;
    if (win.meta.del?.[k] && !(k in win.entries)) { meta.del[k] = win.meta.del[k]; continue; }
    if (k in win.entries) { entries[k] = win.entries[k]; meta.upd[k] = win.meta.upd?.[k] || 0; }
    else if (k in (win === a ? b : a).entries) { const o = win === a ? b : a; entries[k] = o.entries[k]; meta.upd[k] = o.meta.upd?.[k] || 0; }
  }
  return { entries, meta };
}

/** 比較兩份資料內容是否相同（不看時間戳）。 */
export const sameEntries = (x, y) => {
  const kx = Object.keys(x), ky = Object.keys(y);
  return kx.length === ky.length && kx.every((k) => k in y && JSON.stringify(x[k]) === JSON.stringify(y[k]));
};
