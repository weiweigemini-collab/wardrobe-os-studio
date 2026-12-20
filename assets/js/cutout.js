// Wardrobe OS — 衣物照片去背
// 1) 快速去背：從照片邊緣找出背景色並往內填滿移除（瞬間完成，適合素色背景）
// 2) AI 精準去背：在瀏覽器裡跑 @imgly/background-removal（第一次需下載模型，約數十 MB；照片不會上傳）

const MAX = 480;

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('讀不到這張照片'));
    img.src = src;
  });
}

export function toCanvas(img, max = MAX) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

const dist = (r1, g1, b1, r2, g2, b2) => Math.sqrt(2 * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + 3 * (b1 - b2) ** 2) / 3;

/** 快速去背。回傳 { canvas, ok, reason }；背景太複雜時 ok=false。 */
export function quickCutout(src) {
  const w = src.width, h = src.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const im = g.getImageData(0, 0, w, h), d = im.data;
  // 1. 邊緣像素的中位數 = 背景色
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const ch = [0, 1, 2].map((k) => border.map((p) => d[p * 4 + k]).sort((a, b) => a - b)[border.length >> 1]);
  const T = 34;
  const near = border.filter((p) => dist(d[p * 4], d[p * 4 + 1], d[p * 4 + 2], ...ch) < T * 1.6).length / border.length;
  if (near < 0.55) return { canvas: c, ok: false, reason: '背景顏色太多變，快速去背沒辦法處理，請按「AI 去背」。' };
  // 2. 從邊緣往內填滿，跟背景色接近的就移除（容許背景有一點漸層）
  const seen = new Uint8Array(w * h), queue = new Int32Array(w * h); let qh = 0, qt = 0;
  for (const p of border) if (!seen[p] && dist(d[p * 4], d[p * 4 + 1], d[p * 4 + 2], ...ch) < T * 1.6) { seen[p] = 1; queue[qt++] = p; }
  while (qh < qt) {
    const p = queue[qh++], x = p % w, y = (p / w) | 0;
    const pr = d[p * 4], pg = d[p * 4 + 1], pb = d[p * 4 + 2];
    d[p * 4 + 3] = 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx; if (seen[q]) continue;
      const qr = d[q * 4], qg = d[q * 4 + 1], qb = d[q * 4 + 2];
      if (dist(qr, qg, qb, pr, pg, pb) < T * 0.55 && dist(qr, qg, qb, ...ch) < T * 2.2) { seen[q] = 1; queue[qt++] = q; }
    }
  }
  const removed = qt / (w * h);
  if (removed < 0.08 || removed > 0.95) return { canvas: c, ok: false, reason: '找不到明顯的背景，請按「AI 去背」。' };
  // 3. 邊緣柔化：緊鄰背景的像素半透明
  const a = new Uint8ClampedArray(w * h); for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!a[i]) continue;
    const n = (a[i - 1] === 0) + (a[i + 1] === 0) + (a[i - w] === 0) + (a[i + w] === 0);
    if (n) d[i * 4 + 3] = n >= 2 ? 120 : 190;
  }
  g.putImageData(im, 0, 0);
  return { canvas: trim(c), full: c, ok: true };
}

/** 裁掉四周透明的部分，讓衣服填滿貼紙。 */
/**
 * 清掉去背殘留的雜訊（直接改傳入的畫布）：
 * 1. 幾乎透明的像素（alpha < 48）→ 完全透明
 * 2. 半透明又偏白、偏灰的「霧」（常見於白底照片的殘影）→ 完全透明
 * 3. 和主體沒連在一起的小碎點（小於最大塊的 2%）→ 刪除
 * 回傳被清掉的像素數。
 */
export function cleanAlpha(c) {
  const g = c.getContext('2d'), { width: w, height: h } = c;
  const img = g.getImageData(0, 0, w, h), d = img.data, n = w * h;
  let removed = 0;
  for (let i = 0; i < n; i++) {
    const a = d[i * 4 + 3]; if (!a) continue;
    const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    if (a < 48 || (a < 170 && mn > 175 && mx - mn < 40)) { d[i * 4 + 3] = 0; removed++; }
  }
  // 找出連在一起的區塊（alpha > 0，八方向）
  const lab = new Int32Array(n), sizes = [0], stack = new Int32Array(n);
  let cur = 0;
  for (let i = 0; i < n; i++) {
    if (!d[i * 4 + 3] || lab[i]) continue;
    cur++; let sp = 0, size = 0; stack[sp++] = i; lab[i] = cur;
    while (sp) {
      const p = stack[--sp]; size++;
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx; if (!lab[q] && d[q * 4 + 3]) { lab[q] = cur; stack[sp++] = q; }
      }
    }
    sizes.push(size);
  }
  const biggest = Math.max(0, ...sizes);
  if (biggest) for (let i = 0; i < n; i++) if (lab[i] && sizes[lab[i]] < biggest * 0.02) { d[i * 4 + 3] = 0; removed++; }
  if (removed) g.putImageData(img, 0, 0);
  return removed;
}

