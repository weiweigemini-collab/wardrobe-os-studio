// 網站封面（Header 主視覺）：每次開啟網站隨機挑 4 種風格之一，按按鈕後進入工作室。
// 樣式用 Tailwind（前綴 tw-，不影響 app.css）；改了這個檔案要重新產生 CSS：
//   npx tailwindcss -c tailwind.config.cjs -i assets/css/cover.src.css -o assets/css/cover.css --minify
// 網址參數：?cover=1~4 指定風格、?cover=0 不顯示封面。

const K = 'wos.cover.seen';

/* ---------- 插畫（簡潔 SVG 佔位圖，之後可換成正式插畫） ---------- */
const S = (vb, body, cls = '') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" class="${cls}" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ill = {
  hanger: (c, w = 3) => S('0 0 120 70', `<path d="M60 14c0-8 12-8 12 0 0 6-12 8-12 16L8 58h104L60 30" stroke="${c}" stroke-width="${w}"/>`),
  tshirt: (f, c, w = 3) => S('0 0 100 100', `<path d="M34 14l-24 14 10 18 10-5v48h40V41l10 5 10-18-24-14c-2 8-8 12-16 12s-14-4-16-12z" fill="${f}" stroke="${c}" stroke-width="${w}"/>`),
  jacket: (f, c, w = 3) => S('0 0 100 110', `<path d="M30 10l-18 10-6 70h18l2-40 0 52h48V50l2 40h18l-6-70-18-10-10 14H40z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M50 24v78M40 10l10 14 10-14M32 60h12M56 60h12" stroke="${c}" stroke-width="${w * 0.7}"/>`),
  pants: (f, c, w = 3) => S('0 0 80 120', `<path d="M14 6h52l6 108H48L40 40l-8 74H8z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M14 18h52M40 6v20" stroke="${c}" stroke-width="${w * 0.7}"/>`),
  dress: (f, c, w = 3) => S('0 0 90 120', `<path d="M32 6h26l-2 18 8 22 20 66H6l20-66 8-22z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M26 46h38" stroke="${c}" stroke-width="${w * 0.7}"/>`),
  coat: (f, c, w = 3) => S('0 0 80 150', `<path d="M26 6l-16 12-6 126h30l6-80 6 80h30l-6-126L54 6l-14 18z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M40 24v120M8 70h64" stroke="${c}" stroke-width="${w * 0.6}"/>`),
  sneaker: (f, c, w = 3) => S('0 0 140 70', `<path d="M8 48c0-14 4-30 12-34l28 4c6 10 20 14 36 16 30 4 48 10 48 22v6H8z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M8 56h124M40 22l-6 12M52 26l-6 12M64 30l-6 10" stroke="${c}" stroke-width="${w * 0.7}"/>`),
  cap: (f, c, w = 3) => S('0 0 120 80', `<path d="M14 52c0-26 18-42 42-42s40 18 40 42z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M96 52c10 0 20 4 20 10H40M56 10v42" stroke="${c}" stroke-width="${w}"/>`),
  tag: (f, c, w = 3) => S('0 0 80 120', `<path d="M40 4c14 0 20 14 6 24" stroke="${c}" stroke-width="${w * 0.7}"/><path d="M14 30l26-10 26 10v84H14z" fill="${f}" stroke="${c}" stroke-width="${w}"/><circle cx="40" cy="36" r="5" stroke="${c}" stroke-width="${w * 0.7}"/><path d="M24 64h32M24 76h24M24 88h28" stroke="${c}" stroke-width="${w * 0.6}"/>`),
  folder: (f, c, w = 3) => S('0 0 100 76', `<path d="M6 14h30l8 8h50v48H6z" fill="${f}" stroke="${c}" stroke-width="${w}"/><path d="M6 30h88" stroke="${c}" stroke-width="${w * 0.7}"/>`),
  sparkle: (f) => S('0 0 40 40', `<path d="M20 2l4 14 14 4-14 4-4 14-4-14L2 20l14-4z" fill="${f}" stroke="#2A1E3F" stroke-width="2"/>`),
  rack: (c, clothes, w = 3) => S('0 0 240 220', `<path d="M24 24h192M24 24v170M216 24v170M14 194h30M196 194h30M24 170h192" stroke="${c}" stroke-width="${w}"/><circle cx="18" cy="206" r="8" stroke="${c}" stroke-width="${w}"/><circle cx="222" cy="206" r="8" stroke="${c}" stroke-width="${w}"/>` +
    clothes.map((f, i) => `<g transform="translate(${36 + i * 38} 24)"><path d="M18 0v10" stroke="${c}" stroke-width="2"/><path d="M8 10h20l6 10-4 100H6L2 20z" fill="${f}" stroke="${c}" stroke-width="2.4"/><path d="M18 10v110" stroke="${c}" stroke-width="1.4" opacity=".6"/></g>`).join('')),
  swatch: (f, c) => S('0 0 100 100', `<path d="M6 6l8 4 8-4 8 4 8-4 8 4 8-4 8 4 8-4 8 4 8-4 6 6-4 8 4 8-4 8 4 8-4 8 4 8-4 8 4 8-4 8 4 8-6 6-8-4-8 4-8-4-8 4-8-4-8 4-8-4-8 4-8-4-8 4-6-6 4-8-4-8 4-8-4-8 4-8-4-8 4-8-4-8 4-8z" fill="${f}" stroke="${c}" stroke-width="1.2"/><path d="M14 30h72M14 50h72M14 70h72" stroke="${c}" stroke-width="1" opacity=".35"/>`),
  polaroid: (inner, c) => S('0 0 120 140', `<rect x="4" y="4" width="112" height="132" rx="4" fill="#FDFBF7" stroke="${c}" stroke-width="2"/><rect x="14" y="14" width="92" height="90" fill="#EDE4D6" stroke="${c}" stroke-width="1.4"/><g transform="translate(30 22) scale(.6)">${inner}</g>`),
  window: (bar, c, icons) => S('0 0 220 150', `<rect x="4" y="4" width="212" height="142" rx="6" fill="#FFF8EF" stroke="${c}" stroke-width="3"/><path d="M4 28h212" stroke="${c}" stroke-width="3"/><rect x="6" y="6" width="208" height="20" fill="${bar}"/><circle cx="18" cy="16" r="4" stroke="${c}" stroke-width="2"/><circle cx="32" cy="16" r="4" stroke="${c}" stroke-width="2"/><circle cx="46" cy="16" r="4" stroke="${c}" stroke-width="2"/><path d="M178 16h8M194 12l8 8M202 12l-8 8" stroke="${c}" stroke-width="2"/>` + icons.map((s, i) => `<g transform="translate(${14 + i * 68} 40)">${s}</g>`).join('')),
  wardrobe: (c, f) => S('0 0 200 240', `<rect x="6" y="6" width="188" height="228" fill="#FFF8EF" stroke="${c}" stroke-width="3"/><path d="M70 6v180M136 6v180M6 186h188M6 210h188M70 186v48M136 186v48M30 36h180M18 36h40" stroke="${c}" stroke-width="2.4"/><rect x="16" y="14" width="40" height="16" fill="${f}" stroke="${c}" stroke-width="2"/><rect x="80" y="14" width="46" height="16" fill="${f}" stroke="${c}" stroke-width="2"/><rect x="146" y="14" width="38" height="16" fill="${f}" stroke="${c}" stroke-width="2"/>` +
    `<path d="M20 50h36l4 70H16z" fill="#fff" stroke="${c}" stroke-width="2"/><path d="M82 50h40l8 90H74z" fill="${f}" stroke="${c}" stroke-width="2"/><path d="M148 50h32l2 40h-36z" fill="#fff" stroke="${c}" stroke-width="2"/><path d="M146 140h40M146 152h40M146 164h40" stroke="${f}" stroke-width="8"/>` +
    `<path d="M30 198h20M96 198h20M156 198h20M30 222h20M96 222h20M156 222h20" stroke="${c}" stroke-width="2.4"/>`),
  tape: (f, c) => S('0 0 300 80', `<path d="M8 52c40-20 120-30 200-20" stroke="${f}" stroke-width="18"/><path d="M8 52c40-20 120-30 200-20" stroke="${c}" stroke-width="1.4" stroke-dasharray="2 8"/><circle cx="250" cy="40" r="34" fill="${f}" stroke="${c}" stroke-width="3"/><circle cx="250" cy="40" r="12" stroke="${c}" stroke-width="2"/>`),
  pin: (c) => S('0 0 120 40', `<path d="M10 20h96c8 0 8-12 0-12H20" stroke="${c}" stroke-width="3"/><path d="M6 12l14 8-14 8z" fill="${c}"/><circle cx="108" cy="20" r="3" fill="${c}"/>`),
  barcode: () => S('0 0 140 60', `<rect x="2" y="2" width="136" height="56" fill="#fff" stroke="#111" stroke-width="2"/>` + Array.from({ length: 26 }, (_, i) => `<rect x="${10 + i * 4.6}" y="8" width="${i % 3 ? 2 : 3.4}" height="36" fill="#111"/>`).join('') + `<path d="M12 52h116" stroke="#111" stroke-width="2" stroke-dasharray="3 3"/>`),
  burst: (f) => S('0 0 100 100', `<path d="M50 2l9 26 26-12-12 26 26 9-26 9 12 26-26-12-9 26-9-26-26 12 12-26-26-9 26-9-12-26 26 12z" fill="${f}" stroke="#111" stroke-width="2"/>`),
  puffer: () => S('0 0 120 120', `<path d="M38 8h44l30 22-6 80H14L8 30z" fill="#F3F1EC" stroke="#111" stroke-width="3"/><path d="M12 48h96M12 70h96M12 92h96M60 8v104" stroke="#111" stroke-width="2.2"/>`),
  halftone: (f, id) => `<svg class="tw-absolute tw-inset-0 tw-h-full tw-w-full" aria-hidden="true"><defs><pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.7" fill="${f}"/></pattern></defs><rect width="100%" height="100%" fill="url(#${id})"/></svg>`,
};
const raw = (s) => s.replace(/^<svg[^>]*>|<\/svg>$/g, '');

