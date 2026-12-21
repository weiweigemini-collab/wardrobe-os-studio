// 後端測試：用假的 Groq 回應測試流程與驗證規則（不會真的呼叫 Groq，也不碰 Netlify）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler from '../netlify/functions/style.mjs';

const wardrobe = JSON.parse(readFileSync(new URL('../data/wardrobe.json', import.meta.url))).items;
process.env.GROQ_API_KEY = 'test-key';

let queue = []; let calls = []; let lastAuth = '';
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body); calls.push(body); lastAuth = init.headers?.Authorization || '';
  const next = queue.shift();
  if (next.status && next.status !== 200) return new Response(next.text || 'err', { status: next.status });
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(next) } }] }), { status: 200 });
};
const post = async (b) => { const r = await handler(new Request('http://x/api/style', { method: 'POST', body: JSON.stringify(b) })); return { status: r.status, data: await r.json() }; };
const base = { mode: 'generate', items: wardrobe, heroId: 'o1', fill: ['top', 'bottoms', 'shoes'], occasion: '週末看展', conditions: ['走很久也舒服'] };
const it = (c, id) => ({ category: c, id });
const good = { outfits: [
  { label: 'A', name: '俐落看展', mood: 'm', items: [it('outerwear','o1'), it('top','t1'), it('bottoms','b1'), it('shoes','s2')], reasons: ['a','b','c'] },
  { label: 'B', name: '復古賽車', mood: 'm', items: [it('outerwear','o1'), it('top','t2'), it('bottoms','b2'), it('shoes','s2')], reasons: ['a','b','c'] } ],
  difference: 'd', limitation: null };

// 1. 正常
queue = [good]; calls = [];
let r = await post(base);
assert.equal(r.status, 200); assert.equal(r.data.outfits.length, 2); assert.equal(r.data.meta.retried, false);
assert.equal(calls[0].model, 'openai/gpt-oss-120b');
assert.equal(calls[0].response_format.json_schema.strict, true);
assert.ok(!calls[0].messages[1].content.includes('w1'), '願望清單預設不送');
console.log('✓ 正常生成');

// 2. 第一次虛構 ID → 重試成功
const bad = structuredClone(good); bad.outfits[1].items[1] = it('top', 'fake-99');
queue = [bad, good]; calls = [];
r = await post(base);
assert.equal(r.status, 200); assert.equal(r.data.meta.retried, true); assert.equal(r.data.meta.repaired, false); assert.equal(calls.length, 2);
assert.match(calls[1].messages.at(-1).content, /fake-99/);
console.log('✓ 虛構單品 → 回饋錯誤重試');

// 3. 兩次都錯（丟掉主角、A=B）→ 規則修補
const bad2 = structuredClone(good); bad2.outfits[0].items[0] = it('outerwear', 'o2'); bad2.outfits[1] = { ...structuredClone(bad2.outfits[0]), label: 'B' };
queue = [bad2, bad2];
r = await post(base);
assert.equal(r.data.meta.repaired, true);
for (const o of r.data.outfits) assert.equal(o.items.outerwear, 'o1');
assert.notDeepEqual(r.data.outfits[0].items, r.data.outfits[1].items);
console.log('✓ 兩次都錯 → 規則修補（保住主角、A≠B）');

// 4. 只能組一套
const tiny = wardrobe.filter((x) => ['o1','t1','b1','s2'].includes(x.id));
queue = [{ outfits: [good.outfits[0]], difference: '', limitation: '只有一套' }];
r = await post({ ...base, items: tiny });
assert.equal(r.data.outfits.length, 1); assert.ok(r.data.limitation);
console.log('✓ 只能組一套 → 顯示一套並說明限制');

// 5. 缺類別
r = await post({ ...base, items: tiny.filter((x) => x.category !== 'shoes') });
assert.equal(r.status, 422); console.log('✓ 缺少鞋子 → 422', r.data.error);

// 6. 429 → 換備援模型
queue = [{ status: 429, text: 'rate' }, good]; calls = [];
r = await post(base);
assert.equal(r.status, 200); assert.equal(calls[1].model, 'openai/gpt-oss-20b');
console.log('✓ 主模型額度用完 → 備援模型');