export function trim(c, pad = 8) {
  const g = c.getContext('2d'), { width: w, height: h } = c, d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  cleanAlpha(out);
  return out;
}

/** 取主色：只看不透明的像素。 */
export function dominantColor(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const buckets = new Map();
  for (let i = 0; i < d.length; i += 16) {
    if (d[i + 3] < 200) continue;
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    const b = buckets.get(k) || [0, 0, 0, 0]; b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; buckets.set(k, b);
  }
  const best = [...buckets.values()].sort((a, b) => b[3] - a[3])[0] || [128, 128, 128, 1];
  return '#' + best.slice(0, 3).map((v) => Math.round(v / best[3]).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function toDataUrl(c, transparent = true) {
  let url = c.toDataURL('image/webp', 0.82);
  if (!url.startsWith('data:image/webp')) url = c.toDataURL(transparent ? 'image/png' : 'image/jpeg', 0.85);
  return url;
}

/** AI 精準去背（瀏覽器內執行；第一次會從 CDN 下載程式與模型）。 */
let imglyPromise;
export async function aiCutout(srcCanvas, onProgress) {
  imglyPromise ||= import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
  const { removeBackground } = await imglyPromise;
  const blob = await new Promise((r) => srcCanvas.toBlob(r, 'image/png'));
  const out = await removeBackground(blob, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (key, current, total) => { if (total) onProgress?.(Math.round((current / total) * 100), key); },
  });
  const img = await loadImage(URL.createObjectURL(out));
  const full = document.createElement('canvas'); full.width = srcCanvas.width; full.height = srcCanvas.height;
  full.getContext('2d').drawImage(img, 0, 0, full.width, full.height);
  return { canvas: trim(full), full };
}

/* ---------- 衣物辨識去背：去掉模特兒（臉、頭髮、手臂、腿），只留下指定類別的衣物 ----------
 * 模型：Xenova/segformer_b2_clothes（SegFormer B2，以人像服裝資料集 ATR 訓練，MIT 授權）
 * 在瀏覽器內用 Transformers.js 執行，照片不會上傳。
 */
const SEG_LABELS = {
  outerwear: ['Upper-clothes', 'Dress'],
  top: ['Upper-clothes', 'Dress'],
  bottoms: ['Pants', 'Skirt'],
  shoes: ['Left-shoe', 'Right-shoe'],
  accessories: ['Hat', 'Bag', 'Belt', 'Scarf', 'Sunglasses'],
};
const PERSON = ['Hair', 'Face', 'Left-arm', 'Right-arm', 'Left-leg', 'Right-leg'];
let segPromise, segProgress = null;
function getSegmenter() {
  segPromise ||= (async () => {
    const T = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
    T.env.allowLocalModels = false;
    return T.pipeline('image-segmentation', 'Xenova/segformer_b2_clothes', {
      dtype: 'q8',
      progress_callback: (p) => { if (p.status === 'progress' && p.total) segProgress?.(Math.round((p.loaded / p.total) * 100)); },
    });
  })();
  segPromise.catch(() => { segPromise = null; });
  return segPromise;
}

/* ---------- 遮罩修整（純函式，可單獨測試） ---------- */
function morph(src, w, h, r, takeMax) {
  // 方形核的膨脹（max）或侵蝕（min），水平、垂直各掃一次
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = takeMax ? 0 : 1;
    for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) { const s = src[y * w + k]; if (takeMax ? s : !s) { v = takeMax ? 1 : 0; break; } }
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = takeMax ? 0 : 1;
    for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) { const s = tmp[k * w + x]; if (takeMax ? s : !s) { v = takeMax ? 1 : 0; break; } }
    out[y * w + x] = v;
  }
  return out;
}
/** 修整衣物遮罩：閉運算補齊鋸齒與條紋缺口 → 填滿內部破洞 → 去掉零碎小塊。 */
export function refineMask(mask, w, h, personMask) {
  const r = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  let m = morph(morph(mask, w, h, r, true), w, h, r, false);
  // 填洞：從邊緣出發走得到的空白才是真正的背景
  const outside = new Uint8Array(w * h), q = new Int32Array(w * h); let qh = 0, qt = 0;
  const push = (i) => { if (!m[i] && !outside[i]) { outside[i] = 1; q[qt++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (qh < qt) { const i = q[qh++], x = i % w, y = (i / w) | 0; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); }
  // 只填「小」破洞，而且不填被辨識成身體（手、臉）的像素：交叉在衣服前的手不會被補回來
  const area = m.reduce((a, v) => a + v, 0), seenH = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (m[i] || outside[i] || seenH[i]) continue;
    const comp = []; qh = qt = 0; q[qt++] = i; seenH[i] = 1;
    while (qh < qt) { const j = q[qh++]; comp.push(j); const x = j % w, y = (j / w) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) if (k >= 0 && !m[k] && !outside[k] && !seenH[k]) { seenH[k] = 1; q[qt++] = k; } }
    if (comp.length < area * 0.004) for (const j of comp) if (!personMask?.[j]) m[j] = 1;
  }
  // 去掉小塊：只保留面積 ≥ 最大塊 8% 的區塊
  const label = new Int32Array(w * h), sizes = [0];
  for (let i = 0; i < w * h; i++) {
    if (!m[i] || label[i]) continue;
    const id = sizes.length; let n = 0; qh = qt = 0; q[qt++] = i; label[i] = id;
    while (qh < qt) { const j = q[qh++]; n++; const x = j % w, y = (j / w) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) if (k >= 0 && m[k] && !label[k]) { label[k] = id; q[qt++] = k; } }
    sizes.push(n);
  }
  const big = Math.max(...sizes);
  for (let i = 0; i < w * h; i++) if (m[i] && sizes[label[i]] < big * 0.08) m[i] = 0;
  return m;
}

