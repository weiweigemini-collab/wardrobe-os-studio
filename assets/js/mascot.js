// 小助理「搭搭」——依《統一圖像風格 Agent 風格規格 v1／v3》畫的 Q 版吉祥物。
// 風格錨：有色細線（深紅棕、深藍紫，不用黑框）、水彩感柔和上色、
//         陰影帶粉紫色相、臉頰與眼下粉色紅暈（鼻子保持膚色）、唇部光澤、
//         白色貼紙描邊、高彩撞色背景＋網點、至少一個日常小物（布尺、衣架髮夾）。
//
// 整個功能都在這個檔案和 app.css 的「小助理」段落；不想要時，
// 刪掉 app.js 裡 `import './mascot.js'` 那一行就完全移除。
// 使用者也可以在泡泡裡按「先不要小助理」，或頁尾的開關。

const KEY = 'wos.mascot';
const LINE = '#6B2B3A';    // 深紅棕線
const INDIGO = '#3B2A6B';  // 深藍紫線
const C = { magenta: '#FF2E93', yellow: '#FFE94D', teal: '#2ED8C3', cobalt: '#3A5BD9', orange: '#FF8A3D', ink: '#2A1E50' };

const svg = `
<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <filter id="dd-wobble" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.8"/>
    </filter>
    <filter id="dd-wash" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -0.9 1.05" result="paper"/>
      <feComposite in="SourceGraphic" in2="paper" operator="in" result="tex"/>
      <feGaussianBlur in="tex" stdDeviation="0.35"/>
    </filter>
    <filter id="dd-sticker" x="-10%" y="-10%" width="120%" height="120%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="4.5" result="d"/>
      <feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="w"/>
      <feMerge><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="dd-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.magenta}"/><stop offset=".35" stop-color="${C.orange}"/>
      <stop offset=".6" stop-color="${C.yellow}"/><stop offset="1" stop-color="${C.teal}"/>
    </linearGradient>
    <pattern id="dd-dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#fff" opacity=".45"/></pattern>
    <radialGradient id="dd-skin" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#FFF1E8"/><stop offset=".75" stop-color="#FFDCCB"/><stop offset="1" stop-color="#F9C3B6"/></radialGradient>
    <linearGradient id="dd-hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7A3B63"/><stop offset="1" stop-color="#4B2552"/></linearGradient>
    <radialGradient id="dd-iris" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="${C.teal}"/><stop offset=".55" stop-color="${C.cobalt}"/><stop offset="1" stop-color="${INDIGO}"/></radialGradient>
    <radialGradient id="dd-blush" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FF6FAE" stop-opacity=".7"/><stop offset="1" stop-color="#FF6FAE" stop-opacity="0"/></radialGradient>
    <linearGradient id="dd-shirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7BEBDD"/><stop offset="1" stop-color="${C.teal}"/></linearGradient>
  </defs>

  <!-- 背景：高彩撞色漸層＋網點＋噴濺 -->
  <circle cx="100" cy="100" r="96" fill="url(#dd-bg)"/>
  <circle cx="100" cy="100" r="96" fill="url(#dd-dots)"/>
  <g fill="${C.cobalt}" opacity=".85"><circle cx="30" cy="62" r="4"/><circle cx="40" cy="52" r="2"/><circle cx="168" cy="140" r="5"/><circle cx="158" cy="154" r="2.4"/></g>
  <g fill="#fff"><path d="M156 44l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path d="M36 138l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/></g>

  <g class="dd-char" filter="url(#dd-sticker)">
    <g filter="url(#dd-wobble)" stroke-linejoin="round" stroke-linecap="round">
      <!-- 身體：青綠襯衫＋黃色布尺 -->
      <path d="M58 196 C60 165 76 152 100 152 C124 152 140 165 142 196 Z" fill="url(#dd-shirt)" stroke="${LINE}" stroke-width="1.6"/>
      <path d="M80 160 C88 170 112 170 120 160" fill="none" stroke="#1FA99A" stroke-width="2" opacity=".6"/>
      <path d="M100 154 L90 168 L100 164 L110 168 Z" fill="#fff" stroke="${LINE}" stroke-width="1.4"/>
      <path d="M76 154 C80 172 82 184 80 198" fill="none" stroke="${C.yellow}" stroke-width="7"/>
      <path d="M124 154 C120 172 118 184 121 198" fill="none" stroke="${C.yellow}" stroke-width="7"/>
      <g stroke="${LINE}" stroke-width="1"><path d="M76 160h6M78 168h5M79 176h6M80 184h5M120 160h-6M119 168h-5M118 176h-6M119 184h-5"/></g>
      <!-- 脖子 -->
      <path d="M92 140 L92 154 C96 157 104 157 108 154 L108 140 Z" fill="#F9C9B9" stroke="${LINE}" stroke-width="1.4"/>

      <!-- 後髮＋丸子頭 -->
      <path d="M44 100 C40 54 70 32 100 32 C130 32 160 54 156 100 C160 124 150 140 140 146 L60 146 C50 140 40 124 44 100 Z" fill="url(#dd-hair)" stroke="${INDIGO}" stroke-width="1.6"/>
      <circle cx="100" cy="26" r="17" fill="url(#dd-hair)" stroke="${INDIGO}" stroke-width="1.6"/>
      <path d="M90 18 C96 14 104 14 109 19" fill="none" stroke="#B776A6" stroke-width="2.2" opacity=".8"/>
      <!-- 衣架髮夾（日常小物） -->
      <g transform="translate(118 18) rotate(18)">
        <path d="M0 -8 C0 -12 5 -12 5 -8 C5 -5 2 -4 2 -1" fill="none" stroke="${INDIGO}" stroke-width="1.6"/>
        <path d="M2 -1 L-12 8 L16 8 Z" fill="${C.cobalt}" stroke="${INDIGO}" stroke-width="1.6"/>
      </g>

      <!-- 臉 -->
      <path d="M56 98 C56 66 76 52 100 52 C124 52 144 66 144 98 C144 126 126 144 100 144 C74 144 56 126 56 98 Z" fill="url(#dd-skin)" stroke="${LINE}" stroke-width="1.6"/>
      <!-- 帶色相的陰影（粉紫，不用灰） -->
      <path d="M60 104 C64 128 80 141 100 142 C88 136 72 124 66 100 Z" fill="#C98AD8" opacity=".22"/>

      <!-- 瀏海：分束、髮尾尖，留亮色縫隙 -->
      <path d="M54 92 C54 60 76 44 102 44 C128 44 148 60 146 92 L138 72 L132 90 L122 64 L114 86 L104 60 L94 86 L84 62 L76 88 L68 70 Z" fill="url(#dd-hair)" stroke="${INDIGO}" stroke-width="1.6"/>
      <g fill="none" stroke="#C48AB8" stroke-width="1.8" opacity=".75"><path d="M84 50 C82 56 82 60 84 64"/><path d="M106 48 C108 54 108 58 106 62"/><path d="M128 56 C130 62 130 66 128 70"/></g>
      <!-- 側髮 -->
      <path d="M56 92 C50 112 52 130 60 142 C58 122 60 108 64 96 Z" fill="url(#dd-hair)" stroke="${INDIGO}" stroke-width="1.4"/>
      <path d="M144 92 C150 112 148 130 140 142 C142 122 140 108 136 96 Z" fill="url(#dd-hair)" stroke="${INDIGO}" stroke-width="1.4"/>

      <!-- 紅暈：臉頰與眼下（鼻子保持膚色） -->
      <ellipse cx="74" cy="114" rx="13" ry="8" fill="url(#dd-blush)"/>
      <ellipse cx="126" cy="114" rx="13" ry="8" fill="url(#dd-blush)"/>
      <g stroke="#FF6FAE" stroke-width="1.2" opacity=".7"><path d="M68 112l3-3M73 113l3-3M78 113l3-3"/><path d="M120 113l3-3M125 113l3-3M130 112l3-3"/></g>

      <!-- 眉毛 -->
      <g class="dd-brow" fill="none" stroke="${INDIGO}" stroke-width="1.8">
        <path class="b-idle" d="M72 84 C77 81 83 81 88 83 M112 83 C117 81 123 81 128 84"/>
        <path class="b-worry" d="M72 87 C77 86 83 83 88 80 M112 80 C117 83 123 86 128 87"/>
      </g>

      <!-- 眼睛：開眼（idle／think／worry） -->
      <g class="dd-eyes-open">
        <g class="dd-eye" transform="translate(80 100)">
          <ellipse rx="8.5" ry="10.5" fill="#fff"/>
          <ellipse class="dd-iris" cx="0" cy="1" rx="7" ry="9" fill="url(#dd-iris)"/>
          <ellipse class="dd-iris" cx="0" cy="2" rx="3.4" ry="4.4" fill="${INDIGO}"/>
          <circle class="dd-iris" cx="-2.6" cy="-3.2" r="2.4" fill="#fff"/>
          <path d="M-10 -8 C-5 -12.5 5 -12.5 10.5 -7.5" fill="none" stroke="${INDIGO}" stroke-width="2.6"/>
          <path d="M10.5 -7.5 l3 -2.5 M-10 -8 l-2.5 -1.5" stroke="${INDIGO}" stroke-width="1.6"/>
          <path d="M-5 11 l-1 2.2 M0 11.6 v2.4 M5 11 l1 2.2" stroke="${INDIGO}" stroke-width="1"/>
        </g>
        <g class="dd-eye" transform="translate(120 100)">
          <ellipse rx="8.5" ry="10.5" fill="#fff"/>
          <ellipse class="dd-iris" cx="0" cy="1" rx="7" ry="9" fill="url(#dd-iris)"/>
          <ellipse class="dd-iris" cx="0" cy="2" rx="3.4" ry="4.4" fill="${INDIGO}"/>
          <circle class="dd-iris" cx="-2.6" cy="-3.2" r="2.4" fill="#fff"/>
          <path d="M-10.5 -7.5 C-5 -12.5 5 -12.5 10 -8" fill="none" stroke="${INDIGO}" stroke-width="2.6"/>
          <path d="M10 -8 l2.5 -1.5 M-10.5 -7.5 l-3 -2.5" stroke="${INDIGO}" stroke-width="1.6"/>
          <path d="M-5 11 l-1 2.2 M0 11.6 v2.4 M5 11 l1 2.2" stroke="${INDIGO}" stroke-width="1"/>
        </g>
      </g>
      <!-- 眼睛：開心（^ ^） -->
      <g class="dd-eyes-happy" fill="none" stroke="${INDIGO}" stroke-width="2.6">
        <path d="M71 103 C75 94 85 94 89 103"/><path d="M111 103 C115 94 125 94 129 103"/>
      </g>

      <!-- 嘴：有光澤的唇 -->
      <g class="dd-mouth">
        <g class="m-idle"><path d="M93 124 C97 128 103 128 107 124 C104 126 96 126 93 124 Z" fill="#F0607E" stroke="${LINE}" stroke-width="1.3"/><path d="M98 125.4 h3" stroke="#fff" stroke-width="1" opacity=".9"/></g>
        <g class="m-happy"><path d="M90 121 C93 132 107 132 110 121 Z" fill="#E2466A" stroke="${LINE}" stroke-width="1.3"/><path d="M95 127 C98 129.5 102 129.5 105 127" fill="#FF9FB3"/><path d="M94 122.6 h4" stroke="#fff" stroke-width="1.1"/></g>
        <g class="m-think"><ellipse cx="104" cy="125" rx="3.6" ry="4.2" fill="#E2466A" stroke="${LINE}" stroke-width="1.3"/><circle cx="103" cy="123.6" r="1" fill="#fff"/></g>
        <g class="m-worry"><path d="M92 127 C95 123 98 123 100 126 C102 129 105 129 108 125" fill="none" stroke="${LINE}" stroke-width="1.6"/></g>
      </g>
      <!-- 思考時的汗滴 -->
      <path class="dd-sweat" d="M142 72 C146 78 147 82 144 84 C141 86 138 82 142 72 Z" fill="#8FE3FF" stroke="${INDIGO}" stroke-width="1.2"/>
    </g>
  </g>
</svg>`;

