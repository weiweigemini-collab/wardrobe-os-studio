// Wardrobe OS v5 — 前端主程式
import { loadImage, toCanvas, quickCutout, aiCutout, clothesCutout, dominantColor, toDataUrl, trim as trimCanvas, cleanAlpha } from './cutout.js';
import * as Sync from './sync.js';
import { shouldShowCover, showCover } from './cover.js';
import { initMascot } from './mascot.js'; // 小助理「搭搭」；不要時刪掉這行即可
import { CITIES, getCity, setCity, loadWeather, loadForecast, describe as weatherText, conditionsFor } from './weather.js';
import { TRIP_MAX_DAYS, planTrip, packingList } from '../../shared/trip-rules.mjs';
import { resolveCardColors, sanitizeVisual, pairVisuals } from './palettes.js';
import qrcode from '../vendor/qrcode.mjs';
import { CATEGORIES, CAT_LABEL, buildContext, sanitizeItems, validateOutfit, repairOutfit } from '../../shared/outfit-rules.mjs';

/* ---------------- 小工具 ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, String(v)); continue; }
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const todayISO = () => new Date().toLocaleDateString('sv-SE');
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 86400000);
const LOCK_SVG = (locked) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15111F" stroke-width="2.6" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="${locked ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.5-2'}"/></svg>`;
function lockIcon(locked) { const s = document.createElement('span'); s.innerHTML = LOCK_SVG(locked); return s.firstChild; }
const uid = () => Math.random().toString(36).slice(2, 9);
let toastTimer;
const emit = (type, detail = {}) => window.dispatchEvent(new CustomEvent('wos', { detail: { type, ...detail } }));
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600); }

/* ---------------- 顏色 ---------------- */
function hexToRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lum(hex) { const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function hue(hex) { const [r, g, b] = hexToRgb(hex).map((v) => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return null; let hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (hh * 60 + 360) % 360; }
const fgOn = (hex) => (lum(hex) > 0.35 ? '#15111F' : '#FFF4DF');
const TINTS = { outerwear: '#FFE0EA', top: '#E3ECFF', bottoms: '#E8E6EE', shoes: '#F2EFE8', accessories: '#FFE7D1' };
const COLOR_NAMES = [['黑', '#1D1B22'], ['白', '#F4F1EA'], ['淺藍', '#BCD0EE'], ['天空藍', '#8DC3EA'], ['淺灰', '#C9C9CC'], ['淺粉', '#F3CDD8'], ['薄荷綠', '#B8E3CF'], ['淺紫', '#D3C6EA'], ['奶茶', '#CDB49A'], ['深灰', '#4A4A50'], ['灰', '#8A8A8E'], ['米', '#E8D5B5'], ['卡其', '#C8A878'], ['棕', '#6B3F26'], ['酒紅', '#7A1E35'], ['紅', '#C8243A'], ['粉', '#F2A7C0'], ['橘', '#E8732E'], ['黃', '#F2C94C'], ['綠', '#3C8D5A'], ['橄欖綠', '#6B6B3A'], ['藍', '#3B6CC4'], ['丹寧藍', '#4C6EA8'], ['海軍藍', '#23365F'], ['紫', '#7A4FB5']];
function nearestColorName(hex) { const [r, g, b] = hexToRgb(hex); let best = COLOR_NAMES[0], bd = Infinity; for (const c of COLOR_NAMES) { const [R, G, B] = hexToRgb(c[1]); const d = (r - R) ** 2 * 2 + (g - G) ** 2 * 4 + (b - B) ** 2 * 3; if (d < bd) { bd = d; best = c; } } return best[0]; }

/** 依造型單品算出 Chromatic 色卡（外套、上衣權重較高）。 */
function paletteOf(outfit) {
  const weight = { outerwear: 3, top: 2, bottoms: 2, shoes: 1, accessories: 1 };
  const map = new Map();
  for (const c of CATEGORIES) {
    const it = itemById(outfit.items[c]); if (!it) continue;
    const name = it.color || nearestColorName(it.colorHex);
    const key = name; // 同名顏色（例如兩種白）合併成一格
    const prev = map.get(key);
    map.set(key, { hex: prev?.hex || it.colorHex.toUpperCase(), name, w: (prev?.w || 0) + weight[c] });
  }
  return [...map.values()];
}
function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return [hue(hex) ?? 0, s, l];
}
function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}
const isChroma = (hex) => { const [, s, l] = hexToHsl(hex); return s >= 0.18 && l > 0.1 && l < 0.95; };
/** 同一個色相，但更飽和、更亮：保留衣服的顏色，做出漫畫撞色的張力。 */
function vivid(hex, light = 0.55) { const [h, s] = hexToHsl(hex); return hslToHex(h, Math.max(s, 0.72), light); }
function shade(hex, dl) { const [h, s, l] = hexToHsl(hex); return hslToHex(h, s, Math.min(0.92, Math.max(0.08, l + dl))); }
const hueDist = (a, b) => { const d = Math.abs(hexToHsl(a)[0] - hexToHsl(b)[0]); return Math.min(d, 360 - d); };

/**
 * 海報背景：所有顏色都取自這套造型的 Chromatic 色卡。
 * 底色＝最主要的有彩色；撞色＝色卡裡另一個顏色的高飽和版本；第三色＝色卡剩下的顏色（或底色的深淺變化）。
 */
function artColors(outfit, variant) {
  const sorted = paletteOf(outfit).sort((a, b) => b.w - a.w).map((p) => p.hex);
  const chroma = sorted.filter(isChroma);
  const base = chroma[0] || sorted[0] || '#23365F';
  const others = sorted.filter((x) => x !== base);
  const popSrc = chroma.find((x) => x !== base && hueDist(x, base) > 25) || others.find((x) => Math.abs(lum(x) - lum(base)) > 0.25) || shade(base, lum(base) > 0.4 ? -0.35 : 0.35);
  const restSrc = others.find((x) => x !== popSrc) || shade(base, lum(base) > 0.4 ? -0.25 : 0.25);
  let pop = isChroma(popSrc) ? vivid(popSrc) : popSrc;
  let pop2 = isChroma(restSrc) ? vivid(restSrc, 0.62) : restSrc;
  if (variant % 2) [pop, pop2] = [pop2, pop];
  const dots = lum(base) > 0.45 ? 'rgba(21,17,31,.28)' : 'rgba(255,244,223,.5)';
  return { base, pop, pop2, dots, source: [base, popSrc, restSrc] };
}

/* ---------------- 資料 ---------------- */
const STORE_KEY = 'wos.v5';
let DEMO = [];
let db = { userItems: [], hidden: [], edits: {}, looks: [], calendar: {}, wear: {} };
function load() { try { const raw = localStorage.getItem(STORE_KEY); if (raw) db = { ...db, ...JSON.parse(raw) }; } catch {} }
function persist() { try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); return true; } catch { return false; } }
function save() {
  if (!persist()) { toast('瀏覽器儲存空間滿了，請刪掉幾張照片再試'); return false; }
  Sync.track(); return true;
}
function wardrobe() { return [...DEMO.filter((it) => !db.hidden.includes(it.id)).map((it) => ({ ...it, ...(db.edits?.[it.id] || {}) })), ...db.userItems]; }
function itemById(id) { return id ? wardrobe().find((it) => it.id === id) : null; }
function wearCount(id) { return (db.wear[id] || []).length; }
function lastWorn(id) { const d = db.wear[id] || []; return d.length ? d.slice().sort().at(-1) : null; }
function coldDays(id) { const l = lastWorn(id); return l ? daysBetween(l, todayISO()) : 99; }
const isCold = (it) => !it.wishlist && coldDays(it.id) >= 30;

function seedDemo() {
  if (db.seeded) return;
  const t = todayISO();
  const looks = [
    { id: 'look-1', name: '俐落看展', mood: '低彩度襯托酒紅皮衣', items: { outerwear: 'o1', top: 't1', bottoms: 'b1', shoes: 's2' } },
    { id: 'look-2', name: '復古賽車', mood: '條紋 × 喇叭褲的速度感', items: { outerwear: 'o1', top: 't2', bottoms: 'b2', shoes: 's2', accessories: 'a1' } },
    { id: 'look-3', name: '丹寧日常', mood: '寬版丹寧加高領的街頭感', items: { outerwear: 'o2', top: 't4', bottoms: 'b1', shoes: 's2' } },
    { id: 'look-4', name: '聖誕夜約會', mood: '酒紅配米色的溫柔層次', items: { outerwear: 'o1', top: 't3', bottoms: 'b2', shoes: 's1' } },
  ].map((l) => ({ ...l, createdAt: t, demo: true }));
  db.looks = looks;
  db.calendar = { [addDays(t, -9)]: { lookId: 'look-2', worn: true }, [addDays(t, -3)]: { lookId: 'look-1', worn: true }, [addDays(t, -1)]: { lookId: 'look-3', worn: true }, [addDays(t, 5)]: { lookId: 'look-4', worn: false } };
  db.wear = {};
  for (const [date, e] of Object.entries(db.calendar)) if (e.worn) for (const id of Object.values(looks.find((l) => l.id === e.lookId).items)) (db.wear[id] ||= []).push(date);
  for (const [id, n] of Object.entries({ b1: 9, s2: 8, o1: 5, t1: 4, a1: 3, o2: 3, b2: 2, t2: 2 })) for (let i = 0; i < n; i++) (db.wear[id] ||= []).push(addDays(t, -12 - i * 2));
  db.wear.t3 = [addDays(t, -57)]; db.wear.s1 = [addDays(t, -48)];
  db.seeded = true; save();
}

/* ---------------- 工作室狀態 ---------------- */
const OCCASIONS = ['週末看展', '上班日', '上課', '約會晚餐', '朋友聚餐', '出遊走走', '面試', '雨天通勤'];
const CONDITIONS = ['走很久也舒服', '冷氣房不會冷', '可能會下雨', '天氣很熱', '要正式一點', '想低調一點'];
const studio = {
  heroId: 'o1', occasion: '週末看展', fill: new Set(['top', 'bottoms', 'shoes']),
  conditions: new Set(['走很久也舒服', '冷氣房不會冷']), customConds: [], allowWish: false,
  outfits: [], difference: '', limitation: null, advice: null, selected: null, locks: { A: new Set(), B: new Set() },
  loading: false, error: null, demo: false, flash: null, rackFilter: 'all',
};
const MOCK = new URLSearchParams(location.search).has('mock');

/* ---------------- API ---------------- */
function apiItems() { return sanitizeItems(wardrobe()); }
async function api(body) {
  if (MOCK) return mockApi(body);
  const headers = { 'Content-Type': 'application/json', 'x-wos-device': deviceId() };
  const key = groqKey(); if (key) headers['x-groq-key'] = key;
  if (new URLSearchParams(location.search).has('test-fallback')) headers['x-wos-test-fallback'] = '1'; // 只在預覽網址有效
  const res = await fetch('/api/style', { method: 'POST', headers, body: JSON.stringify(body) });
  let data = {};
  try { data = await res.json(); } catch {}
  if (data.meta?.quota || data.quota) { aiQuota = data.meta?.quota || data.quota; renderAiBtn(); }
  if (!res.ok) {
    const err = new Error(data.error || (res.status === 404 ? '找不到 AI 後端（/api/style）。本機直接開檔案時無法使用，請用部署後的網址。' : `AI 服務暫時無法使用（${res.status}）`));
    err.code = data.code;
    if (data.code === 'trial_used_up' || data.code === 'bad_key') setTimeout(() => openAiDialog(data.error), 300);
    throw err;
  }
  return data;
}