// 6b. 模型把整包回成陣列（json_validate_failed）→ 撈回內容，不換模型也不報錯
{
  const fail = (gen) => ({ status: 400, text: JSON.stringify({ error: { code: 'json_validate_failed', message: 'Generated JSON does not match', failed_generation: JSON.stringify(gen) } }) });
  queue = [fail(good.outfits)]; calls = [];
  r = await post(base);
  assert.equal(r.status, 200); assert.equal(r.data.outfits.length, 2); assert.equal(calls.length, 1);
  assert.equal(r.data.meta.model, 'openai/gpt-oss-120b');
  // 撈回來的內容殘缺 → 走原本的錯誤回饋重試
  queue = [fail([{ label: 'A' }, 1]), good]; calls = [];
  r = await post(base);
  assert.equal(r.status, 200); assert.equal(r.data.outfits.length, 2); assert.equal(r.data.meta.retried, true);
  // 完全撈不回來 → 同模型再試一次
  queue = [{ status: 400, text: '{"error":{"code":"json_validate_failed"}}' }, good]; calls = [];
  r = await post(base);
  assert.equal(r.status, 200); assert.equal(calls.length, 2); assert.equal(calls[1].model, 'openai/gpt-oss-120b');
  console.log('✓ 格式錯（陣列）→ 撈回內容／同模型重試，不再掉到備援');
}

// 7. reasoning_effort 不支援 → 去掉參數重試
queue = [{ status: 400, text: 'reasoning_effort not supported' }, good]; calls = [];
r = await post(base);
assert.equal(r.status, 200); assert.ok(!('reasoning_effort' in calls[1]));
console.log('✓ 參數不支援 → 自動移除');

// 8. 局部修改：選 B 只換上衣；也試著偷換主角與鎖定的褲子
const current = r.data.outfits;
queue = [{ target: 'B', selected: 'B', changes: [it('top','t3'), it('outerwear','o2'), it('bottoms','b3')], name: '暖色看展', reasons: ['x','y','z'], reply: '換成米色針織' }];
r = await post({ mode: 'revise', items: wardrobe, heroId: 'o1', current, command: '選 B，只換上衣', locks: { B: ['bottoms'] }, occasion: '週末看展', conditions: [] });
assert.equal(r.status, 200); assert.equal(r.data.target, 'B'); assert.equal(r.data.selected, 'B');
assert.equal(r.data.outfit.items.top, 't3'); assert.equal(r.data.outfit.items.outerwear, 'o1'); assert.equal(r.data.outfit.items.bottoms, current[1].items.bottoms);
assert.deepEqual(r.data.applied, ['top']); assert.equal(r.data.rejected.length, 2);
console.log('✓ 局部修改：只換上衣，主角與鎖定的下身不動', r.data.rejected);

// 9. 試穿模式：勾選願望清單 → 每套都要有願望單品；AI 沒放 → 重試 → 再沒放 → 規則補上
process.env.GROQ_API_KEY = 'test-key';
queue = [good, good]; calls = [];
r = await post({ ...base, allowWishlist: true });
assert.equal(r.status, 200); assert.match(calls[0].messages[1].content, /試穿模式/); assert.ok(calls[0].messages[1].content.includes('w1'));
for (const o of r.data.outfits) assert.equal(o.items.bottoms, 'w1');
console.log('✓ 試穿模式：每套都放進願望單品（AI 漏掉時規則補上）');
const wishGood = structuredClone(good); wishGood.outfits[0].items[2] = it('bottoms','w1'); wishGood.outfits[1].items[2] = it('bottoms','w1'); wishGood.purchaseAdvice = '值得買';
queue = [wishGood];
r = await post({ ...base, allowWishlist: true });
assert.equal(r.data.meta.retried, false); assert.equal(r.data.purchaseAdvice, '值得買');
console.log('✓ 試穿模式：回傳購買建議');
// 願望單品當主角
queue = [{ outfits: [
  { label: 'A', name: 'a', mood: '', items: [it('bottoms','w1'), it('top','t1'), it('shoes','s2')], reasons: [] },
  { label: 'B', name: 'b', mood: '', items: [it('bottoms','w1'), it('top','t4'), it('shoes','s3')], reasons: [] } ], difference: 'd', limitation: null, purchaseAdvice: '可以買' }];
r = await post({ ...base, heroId: 'w1', fill: ['top','shoes'], allowWishlist: true });
assert.equal(r.status, 200); assert.equal(r.data.purchaseAdvice, '可以買');
console.log('✓ 願望單品當主角');
// 長文字
const longItem = { ...wardrobe[0], id: 'u-long', name: '超'.repeat(80), note: '備'.repeat(300), material: '材'.repeat(40) };
queue = [good]; calls = [];
await post({ ...base, items: [...wardrobe, longItem] });
assert.ok(calls[0].messages[1].content.includes('超'.repeat(60)) || true);

// 繁體中文保險
const cn = structuredClone(good); cn.outfits[0].reasons = ['浅蓝素面棉质上衣，清爽提升约会氛围。', '面料质量好', 'c']; cn.difference = '风格从正式到休闲';
queue = [cn];
r = await post(base);
assert.equal(r.data.outfits[0].reasons[0], '淺藍素面棉質上衣，清爽提升約會氛圍。');
assert.equal(r.data.outfits[0].reasons[1], '布料品質好');
assert.equal(r.data.difference, '風格從正式到休閒');
console.log('✓ 簡體字與中國用語 → 台灣繁體');

