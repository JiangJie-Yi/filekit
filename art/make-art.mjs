// 產生插圖：介面綠色為主、奶油與炭灰為輔的扁平手繪風，元素少、留白多。全部是本專案原創圖案。
//   src/art.css        配色變數、動作圖示與預覽提示（CSS mask，跟著主題換色）
//   src/art-hero.svg   空白拖放區的百寶箱（內嵌 SVG，顏色用 CSS 變數）
//   src/art-logo.svg   左上角 LOGO（內嵌 SVG）
//   src/favicon.txt    分頁圖示（固定顏色）
// 修改後執行：node art/make-art.mjs，再 npm run build
import fs from 'node:fs';

const out = (name, text) => fs.writeFileSync(new URL(`../src/${name}`, import.meta.url), text);

// 線條只帶一點點起伏：看得出手畫，但乾淨不雜亂
const wobble = (id, k = 1.4) => `<filter id="${id}" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="1" seed="3"/><feDisplacementMap in="SourceGraphic" scale="${k}"/></filter>`;
const INK = 'stroke-linecap="round" stroke-linejoin="round"';

/* ---------- 配色（淺色／深色） ---------- */
const palette = `
:root { --art-main: #2f8f6b; --art-band: #1f5f47; --art-wood: #3b8768; --art-soft: #a9d8c4; --cream: #f3eee2; --paper: #fffdf7; --char: #1f2925; --art-bg: #e3f0ea; }
:root[data-theme=dark] { --art-main: #4cae8b; --art-band: #285f4b; --art-wood: #3a8a6d; --art-soft: #2d6553; --cream: #d6d1c4; --paper: #e5e2d8; --char: #151d1a; --art-bg: #1f2c27; }
@media (prefers-color-scheme: dark) { :root:not([data-theme=light]) { --art-main: #4cae8b; --art-band: #285f4b; --art-wood: #3a8a6d; --art-soft: #2d6553; --cream: #d6d1c4; --paper: #e5e2d8; --char: #151d1a; --art-bg: #1f2c27; } }`;

