// Wardrobe OS — AI 穿搭後端（Netlify Function）
// POST /api/style
//   mode: "generate" → 依主角單品、場合與條件，生成 A／B 兩套可比較的造型
//   mode: "revise"   → 依一句話指令，局部修改指定方案（例如「選 B，只換上衣」）
//   mode: "trip"     → 旅行打包：依天數、行程與每日天氣，用最少的衣服排出每天的穿搭
// 金鑰從 Netlify 的 Keys and secrets（GROQ_API_KEY）讀取，前端永遠拿不到。

import {
  CATEGORIES, CAT_LABEL, LABELS, sanitizeItems, buildContext, countCombos, missingSlots,
  toSlotMap, validatePair, repairOutfit, diversify, sameOutfit, applyRevision,
} from '../../shared/outfit-rules.mjs';
import { getStore } from '@netlify/blobs';
import { TRIP_MAX_DAYS, validateTrip, planTrip, packingList, needsOuter, isRainy } from '../../shared/trip-rules.mjs';
import { PATTERNS, PALETTE_KEYS, sanitizeVisual, pairVisuals } from '../../assets/js/palettes.js';
import * as OpenCCModule from 'opencc-js';

// ---------- 繁體中文（台灣用語）保險：AI 偶爾會冒出簡體字或中國用語，一律轉成台灣繁體 ----------
const OpenCC = OpenCCModule.default || OpenCCModule;
const s2tw = OpenCC.Converter({ from: 'cn', to: 'twp' });
const TW_WORDS = [['質量', '品質'], ['面料', '布料'], ['打底衫', '內搭衣'], ['打底', '內搭'], ['闊腿褲', '寬褲'], ['衛衣', '帽 T'], ['顏值', '外型'], ['性價比', 'CP 值'], ['靠譜', '可靠'], ['板鞋', '休閒鞋'], ['爆款', '熱門款'], ['款式感', '設計感'], ['氛圍感', '氛圍']];
export function toTW(text) {
  let out = s2tw(String(text ?? ''));
  for (const [cn, tw] of TW_WORDS) out = out.split(cn).join(tw);
  return out;
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODELS = [process.env.GROQ_MODEL || 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
const CALL_TIMEOUT_MS = 9000;

export const config = { path: '/api/style' };

// ---------- JSON schema（Groq strict 模式：所有欄位都要 required，物件都要 additionalProperties:false） ----------
const ITEM_REF = {
  type: 'object',
  properties: { category: { type: 'string', enum: CATEGORIES }, id: { type: 'string' } },
  required: ['category', 'id'],
  additionalProperties: false,
};
const GENERATE_SCHEMA = {
  type: 'object',
  properties: {
    outfits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', enum: LABELS },
          name: { type: 'string' },
          mood: { type: 'string' },
          items: { type: 'array', items: ITEM_REF },
          reasons: { type: 'array', items: { type: 'string' } },
          visual: {
            type: 'object',
            properties: { pattern: { type: 'string', enum: PATTERNS }, palette: { type: 'string', enum: PALETTE_KEYS }, blend_outfit_color: { type: 'boolean' } },
            required: ['pattern', 'palette', 'blend_outfit_color'],
            additionalProperties: false,
          },
        },
        required: ['label', 'name', 'mood', 'items', 'reasons', 'visual'],
        additionalProperties: false,
      },
    },
    difference: { type: 'string' },
    limitation: { type: ['string', 'null'] },
    purchaseAdvice: { type: ['string', 'null'] },
  },
  required: ['outfits', 'difference', 'limitation', 'purchaseAdvice'],
  additionalProperties: false,
};
const REVISE_SCHEMA = {
  type: 'object',
  properties: {
    target: { type: 'string', enum: LABELS },
    selected: { type: ['string', 'null'], enum: ['A', 'B', null] },
    changes: { type: 'array', items: ITEM_REF },
    name: { type: 'string' },
    reasons: { type: 'array', items: { type: 'string' } },
    reply: { type: 'string' },
  },
  required: ['target', 'selected', 'changes', 'name', 'reasons', 'reply'],
  additionalProperties: false,
};

