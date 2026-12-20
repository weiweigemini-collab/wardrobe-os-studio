// WARDROBE OS 隨機封面（Splash Cover）— Mobile-First
// ・背景插畫一律用外部圖檔（./assets/bg-1.jpg ～ bg-4.jpg），Logo 用 ./assets/logo.png，不用 SVG 畫插畫
// ・中央保留安全區：柔和的背景保護＋紙張顆粒（./assets/grain.png）
// ・樣式用 Tailwind（tw- 前綴，不影響主程式 app.css）；改了這個檔案要重新產生 CSS：
//     npm run build:cover
// ・網址參數：?cover=1~4 指定風格、?cover=0 不顯示封面

const SEEN_KEY = 'wos.cover.seen';
export const SHOW_DICE = true; // 「🎲 預覽其他風格」測試按鈕；正式繳交前想藏起來就改成 false

const FONT_BASE = 'https://fonts.googleapis.com/css2?display=swap&';

export const THEMES = [
  {
    id: 'pop', size: 'clamp(2.1rem,10.4vw,5.6rem)', name: 'Playful Indie Pop', cta: 'ENTER CLOSET',
    image: './assets/bg-1.jpg',
    fonts: 'family=Rubik:wght@800;900&family=Noto+Sans+TC:wght@500;700',
    base: '#FFF4EA',
    // 暖米白網格底（圖片沒載入時也看得到）
    pattern: 'background-image:linear-gradient(rgba(240,170,190,.28) 1px,transparent 1px),linear-gradient(90deg,rgba(240,170,190,.28) 1px,transparent 1px);background-size:36px 36px',
    protect: 'rgba(255,248,240,.86)',
    title: "font-family:'Rubik',sans-serif;font-weight:900;color:#1D1A26;letter-spacing:-.01em;text-shadow:3px 3px 0 #FF9BC0",
    sub: "font-family:'Noto Sans TC',sans-serif;font-weight:700;color:#4A3F5C;letter-spacing:.08em",
    hint: 'tw-text-[#6B5E7A]',
    btn: 'tw-bg-white tw-text-[#1D1A26] tw-border-[3px] tw-border-solid tw-border-[#1D1A26] tw-rounded-full tw-shadow-[0_5px_0_#1D1A26] hover:tw--translate-y-0.5 hover:tw-shadow-[4px_8px_0_#1D1A26] active:tw-translate-y-[3px] active:tw-shadow-[0_2px_0_#1D1A26]',
    btnFont: "font-family:'Rubik',sans-serif;font-weight:800;letter-spacing:.06em",
  },
  {
    id: 'chic', size: 'clamp(2.2rem,10.8vw,5.6rem)', name: 'Editorial Chic', cta: 'EXPLORE ARCHIVE',
    image: './assets/bg-2.jpg',
    fonts: 'family=Playfair+Display:wght@600;700&family=Noto+Serif+TC:wght@500;600',
    base: '#EDE4D7',
    pattern: 'background-image:repeating-linear-gradient(0deg,rgba(120,96,72,.05) 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,rgba(120,96,72,.04) 0 1px,transparent 1px 4px)',
    protect: 'rgba(240,232,220,.88)',
    title: "font-family:'Playfair Display',serif;font-weight:700;color:#3A2722;letter-spacing:.04em",
    sub: "font-family:'Noto Serif TC',serif;font-weight:600;color:#6B5545;letter-spacing:.35em",
    hint: 'tw-text-[#8A7462] tw-tracking-[.2em]',
    btn: 'tw-bg-transparent tw-text-[#3A2722] tw-border tw-border-solid tw-border-[#3A2722] tw-rounded-full hover:tw-bg-[#3A2722] hover:tw-text-[#F1E9DD] tw-duration-300',
    btnFont: "font-family:'Playfair Display',serif;font-weight:600;letter-spacing:.28em",
    rule: true, // 標題上下的細線裝飾
  },
  {
    id: 'riso', size: 'clamp(2rem,9.8vw,5.4rem)', name: 'Retro Tech / Risograph', cta: 'OPEN OS',
    image: './assets/bg-3.jpg',
    fonts: 'family=Archivo+Black&family=Space+Mono:wght@700&family=Noto+Sans+TC:wght@700',
    base: '#F5EFE3',
    pattern: 'background-image:radial-gradient(rgba(245,130,130,.22) 1.2px,transparent 1.4px);background-size:8px 8px',
    protect: 'rgba(247,242,232,.9)',
    title: "font-family:'Archivo Black',sans-serif;color:#22346E;letter-spacing:.01em;text-shadow:3px 3px 0 #F59A9A",
    sub: "font-family:'Space Mono','Noto Sans TC',monospace;font-weight:700;color:#22346E;letter-spacing:.06em",
    hint: 'tw-text-[#4A5A90] tw-font-mono',
    btn: 'tw-bg-[#F7838A] tw-text-[#22346E] tw-border-[3px] tw-border-solid tw-border-[#22346E] tw-rounded-full tw-shadow-[5px_5px_0_#22346E] hover:tw-translate-x-[2px] hover:tw-translate-y-[2px] hover:tw-shadow-[3px_3px_0_#22346E] active:tw-translate-x-[5px] active:tw-translate-y-[5px] active:tw-shadow-none',
    btnFont: "font-family:'Archivo Black',sans-serif;letter-spacing:.08em",
  },
  {
    id: 'street', size: 'clamp(2.6rem,13vw,6.4rem)', name: 'Streetwear Collage', cta: 'MY CLOSET',
    image: './assets/bg-4.jpg',
    fonts: 'family=Anton&family=Noto+Sans+TC:wght@700;900',
    base: '#1C1C1C',
    pattern: '',
    protect: 'rgba(248,245,238,.6)', // 新背景中央是米白撕紙，用淡米白保護
    title: "font-family:'Anton',sans-serif;color:#0E0E0E;letter-spacing:.03em",
    titleWrap: 'cv-torn tw-inline-block tw-bg-white tw-px-5 tw-py-2 sm:tw-px-8 tw-rotate-[-2deg] tw-shadow-[6px_6px_0_#FF2E88]',
    sub: "font-family:'Noto Sans TC',sans-serif;font-weight:900;color:#fff;letter-spacing:.12em",
    subWrap: 'tw-inline-block tw-bg-[#0E0E0E] tw-px-3 tw-py-1 tw-rotate-[1.5deg]',
    hint: 'tw-text-[#1C1C1C]/70',
    btn: 'tw-bg-[#0E0E0E] tw-text-white tw-border-2 tw-border-solid tw-border-white tw-rounded-none hover:tw-bg-[#FF2E88] hover:tw-border-[#FF2E88]',
    btnFont: "font-family:'Anton',sans-serif;letter-spacing:.2em",
  },
];