/* ---------- 百寶箱：用了很久的舊木箱（畫在 30…220 × 14…160），紙張輕輕浮動、閃光、灰塵往上飄 ---------- */
const STAR = (x, y, r) => `M${x} ${y - r} Q${x + r * .18} ${y - r * .18} ${x + r} ${y} Q${x + r * .18} ${y + r * .18} ${x} ${y + r} Q${x - r * .18} ${y + r * .18} ${x - r} ${y} Q${x - r * .18} ${y - r * .18} ${x} ${y - r} Z`;
const hero = `<svg class="hero" viewBox="30 14 190 146" aria-hidden="true" focusable="false"><defs>${wobble('aw', 1.6)}</defs>
<path fill="var(--art-bg)" d="M38 92 C30 52 70 20 122 22 C176 24 214 52 206 98 C200 136 160 150 116 148 C70 146 44 128 38 92 Z"/>
<ellipse cx="120" cy="153" rx="68" ry="5.5" fill="var(--char)" opacity=".14"/>
<g filter="url(#aw)" stroke="var(--char)" stroke-width="3.2" ${INK}>
  <path fill="var(--art-soft)" d="M62 88 L55 50 Q120 37 185 50 L178 88 Z"/>
  <path fill="none" stroke-width="2" d="M58 68 Q120 57 182 68"/>
  <path fill="var(--art-band)" stroke-width="2.4" d="M74 86 L69 46.5 L79 45 L84 86 Z M156 86 L161 45 L171 46.5 L166 86 Z"/>
  <g class="h-p1"><g transform="rotate(-5 104 60)">
    <path fill="var(--paper)" d="M80 98 L84 28 L126 31 L123 98 Z"/>
    <path fill="none" stroke-width="2.6" d="M93 43 L116 44.5 M92 52.5 L114 54 M91.5 62 L106 63"/>
  </g></g>
  <g class="h-p2"><g transform="rotate(6 142 62)">
    <path fill="var(--paper)" d="M120 98 L124 36 L164 39 L163 98 Z"/>
    <circle cx="151" cy="51" r="5" fill="var(--art-main)" stroke="none"/>
    <path fill="var(--art-soft)" stroke="none" d="M128 77 L139 61 L147 70 L152 65 L160 77 Z"/>
  </g></g>
  <path fill="var(--art-wood)" d="M58 87 Q120 79 182 87 L175 144 Q120 150 65 144 Z"/>
  <path fill="var(--art-band)" stroke-width="2.6" d="M58 87 Q120 79 182 87 L181 97 Q120 90 59 97 Z"/>
  <path fill="none" stroke-width="2" d="M62 116 Q92 112 108 113.5 M132 113 Q160 112 178.5 115.5 M64.5 131 Q120 126 177 131"/>
  <path fill="var(--art-band)" stroke-width="2.6" d="M75 96 L86 95 L86.5 146 L76.5 145.5 Z M154 95 L165 96 L163.5 145.5 L153.5 146 Z"/>
  <path fill="var(--cream)" stroke-width="2.6" d="M109 92 L131 92 L130 111 Q120 115 110 111 Z"/>
  <circle cx="120" cy="99.5" r="2.6" fill="var(--char)" stroke="none"/><path d="M120 101 L120 106" stroke-width="2.4"/>
  <ellipse cx="99" cy="125" rx="4.5" ry="2" fill="none" stroke-width="1.6"/>
  <path fill="none" stroke-width="2" d="M140 142 L149 133 M147 142.5 L155 134.5 M154 142 L160 136"/>
</g>
<g fill="var(--cream)"><circle cx="81" cy="101" r="1.7"/><circle cx="81.5" cy="139" r="1.7"/><circle cx="159.5" cy="101" r="1.7"/><circle cx="158.5" cy="139" r="1.7"/></g>
<path fill="none" stroke="var(--cream)" stroke-width="1.6" stroke-linecap="round" opacity=".55" d="M134 121 L146 118.5 M137 125.5 L145 124 M94 137 L103 135.5"/>
<path class="h-s h-s1" fill="var(--art-main)" d="${STAR(197, 36, 10)}"/><path class="h-s h-s2" fill="var(--art-main)" d="${STAR(46, 40, 7)}"/>
<g fill="var(--art-soft)"><circle class="h-m h-m1" cx="186" cy="80" r="2.2"/><circle class="h-m h-m2" cx="54" cy="80" r="1.8"/><circle class="h-m h-m3" cx="200" cy="104" r="1.6"/></g>
</svg>`;

/* ---------- LOGO：綠色手繪方塊上，交叉的鎚子與扳手（奶油色剪影） ---------- */
const HAM = 'M14 6.5 Q14 4 16.5 4 L31.5 4 Q34 4 34 6.5 L34 12.5 Q34 15 31.5 15 L16.5 15 Q14 15 14 12.5 Z M21.5 15 L21.5 41 Q21.5 44 24 44 Q26.5 44 26.5 41 L26.5 15 Z';
const WRENCH = 'M20.5 3 L20.5 9 L27.5 9 L27.5 3 Q33 5.5 33 11 Q33 16 27.5 18 L27.5 35 Q31.5 37 31.5 41 Q31.5 46 24 46 Q16.5 46 16.5 41 Q16.5 37 20.5 35 L20.5 18 Q15 16 15 11 Q15 5.5 20.5 3 Z';
const BLOB = 'M5 10 Q4.5 4.5 11 4 Q24 2.6 37 4 Q43.5 4.6 44 11 Q45.4 24 44 37 Q43.5 43.6 37 44 Q24 45.4 11 44 Q4.6 43.5 4 37 Q2.8 24 5 10 Z';
const Z = 'translate(24 24.5) scale(.66) translate(-24 -24)';
const tools = (bg, fg) => `<g transform="${Z} rotate(-45 24 24)"><path fill="${fg}" d="${HAM}"/></g>
<g transform="${Z} rotate(45 24 24)"><path fill="${fg}" stroke="${bg}" stroke-width="4.5" stroke-linejoin="round" paint-order="stroke" d="${WRENCH}"/><circle cx="24" cy="41" r="2" fill="${bg}"/></g>`;
const logoBody = (bg, fg, id) => `<defs>${wobble(id, 1.2)}</defs><g filter="url(#${id})"><path fill="${bg}" d="${BLOB}"/>${tools(bg, fg)}</g>`;
const logo = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${logoBody('var(--art-main)', 'var(--cream)', 'lw')}</svg>`;
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${logoBody('#0b6b50', '#f3eee2', 'f')}</svg>`;