// ---------- prompt ----------
const SYSTEM = `你是 Wardrobe OS 的穿搭造型師，只能使用使用者衣櫃裡「候選清單」的單品，絕對不可以虛構衣物或 ID。回覆必須是單一個 JSON 物件（最外層是 { }，不是陣列）。
所有文字一律使用「繁體中文（台灣）」與台灣慣用語，絕對不可以出現簡體字或中國用語（例如：質量→品質、面料→布料、信息→資訊）。語氣親切、具體。
搭配理由要引用單品的顏色、圖案、版型、材質標籤，說明它如何回應場合與穿著條件。
每點理由 40 字以內，每套給 3 點。只輸出符合 JSON schema 的內容。
每套還要回傳海報背景 visual：
- pattern 紋理：pat-frame（看展、正式、極簡）、pat-organic（暖色、大地、漫步）、pat-street（街潮、工裝、酷帥）、pat-splatter（藝術、撞色、前衛）、pat-twill（丹寧、休閒、學院）、pat-festive（節慶、約會、派對）、pat-grid（科技、Y2K、機能）、pat-racing（只限造型明確是賽車、競速、F1，其餘一律禁用）。
- palette 色票：mocha_warm（暖棕，淺）、peach_glow（蜜桃，淺）、classic_denim（丹寧藍，淺冷）、gallery_minimal（美術館中性，淺）、ultra_street（暗紫，深冷）、festive_luxe（洋紅松綠，深暖）、art_pop（電光撞色，深冷）、cyber_lavender（數位薰衣草，深冷）。
- blend_outfit_color：衣服主色很鮮明、適合當背景色塊時為 true。
- A、B 兩套的 pattern 必須不同；palette 也必須不同，而且要拉開明暗（一淺一深）或冷暖。
理由必須跟單品標籤一致：好走分數 1 的鞋不能說「適合久走」，保暖分數 1 的上衣不能說「保暖」。分數只供你挑選參考，理由裡不要寫出「好走三分」這類分數，改用自然的說法。`;

// 把常見的穿著條件轉成明確的挑選規則，避免 AI 只是嘴上說「舒適」
const CONDITION_RULES = [
  [/走|逛|久站|通勤/, '兩套的鞋子都優先選「好走」2 分以上，避免好走 1 分的鞋'],
  [/冷氣|冷|保暖|寒/, '至少一層單品「保暖」2 分以上'],
  [/熱|悶/, '避免保暖 3 分的單品'],
  [/正式|面試|上班/, '優先選「正式」2–3 分的單品'],
  [/雨/, '避免淺色布鞋與容易濕的材質，優先皮革或深色'],
  [/低調/, '以黑、白、灰、米等中性色為主，圖案越少越好'],
];

function itemLine(it) {
  const tags = [it.color, it.pattern, it.fit, it.material, it.season].filter(Boolean).join('、');
  return `- ${it.id}｜${it.name}｜${CAT_LABEL[it.category]}｜${tags}｜好走${it.walk} 保暖${it.warmth} 正式${it.formality}${it.note ? `｜備註：${it.note}` : ''}${it.wishlist ? '｜願望清單（尚未購買）' : ''}`;
}

function generatePrompt(ctx, req, combos) {
  const lines = ctx.slots.map((c) => `【${CAT_LABEL[c]}（category: ${c}）】\n${ctx.candidates[c].map(itemLine).join('\n')}`);
  return [
    `場合：${req.occasion || '日常'}`,
    req.conditions.length ? `穿著條件：${req.conditions.join('、')}` : '穿著條件：無特別要求',
    ...CONDITION_RULES.filter(([re]) => req.conditions.some((c) => re.test(c)) || re.test(req.occasion)).map(([, rule]) => `挑選規則：${rule}`),
    req.weather ? `天氣：${req.weather}` : '',
    ctx.hero ? `主角單品（兩套都必須包含，不可更換）：${ctx.hero.id}｜${ctx.hero.name}` : '沒有指定主角單品。',
    `每套必須「剛好」包含這些類別各一件：${ctx.slots.map((c) => `${CAT_LABEL[c]}(${c})`).join('、')}，不能多也不能少。`,
    combos > 1
      ? '請給兩套風格明顯不同的造型 A 與 B（label 分別為 "A"、"B"），至少一件單品不同；用 difference 一句話說明兩套的差異（顏色、圖案或版型）。limitation 填 null。'
      : '衣櫃目前只能組出一套符合條件的搭配：只給 A 一套，difference 填空字串，limitation 用一句話說明原因。',
    ctx.requireWish ? '試穿模式：使用者想先看看「願望清單（尚未購買）」單品搭起來的效果再決定要不要買。A 與 B 兩套都必須至少包含一件願望清單單品，最好用兩種不同風格搭它。' : '',
    ctx.hero?.wishlist ? '主角是使用者還沒買的願望清單單品，請用衣櫃裡現有的衣服搭它，幫助判斷值不值得買。' : '',
    '如果搭配裡有願望清單單品，purchaseAdvice 用 1–2 句具體評估值不值得買（能和衣櫃裡哪些現有單品搭、補足了什麼、要注意什麼）；沒有用到就填 null。',
    'name 是 3–6 字、自然好懂的造型名稱（例如「俐落看展」「復古賽車」「暖灰通勤」），mood 是 8–16 字的一句風格描述。',
    '',
    '候選清單（格式：ID｜名稱｜類別｜標籤｜1–3 分數）：',
    ...lines,
  ].filter((s) => s !== '').join('\n');
}

