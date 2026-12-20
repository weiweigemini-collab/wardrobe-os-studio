// 產生示範衣櫃：data/wardrobe.json 與 assets/items/*.svg（貼紙風格向量圖）
import { writeFileSync } from 'node:fs';

const S = {
  jacket: 'M30 18 L42 12 L50 24 L58 12 L70 18 L88 36 L80 54 L72 48 L72 90 L28 90 L28 48 L20 54 L12 36 Z',
  jacketWide: 'M28 18 L42 12 L50 22 L58 12 L72 18 L90 38 L82 56 L74 50 L74 90 L26 90 L26 50 L18 56 L10 38 Z',
  trench: 'M32 14 L42 10 L50 22 L58 10 L68 14 L84 34 L78 50 L70 44 L74 94 L26 94 L30 44 L22 50 L16 34 Z',
  shirt: 'M32 16 L44 12 Q50 20 56 12 L68 16 L86 32 L78 44 L68 38 L68 90 L32 90 L32 38 L22 44 L14 32 Z',
  tee: 'M32 16 L44 14 Q50 22 56 14 L68 16 L86 30 L78 42 L68 38 L68 90 L32 90 L32 38 L22 42 L14 30 Z',
  knit: 'M30 18 L44 14 Q50 20 56 14 L70 18 L86 40 L78 50 L70 44 L70 90 L30 90 L30 44 L22 50 L14 40 Z',
  turtle: 'M42 8 L58 8 L58 16 L70 18 L86 40 L78 50 L70 44 L70 90 L30 90 L30 44 L22 50 L14 40 L30 18 L42 16 Z',
  jeans: 'M30 8 L70 8 L74 94 L56 94 L50 38 L44 94 L26 94 Z',
  flare: 'M32 8 L68 8 L70 58 L82 94 L56 94 L50 38 L44 94 L18 94 L30 58 Z',
  wide: 'M28 8 L72 8 L82 94 L56 94 L50 40 L44 94 L18 94 Z',
  loafer: 'M10 66 Q12 52 28 52 L48 54 Q66 56 80 64 Q92 68 90 78 L10 78 Z',
  sneaker: 'M12 42 L36 42 L40 60 Q70 60 86 68 Q92 76 86 78 L10 78 Z',
  boot: 'M22 20 L44 20 L46 60 Q72 60 86 68 Q92 76 86 80 L20 80 Z',
  bag: 'M18 34 L82 34 L76 86 L24 86 Z',
  cap: 'M20 62 Q20 30 50 30 Q80 30 80 62 Z',
};
const extra = {
  jacket: '<path d="M42 12 L46 44 L50 24 L54 44 L58 12" fill="none" stroke="#15111F" stroke-width="3" stroke-linejoin="round"/>',
  shirt: '<path d="M50 20 V90" stroke="#15111F" stroke-width="2"/><circle cx="54" cy="36" r="2" fill="#15111F"/><circle cx="54" cy="52" r="2" fill="#15111F"/><circle cx="54" cy="68" r="2" fill="#15111F"/>',
  trench: '<path d="M50 22 V94 M30 56 H70" stroke="#15111F" stroke-width="2"/>',
  knit: '<path d="M30 80 H70 M30 84 H70" stroke="#15111F" stroke-width="2"/>',
  turtle: '<path d="M30 80 H70 M42 12 H58" stroke="#15111F" stroke-width="2"/>',
  jeans: '<path d="M30 18 H70" stroke="#15111F" stroke-width="2" opacity=".5"/>',
  sneaker: '<path d="M10 72 H88 M40 50 L48 46 M42 56 L52 52" stroke="#15111F" stroke-width="2.5"/>',
  boot: '<path d="M20 72 H88" stroke="#15111F" stroke-width="3"/>',
  bag: '<path d="M34 34 Q34 12 50 12 Q66 12 66 34" fill="none" stroke="#15111F" stroke-width="4"/><path d="M18 34 L50 58 L82 34" fill="none" stroke="#15111F" stroke-width="3"/><circle cx="50" cy="58" r="4" fill="#FFE14D" stroke="#15111F" stroke-width="2"/>',
  cap: '<path d="M18 62 H94 Q92 70 80 70 H20 Z" fill="#15111F"/>',
};