/* ---------- 動作圖示與預覽提示（CSS mask：一層色塊、一層線） ---------- */
const maskSvg = (box, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${wobble('r', 1.4)}<g filter="url(#r)">${body}</g></svg>`;
const line = (box, body, w = 2.6) => maskSvg(box, `<g fill="none" stroke="#000" stroke-width="${w}" ${INK}>${body}</g>`);
const fill = (box, body) => maskSvg(box, `<g fill="#000">${body}</g>`);
const url = svg => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`;

const B = '0 0 48 48';
const icons = {
  // 轉成 PDF：疊起來的兩張紙
  pdf: {
    fill: '<path d="M15 9 L30 8.5 L38.5 16.5 L38 40.5 L14.5 40 Z"/>',
    line: '<path d="M9 15 L8.5 44 L31 44.5"/><path d="M15 9 Q22 8.4 30 8.5 L38.5 16.5 Q38.2 28 38 40.5 Q26 40.6 14.5 40 Q14.6 24 15 9 Z"/><path d="M30 8.8 L30.2 16.4 L38.2 16.4"/><path d="M20 25 L32 24.7"/><path d="M20 31.5 L28 31.3"/>',
  },
  // 轉成其他格式：一張紙變成一幅畫
  image: {
    fill: '<circle cx="33.5" cy="22.5" r="3.6"/><path d="M15.5 38 L23.5 27.5 L29 33.5 L33 29.5 L40.5 38 Z"/>',
    line: '<path d="M6 30 L6.2 7 L26 6.8 L26.2 11"/><path d="M14 15 Q28 14.4 42.5 14.5 Q42.4 28 42 40.5 Q28 40.8 13.5 41 Q13.6 28 14 15 Z"/>',
  },
  // 壓縮：綁好的箱子
  zip: {
    fill: '<path d="M8 19 L24 26 L40 19 L40 37 L24 44.5 L8 37 Z"/>',
    line: '<path d="M8 19 L24 12 L40 19 L40 37 Q32 41 24 44.5 Q16 41 8 37 Z"/><path d="M8.3 19.2 L24 26 L39.7 19.2"/><path d="M24 26 L24 44"/><path d="M24 2.5 L24 8.5"/><path d="M20.8 5.8 L24 9 L27.2 5.8"/>',
  },
  // 解壓縮：打開的箱子，紙跳出來
  unzip: {
    fill: '<path d="M10 24 L24 30 L38 24 L38 39 L24 45 L10 39 Z"/>',
    line: '<path d="M10 24 L24 30 L38 24 L38 39 Q31 42.5 24 45 Q17 42.5 10 39 Z"/><path d="M24 30 L24 44.6"/><path d="M10 24 L4 17.5"/><path d="M38 24 L44 17.5"/><path d="M17.5 4 Q24 3.6 30.5 4.4 Q30.2 12 29.8 20 Q23.5 20.4 17 19.8 Q17.1 12 17.5 4 Z"/><path d="M20.8 9.5 L27 9.7"/><path d="M20.8 14 L25.2 14.1"/>',
  },
  // 影片轉檔：播放鍵的畫面，下面一個箭頭
  vconv: {
    fill: '<path d="M8 13 L40 12.5 L40.5 36 L8.5 36.5 Z"/>',
    line: '<path d="M8 13 Q24 12.4 40 12.5 Q40.4 24 40.5 36 Q24 36.6 8.5 36.5 Q8.2 25 8 13 Z"/><path d="M20.5 19 L30 24.5 L20.5 30 Z"/><path d="M12 42 L36 41.8"/><path d="M31.5 38.6 L36 41.8 L31.5 45"/>',
  },
  // 轉成音檔：音符
  aconv: {
    fill: '<circle cx="15" cy="35" r="5.5"/><circle cx="33" cy="31" r="5.5"/>',
    line: '<circle cx="15" cy="35" r="5.5"/><circle cx="33" cy="31" r="5.5"/><path d="M20.5 35 L20.5 11 Q29 8.8 38.5 7 L38.5 31"/><path d="M20.5 17.5 L38.5 13.5"/>',
  },
  // 剪一段：剪刀剪底片
  clip: {
    fill: '<path d="M6 30 L42 29.5 L42 40 L6 40.5 Z"/>',
    line: '<path d="M6 30 Q24 29.6 42 29.5 L42 40 Q24 40.4 6 40.5 Z"/><path d="M18 30 L18 40.3"/><path d="M30 29.7 L30 40.2"/><circle cx="12" cy="9.5" r="4"/><circle cx="12" cy="21.5" r="4"/><path d="M15.5 11.5 L36 21"/><path d="M15.5 19.5 L36 10"/>',
  },
  // 轉成 GIF：疊在一起的幾格畫面
  gif: {
    fill: '<path d="M16 18 L42 17.5 L42.5 40 L16.5 40.5 Z"/>',
    line: '<path d="M16 18 Q29 17.6 42 17.5 Q42.3 29 42.5 40 Q29 40.4 16.5 40.5 Q16.2 29 16 18 Z"/><path d="M11 34 L10.8 12.5 L35 12.2"/><path d="M5.5 28 L5.3 7 L28 6.8"/><path d="M25.5 24.5 L33.5 29 L25.5 33.5 Z"/>',
  },
  // 擷取畫面：相機
  frame: {
    fill: '<path d="M6 16 L42 15.5 L42.5 39 L6.5 39.5 Z"/>',
    line: '<path d="M6 16 Q24 15.5 42 15.5 Q42.3 27 42.5 39 Q24 39.5 6.5 39.5 Q6.2 28 6 16 Z"/><path d="M16 15.8 L19 10 L29 9.8 L32 15.6"/><circle cx="24" cy="27.5" r="7"/><path d="M36 21 L38 21"/>',
  },
};
const P = '0 0 120 96';
const peek = {
  fill: fill(P, '<path d="M34 12 L72 12 L84 24 L84 82 L34 82 Z"/>'),
  line: line(P, '<path d="M30 8 Q50 7.6 72 8 L86 22 Q86.4 54 86 86 Q58 86.4 30 86 Q29.6 47 30 8 Z"/><path d="M72 8.3 L72 22 L85.7 22"/><path d="M40 36 L66 35.6"/><path d="M40 46 L58 45.8"/><circle cx="80" cy="64" r="14"/><path d="M90 74 L102 86"/>', 3),
};

const rules = [
  '/* 由 art/make-art.mjs 產生，請不要直接修改 */',
  palette.trim(),
  /* 動作卡片：左邊放圖示 */
  '.action { padding-left: 82px; min-height: 80px; }',
  '.action::before, .action::after { content: ""; position: absolute; left: 14px; top: 50%; width: 56px; height: 56px; translate: 0 -50%; pointer-events: none; mask: var(--m) center / contain no-repeat; }',
  '.action::before { --m: var(--f); background: var(--art-soft); translate: 2px calc(-50% + 2px); }',
  '.action::after { --m: var(--l); background: var(--ink); }',
  '.action:has(input:checked)::before { background: var(--art-main); }',
  ...Object.entries(icons).map(([k, v]) => `.action:has(input[value="${k}"]) { --f: ${url(fill(B, v.fill))}; --l: ${url(line(B, v.line))}; }`),
  /* 左上角 LOGO */
  'h1 { display: flex; align-items: center; gap: 10px; }',
  '.logo { flex: none; width: 40px; height: 40px; }',
  'h1 .en { margin-left: -4px; }',
  /* 空白拖放區的百寶箱 */
  '.hero { display: none; width: 250px; height: 192px; max-width: 100%; }',
  '.drop.empty .hero { display: block; }',
  '@media (prefers-reduced-motion: no-preference) {',
  '  @keyframes hop { 0%, 100% { translate: 0 0; rotate: 0deg; } 40% { translate: 0 -8px; rotate: -2deg; } 70% { translate: 0 -2px; rotate: 1deg; } }',
  '  .drop.over .hero { animation: hop .7s ease-in-out infinite; }',
  '  @keyframes bob { 0%, 100% { translate: 0 0; } 50% { translate: 0 -5px; } }',
  '  @keyframes twinkle { 0%, 100% { opacity: 1; scale: 1; } 50% { opacity: .25; scale: .55; } }',
  '  @keyframes mote { 0% { translate: 0 6px; opacity: 0; } 30% { opacity: .9; } 100% { translate: 0 -26px; opacity: 0; } }',
  '  .hero .h-p1 { animation: bob 3.2s ease-in-out infinite; }',
  '  .hero .h-p2 { animation: bob 3.2s ease-in-out -1.6s infinite; }',
  '  .hero .h-s { transform-box: fill-box; transform-origin: center; animation: twinkle 2.6s ease-in-out infinite; }',
  '  .hero .h-s2 { animation-delay: -1.3s; }',
  '  .hero .h-m { animation: mote 4.2s linear infinite; }',
  '  .hero .h-m2 { animation-delay: -1.4s; } .hero .h-m3 { animation-delay: -2.8s; }',
  '}',
  /* 預覽區的提示文字上方放小插圖 */
  '.pv-empty::before, .pv-empty::after { content: ""; display: block; width: 150px; height: 120px; margin: 0 auto 14px; mask: var(--m) center / contain no-repeat; }',
  `.pv-empty::before { --m: ${url(peek.fill)}; background: color-mix(in srgb, var(--art-soft) 55%, transparent); order: -2; }`,
  `.pv-empty::after { --m: ${url(peek.line)}; background: var(--soft); order: -1; margin-top: -134px; }`,
  '.preview .pv-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; }',
];

/* ---------- 資料轉換與小工具：動作圖示與「小工具」按鈕 ---------- */
const dataIcons = {
  // 表格互轉：試算表加上來回的箭頭
  table: {
    fill: '<path d="M6 9 L33 8.5 L33.5 38 L6.5 38.5 Z"/>',
    line: '<path d="M6 9 Q19.5 8.6 33 8.5 Q33.3 23 33.5 38 Q20 38.4 6.5 38.5 Q6.2 24 6 9 Z"/><path d="M6.2 17 L33.2 16.6"/><path d="M6.3 27.5 L33.3 27.2"/><path d="M16 9 L16.3 38.3"/><path d="M38 14 L44.5 14"/><path d="M41.5 11 L44.5 14 L41.5 17"/><path d="M44.5 33.5 L38 33.5"/><path d="M41 30.5 L38 33.5 L41 36.5"/>',
  },
  // Markdown：紙上的 M 與往下的箭頭
  md: {
    fill: '<path d="M6 12 L42 11.5 L42.5 37 L6.5 37.5 Z"/>',
    line: '<path d="M6 12 Q24 11.6 42 11.5 Q42.3 24 42.5 37 Q24 37.4 6.5 37.5 Q6.2 25 6 12 Z"/><path d="M13 31 L13 18.5 L18.5 25 L24 18.5 L24 31"/><path d="M33 18.5 L33 30.5"/><path d="M29 26.5 L33 30.8 L37 26.5"/>',
  },
  // 字型：大寫 A 旁邊一個小寫 a
  font: {
    fill: '<path d="M10.5 40 L19 13 L27.5 40 Z"/>',
    line: '<path d="M7 41 L19 8 L31 41"/><path d="M11.5 29.5 L26.5 29.5"/><circle cx="37" cy="35" r="5"/><path d="M42.2 28.5 L42.2 41"/>',
  },
};
const toolIcons = {
  // 校驗碼：文件上的 # 號
  hash: {
    fill: '<path d="M11 6 L30 5.5 L38.5 14 L38 43 L11.5 43 Z"/>',
    line: '<path d="M11 6 Q20 5.6 30 5.5 L38.5 14 Q38.3 28 38 43 Q25 43.3 11.5 43 Q11.2 25 11 6 Z"/><path d="M30 5.8 L30.2 14 L38.3 14"/><path d="M21 20 L18.5 37"/><path d="M29 20 L26.5 37"/><path d="M16 25.5 L32 25.5"/><path d="M15 31.5 L31 31.5"/>',
  },
  // QR Code 產生：三個定位方塊與幾個小格
  qrgen: {
    fill: '<path d="M9.5 9.5 L15 9.5 L15 15 L9.5 15 Z M33 9.5 L38.5 9.5 L38.5 15 L33 15 Z M9.5 33 L15 33 L15 38.5 L9.5 38.5 Z M32 32 L37 32 L37 37 L32 37 Z"/>',
    line: '<path d="M5.5 5.5 L19 5.5 L19 19 L5.5 19 Z"/><path d="M29 5.5 L42.5 5.5 L42.5 19 L29 19 Z"/><path d="M5.5 29 L19 29 L19 42.5 L5.5 42.5 Z"/><path d="M29 29 L29 42.5"/><path d="M42.5 29 L42.5 42.5 L36 42.5"/><path d="M24 6 L24 13"/><path d="M24 20 L24 26 L6 26"/>',
  },
  // QR Code 讀取：掃描框與中間的掃描線
  qrscan: {
    fill: '<path d="M13 13 L21 13 L21 21 L13 21 Z M27 13 L35 13 L35 21 L27 21 Z M13 27 L21 27 L21 35 L13 35 Z M28 28 L34 28 L34 34 L28 34 Z"/>',
    line: '<path d="M5 15 L5 5 L15 5"/><path d="M33 5 L43 5 L43 15"/><path d="M43 33 L43 43 L33 43"/><path d="M15 43 L5 43 L5 33"/><path d="M3 24 L45 24"/>',
  },
};
rules.push(
  ...Object.entries(dataIcons).map(([k, v]) => `.action:has(input[value="${k}"]) { --f: ${url(fill(B, v.fill))}; --l: ${url(line(B, v.line))}; }`),
  '.toolbtn::before, .toolbtn::after { content: ""; position: absolute; left: 12px; top: 50%; width: 40px; height: 40px; translate: 0 -50%; pointer-events: none; mask: var(--m) center / contain no-repeat; }',
  '.toolbtn::before { --m: var(--f); background: var(--art-soft); translate: 2px calc(-50% + 2px); }',
  '.toolbtn::after { --m: var(--l); background: var(--ink); }',
  '.toolbtn[aria-expanded=true]::before { background: var(--art-main); }',
  ...Object.entries(toolIcons).map(([k, v]) => `.toolbtn[data-tool="${k}"] { --f: ${url(fill(B, v.fill))}; --l: ${url(line(B, v.line))}; }`),
);

out('art.css', rules.join('\n') + '\n');
out('art-hero.svg', hero.replace(/\n\s*/g, '') + '\n');
out('art-logo.svg', logo.replace(/\n\s*/g, '') + '\n');
out('favicon.txt', `data:image/svg+xml,${encodeURIComponent(favicon.replace(/\n\s*/g, ''))}`);
console.log('art: css, hero, logo, favicon');