function revisePrompt(req, ctx) {
  const show = (o) => `${o.label}「${o.name}」：` + Object.entries(o.items).map(([c, id]) => `${CAT_LABEL[c]}=${id}（${ctx.byId[id]?.name || '?'}）`).join('、');
  const all = Object.values(ctx.byId).map(itemLine).join('\n');
  return [
    `場合：${req.occasion || '日常'}；條件：${req.conditions.join('、') || '無'}`,
    '目前的兩套：',
    ...req.current.map(show),
    ctx.hero ? `主角（不可更換）：${ctx.hero.id}` : '',
    ...LABELS.filter((l) => req.locks[l].length).map((l) => `${l} 被使用者鎖定、不可更換的類別：${req.locks[l].map((c) => CAT_LABEL[c]).join('、')}`),
    '',
    `使用者的修改指令：「${req.command}」`,
    '',
    '規則：只修改指令提到的那一套（target）；只更換指令要求的類別，其餘單品保持原樣；changes 只列出真的要換的單品。',
    '如果指令有「選 A／選 B」，selected 填該套，否則填 null。若指令沒指明哪套，target 選比較合適的一套。',
    'name 是修改後的造型名稱；reasons 給 3 點修改後的搭配理由；reply 用一句話回覆使用者做了什麼。',
    '',
    '整個衣櫃（只能從這裡挑）：',
    all,
  ].filter((s) => s !== '').join('\n');
}

// 從 Groq 的 json_validate_failed 錯誤裡撈出模型實際產生的內容，盡量補成符合格式的物件
export function salvageJson(rawErr, schema) {
  try {
    let gen = JSON.parse(rawErr)?.error?.failed_generation;
    if (typeof gen === 'string') gen = JSON.parse(gen);
    const props = schema.properties || {};
    if (Array.isArray(gen)) {
      const arrKey = (schema.required || []).find((k) => props[k]?.type === 'array');
      if (!arrKey) return null;
      // 有時是 [ {outfits:…} ]，有時是直接的 outfits 陣列
      gen = gen.length === 1 && gen[0] && typeof gen[0] === 'object' && arrKey in gen[0] ? gen[0] : { [arrKey]: gen };
    }
    if (!gen || typeof gen !== 'object') return null;
    for (const k of schema.required || []) {
      if (gen[k] !== undefined) continue;
      const t = props[k]?.type;
      gen[k] = t === 'array' ? [] : t === 'boolean' ? false : t === 'object' ? {} : '';
    }
    return gen;
  } catch { return null; }
}

