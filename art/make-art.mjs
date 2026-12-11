// 產生 src/art.css：手繪風格的小插圖與圖示（單色線稿 + 淡色底），以 CSS mask 上色，跟著深淺色主題變。
// 修改圖案後執行：node art/make-art.mjs
import fs from 'node:fs';

// 讓線條有一點手繪的抖動
const ROUGH = '<filter id="r" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>';
const line = (box, body, w = 2.4) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${ROUGH}<g filter="url(#r)" fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
const fill = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${ROUGH}<g filter="url(#r)" fill="#000">${body}</g></svg>`;
const url = svg => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`;

/* ---------- 四個動作的圖示（48×48） ---------- */
const B = '0 0 48 48';
const icons = {
  // 轉成 PDF：兩張紙疊成一份，前面那張折角
  pdf: {
    fill: '<path d="M15 9 L30 8.5 L38.5 16.5 L38 40.5 L14.5 40 Z"/>',
    line: `<path d="M9 15 L8.5 44 L31 44.5"/><path d="M15 9 Q22 8.4 30 8.5 L38.5 16.5 Q38.2 28 38 40.5 Q26 40.6 14.5 40 Q14.6 24 15 9 Z"/>
      <path d="M30 8.8 L30.2 16.4 L38.2 16.4"/><path d="M19.5 24 L33 23.6"/><path d="M19.5 29.5 L33 29.2"/><path d="M19.5 35 L26 34.8"/>`,
  },
  // PDF 轉其他格式：一張紙變成一幅畫
  image: {
    fill: '<path d="M14 15 L42.5 14.5 L42 40.5 L13.5 41 Z"/>',
    line: `<path d="M6 30 L6.2 7 L26 6.8 L26.2 11"/><path d="M14 15 Q28 14.4 42.5 14.5 Q42.4 28 42 40.5 Q28 40.8 13.5 41 Q13.6 28 14 15 Z"/>
      <path d="M15.5 38 L23.5 27.5 L29 33.5 L33 29.5 L40.5 38"/><circle cx="34.5" cy="21.5" r="3.2"/>`,
  },
  // 壓縮：一個綁好的箱子，上面有往下壓的箭頭
  zip: {
    fill: '<path d="M8 19 L24 26 L40 19 L40 37 L24 44.5 L8 37 Z"/>',
    line: `<path d="M8 19 L24 12 L40 19 L40 37 Q32 41 24 44.5 Q16 41 8 37 Z"/><path d="M8.3 19.2 L24 26 L39.7 19.2"/><path d="M24 26 L24 44"/>
      <path d="M15.5 15.5 L32 22.8"/><path d="M24 2.5 L24 8.5"/><path d="M20.8 5.8 L24 9 L27.2 5.8"/>`,
  },
  // 解壓縮：打開的箱子，紙從裡面跳出來
  unzip: {
    fill: '<path d="M10 24 L24 30 L38 24 L38 39 L24 45 L10 39 Z"/><path d="M18.5 6 L30 6.5 L29.5 21 L18 20.5 Z"/>',
    line: `<path d="M10 24 L24 30 L38 24 L38 39 Q31 42.5 24 45 Q17 42.5 10 39 Z"/><path d="M24 30 L24 44.6"/>
      <path d="M10 24 L4 17.5"/><path d="M38 24 L44 17.5"/><path d="M10.5 23.6 L20 19"/><path d="M37.5 23.6 L28 19"/>
      <path d="M18.5 6 Q24 5.8 30 6.5 Q29.8 14 29.5 21"/><path d="M18.5 6.2 Q18.2 13 18 20.5"/><path d="M21.5 11 L27 11.2"/><path d="M21.5 15.5 L25.5 15.6"/>`,
  },
};

/* ---------- 空白拖放區的百寶箱（200×130） ---------- */
const H = '0 0 200 130';
const hero = {
  // 地上的影子
  shadow: fill(H, '<ellipse cx="100" cy="121" rx="66" ry="6"/>'),
  // 箱子與紙張的淡色底
  tint: fill(H, '<path d="M40 70 L30 40 Q100 31 170 40 L160 70 Z"/>'),
  front: fill(H, '<path d="M35 70 Q100 62 165 70 L157 117 Q100 121 43 117 Z"/>'),
  paper: fill(H, `<path d="M50 32 L92 25 L100 80 L58 87 Z"/><path d="M104 27 L146 33 L140 88 L98 82 Z"/>`),
  // 線稿
  line: line(H, `
    <path d="M40 68 L30 40 Q100 31 170 40 L160 68"/>
    <path d="M50 32 Q71 28 92 25 Q95 46 97 66"/><path d="M50 32 Q53 52 55.5 68"/><path d="M58 42 L86 37.5"/><path d="M60 50 L84 46.5"/><path d="M61.5 58 L78 55.5"/>
    <path d="M104 27 Q125 30 146 33 Q144 50 142.5 67"/><path d="M104 27 Q102 46 101 66"/><path d="M107 58 L116 47 L123 54 L127 50 L135 60"/><circle cx="129" cy="40.5" r="4"/>
    <path d="M36 70 Q100 62 164 70"/><path d="M36 70 Q100 75 164 70 L157 117 Q100 121 43 117 Z"/>
    <path d="M91 74 L109 74 L108.5 86 Q100 88 91.5 86 Z"/><path d="M100 79 L100 82"/>
    <path d="M62 96 Q68 95 74 96"/><path d="M126 96 Q132 95 138 96"/>`, 2.6),
  // 閃光與動態線（主色）
  spark: fill(H, `<path d="M158 10 L161 18 L169 21 L161 24 L158 32 L155 24 L147 21 L155 18 Z"/><path d="M40 14 L42 19 L47 21 L42 23 L40 28 L38 23 L33 21 L38 19 Z"/>
    <circle cx="176" cy="44" r="2.4"/><circle cx="25" cy="44" r="2"/>`),
};