/* ---------------- AI 設定：免費試用次數＋自備 Groq 金鑰 ---------------- */
const AI_KEY = 'wos.groqKey', DEVICE_KEY = 'wos.device';
let aiQuota = null; // { own:true } 或 { used, limit }
function groqKey() { try { return localStorage.getItem(AI_KEY) || ''; } catch { return ''; } }
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(36).slice(2); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch { return 'no-storage'; }
}
function renderAiBtn() {
  const btn = $('#ai-btn'); if (!btn) return;
  const own = !!groqKey();
  btn.dataset.state = own ? 'own' : aiQuota && !aiQuota.own && aiQuota.used >= aiQuota.limit ? 'out' : 'trial';
  btn.querySelector('.label').textContent = own ? '我的金鑰' : aiQuota && !aiQuota.own ? `試用 ${Math.max(0, aiQuota.limit - aiQuota.used)}/${aiQuota.limit}` : 'AI 設定';
  btn.title = own ? '使用你自己的 Groq 金鑰' : '目前使用免費試用額度，點一下可以改用自己的 Groq 金鑰';
}
function openAiDialog(notice) {
  const dlg = $('#ai-dialog'); const own = !!groqKey();
  const input = h('input', { type: 'password', class: 'key-input', autocomplete: 'off', spellcheck: 'false', placeholder: own ? '已設定（要換新的就貼在這裡）' : 'gsk_ 開頭的金鑰', 'aria-label': 'Groq 金鑰' });
  const err = h('p', { class: 'sync-err', role: 'alert' }, notice || '');
  const save = () => {
    const v = input.value.trim();
    if (!/^gsk_[A-Za-z0-9]{20,100}$/.test(v)) { err.textContent = '金鑰格式不對：應該是 gsk_ 開頭的一串英數字。'; input.focus(); return; }
    try { localStorage.setItem(AI_KEY, v); } catch { err.textContent = '這個瀏覽器不能儲存資料（可能是無痕模式）。'; return; }
    aiQuota = { own: true }; renderAiBtn(); dlg.close(); toast('已改用你自己的 Groq 金鑰');
  };
  const remove = () => { try { localStorage.removeItem(AI_KEY); } catch {} aiQuota = null; renderAiBtn(); dlg.close(); toast('已移除金鑰，改回免費試用'); };
  const quotaLine = own ? '目前使用：你自己的 Groq 金鑰（不佔用試用次數）'
    : aiQuota && !aiQuota.own ? `目前使用：免費試用，今天還剩 ${Math.max(0, aiQuota.limit - aiQuota.used)} 次（共 ${aiQuota.limit} 次，每天台灣時間零點重置）`
    : '目前使用：免費試用（每台裝置每天 10 次，每天台灣時間零點重置）';
  dlg.replaceChildren(h('div', { class: 'sync-body' },
    h('h2', {}, 'AI 設定'),
    h('p', { style: { fontWeight: 800 } }, quotaLine),
    h('div', { class: 'sync-step' },
      h('h3', {}, '想無限使用？貼上你自己的免費 Groq 金鑰'),
      h('ol', { class: 'small', style: { margin: '0 0 12px', paddingLeft: '20px', lineHeight: 1.8 } },
        h('li', {}, '到 ', h('a', { href: 'https://console.groq.com/keys', target: '_blank', rel: 'noopener' }, 'console.groq.com/keys'), ' 用 Google 帳號登入（免費）'),
        h('li', {}, '按「Create API Key」，複製 gsk_ 開頭的金鑰'),
        h('li', {}, '貼在下面，按「儲存」')),
      h('div', { class: 'sync-join' }, input, h('button', { type: 'button', class: 'btn btn-pop', onclick: save }, '儲存')),
      err,
      h('p', { class: 'sync-line' }, '金鑰只存在這個瀏覽器裡，不會同步到其他裝置。每次搭配時會經由本站伺服器轉送給 Groq，伺服器不會保存。')),
    h('div', { class: 'sync-foot', style: { gap: '8px' } },
      own ? h('button', { type: 'button', class: 'btn', onclick: remove }, '移除金鑰，改回試用') : null,
      h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, '關閉'))));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  if (!dlg.open) dlg.showModal();
  input.focus();
}
function setupAiUI() {
  $('#ai-btn')?.addEventListener('click', () => openAiDialog());
  $('#ai-dialog')?.addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  if (groqKey()) aiQuota = { own: true };
  renderAiBtn();
}

/** 本機測試用的模擬回應（網址加 ?mock=1 才會啟用；畫面會清楚標示）。 */
async function mockApi(body) {
  await new Promise((r) => setTimeout(r, 500));
  const items = sanitizeItems(body.items);
  if (body.mode === 'trip') {
    const days = planTrip(items, body.days, body.daily || []);
    const byId = Object.fromEntries(items.map((it) => [it.id, it]));
    return { days, packing: packingList(days, byId).map((it) => it.id), packingTip: '（模擬）下身和鞋子重複穿最省空間。', extras: ['折疊傘', '充電器', '換洗內衣'], source: 'mock', model: null };
  }
  if (body.mode === 'revise') {
    const idx = /B/i.test(body.command) ? 1 : 0;
    const cur = body.current[idx];
    const cat = CATEGORIES.find((c) => body.command.includes(CAT_LABEL[c])) || 'top';
    const alt = items.find((it) => it.category === cat && it.id !== cur.items[cat] && !it.wishlist);
    return { target: 'AB'[idx], selected: /選\s*[AB]/.test(body.command) ? 'AB'[idx] : null, outfit: { ...cur, label: 'AB'[idx], items: { ...cur.items, [cat]: alt?.id || cur.items[cat] }, reasons: ['（模擬）換成另一件同類單品'] }, applied: [cat], rejected: [], reply: `（模擬）已更換 ${CAT_LABEL[cat]}`, meta: { model: 'mock' } };
  }
  const ctx = buildContext({ items, heroId: body.heroId, fill: body.fill, allowWishlist: body.allowWishlist });
  const pick = (k) => repairOutfit({ items: Object.fromEntries(ctx.slots.map((c) => [c, ctx.candidates[c].filter((x) => !x.wishlist)[k] ?.id || ctx.candidates[c][0]?.id])) }, ctx).items;
  return {
    outfits: [
      { label: 'A', name: '俐落看展', mood: '低彩度襯托主角', visual: { pattern: 'pat-frame', palette: 'gallery_minimal', blend_outfit_color: false }, items: pick(0), reasons: ['（模擬）素面單品讓主角成為焦點', '（模擬）直筒版型好走', '（模擬）兩層穿搭應付冷氣'] },
      { label: 'B', name: '復古賽車', mood: '條紋與喇叭褲的速度感', visual: { pattern: 'pat-racing', palette: 'ultra_street', blend_outfit_color: true }, items: pick(1), reasons: ['（模擬）圖案增加活潑感', '（模擬）喇叭褲拉長比例', '（模擬）皮革質感互相呼應'] },
    ],
    difference: '（模擬）A 走素面直筒，B 用圖案和喇叭版型。', limitation: null, purchaseAdvice: ctx.requireWish || ctx.hero?.wishlist ? '（模擬）能和衣櫃裡 3 件現有單品搭配，補足了淺色下身，值得考慮。' : null, meta: { model: 'mock' },
  };
}

/* ---------------- 工作室畫面 ---------------- */
function renderSentence() {
  const box = $('#sentence'); box.replaceChildren();
  const hero = itemById(studio.heroId);
  const heroSel = h('select', { id: 'hero-select', 'aria-label': '主角單品', onchange: (e) => setHero(e.target.value || null) },
    h('option', { value: '' }, '不指定主角'),
    ...CATEGORIES.map((c) => h('optgroup', { label: CAT_LABEL[c] }, ...wardrobe().filter((it) => it.category === c && !it.wishlist).map((it) => h('option', { value: it.id, selected: it.id === studio.heroId }, it.name)))),
    wardrobe().some((it) => it.wishlist) ? h('optgroup', { label: '願望清單（還沒買）' }, ...wardrobe().filter((it) => it.wishlist).map((it) => h('option', { value: it.id, selected: it.id === studio.heroId }, `${it.name}（還沒買）`))) : null);
  heroSel.style.color = 'inherit';
  const heroSlot = h('span', { class: 'slot slot-hero', '--hero-bg': hero?.colorHex || '#FFFFFF', '--hero-fg': hero ? fgOn(hero.colorHex) : 'var(--ink)' }, hero ? h('img', { src: hero.image, alt: '' }) : null, heroSel, hero ? h('span', { role: 'img', 'aria-label': '主角已鎖定', style: { display: 'inline-flex', background: 'var(--yellow)', borderRadius: '50%', padding: '3px' } }, lockIcon(true)) : null);

  const occSel = h('select', { 'aria-label': '場合', onchange: (e) => { if (e.target.value === '__custom') { const v = prompt('輸入場合，例如：社團成發、家族聚餐'); if (v && v.trim()) { studio.occasion = v.trim().slice(0, 30); } } else studio.occasion = e.target.value; renderSentence(); } },
    ...[...new Set([studio.occasion, ...OCCASIONS])].map((o) => h('option', { value: o, selected: o === studio.occasion }, o)), h('option', { value: '__custom' }, '自己輸入…'));
  const occSlot = h('span', { class: 'slot slot-occasion' }, occSel, h('span', { 'aria-hidden': 'true' }, ' ▾'));

  const fills = CATEGORIES.filter((c) => c !== hero?.category).map((c) => h('button', { type: 'button', class: 'toggle', 'aria-pressed': studio.fill.has(c), onclick: () => { studio.fill.has(c) ? studio.fill.delete(c) : studio.fill.add(c); renderSentence(); } }, CAT_LABEL[c]));
  const conds = [...CONDITIONS, ...studio.customConds].map((c) => h('button', { type: 'button', class: 'cond', 'aria-pressed': studio.conditions.has(c), onclick: () => { studio.conditions.has(c) ? studio.conditions.delete(c) : studio.conditions.add(c); renderSentence(); } }, c));
  const custom = h('input', { class: 'cond-input', type: 'text', placeholder: '＋ 自己寫條件', maxlength: 40, 'aria-label': '自訂穿著條件', onkeydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) { const v = e.target.value.trim(); studio.customConds.push(v); studio.conditions.add(v); renderSentence(); $('.cond-input')?.focus(); } } });

  box.append('今天我要穿 ', heroSlot, ' 去 ', occSlot, '，', h('br'), '幫我搭 ', ...fills.flatMap((b) => [b, ' ']), '，而且要 ', ...conds.flatMap((b) => [b, ' ']), custom);
}

function renderWishHint() {
  const el = $('#wish-hint'); if (!el) return;
  const hero = itemById(studio.heroId);
  const wishes = wardrobe().filter((it) => it.wishlist);
  let msg = '';
  if (hero?.wishlist) msg = `試穿模式：主角「${hero.name}」還沒買，AI 會用你現有的衣服搭它，並給購買建議。`;
  else if (studio.allowWish) {
    const usable = wishes.filter((w) => w.category !== hero?.category);
    msg = usable.length ? `試穿模式：A、B 兩套都會放進至少一件還沒買的單品（${usable.map((w) => w.name).join('、')}）。` : '目前的主角跟願望單品是同一類，放不進去。換個主角，或直接把願望單品設成主角。';
  }
  el.textContent = msg; el.hidden = !msg;
}