// ---------- Groq 呼叫 ----------
let lastFallback = null; // 主模型失敗、改用備援模型的原因（除錯用，會放進 meta）
async function callGroq(messages, schemaName, schema) {
  const key = reqCtx.userKey || process.env.GROQ_API_KEY;
  if (!key) throw httpError(503, '後端還沒設定 GROQ_API_KEY。請到 Netlify 的 Keys and secrets 新增後重新部署。');
  let lastErr;
  // 測試開關（只在預覽網址有效）：把主模型換成不存在的名稱，讓 Groq 真的回錯誤，走一次實際的備援流程
  const models = reqCtx.testFallback ? [`${MODELS[0]}-unavailable-test`, ...MODELS.slice(1)] : MODELS;
  for (const model of models) {
    for (const withEffort of [true, false]) {
      const body = {
        model,
        messages,
        temperature: 0.8,
        max_completion_tokens: 2048,
        response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } },
      };
      if (withEffort) body.reasoning_effort = 'low';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), CALL_TIMEOUT_MS);
      try {
        const res = await fetch(GROQ_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (res.ok) {
          const data = await res.json();
          const text = data?.choices?.[0]?.message?.content || '';
          if (model !== models[0]) lastFallback = String(lastErr?.message || '').slice(0, 160);
          return { json: JSON.parse(text), model };
        }
        const rawErr = await res.text();
        const errText = rawErr.slice(0, 300);
        if (res.status === 400 && /json_validate_failed/.test(rawErr)) {
          // 模型偶爾把整包包成陣列、或少一個欄位 → 先救回來，交給後面的檢查／修正流程
          const salvaged = salvageJson(rawErr, schema);
          if (salvaged) {
            if (model !== models[0]) lastFallback = String(lastErr?.message || '').slice(0, 160);
            return { json: salvaged, model };
          }
          lastErr = httpError(502, 'AI 這次回傳的格式不對，請再按一次。');
          if (withEffort) continue; // 同一個模型再試一次
          break;
        }
        lastErr = httpError(res.status, `Groq 回應 ${res.status}：${errText}`);
        if (res.status === 401) throw reqCtx.userKey
          ? Object.assign(httpError(401, '你在「AI 設定」填的 Groq 金鑰無效或已被停用，請重新貼一次，或移除後改用免費試用。'), { code: 'bad_key' })
          : httpError(502, 'GROQ_API_KEY 無效或已被停用，請重新建立金鑰。');
        if (res.status === 400 && withEffort && /reasoning/i.test(errText)) continue; // 這個模型不吃 reasoning_effort
        break; // 換下一個模型（429 額度、404 模型下架、5xx）
      } catch (e) {
        if (e.status === 502 || e.code === 'bad_key') throw e;
        lastErr = e.name === 'AbortError' ? httpError(504, 'AI 回應逾時') : e;
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw lastErr || httpError(502, 'AI 服務暫時無法使用');
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// ---------- 主要流程 ----------
function readRequest(body) {
  const items = sanitizeItems(body.items);
  const fill = (Array.isArray(body.fill) ? body.fill : []).filter((c) => CATEGORIES.includes(c));
  const conditions = (Array.isArray(body.conditions) ? body.conditions : []).map((s) => String(s).slice(0, 40)).slice(0, 10);
  return {
    mode: ['revise', 'trip'].includes(body.mode) ? body.mode : 'generate',
    destination: String(body.destination || '').slice(0, 30),
    days: Math.max(1, Math.min(TRIP_MAX_DAYS, Math.round(Number(body.days) || 3))),
    plans: String(body.plans || '').slice(0, 120),
    daily: (Array.isArray(body.daily) ? body.daily : []).slice(0, TRIP_MAX_DAYS).map((w) => (w && Number.isFinite(+w.tmax) ? { date: String(w.date || '').slice(0, 10), tmax: +w.tmax, tmin: +w.tmin, rain: +w.rain || 0 } : null)),
    items,
    heroId: typeof body.heroId === 'string' ? body.heroId : null,
    fill,
    occasion: String(body.occasion || '').slice(0, 40),
    conditions,
    weather: String(body.weather || '').slice(0, 40),
    allowWishlist: body.allowWishlist === true,
    command: String(body.command || '').slice(0, 200),
    lockedCats: (Array.isArray(body.lockedCats) ? body.lockedCats : []).filter((c) => CATEGORIES.includes(c)),
    locks: Object.fromEntries(LABELS.map((l) => [l, (Array.isArray(body.locks?.[l]) ? body.locks[l] : []).filter((c) => CATEGORIES.includes(c))])),
    current: Array.isArray(body.current)
      ? body.current.slice(0, 2).map((o, i) => ({ label: LABELS[i], name: String(o?.name || '').slice(0, 30), items: typeof o?.items === 'object' && o.items ? o.items : {} }))
      : [],
  };
}

async function generate(req) {
  lastFallback = null;
  const ctx = buildContext(req);
  if (!ctx.slots.length) throw httpError(400, '請選一件主角單品，或至少勾選一個要搭配的類別。');
  const missing = missingSlots(ctx);
  if (missing.length) throw httpError(422, `衣櫃裡還沒有${missing.map((c) => CAT_LABEL[c]).join('、')}，沒辦法搭配。`);
  const combos = countCombos(ctx);

  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: generatePrompt(ctx, req, combos) }];
  let { json, model } = await callGroq(messages, 'outfit_pair', GENERATE_SCHEMA);
  let outfits = normalizeOutfits(json, combos);
  let errors = validatePair(outfits, ctx);
  let retried = false;

  if (errors.length) {
    // 把錯誤回饋給模型重試一次
    retried = true;
    messages.push({ role: 'assistant', content: JSON.stringify(json) });
    messages.push({ role: 'user', content: `這個結果沒通過檢查：${errors.join('；')}。請只用候選清單的 ID 修正後重新輸出。` });
    ({ json, model } = await callGroq(messages, 'outfit_pair', GENERATE_SCHEMA));
    outfits = normalizeOutfits(json, combos);
    errors = validatePair(outfits, ctx);
  }

  let repaired = false;
  if (errors.length) {
    // 仍有錯就用規則修補，保證回傳合法結果
    repaired = true;
    outfits = outfits.map((o, i) => repairOutfit(o, ctx, i === 1 ? outfits[0].items : {}));
    if (outfits.length === 2 && sameOutfit(outfits[0], outfits[1], ctx)) outfits[1] = diversify(outfits[0], outfits[1], ctx);
  }

  outfits = outfits.map((o) => ({ ...o, reasons: checkReasons(o.reasons, o.items, ctx.byId), visual: sanitizeVisual(o.visual, o.name, o.mood, req.occasion, ...req.conditions) }));
  if (outfits.length === 2) outfits[1] = { ...outfits[1], visual: pairVisuals(outfits[0].visual, outfits[1].visual) }; // A/B 不撞紋理、色票拉開對比
  const single = combos <= 1 || outfits.length === 1;
  return {
    outfits: single ? outfits.slice(0, 1) : outfits,
    difference: single ? '' : fixDifference(toTW(json.difference || ''), outfits, ctx.byId),
    limitation: single ? toTW(json.limitation || '衣櫃目前只能組出這一套符合條件的搭配。') : null,
    purchaseAdvice: outfits.some((o) => Object.values(o.items).some((id) => ctx.byId[id]?.wishlist)) ? toTW(json.purchaseAdvice || '').slice(0, 200) || null : null,
    meta: { model, combos, retried, repaired, fallback: lastFallback },
  };
}