const items = [
  ['o1','酒紅皮革外套','outerwear','酒紅','#7A1E35','素面','合身','皮革','秋冬',2,2,2,'jacket'],
  ['o2','藍色寬版牛仔外套','outerwear','丹寧藍','#4C6EA8','素面','寬版','丹寧','春秋',3,2,1,'jacketWide'],
  ['o3','卡其短版風衣','outerwear','卡其','#B89B72','素面','合身','棉','春秋',2,2,3,'trench'],
  ['t1','白色素面襯衫','top','白','#F4F1EA','素面','合身','棉','四季',2,1,3,'shirt'],
  ['t2','白色條紋 T 恤','top','白／海軍藍','#F4F1EA','條紋','寬鬆','棉','春夏',3,1,1,'tee','#23365F'],
  ['t3','米色針織上衣','top','米','#E8D5B5','素面','寬鬆','針織','秋冬',2,3,2,'knit'],
  ['t4','黑色高領針織','top','黑','#1D1B22','素面','合身','針織','秋冬',2,3,2,'turtle'],
  ['b1','黑色直筒牛仔褲','bottoms','黑','#1D1B22','素面','直筒','丹寧','四季',3,2,2,'jeans'],
  ['b2','黑色喇叭褲','bottoms','黑','#1D1B22','素面','喇叭','西裝料','四季',2,2,3,'flare'],
  ['b3','灰色寬褲','bottoms','灰','#8A8A8E','素面','寬版','羊毛混紡','秋冬',3,3,2,'wide'],
  ['s1','黑色樂福鞋','shoes','黑','#1D1B22','素面','—','皮革','四季',1,2,3,'loafer'],
  ['s2','白色休閒鞋','shoes','白','#F7F5F0','素面','—','帆布','四季',3,1,1,'sneaker'],
  ['s3','棕色短靴','shoes','深棕','#6B3F26','素面','—','皮革','秋冬',2,3,2,'boot'],
  ['a1','棕色皮革肩背包','accessories','焦糖','#8A5530','素面','—','皮革','四季',2,2,2,'bag'],
  ['a2','黑色棒球帽','accessories','黑','#1D1B22','素面','—','棉','四季',3,1,1,'cap'],
  ['w1','卡其直筒褲','bottoms','卡其','#C8A878','素面','直筒','棉','四季',3,2,2,'jeans',null,true],
];

const out = items.map(([id,name,category,color,colorHex,pattern,fit,material,season,walk,warmth,formality,shape,stripe,wishlist]) => {
  const stripeSvg = stripe ? `<g clip-path="url(#c)" stroke="${stripe}" stroke-width="5"><path d="M0 32H100M0 46H100M0 60H100M0 74H100"/></g>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="200" height="200"><defs><clipPath id="c"><path d="${S[shape]}"/></clipPath></defs><path d="${S[shape]}" fill="${colorHex}"/>${stripeSvg}<path d="${S[shape]}" fill="none" stroke="#15111F" stroke-width="3" stroke-linejoin="round"/>${extra[shape] || extra[shape.replace(/Wide$/,'')] || ''}</svg>`;
  writeFileSync(`assets/items/${id}.svg`, svg);
  return { id, name, category, color, colorHex, pattern, fit, material, season, walk, warmth, formality, wishlist: !!wishlist, image: `assets/items/${id}.svg` };
});
writeFileSync('data/wardrobe.json', JSON.stringify({ version: 1, note: '示範衣櫃。walk/warmth/formality 為 1–3 分。', items: out }, null, 2));
console.log('items', out.length);