// Gemini 畫的表情圖（透明 PNG）；四張都載得到才換掉向量版
const ART = { idle: 'assets/dada-normal.png', happy: 'assets/dada-happy.png', think: 'assets/dada-thinking.png', worry: 'assets/dada-worried.png' };
function useArtwork(face) {
  const imgs = Object.entries(ART).map(([mood, src]) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok([mood, i]); i.onerror = no; i.src = src; }));
  Promise.all(imgs).then((list) => {
    face.querySelector('svg')?.remove();
    for (const [mood, i] of list) { i.className = `dd-art dd-art-${mood}`; i.alt = ''; i.draggable = false; face.prepend(i); }
    face.classList.add('has-art');
  }).catch(() => {});
}

const enabled = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
const setEnabled = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {} };

let root, bubble, textEl, actionsEl, hideTimer, blinkTimer, idleTimer, getTips = () => [];
let lastView = null;

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return '這麼晚還在搭衣服呀？明天的造型交給我，早點休息喔。';
  if (h < 11) return '早安！今天要去哪裡？選好主角和場合，我幫你搭兩套。';
  if (h < 14) return '午安～下午有行程嗎？挑一件想穿的，我來配。';
  if (h < 18) return '下午好！要不要讓冷宮裡的衣服出來見見光？';
  return '晚安！先把明天的穿搭排好，早上就不用煩惱了。';
}

