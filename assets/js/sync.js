// 跨裝置同步（前端）。資料規則在 shared/sync-merge.mjs。
import { flatten, unflatten, stamp, merge, sameEntries, emptyMeta, normalizeCode } from '../../shared/sync-merge.mjs';

const LINK_KEY = 'wos.sync';   // 這台裝置的同步碼（不會被同步出去）
const META_KEY = 'wos.meta';   // 每個條目的修改時間
const API = '/api/sync';
const IMG_FIELDS = ['image', 'photo'];
const POLL_MS = 45_000;

let app;                 // { getDb, setDb, persist, onRemoteChange }
let link = null;         // { code, rev }
let meta = emptyMeta();
let last = {};           // 上一次的攤平快照
let dirty = false, busy = false, again = false, timer = null, poll = null;
const listeners = new Set();
let status = { state: 'off', at: null, msg: '' };
const imgCache = new Map(); // 雜湊 → data URL

const setStatus = (s) => { status = { ...status, ...s }; listeners.forEach((f) => f(status)); };
export const onStatus = (f) => { listeners.add(f); f(status); return () => listeners.delete(f); };
export const getLink = () => link;
export const getStatus = () => status;

function readJSON(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function writeJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; } }

export function init(opts) {
  app = opts;
  link = readJSON(LINK_KEY);
  last = flatten(app.getDb());
  const saved = readJSON(META_KEY);
  if (saved?.upd) meta = saved;
  else { // 第一次啟用：現有資料標成「很舊」，加入別台的同步碼時以對方為準
    meta = emptyMeta();
    Object.keys(last).forEach((k, i) => { meta.upd[k] = 1; meta.born[k] = i + 1; });
    writeJSON(META_KEY, meta);
  }
  if (link) start();
}

/** app 每次存檔後呼叫，記錄哪些條目改了。 */
export function track() {
  if (!app) return; // 初始化前的存檔（例如第一次放示範資料）不需要記錄
  const next = flatten(app.getDb());
  if (stamp(last, next, meta)) { last = next; writeJSON(META_KEY, meta); dirty = true; if (link) schedule(1500); }
}

function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => syncNow(), ms); }
function start() {
  setStatus({ state: 'idle', msg: '' });
  clearInterval(poll);
  poll = setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, POLL_MS);
  syncNow();
}

