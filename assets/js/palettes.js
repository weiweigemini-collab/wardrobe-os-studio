// =====================================================================
// WARDROBE OS · 生成式視覺引擎：色彩（Pantone 色票）× 結構（card-patterns.css）解耦
// AI 為每套穿搭回傳 visual: { pattern, palette, blend_outfit_color }，
// 卡片掛上 pattern class，再用 resolveCardColors 算出 CSS 變數。
// 前端與後端（netlify/functions/style.mjs）共用這個檔案。
// =====================================================================

export const PANTONE_PALETTES = {
  // 暖棕美拉德（靈感：Pantone 17-1230 Mocha Mousse 摩卡慕斯）
  mocha_warm: {
    name: 'Mocha Mousse',
    bg: '#F3E9DF', shape: '#A47764', accent: '#D49A6A', line: 'rgba(107, 76, 62, 0.16)'
  },
  // 溫柔蜜桃暖陽（靈感：Pantone 13-1023 Peach Fuzz 柔和桃）
  peach_glow: {
    name: 'Peach Fuzz',
    bg: '#FFF0E5', shape: '#FFBE98', accent: '#D96B43', line: 'rgba(180, 90, 60, 0.14)'
  },
  // 經典丹寧都會（靈感：Pantone 19-4052 Classic Blue 經典藍）
  classic_denim: {
    name: 'Classic Blue',
    bg: '#E4ECF5', shape: '#0F4C81', accent: '#D98A3C', line: 'rgba(15, 76, 129, 0.12)'
  },
  // 暗黑街頭紫潮（靈感：Pantone 18-3838 Ultra Violet 紫外光）
  ultra_street: {
    name: 'Ultra Violet',
    bg: '#16161D', shape: '#5F4B8B', accent: '#06B6D4', line: 'rgba(255, 255, 255, 0.12)'
  },
  // 藝文美術館極簡（靈感：Pantone Ultimate Gray & Warm Sand）
  gallery_minimal: {
    name: 'Gallery Neutral',
    bg: '#F0EEE9', shape: '#1E1F24', accent: '#C5A869', line: 'rgba(30, 31, 36, 0.12)'
  },
  // 節慶奢華微醺（靈感：Pantone 18-1750 Viva Magenta 萬歲洋紅＋松針綠）
  festive_luxe: {
    name: 'Viva Festive',
    bg: '#163A2E', shape: '#8E1F3B', accent: '#E5C17B', line: 'rgba(229, 193, 123, 0.25)'
  },
  // 大膽普普撞色（靈感：Pantone Electric Pop）
  art_pop: {
    name: 'Electric Pop',
    bg: '#141322', shape: '#4F46E5', accent: '#FF477E', line: 'rgba(6, 182, 212, 0.3)'
  },
  // 未來科技冷調（靈感：Pantone Digital Lavender 數位薰衣草）
  cyber_lavender: {
    name: 'Digital Lavender',
    bg: '#111320', shape: '#A78BFA', accent: '#22D3EE', line: 'rgba(255, 255, 255, 0.1)'
  }
};

/**
 * 動態融合函式：以 Pantone 色票為基底，若衣服有明確主色，可選擇性注入為亮點色
 */
export function resolveCardColors(paletteKey, outfitPrimaryHex = null, blendOutfitColor = false) {
  const base = PANTONE_PALETTES[paletteKey] || PANTONE_PALETTES.gallery_minimal;
  return {
    '--p-bg': base.bg,
    '--p-shape': blendOutfitColor && outfitPrimaryHex ? outfitPrimaryHex : base.shape,
    '--p-accent': base.accent,
    '--p-line': base.line
  };
}

export const PALETTE_KEYS = Object.keys(PANTONE_PALETTES);
export const PATTERNS = ['pat-organic', 'pat-street', 'pat-frame', 'pat-splatter', 'pat-twill', 'pat-festive', 'pat-grid', 'pat-racing'];