export function say(text, { mood = 'idle', actions = [], stay = 7000 } = {}) {
  if (!root) return;
  root.dataset.mood = mood;
  textEl.textContent = text;
  actionsEl.replaceChildren(...actions.map(([label, fn]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dd-act'; b.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b;
  }));
  bubble.hidden = false; root.classList.add('talking');
  clearTimeout(hideTimer);
  const small = matchMedia('(max-width: 640px)').matches;
  if (stay) hideTimer = setTimeout(quiet, small ? Math.min(stay, 6000) : stay);
}
function quiet() { if (!root) return; bubble.hidden = true; root.classList.remove('talking'); root.dataset.mood = 'idle'; }

function tip() {
  const tips = getTips();
  const t = tips.length ? tips[Math.floor(Math.random() * tips.length)] : { text: '點衣櫃裡的任何一件，就能用它當主角開始搭配喔！' };
  say(t.text, { mood: 'happy', actions: [...(t.action ? [t.action] : []), ['收起', quiet], ['先不要小助理', turnOff]], stay: 12000 });
}

function blink() {
  clearTimeout(blinkTimer);
  blinkTimer = setTimeout(() => { root?.classList.add('blink'); setTimeout(() => { root?.classList.remove('blink'); blink(); }, 140); }, 2600 + Math.random() * 3200);
}

