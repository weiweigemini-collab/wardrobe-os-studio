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
  if (near < 0.55) return { canvas: c, ok: false, reason: '背景顏色太多變，快速去背沒辦法處理，請試試「AI 精準去背」。' };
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
  if (removed < 0.08 || removed > 0.95) return { canvas: c, ok: false, reason: '找不到明顯的背景，請試試「AI 精準去背」。' };
  // 3. 邊緣柔化：緊鄰背景的像素半透明
  const a = new Uint8ClampedArray(w * h); for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!a[i]) continue;
    const n = (a[i - 1] === 0) + (a[i + 1] === 0) + (a[i - w] === 0) + (a[i + w] === 0);
    if (n) d[i * 4 + 3] = n >= 2 ? 120 : 190;
  }
  g.putImageData(im, 0, 0);
  return { canvas: trim(c), ok: true };
}

/** 裁掉四周透明的部分，讓衣服填滿貼紙。 */
export function trim(c, pad = 8) {
  const g = c.getContext('2d'), { width: w, height: h } = c, d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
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
  return trim(toCanvas(img));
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

/** 回傳 { ok, canvas, person, reason }。person=true 代表照片裡有模特兒。 */
export async function clothesCutout(srcCanvas, category, onProgress) {
  segProgress = onProgress;
  const seg = await getSegmenter();
  const w = srcCanvas.width, h = srcCanvas.height, total = w * h;
  const out = await seg(srcCanvas.toDataURL('image/png'));
  const keep = new Set(SEG_LABELS[category] || SEG_LABELS.top);
  const alpha = new Uint8ClampedArray(total);
  let kept = 0, person = 0;
  for (const part of out) {
    const m = part.mask; if (!m) continue;
    const sx = m.width / w, sy = m.height / h, isKeep = keep.has(part.label), isPerson = PERSON.includes(part.label);
    if (!isKeep && !isPerson) continue;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = m.data[((y * sy) | 0) * m.width + ((x * sx) | 0)];
      if (v > 127) { if (isKeep) { if (!alpha[y * w + x]) kept++; alpha[y * w + x] = 255; } else person++; }
    }
  }
  if (kept / total < 0.01) return { ok: false, person: person / total > 0.01, reason: '這張照片裡找不到這個類別的衣物，請確認「類別」有沒有選對。' };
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
  return { ok: true, canvas: trim(c), person: person / total > 0.01 };
}