// 差異說明若提到兩套都沒穿的單品，就改用兩套實際不同的單品重寫
function fixDifference(text, outfits, byId) {
  try { return fixDifferenceInner(text, outfits, byId); } catch { return text; }
}
function fixDifferenceInner(text, outfits, byId) {
  if (outfits.length < 2) return text;
  const [a, b] = outfits.map((o) => o.items);
  const used = new Set([...Object.values(a), ...Object.values(b)]);
  const bad = Object.values(byId).some((it) => it && !used.has(it.id) && String(it.name).length >= 4 && text.replace(/\s+/g, '').includes(String(it.name).replace(/\s+/g, '').slice(0, 4)));
  if (text && !bad) return text;
  const diff = Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);
  const names = (m) => diff.map((k) => byId[m[k]]?.name).filter(Boolean).join('配');
  return diff.length ? `A 用${names(a)}，B 換成${names(b)}，整體感覺不一樣。` : text;
}

// 檢查理由有沒有跟標籤矛盾（例如「輕薄透氣，冷氣房不會冷」、拿好走 1 分的鞋說適合久走），有就換成依資料寫的句子
const WARM_CLAIM = /保暖|不會冷|不怕冷|禦寒|暖和/;
const LIGHT_WORD = /輕薄|透氣|涼爽|清涼|薄/;
const WALK_CLAIM = /好走|久走|走很久|走一整天|逛一整天|不累腳/;
export function checkReasons(reasons, items, byId) {
  try { return checkReasonsInner(reasons, items, byId); } catch { return reasons || []; } // 檢查出錯時保留原句，不讓整次搭配失敗
}
function checkReasonsInner(reasons, items, byId) {
  const list = Object.values(items || {}).map((id) => byId[id]).filter(Boolean);
  const warmest = list.slice().sort((a, b) => (b.warmth || 0) - (a.warmth || 0))[0];
  const shoe = list.find((it) => it.category === 'shoes');
  const used = new Set();
  const fix = (r) => {
    const warmBad = WARM_CLAIM.test(r) && (LIGHT_WORD.test(r) || !warmest || (warmest.warmth || 0) < 2);
    const walkBad = WALK_CLAIM.test(r) && shoe && (shoe.walk || 0) < 2;
    if (!warmBad && !walkBad) return r;
    if (warmBad && warmest && warmest.warmth >= 2 && !used.has('warm')) { used.add('warm'); return `${warmest.name}負責保暖，待在冷氣房也不怕冷。`; }
    if (walkBad) { used.add('walk'); return `${shoe.name}偏重造型，要走很久的話可以換雙好走的鞋。`; }
    return null;
  };
  // 理由裡不寫分數（例如「保暖3分」「好走 2 分」），只留形容
  const noScore = (r) => r.replace(/(好走|保暖|正式)(程度)?\s*[1-3１-３一二三]\s*分[，,、]?\s*/g, (m, w) => (w === '好走' ? '好走，' : w === '保暖' ? '保暖，' : '正式，')).replace(/，([。！])/g, '$1').replace(/，，/g, '，');
  // 理由提到「這套沒有穿」的衣櫃單品（AI 寫錯或規則修補換過單品）→ 拿掉，改用這套實際的單品補句
  const inIds = new Set(list.map((it) => it.id));
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // 名稱可能有括號等符號
  const pats = (it) => {
    const n = String(it.name || '').replace(/\s+/g, '');
    const out = [n];
    if (n.length >= 4) { out.push(n.slice(0, 4)); out.push(new RegExp(`${esc(n[0])}色?.{0,4}${esc(n.slice(-2))}`)); }
    return out;
  };
  const hits = (r, it) => pats(it).some((p) => (p instanceof RegExp ? p.test(r.replace(/\s+/g, '')) : r.replace(/\s+/g, '').includes(p)));
  const others = Object.values(byId || {}).filter((it) => it && !inIds.has(it.id));
  // 同一段文字也可能其實在講這套裡的單品（例如兩件都叫「黑色…」）→ 只有這套沒有任何單品對得上時才算寫錯
  const wrongItem = (r) => others.some((o) => hits(r, o) && !list.some((it) => hits(r, it) && String(it.name).replace(/\s+/g, '').startsWith(pats(o)[1] || pats(o)[0])));
  let out = (reasons || []).map(noScore).filter((r) => !wrongItem(r)).map(fix).filter(Boolean);
  if (out.length < Math.min(3, (reasons || []).length)) {
    const said = (it) => out.some((r) => hits(r, it));
    const line = (it) => it.category === 'outerwear' ? `${it.name}當主角，撐起整體造型。`
      : it.category === 'top' ? `${it.name}當內搭，跟外套顏色好搭。`
      : it.category === 'bottoms' ? `${it.name}好穿好動，平衡上半身的份量。`
      : it.category === 'shoes' ? ((it.walk || 0) >= 2 ? `${it.name}好走，逛一整天也不累。` : `${it.name}讓整體更有型。`)
      : `${it.name}點綴細節，讓整套更完整。`;
    for (const it of list) { if (out.length >= 3) break; if (!said(it)) out.push(line(it)); }
  }
  return out.length ? out : reasons || [];
}