function mount() {
  if (root) return;
  root = document.createElement('div');
  root.className = 'mascot'; root.dataset.mood = 'idle';
  root.innerHTML = `
    <div class="dd-bubble" role="status" aria-live="polite" hidden><p class="dd-text"></p><div class="dd-actions"></div></div>
    <button type="button" class="dd-face" aria-label="小助理搭搭：點我看穿搭小提醒">${svg}<span class="dd-name">搭搭</span></button>`;
  document.body.append(root);
  useArtwork(root.querySelector('.dd-face'));
  bubble = root.querySelector('.dd-bubble'); textEl = root.querySelector('.dd-text'); actionsEl = root.querySelector('.dd-actions');
  root.querySelector('.dd-face').addEventListener('click', () => (bubble.hidden ? tip() : quiet()));
  blink();
  // 點畫面其他地方就收起泡泡，避免擋住按鈕
  document.addEventListener('pointerdown', (e) => { if (root && !root.contains(e.target) && !bubble.hidden) quiet(); }, true);
  const hello = () => setTimeout(() => say(greeting(), { mood: 'happy', actions: [['看小提醒', tip], ['收起', quiet]], stay: 9000 }), 700);
  if (window.__wosCover) window.addEventListener('wos', function once(e) { if (e.detail?.type === 'cover:closed') { window.removeEventListener('wos', once); hello(); } });
  else hello();
}
function unmount() { root?.remove(); root = null; clearTimeout(blinkTimer); clearTimeout(hideTimer); }
function turnOff() { setEnabled(false); unmount(); syncToggle(); }
function turnOn() { setEnabled(true); mount(); syncToggle(); }
function syncToggle() {
  const b = document.getElementById('mascot-toggle'); if (!b) return;
  b.textContent = enabled() ? '小助理搭搭：開' : '小助理搭搭：關';
  b.setAttribute('aria-pressed', String(enabled()));
}