async function api(path, init) {
  const r = await fetch(API + path, init);
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}
const post = (body) => api('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function hashOf(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 把照片換成 img:雜湊，衣櫃文件就不含照片。 */
async function toRemote(entries) {
  const out = {};
  for (const [k, v] of Object.entries(entries)) {
    if ((k.startsWith('u:') || k.startsWith('e:')) && v && typeof v === 'object') {
      const copy = { ...v };
      for (const f of IMG_FIELDS) if (typeof copy[f] === 'string' && copy[f].startsWith('data:')) {
        const hsh = await hashOf(copy[f]); imgCache.set(hsh, copy[f]); copy[f] = 'img:' + hsh;
      }
      out[k] = copy;
    } else out[k] = v;
  }
  return out;
}
async function fromRemote(entries) {
  const out = {};
  for (const [k, v] of Object.entries(entries)) {
    if (v && typeof v === 'object' && IMG_FIELDS.some((f) => typeof v[f] === 'string' && v[f].startsWith('img:'))) {
      const copy = { ...v };
      for (const f of IMG_FIELDS) if (typeof copy[f] === 'string' && copy[f].startsWith('img:')) {
        const hsh = copy[f].slice(4);
        if (!imgCache.has(hsh)) {
          const r = await fetch(`${API}?code=${encodeURIComponent(link.code)}&img=${hsh}`);
          if (!r.ok) throw new Error('照片下載失敗');
          imgCache.set(hsh, await r.text());
        }
        copy[f] = imgCache.get(hsh);
      }
      out[k] = copy;
    } else out[k] = v;
  }
  return out;
}
const imgRefs = (entries) => [...new Set(Object.values(entries).flatMap((v) => (v && typeof v === 'object' ? IMG_FIELDS.map((f) => v[f]).filter((x) => typeof x === 'string' && x.startsWith('img:')).map((x) => x.slice(4)) : [])))];

export async function syncNow() {
  if (!link) return;
  if (busy) { again = true; return; }
  if (!navigator.onLine) { setStatus({ state: 'offline', msg: '目前離線，連上網路後會自動同步' }); return; }
  busy = true; setStatus({ state: 'syncing', msg: '' });
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const local = { entries: await toRemote(flatten(app.getDb())), meta };
      const got = await api(`?code=${encodeURIComponent(link.code)}&rev=${link.rev}`);
      if (got.status === 404) throw new Error('伺服器上找不到這組同步碼');
      if (got.status !== 200) throw new Error(got.body.error || '同步失敗');
      let target = local;
      if (!got.body.same) {
        const remote = got.body;
        target = merge(local, { entries: remote.entries || {}, meta: remote.meta || emptyMeta() });
        if (!sameEntries(target.entries, local.entries)) { // 別台有新資料 → 套用到這台
          const next = unflatten(await fromRemote(target.entries), target.meta.born);
          app.setDb(next);
          if (!app.persist()) throw new Error('這台裝置的瀏覽器空間不夠放下所有照片');
          app.onRemoteChange();
        }
        meta = target.meta; last = flatten(app.getDb()); writeJSON(META_KEY, meta);
        link.rev = remote.rev; writeJSON(LINK_KEY, link);
        if (sameEntries(target.entries, remote.entries || {}) && !dirty) break;
        if (sameEntries(target.entries, remote.entries || {})) { dirty = false; break; }
      } else if (!dirty) break;

      // 這台有新資料 → 先補上傳照片，再上傳衣櫃文件
      const refs = imgRefs(target.entries);
      if (refs.length) {
        const m = await post({ action: 'missing', code: link.code, hashes: refs });
        for (const hsh of m.body.missing || []) {
          const data = imgCache.get(hsh); if (!data) continue;
          const up = await post({ action: 'img', code: link.code, hash: hsh, data });
          if (up.status !== 200) throw new Error(up.body.error || '照片上傳失敗');
        }
      }
      const put = await post({ action: 'put', code: link.code, baseRev: link.rev, entries: target.entries, meta: target.meta });
      if (put.status === 409) { link.rev = -1; continue; } // 有人搶先更新 → 重新合併
      if (put.status !== 200) throw new Error(put.body.error || '上傳失敗');
      link.rev = put.body.rev; writeJSON(LINK_KEY, link); dirty = false;
      break;
    }
    setStatus({ state: 'ok', at: Date.now(), msg: '' });
  } catch (e) {
    setStatus({ state: 'error', msg: e.message || String(e) });
  } finally {
    busy = false;
    if (again) { again = false; schedule(300); }
  }
}

export async function create() {
  const r = await post({ action: 'create' });
  if (r.status !== 200) throw new Error(r.body.error || '建立同步碼失敗');
  link = { code: r.body.code, rev: -1 }; writeJSON(LINK_KEY, link); dirty = true;
  start(); return link.code;
}
export async function join(input) {
  const code = normalizeCode(input);
  if (!code) throw new Error('同步碼是 8 個英文或數字，例如 ABCD-2345');
  const r = await api(`?code=${encodeURIComponent(code)}&rev=-1`);
  if (r.status === 404) throw new Error('找不到這組同步碼，請確認有沒有打錯');
  if (r.status !== 200) throw new Error(r.body.error || '連線失敗');
  link = { code, rev: -1 }; writeJSON(LINK_KEY, link); dirty = true;
  start(); return code;
}
export function leave() {
  link = null; localStorage.removeItem(LINK_KEY); clearInterval(poll); clearTimeout(timer);
  setStatus({ state: 'off', at: null, msg: '' });
}

if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && link) syncNow(); });
  window.addEventListener('online', () => link && syncNow());
}
