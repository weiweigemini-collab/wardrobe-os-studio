// 旅行打包清單：驗證規則＋不靠 AI 的備用排法（前端模擬模式與後端都用）
import { CATEGORIES } from './outfit-rules.mjs';

export const TRIP_MAX_DAYS = 7;
export const REQUIRED = ['top', 'bottoms', 'shoes'];

/** 這天需要外套嗎：最低溫 18°C 以下或會下雨 */
export const needsOuter = (w) => !!w && (w.tmin <= 18 || w.rain >= 50);
export const isRainy = (w) => !!w && w.rain >= 50;

/** 檢查 AI 排出來的每日穿搭；回傳錯誤訊息陣列（空陣列＝通過） */
export function validateTrip(days, { byId, count, daily = [], hasOuter }) {
  const errors = [];
  if (!Array.isArray(days) || days.length !== count) errors.push(`需要剛好 ${count} 天，你給了 ${days?.length ?? 0} 天`);
  (days || []).forEach((d, i) => {
    const seen = new Set();
    for (const [cat, id] of Object.entries(d.items || {})) {
      const it = byId[id];
      if (!it) { errors.push(`第 ${i + 1} 天：${id} 不在衣櫃裡`); continue; }
      if (it.wishlist) errors.push(`第 ${i + 1} 天：${it.name} 還沒買，不能帶去旅行`);
      if (it.category !== cat) errors.push(`第 ${i + 1} 天：${it.name} 不是${cat}`);
      if (seen.has(cat)) errors.push(`第 ${i + 1} 天：${cat} 重複`);
      seen.add(cat);
    }
    for (const c of REQUIRED) if (!d.items?.[c]) errors.push(`第 ${i + 1} 天少了 ${c}`);
    if (hasOuter && needsOuter(daily[i]) && !d.items?.outerwear) errors.push(`第 ${i + 1} 天偏冷或下雨，要加外套`);
  });
  return errors;
}

/** 打包清單：所有天數用到的單品（不重複），依類別排序 */
export function packingList(days, byId) {
  const ids = [...new Set(days.flatMap((d) => Object.values(d.items || {})))];
  return ids.map((id) => byId[id]).filter(Boolean).sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
}

/**
 * 備用排法：盡量少帶，輪流搭配
 * 上衣約每 1.5 天一件、下身最多 2 件、鞋子 1 雙（下雨天另帶一雙耐濕的）、冷或下雨才帶外套
 */
export function planTrip(items, count, daily = []) {
  const owned = items.filter((it) => !it.wishlist);
  const by = (c) => owned.filter((it) => it.category === c);
  const cold = daily.some((w) => w && w.tmin <= 18), hot = daily.some((w) => w && w.tmax >= 28), rainy = daily.some(isRainy);
  const warmPref = (it) => (cold ? it.warmth : hot ? -it.warmth : 0);
  const tops = by('top').sort((a, b) => warmPref(b) - warmPref(a)).slice(0, Math.max(1, Math.min(by('top').length, count <= 2 ? count : Math.round(count * 0.6))));
  const bottoms = by('bottoms').sort((a, b) => warmPref(b) - warmPref(a)).slice(0, count <= 2 ? 1 : 2);
  const shoes = by('shoes').sort((a, b) => b.walk - a.walk);
  const mainShoe = shoes[0];
  const rainShoe = rainy ? shoes.find((s) => s !== mainShoe && (/皮|靴/.test(s.name + s.material) || /黑|棕|深/.test(s.color))) : null;
  const outer = by('outerwear').sort((a, b) => b.warmth - a.warmth)[0];
  const days = [];
  for (let i = 0; i < count; i++) {
    const w = daily[i];
    const d = { title: `第 ${i + 1} 天`, items: {}, note: '' };
    if (tops.length) d.items.top = tops[i % tops.length].id;
    if (bottoms.length) d.items.bottoms = bottoms[Math.floor(i / Math.max(1, Math.ceil(count / bottoms.length))) % bottoms.length].id;
    const sh = isRainy(w) && rainShoe ? rainShoe : mainShoe;
    if (sh) d.items.shoes = sh.id;
    if (outer && (needsOuter(w) || (!w && cold))) d.items.outerwear = outer.id;
    d.note = isRainy(w) ? '可能下雨，穿耐濕的鞋' : w && w.tmax >= 28 ? '天氣熱，穿輕薄一點' : w && w.tmin <= 16 ? '早晚偏冷，外套帶著' : '輕鬆好走的一天';
    days.push(d);
  }
  return days;
}