/** 回傳 { ok, canvas, full, person, reason }。person=true 代表照片裡有模特兒；full 是未裁切、與原圖對齊的結果。 */
export async function clothesCutout(srcCanvas, category, onProgress) {
  segProgress = onProgress;
  const seg = await getSegmenter();
  const w = srcCanvas.width, h = srcCanvas.height, total = w * h;
  const out = await seg(srcCanvas.toDataURL('image/png'));
  const keep = new Set(SEG_LABELS[category] || SEG_LABELS.top);
  const alpha = new Uint8ClampedArray(total), personMask = new Uint8Array(total);
  let kept = 0, person = 0;
  for (const part of out) {
    const m = part.mask; if (!m) continue;
    const sx = m.width / w, sy = m.height / h, isKeep = keep.has(part.label), isPerson = PERSON.includes(part.label);
    if (!isKeep && !isPerson) continue;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = m.data[((y * sy) | 0) * m.width + ((x * sx) | 0)];
      if (v > 127) { if (isKeep) { if (!alpha[y * w + x]) kept++; alpha[y * w + x] = 255; } else { person++; personMask[y * w + x] = 1; } }
    }
  }
  if (kept / total < 0.01) return { ok: false, person: person / total > 0.01, reason: '這張照片裡找不到這個類別的衣物，請確認「類別」有沒有選對。' };
  const refined = refineMask(Uint8Array.from(alpha, (v) => (v ? 1 : 0)), w, h, personMask);
  for (let i = 0; i < total; i++) if (personMask[i] && !alpha[i] && refined[i]) { /* 閉運算只允許吃進身體 2px 內的邊緣 */ }
  for (let i = 0; i < total; i++) alpha[i] = refined[i] ? 255 : 0;
  // 邊緣柔化（3×3 平均），再套到照片上
  const soft = new Uint8ClampedArray(total);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < h && xx < w) { s += alpha[yy * w + xx]; n++; } }
    soft[y * w + x] = s / n;
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(srcCanvas, 0, 0);
  const im = g.getImageData(0, 0, w, h);
  for (let i = 0; i < total; i++) im.data[i * 4 + 3] = Math.min(im.data[i * 4 + 3], soft[i]);
  g.putImageData(im, 0, 0);
  return { ok: true, canvas: trim(c), full: c, person: person / total > 0.01 };
}