function normalizeOutfits(json, combos) {
  const raw = Array.isArray(json?.outfits) ? json.outfits : [];
  const want = combos > 1 ? 2 : 1;
  const list = raw.slice(0, want).map((o, i) => ({
    label: LABELS[i],
    name: toTW(o?.name || `方案 ${LABELS[i]}`).slice(0, 20),
    mood: toTW(o?.mood || '').slice(0, 40),
    items: toSlotMap(o?.items),
    reasons: (Array.isArray(o?.reasons) ? o.reasons : []).map((s) => toTW(s).slice(0, 80)).slice(0, 3),
    visual: o?.visual,
  }));
  while (list.length < want) list.push({ label: LABELS[list.length], name: `方案 ${LABELS[list.length]}`, mood: '', items: {}, reasons: [] });
  return list;
}

async function revise(req) {
  if (!req.command) throw httpError(400, '請輸入想怎麼修改。');
  if (req.current.length === 0) throw httpError(400, '請先生成造型，再用一句話修改。');
  const present = [...new Set(req.current.flatMap((o) => Object.keys(o.items)))];
  const ctx = buildContext({ ...req, fill: CATEGORIES });
  ctx.slots = present; // 修改時以現有欄位為準
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: revisePrompt(req, ctx) }];
  const { json, model } = await callGroq(messages, 'outfit_revision', REVISE_SCHEMA);
  const idx = json.target === 'B' && req.current[1] ? 1 : 0;
  const { outfit, applied, rejected } = applyRevision(req.current[idx], json.changes, ctx, [...req.lockedCats, ...req.locks[LABELS[idx]]]);
  const updated = {
    ...outfit,
    label: LABELS[idx],
    name: applied.length ? toTW(json.name || outfit.name).slice(0, 20) : outfit.name,
    reasons: applied.length ? checkReasons((json.reasons || []).map((s) => toTW(s).slice(0, 80)).slice(0, 3), outfit.items, ctx.byId) : undefined,
  };
  return {
    target: LABELS[idx],
    selected: LABELS.includes(json.selected) ? json.selected : null,
    outfit: updated,
    applied,
    rejected,
    reply: applied.length ? toTW(json.reply || '').slice(0, 120) : (rejected[0] || '這次沒有找到可以更換的單品，試著換個說法。'),
    meta: { model },
  };
}