const loadedFonts = new Set();
function loadFonts(t) {
  if (loadedFonts.has(t.id)) return;
  loadedFonts.add(t.id);
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_BASE + t.fonts; document.head.append(l);
}
// CSS 變數裡的 url() 會相對於樣式表解析，所以先換成完整網址
const abs = (p) => new URL(p, location.href).href;
function preload(src) { const i = new Image(); i.src = src; }

export function shouldShowCover() {
  const p = new URLSearchParams(location.search);
  if (p.get('cover') === '0' || p.has('join')) return false;
  if (p.has('cover')) return true;
  if (p.has('mock')) return false;                 // 自動測試模式不擋
  const hash = location.hash.slice(1);
  if (hash && hash !== 'studio') return false;     // 直接開衣櫃、日曆的連結不擋
  try { return !sessionStorage.getItem(SEEN_KEY); } catch { return true; }
}

function initialIndex() {
  const q = new URLSearchParams(location.search).get('cover');
  return q && /^[1-4]$/.test(q) ? +q - 1 : Math.floor(Math.random() * THEMES.length);
}

/**
 * 顯示封面。onEnter：按下主按鈕、轉場結束後呼叫。
 * 回傳 { setTheme(i), close() }。
 */
export function showCover({ onEnter, index = initialIndex() } = {}) {
  const el = document.createElement('section');
  el.className = 'cv tw-fixed tw-inset-0 tw-z-[60] tw-overflow-hidden';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'WARDROBE OS 封面');
  document.body.append(el);
  document.documentElement.classList.add('cv-lock');
  let cur = index, closing = false;

  function render() {
    const t = THEMES[cur];
    loadFonts(t);
    el.dataset.theme = t.id;
    el.style.backgroundColor = t.base;
    el.innerHTML = `
      <div class="cv-bg tw-absolute tw-inset-0 tw-bg-cover tw-bg-center tw-bg-no-repeat" style="--bg-m:url('${abs(`./assets/mobile-bg${cur + 1}.jpg`)}');--bg-d:url('${abs(`./assets/desktop-bg${cur + 1}.jpg`)}');--bg-f:url('${abs(t.image)}')"></div>
      ${t.pattern ? `<div class="tw-pointer-events-none tw-absolute tw-inset-0" style="${t.pattern}"></div>` : ''}
      <div class="tw-relative tw-z-10 tw-flex tw-min-h-[100dvh] tw-items-center tw-justify-center tw-px-5 tw-py-16">
        <div class="cv-safe tw-relative tw-flex tw-w-full tw-max-w-[34rem] tw-flex-col tw-items-center tw-gap-4 sm:tw-gap-6 tw-text-center" style="--protect:${t.protect}">
          <img class="cv-in-1 cv-logo tw-h-[72px] tw-w-auto sm:tw-h-24 tw-select-none" src="./assets/logo.png" alt="" draggable="false">
          ${t.rule ? '<span class="cv-in-2 tw-block tw-h-px tw-w-24 tw-bg-[#3A2722]/40"></span>' : ''}
          <h1 class="cv-in-2 tw-m-0 tw-leading-none"><span class="${t.titleWrap || ''}"><span class="tw-block tw-whitespace-nowrap " style="font-size:${t.size};${t.title}">WARDROBE OS</span></span></h1>
          ${t.rule ? '<span class="cv-in-2 tw-block tw-h-px tw-w-24 tw-bg-[#3A2722]/40"></span>' : ''}
          <p class="cv-in-3 tw-m-0"><span class="${t.subWrap || ''} tw-text-[15px] sm:tw-text-lg" style="${t.sub}">我的 AI 穿搭造型師</span></p>
          <button type="button" class="cv-enter cv-in-4 tw-mt-2 tw-min-h-[54px] tw-min-w-[200px] tw-cursor-pointer tw-px-9 tw-text-[15px] sm:tw-text-base tw-transition-all tw-duration-150 ${t.btn}" style="${t.btnFont}">${t.cta}</button>
          <p class="cv-in-4 tw-m-0 tw-text-xs sm:tw-text-sm ${t.hint}">點一下，進入工作室</p>
        </div>
      </div>
      ${SHOW_DICE ? `<button type="button" class="cv-dice tw-absolute tw-bottom-3 tw-right-3 tw-z-20 tw-cursor-pointer tw-rounded-full tw-border tw-border-solid tw-border-black/20 tw-bg-white/60 tw-px-3 tw-py-1.5 tw-text-[11px] tw-text-black/70 tw-backdrop-blur-sm hover:tw-bg-white/90" style="font-family:'Noto Sans TC',sans-serif" aria-label="預覽其他封面風格（開發測試用），目前是 ${t.name}">🎲 預覽其他風格 · ${cur + 1}/4</button>` : ''}`;
    el.classList.remove('cv-shown'); void el.offsetWidth; el.classList.add('cv-shown');
    el.querySelector('.cv-enter').addEventListener('click', close);
    el.querySelector('.cv-dice')?.addEventListener('click', () => setTheme((cur + 1) % THEMES.length));
    preload(matchMedia('(min-width: 768px)').matches ? `./assets/desktop-bg${(cur + 1) % THEMES.length + 1}.jpg` : `./assets/mobile-bg${(cur + 1) % THEMES.length + 1}.jpg`);
  }
  function setTheme(i) { cur = i; render(); }
  function close() {
    if (closing) return; closing = true;
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch {}
    document.removeEventListener('keydown', key);
    document.documentElement.classList.remove('cv-lock');
    el.classList.add('cv-leave');
    const done = () => { el.remove(); onEnter?.(THEMES[cur]); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 650);
  }
  const key = (e) => { if (e.key === 'Enter' && !e.target.closest?.('.cv-dice')) { e.preventDefault(); close(); } };
  document.addEventListener('keydown', key);
  render();
  return { setTheme, close };
}
