// Wardrobe OS — 穿搭驗證規則（前端與後端共用）
// 這裡的函式不呼叫 AI：AI 的輸出一律先經過這些規則檢查，才會顯示給使用者。

export const CATEGORIES = ['outerwear', 'top', 'bottoms', 'shoes', 'accessories'];
export const CAT_LABEL = { outerwear: '外套', top: '上衣', bottoms: '下身', shoes: '鞋子', accessories: '配件' };
export const LABELS = ['A', 'B'];

const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

/** 把前端送來的衣物清單整理成安全、固定格式的資料。 */
export function sanitizeItems(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const it of raw.slice(0, 200)) {
    if (!it || typeof it.id !== 'string' || !CATEGORIES.includes(it.category)) continue;
    const id = clip(it.id, 60);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: clip(it.name, 60) || id,
      category: it.category,
      color: clip(it.color, 20),
      colorHex: /^#[0-9a-fA-F]{6}$/.test(it.colorHex || '') ? it.colorHex : '#888888',
      pattern: clip(it.pattern, 20),
      fit: clip(it.fit, 20),
      material: clip(it.material, 30),
      note: clip(it.note, 200),
      season: clip(it.season, 12),
      walk: clamp3(it.walk),
      warmth: clamp3(it.warmth),
      formality: clamp3(it.formality),
      wishlist: it.wishlist === true,
    });
  }
  return out;
}
const clamp3 = (n) => (Number.isInteger(n) && n >= 1 && n <= 3 ? n : 2);

/**
 * 建立這次搭配的規則情境。
 * slots：每套必須有的類別（主角單品的類別＋使用者勾選要補的類別）。
 */
export function buildContext({ items, heroId, fill, allowWishlist, locks }) {
  const usable = items.filter((it) => allowWishlist || !it.wishlist);
  const byId = Object.fromEntries(usable.map((it) => [it.id, it]));
  const hero = heroId && byId[heroId] ? byId[heroId] : null;
  const slots = [];
  if (hero) slots.push(hero.category);
  for (const c of CATEGORIES) if ((fill || []).includes(c) && !slots.includes(c)) slots.push(c);
  const candidates = {};
  for (const c of slots) {
    candidates[c] = hero && c === hero.category ? [hero] : usable.filter((it) => it.category === c);
  }
  // 試穿模式：允許願望清單、主角不是願望單品、而且某個類別有願望單品可放 → 每套至少要有一件願望單品
  const requireWish = !!allowWishlist && !hero?.wishlist && slots.some((c) => !(hero && c === hero.category) && candidates[c].some((it) => it.wishlist));
  return { byId, hero, slots, candidates, locks: locks || {}, requireWish };
}

/** 衣櫃最多能組出幾種不同的搭配（主角固定時）。 */
export function countCombos(ctx) {
  return ctx.slots.reduce((n, c) => n * Math.max(ctx.candidates[c].length, 0), 1);
}

/** 缺少哪些類別的候選衣物。 */
export function missingSlots(ctx) {
  return ctx.slots.filter((c) => ctx.candidates[c].length === 0);
}

/** AI 輸出格式（陣列）→ 內部格式（以類別為鍵）。 */
export function toSlotMap(itemsArray) {
  const map = {};
  for (const x of Array.isArray(itemsArray) ? itemsArray : []) {
    if (x && CATEGORIES.includes(x.category) && typeof x.id === 'string' && !(x.category in map)) map[x.category] = x.id;
  }
  return map;
}