// 每組色票的明暗、冷暖（A/B 要拉開其中至少一項）
export const PALETTE_TONE = {
  mocha_warm: { dark: false, temp: 'warm' }, peach_glow: { dark: false, temp: 'warm' },
  classic_denim: { dark: false, temp: 'cool' }, ultra_street: { dark: true, temp: 'cool' },
  gallery_minimal: { dark: false, temp: 'neutral' }, festive_luxe: { dark: true, temp: 'warm' },
  art_pop: { dark: true, temp: 'cool' }, cyber_lavender: { dark: true, temp: 'cool' },
};
export const contrasted = (a, b) => a !== b && (PALETTE_TONE[a].dark !== PALETTE_TONE[b].dark || PALETTE_TONE[a].temp !== PALETTE_TONE[b].temp);

// 賽車紋理只給明確的賽車／競速主題
export const RACING_RE = /賽車|競速|F1|賽道/i;

// 舊造型卡沒有 visual 時的輕量對應（標題 → 副標題 → 場合）
const FALLBACK = [
  [RACING_RE, 'pat-racing', 'gallery_minimal'],
  [/街潮|街頭|潮流|暗黑|酷帥|工裝|滑板|嘻哈|龐克/, 'pat-street', 'ultra_street'],
  [/藝術|潑墨|撞色|前衛|畫廊|普普/, 'pat-splatter', 'art_pop'],
  [/聖誕|跨年|約會|派對|微醺|浪漫|晚宴/, 'pat-festive', 'festive_luxe'],
  [/科技|Y2K|未來|機能|賽博/, 'pat-grid', 'cyber_lavender'],
  [/暖|棕|咖|大地|戶外|露營|秋冬|美拉德|焦糖|探索|奶油/, 'pat-organic', 'mocha_warm'],
  [/看展|俐落|極簡|通勤|正式|都會|美術館|面試|上班/, 'pat-frame', 'gallery_minimal'],
  [/丹寧|日常|休閒|聚餐|輕鬆|校園|上課/, 'pat-twill', 'classic_denim'],
];
export function fallbackVisual(...texts) {
  for (const t of texts) for (const [re, pattern, palette] of FALLBACK) if (t && re.test(t)) return { pattern, palette, blend_outfit_color: pattern === 'pat-street' || pattern === 'pat-splatter' };
  return { pattern: 'pat-twill', palette: 'classic_denim', blend_outfit_color: false };
}

/** 檢查一套的 visual；不合法就用文字對應補上；非賽車主題不准用 pat-racing */
export function sanitizeVisual(v, ...texts) {
  const fb = fallbackVisual(...texts);
  let pattern = PATTERNS.includes(v?.pattern) ? v.pattern : fb.pattern;
  const palette = PALETTE_KEYS.includes(v?.palette) ? v.palette : fb.palette;
  const racing = texts.some((t) => t && RACING_RE.test(t));
  if (pattern === 'pat-racing' && !racing) pattern = fb.pattern === 'pat-racing' ? 'pat-street' : fb.pattern;
  return { pattern, palette, blend_outfit_color: typeof v?.blend_outfit_color === 'boolean' ? v.blend_outfit_color : fb.blend_outfit_color };
}

/** A/B 兩套：pattern 必須不同、palette 必須拉開明暗或冷暖；不符合就調整 B */
const B_PATTERN_ORDER = ['pat-street', 'pat-frame', 'pat-organic', 'pat-splatter', 'pat-twill', 'pat-grid', 'pat-festive'];
export function pairVisuals(a, b) {
  const out = { ...b };
  if (out.pattern === a.pattern) out.pattern = B_PATTERN_ORDER.find((p) => p !== a.pattern) || 'pat-frame';
  if (!contrasted(a.palette, out.palette)) {
    // 優先保留同冷暖但換明暗，其次換冷暖
    out.palette = PALETTE_KEYS.find((k) => k !== a.palette && PALETTE_TONE[k].dark !== PALETTE_TONE[a.palette].dark && PALETTE_TONE[k].temp === PALETTE_TONE[out.palette].temp)
      || PALETTE_KEYS.find((k) => contrasted(a.palette, k));
  }
  return out;
}