export default async (request) => {
  if (request.method !== 'POST') return json({ error: '只接受 POST' }, 405);
  let body;
  try {
    const text = await request.text();
    if (text.length > 150000) return json({ error: '資料太大' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: '請求格式錯誤' }, 400);
  }
  // 每個請求：使用者自備的 Groq 金鑰（只在這次請求用來轉送，不會儲存），沒有就用網站的試用額度
  const userKey = String(request.headers.get('x-groq-key') || '').trim();
  if (userKey && !/^gsk_[A-Za-z0-9]{20,100}$/.test(userKey)) return json({ error: 'Groq 金鑰格式不對，應該是 gsk_ 開頭的一串英數字。', code: 'bad_key' }, 400);
  const host = new URL(request.url).hostname;
  const testFallback = request.headers.get('x-wos-test-fallback') === '1' && (/^deploy-preview-/.test(host) || host === 'localhost' || host === 'x');
  reqCtx = { userKey: userKey || null, testFallback };
  let quota = null;
  try {
    const req = readRequest(body);
    if (!userKey) quota = await checkTrial(request); // 免費試用：每台裝置、每個網路每天有次數上限
    const result = req.mode === 'revise' ? await revise(req) : req.mode === 'trip' ? await trip(req) : await generate(req);
    if (quota) await quota.consume();
    result.meta = { ...(result.meta || {}), quota: userKey ? { own: true } : quota ? quota.info(1) : null };
    return json(result, 200);
  } catch (e) {
    return json({ error: e.message || 'AI 服務暫時無法使用', ...(e.code ? { code: e.code } : {}), ...(e.quota ? { quota: e.quota } : {}) }, e.status || 500);
  } finally {
    reqCtx = {};
  }
};

// ---------- 免費試用次數 ----------
let reqCtx = {};
const TRIAL_PER_DEVICE = Number(process.env.TRIAL_DAILY_LIMIT) || 10; // 每台裝置每天
const TRIAL_PER_NETWORK = TRIAL_PER_DEVICE * 4;                      // 同一個網路每天（防止清掉瀏覽器資料一直重來）
let quotaStore = null;
export function setQuotaStore(store) { quotaStore = store; } // 測試用
function getQuotaStore() {
  if (quotaStore) return quotaStore;
  try { return (quotaStore = getStore({ name: 'wardrobe-quota', consistency: 'strong' })); } catch { return null; }
}
const taipeiDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function checkTrial(request) {
  const store = getQuotaStore();
  if (!store) return null; // 計數服務出問題時不擋人，網站照常能用
  const day = taipeiDay();
  const device = String(request.headers.get('x-wos-device') || '').replace(/[^a-z0-9-]/gi, '').slice(0, 64) || 'none';
  const ip = request.headers.get('x-nf-client-connection-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || 'none';
  const keys = [[`${day}/d/${device}`, TRIAL_PER_DEVICE], [`${day}/n/${await sha(ip)}`, TRIAL_PER_NETWORK]];
  let counts;
  try { counts = await Promise.all(keys.map(async ([k]) => Number(await store.get(k)) || 0)); } catch { return null; }
  const used = counts[0];
  const info = (extra = 0) => ({ own: false, used: Math.min(used + extra, TRIAL_PER_DEVICE), limit: TRIAL_PER_DEVICE });
  if (counts.some((c, i) => c >= keys[i][1])) {
    throw Object.assign(httpError(429, `今天的免費試用次數（${TRIAL_PER_DEVICE} 次）用完了。到右上角「AI 設定」貼上自己的免費 Groq 金鑰，就能繼續使用；或明天再來。`), { code: 'trial_used_up', quota: { own: false, used: TRIAL_PER_DEVICE, limit: TRIAL_PER_DEVICE } });
  }
  return {
    info,
    consume: async () => { try { await Promise.all(keys.map(([k], i) => store.set(k, String(counts[i] + 1)))); } catch {} },
  };
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// ---------- 旅行打包 ----------
const TRIP_SCHEMA = {
  type: 'object',
  properties: {
    days: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, items: { type: 'array', items: ITEM_REF }, note: { type: 'string' } }, required: ['title', 'items', 'note'], additionalProperties: false } },
    packingTip: { type: 'string' },
    extras: { type: 'array', items: { type: 'string' } },
  },
  required: ['days', 'packingTip', 'extras'],
  additionalProperties: false,
};