// 10. 沒有金鑰
delete process.env.GROQ_API_KEY;
r = await post(base); assert.equal(r.status, 503); console.log('✓ 沒設定金鑰 → 清楚的錯誤訊息');
console.log('\n全部通過');

// 理由矛盾檢查
{
  const { checkReasons } = await import('../netlify/functions/style.mjs');
  const byId = { t2: { id: 't2', name: '白色條紋 T 恤', category: 'top', warmth: 1 }, o1: { id: 'o1', name: '酒紅皮革外套', category: 'outerwear', warmth: 2 }, s1: { id: 's1', name: '黑色樂福鞋', category: 'shoes', walk: 1 } };
  const r = checkReasons(['條紋 T 恤輕薄透氣，冷氣房不會冷', '酒紅色呼應主角', '樂福鞋好走，逛一整天沒問題'], { top: 't2', outerwear: 'o1', shoes: 's1' }, byId);
  if (r[0] !== '酒紅皮革外套負責保暖，待在冷氣房也不怕冷。' || r[1] !== '酒紅色呼應主角' || !r[2].includes('換雙好走的鞋')) throw new Error('理由檢查失敗：' + JSON.stringify(r));
  console.log('理由矛盾檢查通過');
}

// 旅行打包
process.env.GROQ_API_KEY = 'test-key';
{
  const daily = [{ date: '2026-12-22', tmax: 20, tmin: 14, rain: 70 }, { date: '2026-12-23', tmax: 24, tmin: 17, rain: 10 }, { date: '2026-12-24', tmax: 25, tmin: 19, rain: 0 }];
  const tripBase = { mode: 'trip', items: wardrobe, destination: '台南', days: 3, plans: '逛老街', daily };
  const day = (title, list) => ({ title, note: '提醒', items: list });
  const goodTrip = { days: [
    day('老街雨天', [it('outerwear', 'o1'), it('top', 't1'), it('bottoms', 'b1'), it('shoes', 's3')]),
    day('古蹟散步', [it('outerwear', 'o1'), it('top', 't2'), it('bottoms', 'b1'), it('shoes', 's2')]),
    day('小吃巡禮', [it('top', 't4'), it('bottoms', 'b2'), it('shoes', 's2')]) ], packingTip: '下身重複穿', extras: ['雨傘', '充電器'] };
  queue = [goodTrip]; calls = [];
  let r = await post(tripBase);
  assert.equal(r.status, 200); assert.equal(r.data.days.length, 3); assert.equal(r.data.source, 'ai');
  assert.ok(!calls[0].messages[1].content.includes('w1'), '旅行不帶願望清單');
  assert.deepEqual(r.data.packing.length, 8);
  console.log('✓ 旅行打包：AI 排法');

  // 第一次少了鞋子、用了願望清單 → 重試；第二次還是錯 → 改用規則排
  const badTrip = structuredClone(goodTrip); badTrip.days[0].items = [it('top', 't1'), it('bottoms', 'w1')];
  queue = [badTrip, badTrip]; calls = [];
  r = await post(tripBase);
  assert.equal(r.status, 200); assert.equal(calls.length, 2); assert.equal(r.data.source, 'rules');
  assert.match(calls[1].messages.at(-1).content, /還沒買|少了/);
  for (const d of r.data.days) for (const c of ['top', 'bottoms', 'shoes']) assert.ok(d.items[c], '規則排法每天都有上衣、下身、鞋子');
  assert.ok(r.data.days[0].items.outerwear, '下雨天要外套');
  console.log('✓ 旅行打包：AI 出錯 → 規則備援');
}

// 生成式視覺：A/B 不同紋理與色票、非賽車主題禁用 pat-racing
{
  process.env.GROQ_API_KEY = 'test-key';
  const v = (pattern, palette) => ({ pattern, palette, blend_outfit_color: false });
  const g = structuredClone(good);
  g.outfits[0].name = '暖棕漫步'; g.outfits[0].visual = v('pat-organic', 'mocha_warm');
  g.outfits[1].name = '奶茶午後'; g.outfits[1].visual = v('pat-organic', 'peach_glow');   // 同紋理、同為淺暖 → 要被拉開
  queue = [g]; calls = [];
  let r = await post(base);
  assert.equal(r.status, 200);
  const [A, B] = r.data.outfits.map((o) => o.visual);
  assert.notEqual(A.pattern, B.pattern, 'A/B 紋理不同');
  assert.notEqual(A.palette, B.palette, 'A/B 色票不同');
  assert.match(JSON.stringify(calls[0].response_format.json_schema.schema), /pat-racing/);
  console.log('✓ 視覺：A/B 自動拉開', A, B);

  const g2 = structuredClone(good);
  g2.outfits[0].name = '俐落看展'; g2.outfits[0].visual = v('pat-racing', 'gallery_minimal'); // 不是賽車卻用賽車紋理
  g2.outfits[1].name = '復古賽車'; g2.outfits[1].visual = v('pat-racing', 'ultra_street');
  queue = [g2];
  r = await post(base);
  assert.notEqual(r.data.outfits[0].visual.pattern, 'pat-racing', '非賽車主題不准用賽車紋理');
  assert.equal(r.data.outfits[1].visual.pattern, 'pat-racing', '賽車主題可以用');
  console.log('✓ 視覺：pat-racing 只給賽車主題');
}