function setHero(id, { scroll = false } = {}) {
  studio.heroId = id;
  const hero = itemById(id);
  if (hero) { studio.fill.delete(hero.category); if (hero.wishlist) { studio.allowWish = true; $('#allow-wish').checked = true; renderWishHint(); } }
  if (studio.fill.size === 0) ['top', 'bottoms', 'shoes'].filter((c) => c !== hero?.category).forEach((c) => studio.fill.add(c));
  renderSentence(); renderRack(); renderWishHint();
  if (scroll) window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

async function generate() {
  const err = $('#form-error'); err.hidden = true;
  const hero = itemById(studio.heroId);
  const fill = [...studio.fill].filter((c) => c !== hero?.category);
  if (!hero && fill.length === 0) { err.textContent = '請選一件主角，或至少勾選一個要搭配的類別。'; err.hidden = false; return; }
  studio.loading = true; studio.error = null; renderStage();
  const go = $('#go'); go.setAttribute('aria-busy', 'true'); go.textContent = 'AI 搭配中…'; emit('generate:start');
  try {
    const data = await api({ mode: 'generate', items: apiItems(), heroId: studio.heroId, fill, occasion: studio.occasion, conditions: [...studio.conditions], allowWishlist: studio.allowWish });
    // 前端再驗證一次（雙重保險）
    const ctx = buildContext({ items: apiItems(), heroId: studio.heroId, fill, allowWishlist: studio.allowWish });
    const bad = data.outfits.flatMap((o) => validateOutfit(o, ctx));
    if (bad.length) throw new Error('AI 回傳的結果沒通過檢查：' + bad[0]);
    studio.outfits = data.outfits; studio.difference = data.difference; studio.limitation = data.limitation; studio.advice = data.purchaseAdvice || null;
    studio.selected = null; studio.locks = { A: new Set(), B: new Set() }; studio.demo = MOCK;
    $('#engine').textContent = `AI 引擎：Groq · ${data.meta?.model || ''}${MOCK ? '（模擬模式）' : ''}`;
    if (data.meta?.fallback) { // 主模型失敗時，標出原因（429＝今日額度滿、逾時＝回應太慢）
      const why = /429/.test(data.meta.fallback) ? '主模型今日用量已滿' : /逾時|504/.test(data.meta.fallback) ? '主模型回應逾時' : '主模型暫時無法使用';
      $('#engine').textContent += `（${why}，已自動改用備援）`; $('#engine').title = data.meta.fallback;
      if (new URLSearchParams(location.search).has('debug')) $('#engine').textContent += ' ｜ ' + data.meta.fallback;
    } else $('#engine').title = '';
    $('#reply').hidden = true;
    emit('generate:done', { names: studio.outfits.map((o) => o.name), advice: !!studio.advice });
  } catch (e) {
    studio.error = e.message; emit('error', { msg: e.message });
  } finally {
    studio.loading = false; go.removeAttribute('aria-busy'); go.textContent = '生成兩套 →';
    renderStage();
  }
}

function renderStage() {
  const stage = $('#stage'); stage.replaceChildren();
  if (studio.loading) {
    stage.append(posterShell('A', true), h('div', { class: 'vs' }, h('span', { class: 'vs-badge' }, 'VS')), posterShell('B', true));
    return;
  }
  if (studio.error) {
    stage.append(h('div', { class: 'placeholder' }, h('h2', {}, '這次沒有搭配成功'), h('p', {}, studio.error), h('button', { type: 'button', class: 'btn btn-ink', onclick: generate }, '再試一次')));
    return;
  }
  if (!studio.outfits.length) {
    stage.append(h('div', { class: 'placeholder' }, h('h2', {}, '選好主角和場合，按「生成兩套」'), h('p', {}, 'AI 只會用你衣櫃裡的衣服，生成兩套風格不同的造型讓你比較。')));
    return;
  }
  const [a, b] = studio.outfits;
  const vA = visualOf(a), vB = b ? pairVisuals(vA, visualOf(b)) : null; // A/B 不撞紋理、色票拉開對比
  stage.append(poster(a, 0, vA));
  if (b) stage.append(h('div', { class: 'vs' }, h('span', { class: 'vs-badge' }, 'VS')), poster(b, 1, vB));
  if (studio.difference) stage.append(h('p', { class: 'difference' }, '差異：', studio.difference));
  if (studio.advice) stage.append(h('div', { class: 'advice' }, h('span', { class: 'advice-tag' }, '要不要買？'), h('p', {}, studio.advice)));
}

function posterShell(label, loading) {
  return h('article', { class: 'card poster' + (loading ? ' loading' : '') }, h('div', { class: 'art' }), h('div', { class: 'poster-body' }, h('p', { class: 'muted', style: { margin: 0 } }, `方案 ${label}`)));
}

/** 這套的海報背景：AI 給的 visual 優先；舊資料沒有就依名稱、副標題、場合對應 */
function visualOf(outfit) {
  return sanitizeVisual(outfit.visual, outfit.name, outfit.mood, outfit.occasion ?? (outfit.label ? studio.occasion : ''));
}

function artNode(outfit, variant, { stickers = true, interactive = true, visual: forced } = {}) {
  // 生成式視覺：紋理（pattern class）× 色票（CSS 變數），兩者解耦
  const v = forced || visualOf(outfit);
  const art = h('div', { class: `art look-card-bg ${v.pattern}` + (outfit.items.outerwear ? '' : ' no-outer') });
  const primary = paletteOf(outfit).find((p) => !['黑', '白', '灰'].includes(p.name))?.hex || paletteOf(outfit)[0]?.hex;
  for (const [k, val] of Object.entries(resolveCardColors(v.palette, primary, v.blend_outfit_color))) art.style.setProperty(k, val);
  art.dataset.palette = v.palette;
  if (!stickers) return art;
  for (const c of CATEGORIES) {
    const it = itemById(outfit.items[c]); if (!it) continue;
    const isHero = it.id === studio.heroId;
    const locked = isHero || studio.locks[outfit.label]?.has(c);
    const st = h('div', { class: 'sticker pos-' + c + (it.wishlist ? ' wish' : '') }, h('img', { src: it.image, alt: it.wishlist ? `${it.name}（還沒買）` : it.name }), h('span', { class: 'tag' }, it.wishlist ? `還沒買・${it.name}` : it.name));
    if (interactive) {
      st.append(h('button', { type: 'button', class: 'lock', 'aria-pressed': locked, 'aria-label': isHero ? `${it.name} 是主角，固定不換` : `${locked ? '解除鎖定' : '鎖定'} ${it.name}`, disabled: isHero,
        onclick: () => { const s = studio.locks[outfit.label]; s.has(c) ? s.delete(c) : s.add(c); renderStage(); } }, lockIcon(locked)));
    }
    if (studio.flash && studio.flash.label === outfit.label && studio.flash.cats.includes(c)) st.style.boxShadow = '0 0 0 6px var(--yellow), var(--shadow-sm)';
    art.append(st);
  }
  return art;
}

function poster(outfit, variant, visual) {
  const pal = paletteOf(outfit);
  const art = artNode(outfit, variant, { visual });
  art.append(h('div', { class: 'poster-title' }, h('span', { class: 'poster-letter' }, outfit.label), h('div', { class: 'poster-name' }, h('h2', {}, outfit.name), outfit.mood ? h('p', {}, outfit.mood) : null)));
  const body = h('div', { class: 'poster-body' },
    h('div', {}, h('p', { class: 'kicker', style: { marginBottom: '8px' } }, 'CHROMATIC ', h('span', { style: { fontFamily: 'inherit', letterSpacing: 0, fontWeight: 400 } }, '· 這套的主要配色')),
      h('div', { class: 'palette', role: 'img', 'aria-label': '配色：' + pal.map((p) => p.name).join('、') }, ...pal.map((p) => h('span', { style: { flex: p.w, background: p.hex, color: fgOn(p.hex) } }, p.name)))),
    h('ul', { class: 'reasons' }, ...(outfit.reasons || []).map((r) => h('li', {}, r))),
    studio.limitation && variant === 0 ? h('p', { class: 'note' }, h('b', {}, '限制：'), studio.limitation) : null,
    studio.demo ? h('p', { class: 'note', style: { background: 'var(--sky)' } }, '模擬模式：這是測試用的假資料，不是 AI 即時生成。') : null,
    h('div', { class: 'poster-actions' },
      h('button', { type: 'button', class: 'btn btn-ink', 'aria-pressed': studio.selected === outfit.label, onclick: () => { studio.selected = studio.selected === outfit.label ? null : outfit.label; renderStage(); } }, studio.selected === outfit.label ? '✓ 已選這套' : '選這套'),
      h('button', { type: 'button', class: 'btn', onclick: () => saveLook(outfit) }, '存成造型卡')));
  return h('article', { class: 'card poster' + (studio.selected === outfit.label ? ' selected' : ''), 'aria-label': `方案 ${outfit.label}：${outfit.name}` }, art, body);
}

function saveLook(outfit) {
  const idx = studio.outfits.indexOf(outfit), visual = idx === 1 ? pairVisuals(visualOf(studio.outfits[0]), visualOf(outfit)) : visualOf(outfit);
  db.looks.unshift({ id: 'look-' + uid(), name: outfit.name, mood: outfit.mood || studio.occasion, items: { ...outfit.items }, occasion: studio.occasion, visual, createdAt: todayISO() });
  if (save()) { toast(`已存成造型卡「${outfit.name}」，到「造型卡」就能排進日曆`); emit('look:saved', { name: outfit.name }); }
}

async function revise(command) {
  const reply = $('#reply');
  if (!studio.outfits.length) { reply.hidden = false; reply.textContent = '先生成兩套造型，再用一句話修改。'; return; }
  reply.hidden = false; reply.textContent = 'AI 正在修改…';
  try {
    const data = await api({ mode: 'revise', items: apiItems(), heroId: studio.heroId, allowWishlist: studio.allowWish || wardrobe().some((it) => it.wishlist && Object.values(studio.outfits.flatMap((o) => Object.values(o.items))).includes(it.id)), occasion: studio.occasion, conditions: [...studio.conditions], current: studio.outfits.map((o) => ({ name: o.name, items: o.items })), command, locks: { A: [...studio.locks.A], B: [...studio.locks.B] } });
    const idx = data.target === 'B' ? 1 : 0;
    const prev = studio.outfits[idx];
    studio.outfits[idx] = { ...prev, ...data.outfit, mood: prev.mood, reasons: data.outfit.reasons?.length ? data.outfit.reasons : prev.reasons };
    if (data.selected) studio.selected = data.selected;
    if (data.applied?.length) studio.difference = ''; // 舊的差異說明已不準確
    studio.flash = { label: data.target, cats: data.applied };
    reply.textContent = data.reply + (data.rejected?.length ? `（${data.rejected.join('；')}）` : '');
    renderStage(); emit('revise:done', { reply: data.reply });
    setTimeout(() => { studio.flash = null; renderStage(); }, 2400);
  } catch (e) { reply.textContent = e.message; emit('error', { msg: e.message }); }
}

/* ---------------- 衣櫃貨架（工作室下方） ---------------- */
/* 每穿一次的成本（Cost-per-wear） */
const money = (n) => 'NT$' + Math.round(n).toLocaleString('zh-TW');
const hasPrice = (it) => Number.isFinite(it.price) && it.price > 0;
const cpw = (it) => (hasPrice(it) ? it.price / Math.max(1, wearCount(it.id)) : null);
function cpwLine(it) {
  if (!hasPrice(it)) return null;
  if (it.wishlist) { const n = Math.max(1, Math.ceil(it.price / 100)); return `價格 ${money(it.price)}：買了之後要穿 ${n} 次，每次才會低於 NT$100`; }
  const n = wearCount(it.id);
  return n ? `價格 ${money(it.price)} · 穿了 ${n} 次，每穿一次 ${money(it.price / n)}` : `價格 ${money(it.price)} · 還沒穿過，穿第一次就是 ${money(it.price)}`;
}

/* 單品縮圖背景：依衣服本身的顏色自動挑一個「看得清楚」的底色
   - 有彩度的衣服 → 用互補色相（淺藍上衣 → 暖杏色底）
   - 黑白灰等中性色 → 用冷調灰藍
   - 淺色衣服配中等深度的底、深色衣服配很淺的底，並確保明暗對比至少 1.8 倍 */
const contrastRatio = (a, b) => { const x = lum(a) + 0.05, y = lum(b) + 0.05; return Math.max(x, y) / Math.min(x, y); };
const thumbBgCache = new Map();
function thumbBg(hex, fallback) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return fallback;
  if (thumbBgCache.has(hex)) return thumbBgCache.get(hex);
  const [h, s] = hexToHsl(hex), L = lum(hex), light = L > 0.42;
  const neutral = s < 0.18;
  const bh = neutral ? 225 : (h + 180) % 360, bs = neutral ? 0.22 : 0.42;
  let bl = light ? 0.66 : 0.91, bg = hslToHex(bh, bs, bl);
  for (let i = 0; i < 8 && contrastRatio(hex, bg) < 1.8; i++) { bl = Math.min(0.97, Math.max(0.3, bl + (light ? -0.05 : 0.02))); bg = hslToHex(bh, bs, bl); }
  thumbBgCache.set(hex, bg); return bg;
}
function itemTile(it, { onClick, pressed }) {
  const badge = it.wishlist ? h('span', { class: 'badge wish' }, '願望') : isCold(it) ? h('span', { class: 'badge warn' }, wearCount(it.id) ? `冷宮 ${coldDays(it.id)} 天` : '還沒穿過') : h('span', { class: 'badge' }, `${wearCount(it.id)} 次`);
  return h('button', { type: 'button', class: 'item' + (it.wishlist ? ' wish' : ''), 'aria-pressed': !!pressed, onclick: onClick },
    h('span', { class: 'thumb', '--tint': thumbBg(it.colorHex, TINTS[it.category]) }, h('img', { src: it.image, alt: '' })), h('strong', {}, it.name), (hasPrice(it) && !it.wishlist ? h('small', { class: 'cpw-small' }, `每次 ${money(cpw(it))}`) : null), h('small', {}, [CAT_LABEL[it.category], it.color, it.pattern, it.fit].filter((x) => x && x !== '—').join(' · ')), badge);
}
function renderRack() {
  const filters = $('#rack-filters'); filters.replaceChildren(...[['all', '全部'], ...CATEGORIES.map((c) => [c, CAT_LABEL[c]])].map(([k, l]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': studio.rackFilter === k, onclick: () => { studio.rackFilter = k; renderRack(); } }, l)));
  const list = wardrobe().filter((it) => studio.rackFilter === 'all' || it.category === studio.rackFilter);
  $('#rack-count').textContent = String(list.length);
  $('#rack').replaceChildren(...list.map((it) => itemTile(it, { pressed: it.id === studio.heroId, onClick: () => setHero(it.id, { scroll: true }) })), h('a', { class: 'item add-tile', href: '#closet' }, h('span', { style: { fontSize: '32px', lineHeight: 1 } }, '＋'), '新增衣物'));
}

/* ---------------- 衣櫃頁 ---------------- */
const closet = { tab: 'owned', cat: 'all', picked: null, draft: null };
function renderCloset() {
  const view = $('#view-closet'); view.replaceChildren();
  view.append(addForm());
  // 概況
  const owned = wardrobe().filter((it) => !it.wishlist);
  const colorW = new Map(); owned.forEach((it) => colorW.set(it.colorHex, (colorW.get(it.colorHex) || 0) + 1));
  const top3 = [...owned].sort((a, b) => wearCount(b.id) - wearCount(a.id)).slice(0, 3);
  const cold = owned.filter(isCold);
  view.append(h('section', { class: 'overview', 'aria-label': '衣櫃概況' },
    h('div', {}, h('b', {}, '衣櫃的顏色組成'), h('div', { class: 'colorbar', role: 'img', 'aria-label': '衣櫃顏色比例' }, ...[...colorW].sort((a, b) => b[1] - a[1]).map(([hex, n]) => h('span', { style: { flex: n, background: hex } })))),
    (() => { const priced = wardrobe().filter((it) => !it.wishlist && hasPrice(it)); if (!priced.length) return null;
      const total = priced.reduce((t, it) => t + it.price, 0), wears = priced.reduce((t, it) => t + wearCount(it.id), 0);
      const worst = priced.slice().sort((a, b) => cpw(b) - cpw(a))[0];
      return h('div', {}, h('b', {}, '💰 衣櫃花費'), h('p', { style: { margin: 0, fontSize: '14px', lineHeight: 1.7 } }, `${priced.length} 件有填價格，共 ${money(total)}`, h('br'), `平均每穿一次 ${money(total / Math.max(1, wears))}`, h('br'), `最不划算：${worst.name}（每次 ${money(cpw(worst))}）`)); })(),
    h('div', {}, h('b', {}, '最常穿'), h('ol', { style: { margin: 0, paddingLeft: '20px', lineHeight: 1.8 } }, ...top3.map((it) => h('li', {}, `${it.name} · ${wearCount(it.id)} 次`)))),
    h('div', { style: { background: 'var(--yellow)' } }, h('b', {}, `冷宮單品 · ${cold.length} 件`), h('p', { style: { margin: 0, fontSize: '14px' } }, cold.length ? cold.map((it) => it.name).join('、') + ' 超過 30 天沒穿了。' : '每件衣服最近都有穿到，很棒！'),
      cold.length ? h('button', { type: 'button', class: 'btn btn-ink', style: { alignSelf: 'flex-start' }, onclick: () => { location.hash = '#studio'; setHero(cold[0].id, { scroll: true }); } }, '幫它找搭配 →') : null)));

  const SORTS = { default: ['預設排序', null], most: ['最常穿', (a, b) => wearCount(b.id) - wearCount(a.id)], least: ['最少穿', (a, b) => wearCount(a.id) - wearCount(b.id)], cpw: ['每穿一次成本（高→低）', (a, b) => (cpw(b) ?? -1) - (cpw(a) ?? -1)], price: ['價格（高→低）', (a, b) => (b.price || 0) - (a.price || 0)] };
  const inTab = wardrobe().filter((it) => (closet.tab === 'wish') === !!it.wishlist);
  if (closet.cat !== 'all' && !CATEGORIES.includes(closet.cat)) closet.cat = 'all';
  const list = inTab.filter((it) => closet.cat === 'all' || it.category === closet.cat);
  if (SORTS[closet.sort]?.[1]) list.sort(SORTS[closet.sort][1]);
  const sortSel = h('select', { class: 'sort-select', 'aria-label': '衣櫃排序', onchange: (e) => { closet.sort = e.target.value; rerenderClosetInPlace(); } }, ...Object.entries(SORTS).map(([k, [label]]) => h('option', { value: k, selected: k === (closet.sort || 'default') }, label)));
  if (!closet.picked || !list.some((it) => it.id === closet.picked)) closet.picked = list[0]?.id || null;
  const sel = itemById(closet.picked);
  const layout = h('div', { class: 'closet-layout' },
    h('section', { 'aria-label': '衣物清單' },
      h('div', { class: 'section-head' }, h('div', { role: 'tablist', style: { display: 'flex', gap: '6px' } },
        h('button', { type: 'button', role: 'tab', class: 'chip', 'aria-selected': closet.tab === 'owned', 'aria-pressed': closet.tab === 'owned', onclick: () => { closet.tab = 'owned'; rerenderClosetInPlace(); } }, `我的衣櫃 ${wardrobe().filter((i) => !i.wishlist).length}`),
        h('button', { type: 'button', role: 'tab', class: 'chip', 'aria-selected': closet.tab === 'wish', 'aria-pressed': closet.tab === 'wish', onclick: () => { closet.tab = 'wish'; rerenderClosetInPlace(); } }, `願望清單 ${wardrobe().filter((i) => i.wishlist).length}`)), sortSel),
      catNav(inTab),
      closet.tab === 'wish' ? h('p', { class: 'note', style: { background: 'var(--sky)' } }, '兩種試穿方式：① 點一件，按「試穿看看」，讓它當主角；② 在工作室勾選「試穿願望清單」，AI 會在兩套裡都放進至少一件還沒買的單品，並給你購買建議。') : null,
      list.length ? h('div', { class: 'rack' }, ...list.map((it) => itemTile(it, { pressed: it.id === closet.picked, onClick: () => { closet.picked = it.id; renderCloset(); } }))) : inTab.length ? h('p', { class: 'note cat-empty' }, `這一類還沒有衣服，按上面的「新增衣物」放進第一件${CAT_LABEL[closet.cat] || ''}吧！`) : emptyState(closet.tab === 'wish')),
    sel ? detailPanel(sel) : null);
  view.append(layout);
}

/** 換分類／分頁／排序時重畫衣櫃，但畫面停在原位：
 *  重畫的瞬間頁面會變短，瀏覽器會把捲動位置往上推，所以先暫時撐住高度，畫完再回到原本的位置 */
function rerenderClosetInPlace() {
  const view = $('#view-closet'), old = view.querySelector('.cat-nav');
  const anchorTop = old ? old.getBoundingClientRect().top : null, x = old?.scrollLeft || 0, y = window.scrollY;
  view.style.minHeight = view.offsetHeight + 'px';
  renderCloset();
  const nav = view.querySelector('.cat-nav');
  const keep = () => {
    if (nav) nav.scrollLeft = x;
    // 讓分類列停在螢幕上原本的位置（就算上方的內容高度變了也一樣）
    if (nav && anchorTop !== null) window.scrollBy(0, nav.getBoundingClientRect().top - anchorTop); else window.scrollTo(0, y);
  };
  keep();
  requestAnimationFrame(() => { view.style.minHeight = ''; keep(); });
}

/** 衣櫃分類圓鈕：每類用自己衣櫃裡最常穿的那件當圖示，按下去只顯示那一類 */
const CAT_ICON = { all: '🗂️', outerwear: '🧥', top: '👕', bottoms: '👖', shoes: '👟', accessories: '👜' };
function catNav(items) {
  const cover = (arr) => arr.slice().sort((a, b) => wearCount(b.id) - wearCount(a.id)).find((it) => it.image);
  const cats = [['all', '全部', items], ...CATEGORIES.map((c) => [c, CAT_LABEL[c], items.filter((it) => it.category === c)])];
  const nav = h('nav', { class: 'cat-nav', 'aria-label': '衣物分類' }, ...cats.map(([k, label, arr]) => {
    const it = k === 'all' ? null : cover(arr);
    const on = closet.cat === k;
    return h('button', { type: 'button', class: 'cat-btn', 'aria-pressed': on, onclick: () => { closet.cat = k; closet.picked = null; rerenderClosetInPlace(); } },
      h('span', { class: 'cat-ring' }, h('span', { class: 'cat-pic', '--tint': it ? thumbBg(it.colorHex, TINTS[it.category]) : 'var(--paper)' },
        it ? h('img', { src: it.image, alt: '' })
          : k === 'all' && arr.length ? h('span', { class: 'cat-mosaic' }, ...CATEGORIES.slice(0, 4).map((c) => cover(arr.filter((x) => x.category === c))).filter(Boolean).map((x) => h('img', { src: x.image, alt: '' })))
          : h('span', { class: 'cat-emoji', 'aria-hidden': 'true' }, CAT_ICON[k]))),
      h('span', { class: 'cat-label' }, label), h('small', { class: 'cat-count' }, `${arr.length} 件`));
  }));
  // 手機上選到後面的分類時，橫向捲到看得見（不動整頁的上下位置）
  requestAnimationFrame(() => { const b = nav.querySelector('[aria-pressed="true"]'); if (b && b.offsetLeft + b.offsetWidth > nav.clientWidth) nav.scrollLeft = b.offsetLeft - 8; });
  return nav;
}

/** 衣櫃空的時候：插圖＋一句話＋新增按鈕（插圖檔 assets/empty-state.png，沒有就只顯示文字） */
function emptyState(wish) {
  const img = h('img', { class: 'empty-art', src: 'assets/empty-state.png', alt: '', width: 220, height: 220 });
  img.addEventListener('error', () => img.remove());
  return h('div', { class: 'empty-state' }, img,
    h('p', { class: 'empty-title' }, wish ? '願望清單還是空的，有看中但還沒買的衣服嗎？' : '衣櫃空空如也，今天想先放進哪件衣服呢？'),
    h('button', { type: 'button', class: 'btn btn-pop', onclick: () => {
      const f = $('.add-form'); f?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      if (wish && closet.draft) { closet.draft.wishlist = true; }
      setTimeout(() => f?.querySelector('button')?.focus(), 400);
    } }, wish ? '新增第一件願望清單' : '新增第一件衣服'));
}

function detailPanel(it) {
  const looksWith = db.looks.filter((l) => Object.values(l.items).includes(it.id)).length;
  const user = db.userItems.some((u) => u.id === it.id);
  return h('aside', { class: 'card detail', 'aria-label': '單品詳情' },
    h('div', { class: 'hero-art', '--base': it.colorHex }, h('div', { class: 's', style: { background: thumbBg(it.colorHex, 'var(--paper)') } }, h('img', { src: it.image, alt: it.name }))),
    h('div', { class: 'body' },
      h('div', {}, h('h2', { style: { margin: 0, fontSize: '22px', fontWeight: 900 } }, it.name), h('p', { class: 'muted', style: { margin: '4px 0 0' } }, [CAT_LABEL[it.category], it.color, it.pattern, it.fit, it.material, it.season].filter((x) => x && x !== '—').join(' · '))),
      it.wishlist ? h('p', { class: 'note' }, '還沒買的單品：按下面的按鈕，AI 會用你衣櫃裡現有的衣服搭它，並告訴你值不值得買。') :
        h('div', { class: 'stats' }, h('div', {}, h('p', {}, '穿過'), h('p', {}, `${wearCount(it.id)} 次`)), h('div', {}, h('p', {}, '上次穿'), h('p', {}, lastWorn(it.id)?.slice(5).replace('-', '/') || '—')), h('div', {}, h('p', {}, '造型卡'), h('p', {}, `${looksWith} 張`))),
      cpwLine(it) ? h('p', { class: 'cpw-line' }, '💰 ', cpwLine(it)) : null,
      it.note ? h('p', { style: { margin: 0, fontSize: '14px', lineHeight: 1.6, whiteSpace: 'pre-wrap' } }, h('b', {}, '備註：'), it.note) : null,
      h('p', { style: { margin: 0, fontSize: '14px', lineHeight: 1.6 } }, ...(it.category === 'shoes' ? ['好走 ', '★'.repeat(it.walk), '　'] : []), '保暖 ', '★'.repeat(it.warmth), '　正式 ', '★'.repeat(it.formality)),
      h('button', { type: 'button', class: 'btn btn-pop', onclick: () => { location.hash = '#studio'; setHero(it.id, { scroll: true }); } }, it.wishlist ? '試穿看看：用我的衣櫃搭它 →' : '以這件開始搭配 →'),
      h('div', { style: { display: 'flex', gap: '8px' } },
        h('button', { type: 'button', class: 'btn', style: { flex: 1 }, onclick: () => startEdit(it) }, '編輯'),
        it.wishlist ? null : h('button', { type: 'button', class: 'btn', style: { flex: 1 }, onclick: () => { (db.wear[it.id] ||= []).push(todayISO()); save(); toast(`${it.name} 今天穿了，已記錄`); emit('worn'); renderCloset(); } }, '今天穿了 ＋1'),
        h('button', { type: 'button', class: 'btn', style: { flex: 1 }, onclick: () => { if (!confirm(`要從衣櫃移除「${it.name}」嗎？`)) return; if (user) db.userItems = db.userItems.filter((u) => u.id !== it.id); else db.hidden.push(it.id); save(); renderCloset(); renderRack(); renderSentence(); } }, '移除'))));
}

/** 把一件衣服載入表單編輯（照片、去背、標籤、描述都能改）。 */
function startEdit(it) {
  const photo = it.photo || it.image;
  closet.draft = { ...it, editingId: it.id, original: photo, hires: photo, workSrc: photo, workFull: it.image, cut: it.image !== photo ? 'saved' : 'none', cutMsg: '可以重新去背、按「手動修整」修圖，或換一張照片。' };
  renderCloset();
  requestAnimationFrame(() => $('.add-form')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
}
function addForm() {
  const d = closet.draft || { name: '', note: '', category: 'top', color: '', colorHex: '#9B2D4A', pattern: '素面', fit: '合身', material: '', season: '四季', walk: 2, warmth: 2, formality: 2, wishlist: false, image: '' };
  closet.draft = d;
  const field = (label, el) => h('label', {}, label, el);
  const counter = h('small', { class: 'muted', style: { textAlign: 'right' } }, `${(d.note || '').length} / 200`);
  const input = (key, attrs = {}) => h('input', { type: 'text', value: d[key], ...attrs, oninput: (e) => { d[key] = e.target.value; } });
  const select = (key, opts) => h('select', { onchange: (e) => { d[key] = /^\d$/.test(e.target.value) ? +e.target.value : e.target.value; } }, ...opts.map(([v, l]) => h('option', { value: v, selected: String(d[key]) === String(v) }, l)));
  const score = (key) => select(key, [[1, '1 低'], [2, '2 中'], [3, '3 高']]);
  const file = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: 'photo', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; await processPhoto(d, URL.createObjectURL(f)); } });
  const commit = (thenStyle) => {
    if (!d.image) { toast('請先上傳一張照片'); return; }
    if (!d.name.trim()) { toast('請幫這件衣服取個名字'); return; }
    if (d.erasing) finishEdit(d, true);
    const { original, hires, workSrc, workFull, cut, cutMsg, busy, erasing, edit, brush, brushSize, editingId, ...clean } = d;
    const item = { ...clean, id: editingId || 'u-' + uid(), name: d.name.trim().slice(0, 60), note: (d.note || '').trim().slice(0, 200), color: d.color || nearestColorName(d.colorHex), photo: original || clean.photo || d.image };
    const backup = JSON.stringify({ userItems: db.userItems, edits: db.edits });
    if (editingId) {
      const i = db.userItems.findIndex((u) => u.id === editingId);
      if (i >= 0) db.userItems[i] = item;
      else { const { id, ...fields } = item; db.edits = { ...(db.edits || {}), [editingId]: fields }; } // 示範衣物：存成覆寫
    } else db.userItems.push(item);
    if (!save()) { Object.assign(db, JSON.parse(backup)); return; }
    closet.draft = null; closet.picked = item.id; closet.tab = item.wishlist ? 'wish' : 'owned';
    toast(editingId ? `已更新「${item.name}」` : `已加入「${item.name}」`); emit('item:saved', { name: item.name, edit: !!editingId }); renderRack(); renderSentence();
    if (studio.outfits.length) renderStage();
    if (thenStyle) { location.hash = '#studio'; setHero(item.id, { scroll: true }); } else renderCloset();
  };
  return h('section', { class: 'card add-form', 'aria-label': '新增衣物' },
    h('div', { style: { flex: '0 1 220px', display: 'flex', flexDirection: 'column', gap: '10px' } },
      h('h2', { style: { margin: 0, fontSize: '22px', fontWeight: 900 } }, d.editingId ? '編輯這件衣服' : '新增一件衣服'),
      d.editingId ? h('p', { class: 'note', style: { background: 'var(--sky)' } }, '正在編輯，改完按「儲存變更」。穿著次數和造型卡會保留。') : null,
      h('ol', { style: { margin: 0, paddingLeft: '20px', fontSize: '14px', lineHeight: 1.9, color: '#4A4458' } }, h('li', {}, '上傳照片（去背過的效果最好）'), h('li', {}, '自動從照片取主色'), h('li', {}, '確認或修改標籤'), h('li', {}, '存入衣櫃')),
      file, h('label', { for: 'photo', class: 'btn', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--yellow)', boxShadow: 'var(--shadow-sm)', fontWeight: 900 } }, d.image ? '換一張照片' : '上傳照片')),
    h('div', { class: 'preview-col' },
      h('div', { class: 'preview' + (d.image ? ' checker' : '') }, d.erasing ? eraserCanvas(d) : d.image ? h('img', { src: d.image, alt: d.cut && d.cut !== 'none' ? '去背後的照片預覽' : '上傳的照片預覽' }) : h('span', { class: 'muted' }, '照片預覽')),
      d.original ? h('p', { class: 'cut-status', id: 'cut-status', role: 'status' }, d.cutMsg || '') : h('button', { type: 'button', class: 'btn', onclick: () => processPhoto(d, 'assets/samples/sample-shirt.jpg') }, '沒有照片？用範例試試'),
      d.original ? h('div', { class: 'cut-actions' },
        d.erasing ? null : h('button', { type: 'button', class: 'btn btn-ink', disabled: d.busy, 'aria-busy': d.busy || null, onclick: () => runAiCutout(d) }, `AI 去背：只留${CAT_LABEL[d.category]}`),
        d.erasing ? h('button', { type: 'button', class: 'btn btn-ink', onclick: () => finishEdit(d) }, '完成修整')
          : h('button', { type: 'button', class: 'btn', disabled: d.busy || !d.workFull, onclick: () => { d.erasing = true; d.brush = d.brush || 'erase'; d.cutMsg = '選「橡皮擦」擦掉多餘的部分（內搭、脖子、手），選「補回」把被切掉的衣服塗回來。畫錯可以按「上一步」，每一筆都會自動存好。'; renderCloset(); } }, '手動修整'),
        d.erasing ? h('div', { class: 'brush-bar', role: 'group', 'aria-label': '筆刷' },
          h('button', { type: 'button', class: 'chip', 'aria-pressed': d.brush === 'erase', onclick: () => { d.brush = 'erase'; renderCloset(); } }, '橡皮擦'),
          h('button', { type: 'button', class: 'chip', 'aria-pressed': d.brush === 'restore', onclick: () => { d.brush = 'restore'; renderCloset(); } }, '補回'),
          h('label', { class: 'muted', style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' } }, '大小', h('input', { type: 'range', min: 4, max: 40, step: 1, value: d.brushSize || 14, oninput: (e) => { d.brushSize = +e.target.value; } })),
          h('button', { type: 'button', class: 'chip', 'aria-label': '上一步', title: '上一步（Ctrl+Z）', disabled: !(d.edit?.idx > 0), onclick: () => stepEdit(d, -1) }, '↶ 上一步'),
          h('button', { type: 'button', class: 'chip', 'aria-label': '下一步', title: '下一步（Ctrl+Shift+Z）', disabled: !(d.edit && d.edit.idx < d.edit.hist.length - 1), onclick: () => stepEdit(d, 1) }, '下一步 ↷'),
          h('button', { type: 'button', class: 'chip', onclick: () => cancelEdit(d) }, '取消這次修整')) : null,
        h('button', { type: 'button', class: 'btn', disabled: d.busy, onclick: () => { if (d.cut && d.cut !== 'none' && !confirm('還原原圖後，去背和修整的結果都會不見。確定要還原嗎？')) return; d.edit = null; d.erasing = false; d.image = d.original; d.workSrc = d.original; d.workFull = d.original; d.cut = 'none'; d.cutMsg = '目前使用原圖（沒有去背）。'; renderCloset(); } }, '還原原圖')) : null,
      h('form', { class: 'url-import', onsubmit: async (e) => { e.preventDefault(); const v = e.target.elements.url.value.trim(); if (!v) return; try { const res = await fetch(v); if (!res.ok) throw new Error(); const blob = await res.blob(); if (!blob.type.startsWith('image/')) throw new Error(); await processPhoto(d, URL.createObjectURL(blob)); } catch { toast('這個網址讀不到圖片（有些網站不允許直接讀取）。請先下載圖片再上傳。'); } } },
        h('label', { for: 'url-input', class: 'muted', style: { fontSize: '13px' } }, '或貼上商品圖片網址'),
        h('div', { style: { display: 'flex', gap: '6px' } }, h('input', { id: 'url-input', name: 'url', type: 'url', placeholder: 'https://…/jacket.jpg', style: { flex: 1, minWidth: 0, height: '40px', padding: '0 10px', border: 'var(--border-w-thin) solid var(--ink)', borderRadius: 'var(--r-sm)' } }), h('button', { type: 'submit', class: 'btn', style: { minHeight: '40px', padding: '0 12px' } }, '匯入')))),
    h('div', { style: { flex: '999 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('p', { class: 'kicker' }, '標籤會影響 AI 推薦與色卡'),
      h('div', { class: 'fields' },
        field('名稱', input('name', { maxlength: 60, placeholder: '例如：酒紅針織背心' })),
        field('類別（AI 去背會只留這一類）', h('select', { onchange: (e) => { d.category = e.target.value; renderCloset(); } }, ...CATEGORIES.map((c) => h('option', { value: c, selected: d.category === c }, CAT_LABEL[c])))),
        field('主色（自動取色，可修改）', h('input', { type: 'color', value: d.colorHex, oninput: (e) => { d.colorHex = e.target.value.toUpperCase(); d.color = nearestColorName(d.colorHex); } })),
        field('顏色名稱', input('color', { maxlength: 20 })),
        field('圖案', select('pattern', ['素面', '條紋', '格紋', '印花', '圓點', '拼接'].map((v) => [v, v]))),
        field('版型', select('fit', ['合身', '寬鬆', '寬版', '直筒', '喇叭', '短版', '—'].map((v) => [v, v]))),
        field('材質（選填）', input('material', { maxlength: 30, placeholder: '針織、丹寧…' })),
        field('價格（選填，NT$）', h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 1000000, step: 1, value: d.price ?? '', placeholder: '例如 1290', oninput: (e) => { const v = e.target.value.trim(); d.price = v === '' ? undefined : Math.max(0, Math.min(1e6, Math.round(+v))); } })),
        field('季節', select('season', ['四季', '春夏', '秋冬', '春秋'].map((v) => [v, v]))),
        d.category === 'shoes' ? field('好走程度', score('walk')) : null, field('保暖程度', score('warmth')), field('正式程度', score('formality')),  // 好走程度只對鞋子有意義
        h('label', { class: 'wide' }, '描述／備註（選填，AI 搭配時會參考）', h('textarea', { maxlength: 200, rows: 3, placeholder: '例如：布料偏薄、袖口有反摺、想搭白鞋、在網路上看到價格約 NT$1,200', oninput: (e) => { d.note = e.target.value; counter.textContent = `${e.target.value.length} / 200`; } }, d.note || ''), counter),
        h('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'var(--ink)' } }, h('input', { type: 'checkbox', checked: d.wishlist, style: { width: '20px', height: '20px' }, onchange: (e) => { d.wishlist = e.target.checked; renderCloset(); } }), '這件還沒買（放進願望清單）')),
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
        h('button', { type: 'button', class: 'btn btn-ink', style: { flex: '1 1 180px' }, onclick: () => commit(false) }, d.editingId ? '儲存變更' : '確認，加入衣櫃'),
        d.editingId ? h('button', { type: 'button', class: 'btn', style: { flex: '1 1 140px' }, onclick: () => { if (d.edit) cancelEdit(d); closet.draft = null; renderCloset(); } }, '取消編輯') : null,
        h('button', { type: 'button', class: 'btn btn-pop', style: { flex: '1 1 180px' }, onclick: () => commit(true) }, d.wishlist ? '加入並試穿看看 →' : '加入並以這件開始搭配 →'))));
}

/** 處理照片：縮小 → 自動快速去背 → 取主色。 */
async function processPhoto(d, src) {
  d.edit = null; d.erasing = false;
  try {
    const img = await loadImage(src);
    const base = toCanvas(img);
    d.original = toDataUrl(base, false);
    d.hires = toCanvas(img, 1024).toDataURL('image/jpeg', 0.9);
    const q = quickCutout(base);
    d.workSrc = d.original; d.workFull = q.ok ? q.full.toDataURL('image/png') : null;
    if (q.ok) { d.image = toDataUrl(q.canvas); d.cut = 'quick'; d.cutMsg = '已自動去掉背景。照片裡有模特兒、或邊緣不乾淨的話，按「AI 去背」只留衣服。'; d.colorHex = dominantColor(q.canvas); }
    else { d.image = d.original; d.workFull = d.original; d.cut = 'none'; d.cutMsg = q.reason; d.colorHex = dominantColor(centerCrop(base)); }
    d.color = nearestColorName(d.colorHex);
    if (!d.name) d.name = `${d.color}${CAT_LABEL[d.category]}`;
  } catch (e) { toast(e.message); }
  renderCloset();
}
/**
 * 手動修整：在未裁切、與原圖對齊的畫布上擦掉（橡皮擦）或塗回原圖（補回）。
 * 畫布在整個修整期間只建立一次（d.edit），表單重畫時沿用同一張，不會把修好的部分弄丟。
 * 每畫完一筆就自動存檔，並記錄到上一步／下一步的歷史（最多 30 步）。
 */
const EDIT_MAX = 30;
function eraserCanvas(d) {
  if (d.edit?.canvas) return d.edit.canvas;
  const c = document.createElement('canvas'); c.className = 'eraser'; c.setAttribute('aria-label', '修整畫布：拖曳擦掉或補回');
  const edit = (d.edit = { canvas: c, src: null, hist: [], idx: -1 });
  Promise.all([loadImage(d.workFull), loadImage(d.workSrc)]).then(([cut, src]) => {
    c.width = cut.width; c.height = cut.height; c.getContext('2d').drawImage(cut, 0, 0); edit.src = src;
    snapshot(d); renderCloset();
  });
  let down = false, last = null;
  const paint = (e) => {
    const r = c.getBoundingClientRect(), sx = c.width / r.width, sy = c.height / r.height;
    const x = (e.clientX - r.left) * sx, y = (e.clientY - r.top) * sy, rad = (d.brushSize || 14) * sx;
    const n = last ? Math.max(1, Math.ceil(Math.hypot(x - last[0], y - last[1]) / (rad / 2))) : 1;
    const pts = last ? Array.from({ length: n }, (_, i) => [last[0] + ((x - last[0]) * (i + 1)) / n, last[1] + ((y - last[1]) * (i + 1)) / n]) : [[x, y]];
    const g = c.getContext('2d');
    for (const [px, py] of pts) {
      g.save(); g.beginPath(); g.arc(px, py, rad, 0, Math.PI * 2);
      if (d.brush === 'restore' && edit.src) { g.clip(); g.drawImage(edit.src, 0, 0, c.width, c.height); }
      else { g.globalCompositeOperation = 'destination-out'; g.fill(); }
      g.restore();
    }
    last = [x, y];
  };
  c.addEventListener('pointerdown', (e) => { if (!edit.src) return; down = true; last = null; c.setPointerCapture(e.pointerId); paint(e); });
  c.addEventListener('pointermove', (e) => { if (down) paint(e); });
  const end = () => { if (!down) return; down = false; last = null; snapshot(d); commitEdit(d); renderCloset(); };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  return c;
}
function snapshot(d) {
  const e = d.edit, c = e.canvas;
  e.hist = e.hist.slice(0, e.idx + 1);
  e.hist.push(c.getContext('2d').getImageData(0, 0, c.width, c.height));
  if (e.hist.length > EDIT_MAX) e.hist.shift();
  e.idx = e.hist.length - 1;
}
function stepEdit(d, dir) {
  const e = d.edit; if (!e) return;
  const i = e.idx + dir; if (i < 0 || i >= e.hist.length) return;
  e.idx = i; e.canvas.getContext('2d').putImageData(e.hist[i], 0, 0);
  commitEdit(d); renderCloset();
}
/** 把目前畫布的樣子存回草稿（自動存檔）。 */
function commitEdit(d) {
  const c = d.edit?.canvas; if (!c || !c.width) return;
  d.workFull = c.toDataURL('image/png');
  const t = trimCanvas(c);
  d.image = toDataUrl(t); d.colorHex = dominantColor(t); d.color = nearestColorName(d.colorHex);
}
function finishEdit(d, silent) {
  if (d.edit) commitEdit(d);
  d.edit = null; d.erasing = false; d.cutMsg = '修整完成，已自動存好。';
  if (!silent) renderCloset();
}
function cancelEdit(d) {
  const e = d.edit;
  if (e?.hist.length) { e.canvas.getContext('2d').putImageData(e.hist[0], 0, 0); commitEdit(d); }
  d.edit = null; d.erasing = false; d.cutMsg = '已取消這次修整。'; renderCloset();
}
document.addEventListener('keydown', (ev) => {
  const d = closet.draft; if (!d?.erasing || !d.edit || !(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 'z') return;
  ev.preventDefault(); stepEdit(d, ev.shiftKey ? 1 : -1);
});
function centerCrop(c) { const o = document.createElement('canvas'); o.width = Math.round(c.width / 2); o.height = Math.round(c.height / 2); o.getContext('2d').drawImage(c, c.width / 4, c.height / 4, o.width, o.height, 0, 0, o.width, o.height); return o; }
async function runAiCutout(d) {
  if (d.edit) finishEdit(d, true);
  emit('cutout:start'); d.busy = true; d.cutMsg = `AI 去背中：先辨識照片裡的「${CAT_LABEL[d.category]}」…第一次要下載模型（約 30 MB），需要 10–60 秒；照片只在你的瀏覽器處理，不會上傳。`; renderCloset();
  const status = (t) => { const el = $('#cut-status'); if (el) el.textContent = t; };
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  try {
    const src = toCanvas(await loadImage(d.hires || d.original), 768);
    d.workSrc = src.toDataURL('image/jpeg', 0.92);
    const r = await clothesCutout(src, d.category, (pct) => status(`下載衣物辨識模型 ${pct}%（第一次比較久，之後就很快）`));
    if (r.ok && r.person) {
      d.image = toDataUrl(r.canvas); d.workFull = r.full.toDataURL('image/png'); d.cut = 'ai'; d.colorHex = dominantColor(r.canvas); d.color = nearestColorName(d.colorHex);
      d.cutMsg = `已去掉模特兒，只保留「${CAT_LABEL[d.category]}」。有多出來的（例如內搭）或被切掉的部分，按「手動修整」用橡皮擦或補回筆修。`;
    } else {
      // 兩種情況改用「主體去背」：
      // 1. 照片裡沒有人（平拍、掛拍的商品照）
      // 2. 衣物辨識模型不認得這類東西（例如戒指、項鍊、手錶、耳環，它只認得帽子、包包、皮帶、圍巾、墨鏡）
      const onModel = !r.ok && r.person;
      status(onModel ? `衣物辨識認不出這個「${CAT_LABEL[d.category]}」，改用主體去背…` : '照片裡沒有模特兒，改用主體去背…');
      const out = await aiCutout(src, (pct) => status(`下載主體去背模型 ${pct}%…`));
      d.image = toDataUrl(out.canvas); d.workFull = out.full.toDataURL('image/png'); d.cut = 'ai'; d.colorHex = dominantColor(out.canvas); d.color = nearestColorName(d.colorHex);
      d.cutMsg = onModel
        ? `AI 去背完成（主體模式）。衣物辨識模型認不出這件${CAT_LABEL[d.category]}，所以改成保留照片的主體；如果手或身體也被留下來，按「手動修整」擦掉就好。`
        : 'AI 去背完成（商品照模式）。';
    }
  } catch (e) {
    d.cutMsg = 'AI 去背沒有成功（' + (e.message || '網路或瀏覽器不支援') + '）。可以先用快速去背或原圖。'; d.cutFail = true;
  }
  d.busy = false; renderCloset(); emit('cutout:done', { ok: !d.cutFail, msg: d.cutFail ? d.cutMsg : '' }); d.cutFail = false;
}

/* ---------------- 造型卡＋日曆 ---------------- */
const looksUI = { month: todayISO().slice(0, 7), day: todayISO(), lookId: null };
function renderLooks() {
  const view = $('#view-looks'); view.replaceChildren();
  const [y, m] = looksUI.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1); const lead = (first.getDay() + 6) % 7; const days = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('span', { class: 'day empty', 'aria-hidden': 'true' }));
  for (let d = 1; d <= days; d++) {
    const iso = `${looksUI.month}-${String(d).padStart(2, '0')}`; const e = db.calendar[iso]; const look = e && db.looks.find((l) => l.id === e.lookId);
    const pal = look ? paletteOf(look).slice(0, 3) : [];
    cells.push(h('button', { type: 'button', class: 'day' + (iso === todayISO() ? ' today' : '') + (look ? (e.worn ? ' worn' : ' planned') : ''), 'aria-pressed': iso === looksUI.day, 'aria-label': `${m} 月 ${d} 日${look ? `，${e.worn ? '已穿' : '計畫'}：${look.name}` : ''}`, onclick: () => { looksUI.day = iso; renderLooks(); } },
      h('span', { class: 'n' }, d), look ? h('span', { class: 'mini' }, ...pal.map((p) => h('span', { style: { background: p.hex } }))) : null, look ? h('span', { class: 't' }, look.name) : null));
  }
  const shift = (n) => { const dt = new Date(y, m - 1 + n, 1); looksUI.month = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; renderLooks(); };
  const cal = h('section', { class: 'card calendar', 'aria-label': '穿搭日曆' },
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
      h('h2', { style: { margin: 0, fontSize: '24px', fontWeight: 900 } }, `${y} 年 ${m} 月`),
      h('span', { class: 'muted', style: { fontSize: '13px' } }, '實線＝已穿　虛線＝計畫中'),
      h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } }, h('button', { type: 'button', class: 'btn', 'aria-label': '上個月', onclick: () => shift(-1) }, '‹'), h('button', { type: 'button', class: 'btn', 'aria-label': '下個月', onclick: () => shift(1) }, '›'))),
    h('div', { class: 'cal-grid' }, ...'一二三四五六日'.split('').map((w) => h('span', { class: 'cal-head' }, w))),
    h('div', { class: 'cal-grid' }, ...cells));
  const calView = $('#view-calendar'); calView.replaceChildren();
  calView.append(h('div', { class: 'looks-layout' }, cal, dayPanel()));
  calView.append(lookPicker());
  calView.append(tripSection());

  view.append(h('section', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
    h('div', { class: 'section-head' }, h('h2', {}, '造型卡 ', h('span', { class: 'display muted', style: { fontSize: '16px' } }, String(db.looks.length))), h('p', { class: 'muted', style: { margin: 0, fontSize: '14px' } }, '點一張卡，就能把它排進日曆')),
    lookDetail(),
    db.looks.length ? h('div', { class: 'cards' }, ...db.looks.map((l, i) => lookCard(l, i))) : h('div', { class: 'placeholder' }, h('h2', {}, '還沒有造型卡'), h('p', {}, '在工作室按「存成造型卡」，就會出現在這裡。'))));
}

/** 造型卡頁：選中一張卡時，顯示它排過哪些天，並可以直接挑日期排進日曆 */
function lookDetail() {
  const look = looksUI.lookId && db.looks.find((l) => l.id === looksUI.lookId);
  if (!look) return null;
  const dates = Object.entries(db.calendar).filter(([, e]) => e.lookId === look.id).map(([d, e]) => [d, e.worn]).sort();
  looksUI.pickDate ||= looksUI.day || todayISO();
  const dateIn = h('input', { type: 'date', value: looksUI.pickDate, 'aria-label': '要排進哪一天', onchange: (e) => { looksUI.pickDate = e.target.value; } });
  const schedule = () => {
    const iso = looksUI.pickDate; if (!iso) return;
    const prev = db.calendar[iso], prevLook = prev && db.looks.find((l) => l.id === prev.lookId);
    if (prevLook && prevLook.id !== look.id && !confirm(`${md(iso)} 已經排了「${prevLook.name}」，要換成「${look.name}」嗎？`)) return;
    if (prev?.worn && prev.lookId !== look.id) for (const id of Object.values(prevLook?.items || {})) db.wear[id] = (db.wear[id] || []).filter((d) => d !== iso);
    db.calendar[iso] = { lookId: look.id, worn: false };
    looksUI.day = iso; looksUI.month = iso.slice(0, 7);
    if (save()) { toast(`「${look.name}」排進 ${md(iso)}`); renderLooks(); renderRack(); }
  };
  const goDay = (iso) => { looksUI.day = iso; looksUI.month = iso.slice(0, 7); location.hash = '#calendar'; };
  return h('section', { class: 'card look-detail', 'aria-label': '選中的造型卡' },
    h('div', { class: 'ld-head' }, h('div', {}, h('p', { class: 'muted', style: { margin: 0, fontSize: '13px' } }, '已選擇'), h('h3', { style: { margin: '2px 0 0', fontSize: '20px', fontWeight: 900 } }, look.name)),
      h('button', { type: 'button', class: 'btn', 'aria-label': '取消選擇', onclick: () => { looksUI.lookId = null; renderLooks(); } }, '✕')),
    h('p', { style: { margin: 0, lineHeight: 1.7 } }, CATEGORIES.map((c) => itemById(look.items[c])?.name).filter(Boolean).join(' · ')),
    h('div', { class: 'ld-schedule' }, h('span', { style: { fontWeight: 800 } }, '📅 排進日曆'), dateIn, h('button', { type: 'button', class: 'btn btn-pop', onclick: schedule }, '排進這天')),
    dates.length ? h('div', { class: 'ld-dates' }, h('span', { class: 'muted', style: { fontSize: '13px' } }, '已排的日子：'), ...dates.map(([d, worn]) => h('button', { type: 'button', class: 'chip', onclick: () => goDay(d) }, `${md(d)}${worn ? ' ✓已穿' : ''}`))) : null);
}

/** 日曆頁：選了某一天後，從這裡挑一張造型卡排進去（跟造型卡頁共用同一份資料） */
function lookPicker() {
  if (!db.looks.length) return h('section', { class: 'card look-picker' }, h('p', { class: 'muted', style: { margin: 0 } }, '還沒有造型卡。到「造型卡」頁或在工作室按「存成造型卡」，就能排進日曆。'));
  return h('section', { class: 'look-picker', 'aria-label': '挑一張造型卡排進這天' },
    h('div', { class: 'section-head' }, h('h2', { style: { fontSize: '18px' } }, `點一張造型卡，直接排進 ${md(looksUI.day)}`), h('a', { class: 'muted', href: '#looks', style: { fontSize: '14px' } }, '看全部造型卡 →')),
    h('div', { class: 'picker-strip' }, ...db.looks.map((l, i) => lookCard(l, i, (look) => {
      const iso = looksUI.day, prev = db.calendar[iso], prevLook = prev && db.looks.find((x) => x.id === prev.lookId);
      if (prevLook?.id === look.id) return;
      if (prevLook && !confirm(`${md(iso)} 已經排了「${prevLook.name}」，要換成「${look.name}」嗎？`)) return;
      if (prev?.worn) for (const id of Object.values(prevLook?.items || {})) db.wear[id] = (db.wear[id] || []).filter((d) => d !== iso);
      db.calendar[iso] = { lookId: look.id, worn: false };
      if (save()) { toast(`「${look.name}」排進 ${md(iso)}`); renderLooks(); renderRack(); requestAnimationFrame(() => $('#view-calendar .detail')?.scrollIntoView({ behavior: 'smooth', block: 'center' })); }
    }))));
}
/* ---------------- 旅行打包清單 ---------------- */
const tripUI = { busy: false, error: '', form: null };
const WEEK = '日一二三四五六';
const md = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8)}（${WEEK[new Date(iso + 'T00:00:00').getDay()]}）`;
function tripForm() {
  tripUI.form ||= { city: CITIES.find((c) => c.id === getCity() && c.lat)?.id || 'tainan', other: '', start: addDays(todayISO(), 1), days: 3, plans: '' };
  return tripUI.form;
}
async function makeTrip() {
  const f = tripForm(); tripUI.busy = true; tripUI.error = ''; renderLooks(); emit('trip:start');
  try {
    const dest = f.city === 'other' ? (f.other.trim() || '旅行') : CITIES.find((c) => c.id === f.city)?.name;
    let daily = Array(f.days).fill(null);
    try { daily = await loadForecast(f.city, f.start, f.days); } catch {}
    const data = await api({ mode: 'trip', items: apiItems(), destination: dest, days: f.days, plans: f.plans, daily });
    db.trip = { dest, start: f.start, plans: f.plans, daily, days: data.days, packing: data.packing, packingTip: data.packingTip, extras: data.extras, source: data.source, checked: {}, createdAt: todayISO() };
    save(); emit('trip:done', { dest, days: f.days, count: data.packing.length });
  } catch (e) { tripUI.error = e.message || '排行程失敗了'; emit('error', { msg: tripUI.error }); }
  tripUI.busy = false; renderLooks();
}
function tripToCalendar() {
  const t = db.trip; let n = 0;
  t.days.forEach((d, i) => {
    const iso = addDays(t.start, i), id = 'look-' + uid();
    db.looks.unshift({ id, name: `${t.dest}・${d.title}`, mood: d.note, items: { ...d.items }, occasion: `旅行・${t.dest}`, createdAt: todayISO() });
    db.calendar[iso] = { lookId: id, worn: false }; n++;
  });
  t.addedToCalendar = true;
  if (save()) { toast(`已把 ${n} 天的穿搭排進日曆，也存成造型卡了`); looksUI.month = t.start.slice(0, 7); looksUI.day = t.start; renderLooks(); }
}
function tripSection() {
  const f = tripForm(), t = db.trip;
  const sel = h('select', { 'aria-label': '目的地', onchange: (e) => { f.city = e.target.value; renderLooks(); } },
    ...CITIES.filter((c) => c.lat).map((c) => h('option', { value: c.id, selected: f.city === c.id }, c.name)), h('option', { value: 'other', selected: f.city === 'other' }, '其他地方（沒有天氣預報）'));
  const form = h('form', { class: 'trip-form', onsubmit: (e) => { e.preventDefault(); if (!tripUI.busy) makeTrip(); } },
    h('label', {}, '去哪裡', sel),
    f.city === 'other' ? h('label', {}, '地點', h('input', { type: 'text', maxlength: 20, value: f.other, placeholder: '例如：京都', oninput: (e) => { f.other = e.target.value; } })) : null,
    h('label', {}, '出發日', h('input', { type: 'date', value: f.start, min: todayISO(), onchange: (e) => { f.start = e.target.value || f.start; } })),
    h('label', {}, '幾天', h('select', { onchange: (e) => { f.days = +e.target.value; } }, ...Array.from({ length: TRIP_MAX_DAYS }, (_, i) => h('option', { value: i + 1, selected: f.days === i + 1 }, `${i + 1} 天`)))),
    h('label', { class: 'wide' }, '想做什麼（選填）', h('input', { type: 'text', maxlength: 60, value: f.plans, placeholder: '例如：逛老街、吃小吃、海邊散步', oninput: (e) => { f.plans = e.target.value; } })),
    h('button', { type: 'submit', class: 'btn btn-pop', disabled: tripUI.busy }, tripUI.busy ? 'AI 打包中…' : '幫我打包 →'));
  const box = h('section', { class: 'card trip', 'aria-label': '旅行打包清單' },
    h('div', { class: 'trip-head' }, h('h2', {}, '✈️ 旅行打包清單'), h('p', { class: 'muted' }, '告訴我去哪裡、幾天，AI 會看天氣預報，用最少件數的衣服排好每天的穿搭。')),
    form, tripUI.error ? h('p', { class: 'form-error', role: 'alert' }, tripUI.error) : null);
  if (!t) return box;

  const byId = (id) => itemById(id);
  const daysEl = h('ol', { class: 'trip-days' }, ...t.days.map((d, i) => {
    const iso = addDays(t.start, i), w = t.daily?.[i];
    const [icon] = w ? weatherText(w.code) : ['🧳'];
    return h('li', { class: 'trip-day' },
      h('div', { class: 'trip-day-head' }, h('b', {}, `Day ${i + 1}`), h('span', {}, md(iso)), h('span', { class: 'muted' }, w ? `${icon} ${w.tmin}～${w.tmax}°C · 降雨 ${w.rain}%` : '沒有預報')),
      h('p', { class: 'trip-title' }, d.title),
      h('div', { class: 'trip-items' }, ...CATEGORIES.map((c) => byId(d.items[c])).filter(Boolean).map((it) => h('span', { class: 'trip-item', title: it.name, style: { background: thumbBg(it.colorHex, '#F2EFE8') } }, h('img', { src: it.image, alt: it.name })))),
      d.note ? h('p', { class: 'muted trip-note' }, d.note) : null);
  }));
  const list = t.packing.map(byId).filter(Boolean);
  const check = (key, label, sub) => h('label', { class: 'trip-check' + (t.checked[key] ? ' done' : '') },
    h('input', { type: 'checkbox', checked: !!t.checked[key], onchange: (e) => { t.checked[key] = e.target.checked; save(); renderLooks(); } }), h('span', {}, label), sub ? h('small', { class: 'muted' }, sub) : null);
  const uses = (id) => t.days.filter((d) => Object.values(d.items).includes(id)).length;
  const done = Object.values(t.checked).filter(Boolean).length, total = list.length + t.extras.length;
  const pack = h('div', { class: 'trip-pack' },
    h('div', { class: 'trip-pack-head' }, h('h3', {}, `🧳 打包清單 · ${list.length} 件衣服`), h('span', { class: 'muted' }, `已打包 ${done}/${total}`)),
    h('p', { class: 'note' }, t.packingTip),
    ...CATEGORIES.filter((c) => list.some((it) => it.category === c)).map((c) => h('div', { class: 'trip-group' }, h('p', { class: 'kicker' }, CAT_LABEL[c]),
      ...list.filter((it) => it.category === c).map((it) => check(it.id, it.name, `穿 ${uses(it.id)} 天`)))),
    h('div', { class: 'trip-group' }, h('p', { class: 'kicker' }, '別忘了'), ...t.extras.map((x) => check('x:' + x, x))),
    h('div', { class: 'trip-actions' },
      h('button', { type: 'button', class: 'btn btn-ink', disabled: !!t.addedToCalendar, onclick: tripToCalendar }, t.addedToCalendar ? '已排進日曆 ✓' : '把每天的穿搭排進日曆'),
      h('button', { type: 'button', class: 'btn', onclick: () => { if (confirm('要清除這次的打包清單嗎？')) { delete db.trip; save(); renderLooks(); } } }, '清除')));
  box.append(h('div', { class: 'trip-result' },
    h('p', { class: 'trip-summary' }, h('b', {}, `${t.dest} ${t.days.length} 天`), `　${md(t.start)} 出發${t.plans ? `　·　${t.plans}` : ''}${t.source === 'rules' ? '　·　（AI 暫時無法使用，這次用規則排）' : t.source === 'mock' ? '　·　（模擬模式）' : ''}`),
    h('div', { class: 'trip-grid' }, daysEl, pack)));
  return box;
}

function lookCard(look, i, onPick) {
  const art = artNode({ ...look, label: '' }, i, { stickers: false });
  const its = CATEGORIES.map((c) => itemById(look.items[c])).filter(Boolean).slice(0, 4);
  its.forEach((it, k) => art.append(h('span', { class: 'mini-sticker', style: { left: `${12 + k * 22}%`, top: k % 2 ? '44%' : '18%', transform: `rotate(${k % 2 ? 5 : -5}deg)` } }, h('img', { src: it.image, alt: '' }))));
  const worn = Object.values(db.calendar).filter((e) => e.lookId === look.id && e.worn).length;
  return h('button', { type: 'button', class: 'look-card', 'aria-pressed': looksUI.lookId === look.id, onclick: onPick ? () => onPick(look) : () => { looksUI.lookId = looksUI.lookId === look.id ? null : look.id; looksUI.pickDate = null; renderLooks(); if (looksUI.lookId) requestAnimationFrame(() => $('#view-looks .look-detail')?.scrollIntoView({ behavior: 'smooth', block: 'center' })); } },
    art, h('span', { class: 'info' }, h('h3', {}, look.name), h('p', {}, `${its.length} 件 · 已穿 ${worn} 次${look.occasion ? ' · ' + look.occasion : ''}`)));
}
function dayPanel() {
  const iso = looksUI.day; const e = db.calendar[iso]; const look = e && db.looks.find((l) => l.id === e.lookId);
  const label = `${+iso.slice(5, 7)} 月 ${+iso.slice(8)} 日`;
  const body = h('div', { class: 'body' });
  if (look) {
    body.append(h('p', { style: { margin: 0, lineHeight: 1.7 } }, CATEGORIES.map((c) => itemById(look.items[c])?.name).filter(Boolean).join(' · ')));
    if (!e.worn) body.append(h('button', { type: 'button', class: 'btn btn-ink', onclick: () => { e.worn = true; for (const id of Object.values(look.items)) { const arr = (db.wear[id] ||= []); if (!arr.includes(iso)) arr.push(iso); } save(); toast('已記錄，衣物的穿著次數都 ＋1'); renderLooks(); renderRack(); } }, '穿了！記錄已穿'));
    else body.append(h('p', { class: 'note' }, '這天已記錄為已穿，衣物的穿著次數已經加上。'));
    body.append(h('button', { type: 'button', class: 'btn', onclick: () => { if (e.worn) for (const id of Object.values(look.items)) db.wear[id] = (db.wear[id] || []).filter((d) => d !== iso); delete db.calendar[iso]; save(); renderLooks(); renderRack(); } }, '移除這天的安排'));
  } else body.append(h('p', { class: 'muted', style: { margin: 0 } }, '這天還沒安排。點下面任一張造型卡，就會排進這天。'));
  const art = look ? artNode({ ...look, label: '' }, 0, { stickers: false }) : h('div', { class: 'art', '--base': 'var(--paper)', style: { height: '160px' } });
  art.style.height = '200px';
  art.append(h('div', { class: 'poster-title' }, h('div', { class: 'poster-name' }, h('p', {}, `${label} · ${look ? (e.worn ? '已穿' : '計畫中') : '還沒安排'}`), h('h2', {}, look ? look.name : '空白的一天'))));
  return h('aside', { class: 'card detail', 'aria-label': '當天造型' }, art, body);
}

/* ---------------- 路由與啟動 ---------------- */
/* ---------------- 今日天氣：自動勾選穿搭條件 ---------------- */
const weather = { state: 'loading', w: null, msg: '', applied: [] };
function applyWeatherConds(list) {
  for (const c of weather.applied) { studio.conditions.delete(c); if (!CONDITIONS.includes(c)) studio.customConds = studio.customConds.filter((x) => x !== c); }
  for (const c of list) { if (!CONDITIONS.includes(c) && !studio.customConds.includes(c)) studio.customConds.push(c); studio.conditions.add(c); }
  weather.applied = list; renderSentence();
}
async function initWeather(cityId = getCity()) {
  weather.state = 'loading'; renderWeather();
  try {
    weather.w = await loadWeather(cityId); weather.state = 'ok';
    const conds = conditionsFor(weather.w); applyWeatherConds(conds);
    const [icon, text] = weatherText(weather.w.code);
    emit('weather', { line: `${weather.w.city}今天${text}，${weather.w.tmin}～${weather.w.tmax}°C${weather.w.rain >= 30 ? `，降雨機率 ${weather.w.rain}%` : ''}。` + (conds.length ? `我先幫你勾了「${conds.join('」「')}」。` : '天氣不錯，條件就照你習慣的來。'), icon });
  } catch (e) { weather.state = 'error'; weather.msg = e.message || '天氣暫時抓不到'; applyWeatherConds([]); }
  renderWeather();
}
function renderWeather() {
  const box = $('#weather'); if (!box) return;
  const sel = h('select', { class: 'weather-city', 'aria-label': '天氣地點', onchange: (e) => { setCity(e.target.value); initWeather(e.target.value); } },
    ...CITIES.map((c) => h('option', { value: c.id, selected: c.id === getCity() }, c.name)));
  if (weather.state === 'loading') return box.replaceChildren(h('span', { class: 'weather-main' }, '⏳ 正在看今天的天氣…'), sel);
  if (weather.state === 'error') return box.replaceChildren(h('span', { class: 'weather-main muted' }, `🌡️ ${weather.msg}，條件請自己勾選`), sel);
  const w = weather.w, [icon, text] = weatherText(w.code);
  box.replaceChildren(
    h('span', { class: 'weather-main' }, h('span', { class: 'weather-icon', 'aria-hidden': 'true' }, icon), h('b', {}, `${w.city} ${text}`), ` ${w.tmin}～${w.tmax}°C · 降雨 ${w.rain}%`),
    sel,
    weather.applied.length ? h('span', { class: 'weather-note' }, `已依天氣勾選：${weather.applied.join('、')}`, h('button', { type: 'button', class: 'weather-undo', onclick: () => applyWeatherConds([]) || renderWeather() }, '不要套用')) : h('span', { class: 'weather-note' }, '今天天氣溫和，不用特別調整'));
}

/* ---------------- 舊照片的去背雜訊清理（每台裝置只跑一次） ---------------- */
const CLEAN_KEY = 'wos.clean.v1';
async function cleanOne(src) {
  if (typeof src !== 'string' || !src.startsWith('data:image/')) return null;
  const img = await loadImage(src);
  const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  return cleanAlpha(c) ? toDataUrl(c) : null;
}
async function cleanOldImages() {
  try { if (localStorage.getItem(CLEAN_KEY)) return; } catch { return; }
  let changed = 0;
  for (const it of db.userItems) { try { const out = await cleanOne(it.image); if (out) { it.image = out; changed++; } } catch {} }
  for (const e of Object.values(db.edits || {})) { try { const out = await cleanOne(e.image); if (out) { e.image = out; changed++; } } catch {} }
  if (changed && save()) { renderRack(); if ((location.hash || '').startsWith('#closet') && !closet.draft?.image) renderCloset(); }
  try { localStorage.setItem(CLEAN_KEY, '1'); } catch {}
}

/* ---------------- 小助理提醒（依目前資料算） ---------------- */
function mascotTips() {
  const items = wardrobe(), tips = [];
  const cold = items.filter(isCold);
  if (cold.length) {
    const it = cold[Math.floor(Math.random() * cold.length)];
    tips.push({ kind: 'cold', text: `「${it.name}」${wearCount(it.id) ? `已經 ${coldDays(it.id)} 天沒穿了` : '還沒穿過'}，要不要讓它當今天的主角？`, action: ['用它搭一套', () => { location.hash = '#studio'; setHero(it.id, { scroll: true }); }] });
  }
  const wishes = items.filter((it) => it.wishlist);
  if (wishes.length) tips.push({ kind: 'wish', text: `願望清單有 ${wishes.length} 件。勾「試穿願望清單」，可以先看看買了之後怎麼搭。` });
  const today = todayISO(), next = Object.keys(db.calendar).filter((d) => d >= today).sort()[0];
  if (next) { const look = db.looks.find((l) => l.id === db.calendar[next].lookId); if (look) tips.push({ kind: 'plan', text: next === today ? `今天排的是「${look.name}」，穿完記得按「穿了！」幫衣服記次數。` : `下一個安排是 ${+next.slice(5, 7)}/${+next.slice(8)} 的「${look.name}」。` }); }
  else tips.push({ kind: 'plan', text: '日曆還是空的。點一張造型卡，再按「排進這天」，就能先把穿搭排好。' });
  const top = items.filter((it) => !it.wishlist).sort((a, b) => wearCount(b.id) - wearCount(a.id))[0];
  if (top && wearCount(top.id) >= 5) tips.push({ kind: 'top', text: `你最常穿的是「${top.name}」（${wearCount(top.id)} 次），真的很百搭！` });
  tips.push({ kind: 'how', text: '生成兩套之後，可以直接打「選 B，只換上衣」這種一句話來改。' });
  if (!Sync.getLink()) tips.push({ kind: 'sync', text: '想用手機拍照上傳？按右上角「同步」，電腦和手機就能共用同一個衣櫃。' });
  return tips;
}

/* ---------------- 跨裝置同步 ---------------- */
function onRemoteChange() {
  if (studio.heroId && !itemById(studio.heroId)) studio.heroId = null;
  renderRack(); renderSentence();
  const v = (location.hash || '#studio').slice(1);
  // 正在去背、修整或打字時先不重畫，避免打斷；下次重畫時就會看到新資料
  const d = closet.draft, typing = document.activeElement?.closest?.('.add-form');
  if (v === 'closet' && !(d?.busy || d?.erasing || typing)) renderCloset();
  if (v === 'looks' || v === 'calendar') renderLooks();
  toast('已同步其他裝置的更新'); emit('sync:remote');
}
const SYNC_LABEL = { off: '未同步', idle: '同步', syncing: '同步中…', ok: '已同步', error: '同步失敗', offline: '離線中' };
function setupSyncUI() {
  const btn = $('#sync-btn'), dlg = $('#sync-dialog');
  Sync.onStatus((st) => {
    btn.dataset.state = st.state;
    btn.querySelector('.label').textContent = SYNC_LABEL[st.state] || '同步';
    if (dlg.open) renderSyncDialog();
  });
  btn.addEventListener('click', () => { renderSyncDialog(); dlg.showModal(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  // 掃 QR Code 進來：網址帶 ?join=同步碼
  const params = new URLSearchParams(location.search), j = params.get('join');
  if (j) {
    params.delete('join'); history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash);
    const cur = Sync.getLink();
    if (cur?.code === j.toUpperCase()) toast('這台已經在同步這個衣櫃了');
    else { renderSyncDialog(j); dlg.showModal(); }
  }
}
function joinUrl(code) { return `${location.origin}${location.pathname}?join=${code}`; }
function qrNode(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), cell = 6, pad = 4, size = (n + pad * 2) * cell;
  const c = document.createElement('canvas'); c.width = c.height = size; c.className = 'qr';
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#16130F';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + pad) * cell, (y + pad) * cell, cell, cell);
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', '同步用的 QR Code'); return c;
}
function renderSyncDialog(prefill = '') {
  const dlg = $('#sync-dialog'), link = Sync.getLink(), st = Sync.getStatus();
  const close = h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, '關閉');
  const wrap = h('div', { class: 'sync-body' });
  const busy = (b, t) => { b.disabled = true; b.textContent = t; };
  if (!link) {
    const input = h('input', { type: 'text', value: prefill, placeholder: '例如 ABCD-2345', maxlength: 9, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': '同步碼' });
    const err = h('p', { class: 'sync-err', role: 'alert' });
    const createBtn = h('button', { type: 'button', class: 'btn btn-pop', onclick: async () => { busy(createBtn, '建立中…'); try { await Sync.create(); renderSyncDialog(); } catch (e) { err.textContent = e.message; createBtn.disabled = false; createBtn.textContent = '建立同步碼'; } } }, '建立同步碼');
    const joinBtn = h('button', { type: 'button', class: 'btn btn-ink', onclick: async () => { busy(joinBtn, '連線中…'); try { await Sync.join(input.value); toast('已加入，正在下載衣櫃…'); renderSyncDialog(); } catch (e) { err.textContent = e.message; joinBtn.disabled = false; joinBtn.textContent = '加入'; } } }, '加入');
    wrap.append(
      h('h2', {}, '在手機、平板、電腦用同一個衣櫃'),
      h('p', { class: 'muted' }, '不用註冊帳號。在第一台裝置建立一組「同步碼」，其他裝置輸入或掃 QR Code 加入後，新增的衣服、照片、造型卡和日曆都會自動同步。'),
      prefill ? null : h('section', { class: 'sync-step' }, h('h3', {}, '第一台裝置'), createBtn),
      h('section', { class: 'sync-step' }, h('h3', {}, prefill ? '要加入這個衣櫃嗎？' : '已經有同步碼了'),
        h('div', { class: 'sync-join' }, input, joinBtn),
        prefill ? h('p', { class: 'muted small' }, '這台原本的衣物會一起合併進去，不會被刪掉。') : null),
      err);
  } else {
    const url = joinUrl(link.code);
    const when = st.at ? new Date(st.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }) : '';
    const line = st.state === 'ok' ? `已同步 ${when}` : st.state === 'error' ? `同步失敗：${st.msg}` : st.state === 'offline' ? st.msg : '同步中…';
    wrap.append(
      h('h2', {}, '同步已開啟'),
      h('p', { class: 'muted' }, '在其他裝置打開這個網站，掃下面的 QR Code，或按右上角「同步」輸入同步碼。'),
      h('div', { class: 'sync-code' }, qrNode(url), h('div', {}, h('p', { class: 'kicker' }, '同步碼'), h('p', { class: 'code' }, link.code),
        h('p', { class: 'sync-line', 'data-state': st.state }, line))),
      h('p', { class: 'note' }, '同步碼就像鑰匙：知道的人都能看到、修改這個衣櫃，只分享給自己的裝置。'),
      h('div', { class: 'sync-actions' },
        h('button', { type: 'button', class: 'btn btn-ink', disabled: st.state === 'syncing', onclick: () => Sync.syncNow() }, '立即同步'),
        h('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('已複製加入連結'); } catch { prompt('複製這個連結：', url); } } }, '複製加入連結'),
        h('button', { type: 'button', class: 'btn', onclick: () => { if (!confirm('這台裝置要停止同步嗎？資料會留在這台，但之後不會再和其他裝置同步。')) return; Sync.leave(); renderSyncDialog(); } }, '這台停止同步')));
  }
  wrap.append(h('div', { class: 'sync-foot' }, close));
  dlg.replaceChildren(wrap);
}

let lastView = null;
function route() {
  const v = (location.hash || '#studio').slice(1);
  const VIEWS = ['studio', 'closet', 'looks', 'calendar'];
  const view = VIEWS.includes(v) ? v : 'studio';
  for (const id of VIEWS) $('#view-' + id).hidden = id !== view;
  if (view !== lastView) { window.scrollTo(0, 0); lastView = view; }
  document.querySelectorAll('.tabbar a').forEach((a) => { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (view === 'closet') renderCloset();
  if (view === 'looks' || view === 'calendar') renderLooks();
  emit('route', { view });
}

async function start() {
  // 封面：每次開啟網站隨機挑一種風格，按按鈕後進入工作室
  $('#cover-again')?.addEventListener('click', () => { window.scrollTo(0, 0); showCover(); });
  if (shouldShowCover()) { window.__wosCover = true; showCover({ onEnter: () => { window.__wosCover = false; emit('cover:closed'); } }); }
  load();
  try { DEMO = (await (await fetch('data/wardrobe.json')).json()).items; } catch { DEMO = []; toast('讀不到示範衣櫃資料'); }
  seedDemo();
  cleanOldImages(); // 一次性清掉舊照片的去背雜訊
  Sync.init({ getDb: () => db, setDb: (next) => { db = { ...db, ...next }; }, persist, onRemoteChange });
  setupSyncUI();
  setupAiUI();
  initMascot({ tips: mascotTips });
  initWeather();
  if (MOCK) $('#engine').textContent = 'AI 引擎：模擬模式（?mock=1）';
  $('#allow-wish').addEventListener('change', (e) => {
    studio.allowWish = e.target.checked;
    const hero = itemById(studio.heroId);
    if (!studio.allowWish && hero?.wishlist) studio.heroId = null;
    if (studio.allowWish) {
      const wishes = wardrobe().filter((it) => it.wishlist);
      if (!wishes.length) { toast('願望清單還是空的，先到「衣櫃」新增一件還沒買的單品'); }
      const added = [];
      for (const w of wishes) if (w.category !== hero?.category && !studio.fill.has(w.category)) { studio.fill.add(w.category); added.push(CAT_LABEL[w.category]); }
      if (added.length) toast(`已幫你勾選「${[...new Set(added)].join('、')}」，願望單品才放得進去`);
    }
    renderWishHint(); renderSentence(); renderRack();
  });
  $('#go').addEventListener('click', generate);
  $('#command-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#command-input').value.trim(); if (v) revise(v); });
  document.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => { $('#command-input').value = b.dataset.cmd; revise(b.dataset.cmd); }));
  document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    const owned = wardrobe().filter((it) => !it.wishlist);
    let pick;
    if (b.dataset.quick === 'cold') pick = owned.filter(isCold).sort((x, y) => coldDays(y.id) - coldDays(x.id))[0];
    if (b.dataset.quick === 'newest') pick = db.userItems.filter((it) => !it.wishlist).at(-1) || owned.at(-1);
    if (b.dataset.quick === 'random') pick = owned[Math.floor(Math.random() * owned.length)];
    if (pick) { setHero(pick.id); toast(`主角換成「${pick.name}」`); } else toast('目前沒有符合的單品');
  }));
  window.addEventListener('hashchange', route);
  renderSentence(); renderStage(); renderRack(); renderWishHint(); route();
}
start();