/* ---------- 共用：放一個裝飾 ---------- */
const deco = (cls, svg, delay = 0, rot = 0) => `<div class="cv-pop tw-absolute ${cls}" style="--d:${delay}ms;--r:${rot}deg">${svg}</div>`;
const logo = (bg, line, shadow, extra = '', shadowCss = null) => `<div class="cv-pop tw-relative tw-mx-auto tw-flex tw-h-20 tw-w-20 sm:tw-h-24 sm:tw-w-24 tw-items-center tw-justify-center tw-rounded-[26px] tw-border-[5px] ${extra}" style="--d:80ms;--r:-6deg;background:${bg};border-color:${line};box-shadow:${shadowCss || `7px 7px 0 ${shadow}`}"><span class="cv-title tw-text-5xl sm:tw-text-6xl" style="color:${line}">W</span></div>`;

/* ---------- 四種風格 ---------- */
const THEMES = [
  {
    id: 'pop', name: 'PLAYFUL INDIE POP', cta: 'ENTER CLOSET',
    bg: 'background-color:#FFF2EC;background-image:linear-gradient(#F7C9D6 1px,transparent 1px),linear-gradient(90deg,#F7C9D6 1px,transparent 1px);background-size:38px 38px',
    title: 'color:#2A1E3F;text-shadow:4px 4px 0 #FF8FB6', sub: 'tw-text-[#5B4A6E]',
    logo: logo('#FF4F93', '#2A1E3F', '#FFB3CC'),
    btn: 'tw-bg-white tw-text-[#2A1E3F] tw-border-[3px] tw-border-[#2A1E3F] tw-rounded-2xl tw-shadow-[5px_5px_0_#FF8FB6] hover:tw-translate-x-[2px] hover:tw-translate-y-[2px] hover:tw-shadow-[3px_3px_0_#FF8FB6]',
    decos: () => [
      deco('tw-left-[-6%] tw-top-[4%] tw-w-[44%] sm:tw-left-[3%] sm:tw-top-[18%] sm:tw-w-[26%]', ill.rack('#8C7BA8', ['#FFB3CC', '#FFFFFF', '#8FB4E8', '#FFE08A', '#9AD7A6']), 120, -3),
      deco('tw-left-[38%] tw-top-[3%] tw-w-[24%] sm:tw-left-[29%] sm:tw-top-[16%] sm:tw-w-[11%]', ill.hanger('#B3845C', 4), 200, -8),
      deco('tw-right-[2%] tw-top-[5%] tw-w-[28%] sm:tw-right-[22%] sm:tw-top-[14%] sm:tw-w-[11%]', ill.sneaker('#FFC6D9', '#8C5A7A'), 260, 8),
      deco('tw-right-[-2%] tw-top-[18%] tw-w-[30%] sm:tw-right-[4%] sm:tw-top-[16%] sm:tw-w-[14%]', ill.jacket('#8FB4E8', '#3E5D8C'), 320, 6),
      deco('tw-hidden sm:tw-block sm:tw-right-[16%] sm:tw-top-[10%] sm:tw-w-[8%]', ill.cap('#FFB3CC', '#8C5A7A'), 380, -6),
      deco('tw-right-[6%] tw-bottom-[6%] tw-w-[20%] sm:tw-right-[18%] sm:tw-bottom-[24%] sm:tw-w-[7%]', ill.folder('#FFC6D9', '#8C5A7A'), 420, 4),
      deco('tw-left-[4%] tw-bottom-[5%] tw-w-[20%] sm:tw-left-auto sm:tw-right-[16%] sm:tw-bottom-[8%] sm:tw-w-[7%]', ill.folder('#FFE08A', '#A0803A'), 460, -5),
      deco('tw-right-[-4%] tw-bottom-[12%] tw-w-[24%] sm:tw-right-[4%] sm:tw-bottom-[10%] sm:tw-w-[9%]', ill.tag('#FFF8EF', '#7A5A44'), 500, 12),
      deco('tw-left-[6%] tw-top-[42%] tw-w-[8%] sm:tw-left-[5%] sm:tw-top-[12%] sm:tw-w-[3%]', ill.sparkle('#FFB3CC'), 540),
      deco('tw-right-[12%] tw-top-[40%] tw-w-[9%] sm:tw-right-[33%] sm:tw-top-auto sm:tw-bottom-[22%] sm:tw-w-[3.5%]', ill.sparkle('#FFE08A'), 580),
      deco('tw-hidden sm:tw-block sm:tw-left-[30%] sm:tw-bottom-[14%] sm:tw-w-[2.6%]', ill.sparkle('#FFB3CC'), 620),
    ],
  },
  {
    id: 'chic', name: 'EDITORIAL CHIC', cta: 'EXPLORE ARCHIVE',
    bg: `background-color:#EEE6DA;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 .45 0 0 0 0 .38 0 0 0 0 .3 0 0 0 .12 0'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E")`,
    title: 'color:#3B2A26;text-shadow:2px 3px 0 rgba(59,42,38,.18)', sub: 'tw-text-[#6E5A4C] tw-tracking-[.2em]',
    logo: logo('#F2588F', '#3B2A26', '#C9B8A6'),
    btn: 'tw-bg-transparent tw-text-[#3B2A26] tw-border-2 tw-border-[#3B2A26] tw-rounded-full tw-tracking-[.12em] hover:tw-bg-[#3B2A26] hover:tw-text-[#EEE6DA]',
    extra: `<svg class="tw-pointer-events-none tw-absolute tw-inset-0 tw-h-full tw-w-full" aria-hidden="true"><g stroke="#B7997D" fill="none" stroke-width="1.2" opacity=".7"><line x1="0" y1="60" x2="28%" y2="60"/><line x1="3%" y1="0" x2="3%" y2="30%"/><circle cx="96%" cy="12%" r="90"/><circle cx="96%" cy="12%" r="60"/><rect x="83%" y="70%" width="70" height="70"/><line x1="78%" y1="100%" x2="100%" y2="62%"/></g></svg>`,
    decos: () => [
      deco('tw-left-[-8%] tw-top-[4%] tw-w-[48%] sm:tw-left-[3%] sm:tw-top-[16%] sm:tw-w-[24%]', ill.rack('#8C6E52', ['#D8C3A5', '#6E5240', '#B79C8A', '#F0E6D8', '#C79E95']), 120, 0),
      deco('tw-left-[40%] tw-top-[4%] tw-w-[22%] sm:tw-left-[28%] sm:tw-top-[16%] sm:tw-w-[11%]', ill.hanger('#9A7A5C', 3), 200, -6),
      deco('tw-right-[4%] tw-top-[4%] tw-w-[18%] sm:tw-right-[22%] sm:tw-top-[12%] sm:tw-w-[7%]', ill.tag('#F7F1E6', '#7A5E48', 2), 260, -14),
      deco('tw-right-[-4%] tw-top-[20%] tw-w-[22%] sm:tw-right-[16%] sm:tw-top-[22%] sm:tw-w-[8%]', ill.swatch('#6E4B45', '#4B302C'), 300, 6),
      deco('tw-hidden sm:tw-block sm:tw-right-[6%] sm:tw-top-[16%] sm:tw-w-[9%]', ill.swatch('#D9C3A9', '#9A7E60'), 340, -4),
      deco('tw-hidden sm:tw-block sm:tw-right-[3%] sm:tw-top-[20%] sm:tw-w-[6%]', ill.swatch('#E8B9B4', '#B07D78'), 360, 8),
      deco('tw-right-[2%] tw-bottom-[6%] tw-w-[28%] sm:tw-right-[4%] sm:tw-bottom-[12%] sm:tw-w-[10%]', ill.polaroid(raw(ill.dress('#F4ECE0', '#5B4436', 3)), '#B7A48E'), 420, 8),
      deco('tw-left-[4%] tw-bottom-[5%] tw-w-[28%] sm:tw-left-auto sm:tw-right-[14%] sm:tw-bottom-[6%] sm:tw-w-[10%]', ill.polaroid(raw(ill.coat('#F4ECE0', '#5B4436', 3)), '#B7A48E'), 460, -6),
      deco('tw-hidden sm:tw-block sm:tw-left-[24%] sm:tw-bottom-[4%] sm:tw-w-[7%]', ill.swatch('#8E5A52', '#5E3832'), 500, 0),
    ],
  },
  {
    id: 'riso', name: 'RETRO TECH', cta: 'OPEN OS',
    bg: 'background-color:#F6F0E4',
    title: 'color:#26366E;text-shadow:3px 3px 0 #F59A9A', sub: 'tw-text-[#26366E] tw-font-mono',
    logo: logo('#F36F6F', '#26366E', '#26366E', 'tw-overflow-hidden'),
    btn: 'tw-bg-[#F36F6F] tw-text-[#26366E] tw-border-[3px] tw-border-[#26366E] tw-rounded-full tw-shadow-[4px_4px_0_#26366E] hover:tw-bg-[#F58B8B]',
    extra: `<div class="tw-absolute tw-left-[3%] tw-top-[14%] tw-h-[30%] tw-w-[16%] tw-opacity-70">${ill.halftone('#F59A9A', 'ht1')}</div><div class="tw-absolute tw-left-[3%] tw-bottom-[10%] tw-h-[22%] tw-w-[12%] tw-opacity-60">${ill.halftone('#F59A9A', 'ht2')}</div>
      <svg class="tw-pointer-events-none tw-absolute tw-right-[2%] tw-top-[12%] tw-h-[78%] tw-w-[34%] tw-opacity-60" aria-hidden="true"><defs><pattern id="grid3" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M36 0H0V36" fill="none" stroke="#8FA3D9" stroke-width="1"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid3)"/></svg>
      <svg class="tw-pointer-events-none tw-absolute tw-left-[22%] tw-top-[38%] tw-h-12 tw-w-12 tw-hidden sm:tw-block" viewBox="0 0 12 12" aria-hidden="true">${[[1, 1], [3, 0], [4, 2], [0, 4], [2, 5], [5, 4], [3, 7], [6, 6], [1, 8], [7, 2], [8, 8], [5, 9]].map(([x, y]) => `<rect x="${x}" y="${y}" width="1.2" height="1.2" fill="#F36F6F"/>`).join('')}</svg>`,
    decos: () => {
      const ic = (s) => raw(s);
      return [
        deco('tw-left-[-6%] tw-top-[3%] tw-w-[42%] sm:tw-left-[5%] sm:tw-top-[18%] sm:tw-w-[18%]', ill.wardrobe('#26366E', '#F59A9A'), 120, -2),
        deco('tw-right-[-4%] tw-top-[4%] tw-w-[52%] sm:tw-right-[18%] sm:tw-top-[14%] sm:tw-w-[22%]', ill.window('#FFD4D4', '#26366E', [ic(ill.tshirt('#FFE1E1', '#26366E', 4)), ic(ill.jacket('#F36F6F', '#26366E', 4)), ic(ill.pants('#7E95D9', '#26366E', 4))].map((s) => `<svg viewBox="0 0 100 110" width="56" height="62">${s}</svg>`)), 240, 2),
        deco('tw-hidden sm:tw-block sm:tw-right-[5%] sm:tw-top-[40%] sm:tw-w-[20%]', ill.window('#DDE4FA', '#26366E', [ic(ill.jacket('#F59A9A', '#26366E', 4)), ic(ill.dress('#FFE1E1', '#26366E', 4)), ic(ill.pants('#F36F6F', '#26366E', 4))].map((s) => `<svg viewBox="0 0 100 120" width="56" height="66">${s}</svg>`)), 320, -2),
        deco('tw-right-[-10%] tw-bottom-[4%] tw-w-[70%] sm:tw-right-[4%] sm:tw-bottom-[8%] sm:tw-w-[26%]', ill.tape('#F7B2B2', '#26366E'), 420, -4),
        deco('tw-left-[6%] tw-bottom-[6%] tw-w-[14%] sm:tw-left-[25%] sm:tw-bottom-[14%] sm:tw-w-[4%]', S('0 0 40 40', [[0, 0], [10, 0], [20, 10], [0, 20], [30, 20], [10, 30], [30, 0], [20, 30]].map(([x, y]) => `<rect x="${x}" y="${y}" width="10" height="10" fill="#26366E"/>`).join('')), 500),
        deco('tw-hidden sm:tw-block sm:tw-left-[24%] sm:tw-top-[16%] sm:tw-w-[5%]', S('0 0 60 60', `<rect x="4" y="4" width="52" height="52" fill="#fff" stroke="#26366E" stroke-width="3" stroke-dasharray="4 3"/><rect x="14" y="14" width="32" height="32" fill="#F59A9A"/>`), 540, 6),
      ];
    },
  },
  {
    id: 'street', name: 'STREETWEAR COLLAGE', cta: 'MY CLOSET', dark: true,
    bg: 'background:#1A1A1A',
    title: 'color:#111', sub: 'tw-text-white',
    logo: logo('#FF3D8B', '#111111', '#111111', '', '0 0 0 6px #fff, 9px 9px 0 6px #111'),
    btn: 'tw-bg-[#111] tw-text-white tw-border-2 tw-border-white tw-rounded-md tw-rotate-[-2deg] tw-shadow-[4px_4px_0_#FF3D8B] hover:tw-rotate-0',
    titleWrap: 'tw-inline-block tw-bg-white tw-px-4 tw-py-1 sm:tw-px-6 tw-rotate-[-2deg] tw-shadow-[6px_6px_0_#FF3D8B] cv-torn',
    extra: `<svg class="tw-pointer-events-none tw-absolute tw-inset-0 tw-h-full tw-w-full" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
        <path d="M30 -2 L74 -2 L70 18 L78 40 L72 64 L80 102 L26 102 L32 76 L24 50 L32 26 Z" fill="#FF3D8B"/>
        <path d="M-2 62 L22 58 L30 70 L26 102 L-2 102 Z" fill="#FF3D8B" opacity=".85"/>
        <path d="M82 -2 L102 -2 L102 30 L86 34 L90 14 Z" fill="#E9E4DA"/>
        <path d="M6 8 L28 4 L30 40 L8 44 Z" fill="#3A3A3A"/><path d="M76 70 L98 66 L100 96 L80 98 Z" fill="#3A3A3A"/></svg>
      <div class="tw-absolute tw-inset-0 tw-opacity-25">${ill.halftone('#ffffff', 'ht4')}</div>`,
    decos: () => [
      deco('tw-left-[-2%] tw-top-[6%] tw-w-[34%] sm:tw-left-[8%] sm:tw-top-[18%] sm:tw-w-[13%] cv-sticker', ill.puffer(), 120, -8),
      deco('tw-left-[34%] tw-top-[4%] tw-w-[26%] sm:tw-left-[26%] sm:tw-top-[16%] sm:tw-w-[10%]', ill.hanger('#E9E4DA', 4), 180, -10),
      deco('tw-left-[22%] tw-top-[2%] tw-w-[22%] sm:tw-left-[20%] sm:tw-top-[8%] sm:tw-w-[8%]', ill.pin('#C9C9C9'), 220, 30),
      deco('tw-right-[-2%] tw-top-[6%] tw-w-[24%] sm:tw-right-[8%] sm:tw-top-[20%] sm:tw-w-[9%] cv-sticker', ill.pants('#F3F1EC', '#111', 3), 260, 10),
      deco('tw-right-[24%] tw-top-[4%] tw-w-[18%] sm:tw-right-[18%] sm:tw-top-[8%] sm:tw-w-[6%]', ill.burst('#FF3D8B'), 300, 0),
      deco('tw-left-[2%] tw-bottom-[8%] tw-w-[30%] sm:tw-left-[24%] sm:tw-bottom-[10%] sm:tw-w-[11%] cv-sticker', ill.sneaker('#F3F1EC', '#111', 3), 360, -6),
      deco('tw-left-[-4%] tw-bottom-[30%] tw-w-[18%] sm:tw-left-[4%] sm:tw-bottom-[12%] sm:tw-w-[7%]', ill.tag('#E9DCC4', '#5A4A36', 2), 400, -16),
      deco('tw-right-[2%] tw-bottom-[6%] tw-w-[34%] sm:tw-right-[6%] sm:tw-bottom-[10%] sm:tw-w-[11%]', ill.barcode(), 440, -6),
      deco('tw-hidden sm:tw-block sm:tw-right-[3%] sm:tw-top-[42%] sm:tw-w-[5%]', ill.burst('#111'), 480, 0),
      deco('tw-hidden sm:tw-block sm:tw-left-[36%] sm:tw-top-[12%] sm:tw-w-[6%] tw-h-4 tw-bg-[rgba(220,220,210,.75)]', '', 160, 20),
    ],
  },
];