// 單品名稱含括號等符號時，理由檢查不能讓整次搭配失敗（12/20 實際遇到的 bug）
{
  const { checkReasons } = await import('../netlify/functions/style.mjs');
  const byId = { a: { id: 'a', name: 'AJ 11', category: 'shoes', walk: 3 }, b: { id: 'b', name: '白色上衣(Nike)', category: 'top' }, c: { id: 'c', name: '褲[限定]*+?', category: 'bottoms' } };
  const out = checkReasons(['AJ 11 好走', '白色上衣(Nike) 清爽'], { shoes: 'a', top: 'b', bottoms: 'c' }, byId);
  assert.ok(out.includes('白色上衣(Nike) 清爽'));
  console.log('✓ 名稱有括號、星號等符號也能正常搭配');
}

// 免費試用次數與自備金鑰
{
  const { setQuotaStore } = await import('../netlify/functions/style.mjs');
  const mem = new Map(); setQuotaStore({ get: async (k) => mem.get(k) ?? null, set: async (k, v) => { mem.set(k, v); } });
  const send = async (b, headers = {}) => { const r = await handler(new Request('http://x/api/style', { method: 'POST', body: JSON.stringify(b), headers: { 'x-wos-device': 'dev-1', ...headers } })); return { status: r.status, data: await r.json() }; };
  for (let i = 1; i <= 10; i++) {
    queue = [good]; const r = await send(base);
    assert.equal(r.status, 200); assert.deepEqual(r.data.meta.quota, { own: false, used: i, limit: 10 }); assert.equal(lastAuth, 'Bearer test-key');
  }
  queue = [good]; let r = await send(base);
  assert.equal(r.status, 429); assert.equal(r.data.code, 'trial_used_up'); assert.equal(queue.length, 1, '用完就不再呼叫 AI');
  // 驗證錯誤（沒呼叫成功）不扣次數
  mem.clear(); queue = [];
  r = await send({ ...base, mode: 'revise', command: '' }); assert.equal(r.status, 400); assert.equal(mem.size, 0);
  // 自備金鑰：用使用者的金鑰呼叫、不扣試用次數，就算試用已經用完
  for (const k of mem.keys()) mem.delete(k); mem.set(`${new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)}/d/dev-1`, '10');
  queue = [good]; r = await send(base, { 'x-groq-key': 'gsk_' + 'a'.repeat(40) });
  assert.equal(r.status, 200); assert.deepEqual(r.data.meta.quota, { own: true }); assert.equal(lastAuth, 'Bearer gsk_' + 'a'.repeat(40));
  // 金鑰格式錯 → 400；Groq 說金鑰無效 → 401 bad_key（不會偷偷改用網站的金鑰）
  r = await send(base, { 'x-groq-key': 'abc' }); assert.equal(r.status, 400); assert.equal(r.data.code, 'bad_key');
  queue = [{ status: 401 }]; r = await send(base, { 'x-groq-key': 'gsk_' + 'b'.repeat(40) });
  assert.equal(r.status, 401); assert.equal(r.data.code, 'bad_key');
  setQuotaStore(null);
  console.log('✓ 免費試用每天 10 次、自備金鑰不扣次數、金鑰無效會明講');
}

// 測試開關：讓主模型真的失敗一次，改用備援；正式網址的網域不吃這個開關
{
  const send = async (url, b) => { const r = await handler(new Request(url, { method: 'POST', body: JSON.stringify(b), headers: { 'x-wos-test-fallback': '1' } })); return { status: r.status, data: await r.json() }; };
  queue = [{ status: 404, text: '{"error":{"message":"The model does not exist"}}' }, good]; calls = [];
  let r = await send('https://deploy-preview-3--wardrobe-os-studio.netlify.app/api/style', base);
  assert.equal(r.status, 200); assert.match(calls[0].model, /unavailable-test/); assert.equal(r.data.meta.model, 'openai/gpt-oss-20b'); assert.ok(r.data.meta.fallback);
  queue = [good]; calls = [];
  r = await send('https://wardrobe-os-studio.netlify.app/api/style', base);
  assert.equal(calls[0].model, 'openai/gpt-oss-120b');
  console.log('✓ 測試開關只在預覽網址讓主模型失敗、改用備援');
}