// 依系統事件說話：app.js 用 window.dispatchEvent(new CustomEvent('wos', { detail })) 通知
function onEvent(e) {
  if (!root) return;
  const d = e.detail || {};
  clearTimeout(idleTimer);
  switch (d.type) {
    case 'generate:start': say('我去翻一下你的衣櫃…正在比較顏色和場合！', { mood: 'think', stay: 0 }); break;
    case 'generate:done':
      say(d.names.length > 1 ? `搭好了！A 是「${d.names[0]}」，B 是「${d.names[1]}」。喜歡哪套就按「選這套」，也可以用一句話叫我改。` : `搭好了！「${d.names[0]}」是目前最適合的一套。`, { mood: 'happy', stay: 10000 });
      if (d.advice) idleTimer = setTimeout(() => say('願望清單的單品有給購買建議，下面「要不要買？」可以參考看看。', { mood: 'idle', stay: 8000 }), 11000);
      break;
    case 'revise:done': say(d.reply || '改好了！', { mood: 'happy', stay: 7000 }); break;
    case 'error': say(`糟糕，${d.msg || '出了點問題'}`, { mood: 'worry', stay: 9000 }); break;
    case 'look:saved': say(`「${d.name}」收進造型卡了！到「造型卡 · 日曆」可以排進行程。`, { mood: 'happy', stay: 7000 }); break;
    case 'item:saved': say(d.edit ? `「${d.name}」更新好了。` : `歡迎「${d.name}」加入衣櫃！要不要馬上用它搭一套？`, { mood: 'happy', stay: 7000 }); break;
    case 'cutout:start': say('去背中…第一次要下載模型，稍等我一下。', { mood: 'think', stay: 0 }); break;
    case 'cutout:done': say(d.ok ? '去背好了！有多出來或被切掉的地方，按「手動修整」就能修。' : (d.msg || '這張去背不太順利，可以試試手動修整。'), { mood: d.ok ? 'happy' : 'worry', stay: 8000 }); break;
    case 'sync:remote': say('另一台裝置有更新，我幫你同步過來了！', { mood: 'happy', stay: 5000 }); break;
    case 'weather':
      // 開站打招呼之後再報天氣，避免互相蓋掉
      if (!window.__wosCover) idleTimer = setTimeout(() => { if (root && root.dataset.mood !== 'think') say(`${d.icon} ${d.line}`, { mood: 'happy', stay: 9000 }); }, 3200);
      else window.addEventListener('wos', function once(e) { if (e.detail?.type === 'cover:closed') { window.removeEventListener('wos', once); setTimeout(() => say(`${d.icon} ${d.line}`, { mood: 'happy', stay: 9000 }), 3200); } });
      break;
    case 'trip:start': say('我在看那邊的天氣預報，幫你挑最少件數又能每天換造型的衣服…', { mood: 'think', stay: 0 }); break;
    case 'trip:done': say(`${d.dest} ${d.days} 天，只要帶 ${d.count} 件衣服就夠了！打包時勾一勾，就不會漏東西。`, { mood: 'happy', stay: 9000 }); break;
    case 'worn': say('記錄好了！常穿的單品我都會幫你記著。', { mood: 'happy', stay: 5000 }); break;
    case 'route':
      if (d.view === lastView) break;
      lastView = d.view;
      if (d.view === 'closet') idleTimer = setTimeout(() => { const t = getTips().find((x) => x.kind === 'cold'); if (t) say(t.text, { mood: 'idle', actions: t.action ? [t.action, ['收起', quiet]] : [], stay: 9000 }); }, 1200);
      if (d.view === 'looks') idleTimer = setTimeout(() => { const t = getTips().find((x) => x.kind === 'plan'); if (t) say(t.text, { mood: 'idle', stay: 8000 }); }, 1200);
      break;
  }
}

/** app.js 啟動時呼叫；tips() 回傳 [{ kind, text, action? }] 依目前衣櫃算出的提醒。 */
export function initMascot({ tips } = {}) {
  if (tips) getTips = tips;
  window.addEventListener('wos', onEvent);
  const toggle = document.getElementById('mascot-toggle');
  toggle?.addEventListener('click', () => (enabled() ? turnOff() : turnOn()));
  syncToggle();
  const off = new URLSearchParams(location.search).get('mascot') === '0';
  if (enabled() && !off) mount();
}