/** 檢查一套搭配，回傳錯誤訊息陣列（空陣列＝通過）。 */
export function validateOutfit(outfit, ctx) {
  const errors = [];
  const items = outfit.items || {};
  for (const c of ctx.slots) {
    const id = items[c];
    if (!id) { errors.push(`${outfit.label} 缺少${CAT_LABEL[c]}`); continue; }
    const it = ctx.byId[id];
    if (!it) errors.push(`${outfit.label} 的 ${id} 不在衣櫃候選清單裡`);
    else if (it.category !== c) errors.push(`${outfit.label} 把 ${it.name} 放錯類別（應為${CAT_LABEL[it.category]}）`);
  }
  for (const c of Object.keys(items)) {
    if (!ctx.slots.includes(c)) errors.push(`${outfit.label} 多了不需要的類別：${CAT_LABEL[c]}`);
  }
  if (ctx.hero && items[ctx.hero.category] !== ctx.hero.id) errors.push(`${outfit.label} 沒有保留主角單品 ${ctx.hero.name}`);
  if (ctx.requireWish && !ctx.slots.some((c) => ctx.byId[items[c]]?.wishlist)) errors.push(`${outfit.label} 沒有放進任何願望清單單品（試穿模式每套都要有）`);
  return errors;
}

/** 兩套之間至少要有一件不同（主角除外）。 */
export function sameOutfit(a, b, ctx) {
  return ctx.slots.every((c) => a.items[c] === b.items[c]);
}

export function validatePair(outfits, ctx) {
  const errors = outfits.flatMap((o) => validateOutfit(o, ctx));
  if (outfits.length === 2 && !errors.length && sameOutfit(outfits[0], outfits[1], ctx) && countCombos(ctx) > 1) {
    errors.push('A 與 B 完全一樣，至少要換一件不同的單品');
  }
  return errors;
}

/** 規則修補：AI 兩次都出錯時，把有問題的欄位換成合法候選，保證畫面不會壞掉。 */
export function repairOutfit(outfit, ctx, avoid = {}) {
  const items = {};
  for (const c of ctx.slots) {
    const cur = outfit.items?.[c];
    const ok = cur && ctx.byId[cur] && ctx.byId[cur].category === c;
    if (ctx.hero && c === ctx.hero.category) items[c] = ctx.hero.id;
    else if (ok) items[c] = cur;
    else {
      const pool = ctx.candidates[c];
      items[c] = (pool.find((it) => it.id !== avoid[c]) || pool[0])?.id;
    }
  }
  if (ctx.requireWish && !ctx.slots.some((c) => ctx.byId[items[c]]?.wishlist)) {
    const c = ctx.slots.find((k) => !(ctx.hero && k === ctx.hero.category) && ctx.candidates[k].some((it) => it.wishlist));
    if (c) items[c] = ctx.candidates[c].find((it) => it.wishlist).id;
  }
  return { ...outfit, items };
}

/** 讓 B 至少有一件跟 A 不同。 */
export function diversify(a, b, ctx) {
  for (const c of ctx.slots) {
    if (ctx.hero && c === ctx.hero.category) continue;
    if (ctx.byId[b.items[c]]?.wishlist) continue; // 不要把試穿中的願望單品換掉
    const alt = ctx.candidates[c].find((it) => it.id !== a.items[c]);
    if (alt) return { ...b, items: { ...b.items, [c]: alt.id } };
  }
  return b;
}

/**
 * 套用局部修改：只允許改「目標方案」裡、沒有被鎖定、也不是主角的類別。
 * 回傳 { outfit, applied, rejected }。
 */
export function applyRevision(current, changes, ctx, lockedCats = []) {
  const items = { ...current.items };
  const applied = [];
  const rejected = [];
  for (const ch of Array.isArray(changes) ? changes : []) {
    const c = ch?.category;
    const it = ctx.byId[ch?.id];
    if (!CATEGORIES.includes(c)) continue;
    if (ctx.hero && c === ctx.hero.category) { rejected.push(`${CAT_LABEL[c]}是主角，不會更換`); continue; }
    if (lockedCats.includes(c)) { rejected.push(`${CAT_LABEL[c]}已鎖定，沒有更換`); continue; }
    if (!it || it.category !== c) { rejected.push(`找不到合適的${CAT_LABEL[c]}`); continue; }
    if (items[c] === it.id) continue;
    items[c] = it.id;
    applied.push(c);
  }
  return { outfit: { ...current, items }, applied, rejected };
}