function tripPrompt(req, owned) {
  const weatherLines = req.daily.map((w, i) => (w ? `第 ${i + 1} 天（${w.date}）：${w.tmin}～${w.tmax}°C，降雨機率 ${w.rain}%${needsOuter(w) ? '，需要外套' : ''}` : `第 ${i + 1} 天：天氣未知`)).join('\n');
  return `目的地：${req.destination || '未指定'}，共 ${req.days} 天。
行程：${req.plans || '一般觀光、散步'}
每日天氣：
${weatherLines || '天氣未知'}

衣櫃（只能用這些，都是已經擁有的）：
${owned.map(itemLine).join('\n')}

請排出每一天的穿搭，規則：
1. 每天都要有上衣、下身、鞋子；需要外套的日子要加外套；配件可有可無。
2. 目標是「帶最少件數的衣服」：下身與鞋子盡量重複使用，總件數最好不超過 ${req.days + 3} 件。
3. 每天的組合要有變化，不要兩天完全一樣（天數大於可用組合時例外）。
4. 依天氣與行程挑選：會下雨避開淺色布鞋，要走很多路優先好走的鞋，熱的日子避開保暖 3 分。
5. title 是這天的小標題（10 字內，例如「老街散步日」），note 是一句穿搭提醒（30 字內）。
6. packingTip 是一句打包建議（40 字內）；extras 是 2～5 個衣服以外要記得帶的東西（例如雨傘、防曬乳），每個 8 字內。`;
}

async function trip(req) {
  const owned = req.items.filter((it) => !it.wishlist);
  const byId = Object.fromEntries(owned.map((it) => [it.id, it]));
  for (const c of ['top', 'bottoms', 'shoes']) if (!owned.some((it) => it.category === c)) throw httpError(422, `衣櫃裡還沒有${CAT_LABEL[c]}，沒辦法排旅行穿搭。`);
  const hasOuter = owned.some((it) => it.category === 'outerwear');
  const toDays = (json) => (json?.days || []).map((d) => ({ title: toTW(String(d.title || '').slice(0, 20)), note: toTW(String(d.note || '').slice(0, 60)), items: Object.fromEntries((d.items || []).map((x) => [x.category, x.id])) }));
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: tripPrompt(req, owned) }];
  let days, json, model = null, source = 'ai';
  try {
    ({ json, model } = await callGroq(messages, 'trip_plan', TRIP_SCHEMA));
    days = toDays(json);
    let errors = validateTrip(days, { byId, count: req.days, daily: req.daily, hasOuter });
    if (errors.length) {
      messages.push({ role: 'assistant', content: JSON.stringify(json) }, { role: 'user', content: `有這些問題，請修正後重新輸出完整 JSON：\n${errors.join('\n')}` });
      ({ json, model } = await callGroq(messages, 'trip_plan', TRIP_SCHEMA));
      days = toDays(json);
      errors = validateTrip(days, { byId, count: req.days, daily: req.daily, hasOuter });
      if (errors.length) throw httpError(422, errors.join('；'));
    }
  } catch (e) {
    if (e.status === 503 || e.code === 'bad_key' || e.status === 502 && /金鑰|KEY/.test(e.message)) throw e;
    days = planTrip(owned, req.days, req.daily); json = null; source = 'rules'; // AI 失敗就用規則排
  }
  const list = packingList(days, byId);
  const rainy = req.daily.some(isRainy);
  const extras = (json?.extras || []).map((x) => toTW(String(x).slice(0, 12))).filter(Boolean).slice(0, 5);
  return {
    days,
    packing: list.map((it) => it.id),
    packingTip: json?.packingTip ? toTW(String(json.packingTip).slice(0, 80)) : `${list.length} 件衣服就能搭出 ${req.days} 天，下身和鞋子重複穿最省空間。`,
    extras: extras.length ? extras : [rainy ? '折疊傘' : '防曬乳', '充電器', '換洗內衣'],
    model, source,
  };
}

// 測試用
export const _internal = { readRequest, generate, revise, trip, GENERATE_SCHEMA, REVISE_SCHEMA, TRIP_SCHEMA };