function pick() {
  const q = new URLSearchParams(location.search).get('cover');
  if (q && /^[1-4]$/.test(q)) return THEMES[+q - 1];
  return THEMES[Math.floor(Math.random() * THEMES.length)];
}

export function shouldShowCover() {
  const p = new URLSearchParams(location.search);
  if (p.get('cover') === '0' || p.has('join') || p.has('mock') && !p.has('cover')) return false;
  if (p.has('cover')) return true;
  const hash = location.hash.slice(1);
  if (hash && hash !== 'studio') return false;   // 直接打開衣櫃、日曆的連結不擋
  try { return !sessionStorage.getItem(K); } catch { return true; }
}

export function showCover({ onEnter } = {}) {
  const t = pick();
  const el = document.createElement('section');
  el.className = `cv-root tw-fixed tw-inset-0 tw-z-[60] tw-overflow-hidden tw-flex tw-items-center tw-justify-center`;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Wardrobe OS 封面');
  el.dataset.theme = t.id;
  el.style.cssText = t.bg;
  el.innerHTML = `
    ${t.extra || ''}
    <div class="tw-pointer-events-none tw-absolute tw-inset-0">${t.decos().join('')}</div>
    <div class="tw-relative tw-z-10 tw-flex tw-max-w-[92vw] tw-flex-col tw-items-center tw-gap-5 sm:tw-gap-7 tw-px-4 tw-text-center">
      ${t.logo}
      <h1 class="cv-pop tw-m-0" style="--d:160ms"><span class="${t.titleWrap || ''}"><span class="cv-title tw-block tw-whitespace-nowrap tw-text-[clamp(2.4rem,11vw,6.2rem)] tw-leading-none" style="${t.title}">WARDROBE OS</span></span></h1>
      <p class="cv-pop tw-m-0 tw-text-sm sm:tw-text-lg tw-font-bold ${t.sub}" style="--d:240ms">我的 AI 穿搭造型師</p>
      <button type="button" class="cv-pop cv-enter tw-min-h-[52px] tw-cursor-pointer tw-px-8 sm:tw-px-10 tw-text-base sm:tw-text-lg tw-font-black tw-transition-all tw-duration-150 ${t.btn}" style="--d:320ms">${t.cta}</button>
      <p class="cv-pop tw-m-0 tw-text-xs sm:tw-text-sm tw-font-bold tw-opacity-70 ${t.sub}" style="--d:380ms">點一下，進入工作室</p>
    </div>`;
  document.body.append(el);
  document.documentElement.classList.add('cv-lock');
  const btn = el.querySelector('.cv-enter');
  requestAnimationFrame(() => el.classList.add('cv-in'));

  const enter = () => {
    try { sessionStorage.setItem(K, '1'); } catch {}
    el.classList.add('cv-out');
    document.documentElement.classList.remove('cv-lock');
    document.removeEventListener('keydown', key);
    const done = () => { el.remove(); onEnter?.(); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 520);
  };
  const key = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); enter(); } };
  btn.addEventListener('click', enter);
  document.addEventListener('keydown', key);
  return t.id;
}