/* ---------- 預覽區的提示：放大鏡看著一張紙（120×96） ---------- */
const P = '0 0 120 96';
const peek = {
  tint: fill(P, '<path d="M30 8 L72 8 L86 22 L86 86 L30 86 Z"/>'),
  line: line(P, `<path d="M30 8 Q50 7.6 72 8 L86 22 Q86.4 54 86 86 Q58 86.4 30 86 Q29.6 47 30 8 Z"/><path d="M72 8.3 L72 22 L85.7 22"/>
    <path d="M39 34 L70 33.6"/><path d="M39 43 L66 42.8"/><path d="M39 52 L58 51.8"/>
    <circle cx="80" cy="62" r="15"/><path d="M91 73 L104 86"/><path d="M73 55 Q76 51.5 81 51"/>`, 2.4),
};

const rules = [
  '/* 由 art/make-art.mjs 產生，請不要直接修改 */',
  /* 動作卡片：左邊放圖示 */
  '.action { padding-left: 82px; min-height: 80px; }',
  '.action::before, .action::after { content: ""; position: absolute; left: 14px; top: 50%; width: 56px; height: 56px; translate: 0 -50%; pointer-events: none; mask: var(--m) center / contain no-repeat; }',
  '.action::before { --m: var(--f); background: color-mix(in srgb, var(--accent) 22%, transparent); }',
  '.action::after { --m: var(--l); background: var(--ink); }',
  '.action:has(input:checked)::after { background: var(--accent); }',
  ...Object.entries(icons).map(([k, v]) => `.action:has(input[value="${k}"]) { --f: ${url(fill(B, v.fill))}; --l: ${url(line(B, v.line))}; }`),
  /* 空白拖放區的百寶箱 */
  '.hero { display: none; position: relative; width: 260px; height: 169px; margin: 0 auto -6px; }',
  '.drop.empty .hero { display: block; }',
  '.hero i { position: absolute; inset: 0; mask: var(--m) center / contain no-repeat; }',
  `.hero .h-shadow { --m: ${url(hero.shadow)}; background: var(--line); opacity: .6; }`,
  `.hero .h-tint { --m: ${url(hero.tint)}; background: color-mix(in srgb, var(--accent) 24%, var(--panel)); }`,
  `.hero .h-paper { --m: ${url(hero.paper)}; background: var(--panel); }`,
  `.hero .h-front { --m: ${url(hero.front)}; background: color-mix(in srgb, var(--accent) 24%, var(--panel)); }`,
  `.hero .h-line { --m: ${url(hero.line)}; background: var(--ink); }`,
  `.hero .h-spark { --m: ${url(hero.spark)}; background: var(--accent); }`,
  '@media (prefers-reduced-motion: no-preference) {',
  '  @keyframes hop { 0%, 100% { translate: 0 0; rotate: 0deg; } 40% { translate: 0 -8px; rotate: -2deg; } 70% { translate: 0 -2px; rotate: 1deg; } }',
  '  @keyframes twinkle { 0%, 100% { opacity: 1; scale: 1; } 50% { opacity: .35; scale: .92; } }',
  '  .hero .h-spark { animation: twinkle 2.6s ease-in-out infinite; transform-origin: 50% 40%; }',
  '  .drop.over .hero { animation: hop .7s ease-in-out infinite; }',
  '}',
  /* 預覽區的提示文字上方放小插圖 */
  '.pv-empty::before, .pv-empty::after { content: ""; display: block; width: 150px; height: 120px; margin: 0 auto 14px; mask: var(--m) center / contain no-repeat; }',
  `.pv-empty::before { --m: ${url(peek.tint)}; background: color-mix(in srgb, var(--accent) 16%, transparent); }`,
  `.pv-empty::after { --m: ${url(peek.line)}; background: var(--soft); order: -1; margin-top: -134px; }`,
  '.preview .pv-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; }',
  '.pv-empty::before { order: -2; }',
];
fs.writeFileSync(new URL('../src/art.css', import.meta.url), rules.join('\n') + '\n');
console.log('src/art.css', fs.statSync(new URL('../src/art.css', import.meta.url)).size, 'bytes');
