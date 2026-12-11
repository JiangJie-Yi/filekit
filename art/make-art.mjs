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
:root { --art-main: #2f8f6b; --art-soft: #a9d8c4; --cream: #f3eee2; --paper: #fffdf7; --char: #1f2925; --art-bg: #e3f0ea; }
:root[data-theme=dark] { --art-main: #4cae8b; --art-soft: #2d6553; --cream: #d6d1c4; --paper: #e5e2d8; --char: #151d1a; --art-bg: #1f2c27; }
@media (prefers-color-scheme: dark) { :root:not([data-theme=light]) { --art-main: #4cae8b; --art-soft: #2d6553; --cream: #d6d1c4; --paper: #e5e2d8; --char: #151d1a; --art-bg: #1f2c27; } }`;

/* ---------- 百寶箱（畫在 30…220 × 14…160） ---------- */
const hero = `<svg class="hero" viewBox="30 14 190 146" aria-hidden="true" focusable="false"><defs>${wobble('aw', 1.6)}</defs>
<path fill="var(--art-bg)" d="M38 92 C30 52 70 20 122 22 C176 24 214 52 206 98 C200 136 160 150 116 148 C70 146 44 128 38 92 Z"/>
<ellipse cx="120" cy="152" rx="70" ry="6" fill="var(--char)" opacity=".12"/>
<g filter="url(#aw)" stroke="var(--char)" stroke-width="3.2" ${INK}>
  <path fill="var(--art-soft)" d="M66 84 L58 52 Q120 42 182 52 L174 84 Z"/>
  <path fill="var(--paper)" d="M78 72 L86 26 L128 32 L122 80 Z" transform="rotate(-4 104 54)"/>
  <path fill="none" d="M92 42 L118 46 M90 52 L114 55.5 M89 62 L106 64.5" transform="rotate(-4 104 54)"/>
  <path fill="var(--paper)" d="M118 80 L124 34 L164 38 L162 84 Z" transform="rotate(5 140 60)"/>
  <circle cx="150" cy="50" r="5" fill="var(--art-main)" stroke="none" transform="rotate(5 140 60)"/>
  <path fill="var(--art-soft)" stroke="none" d="M128 74 L140 58 L148 67 L153 62 L160 74 Z" transform="rotate(5 140 60)"/>
  <path fill="var(--art-main)" d="M60 84 Q120 76 180 84 L172 142 Q120 148 68 142 Z"/>
  <path fill="var(--cream)" d="M110 86 L130 86 L129 102 Q120 105 111 102 Z"/>
</g>
<circle cx="200" cy="44" r="4" fill="var(--art-main)"/><circle cx="40" cy="60" r="3" fill="var(--art-soft)"/><circle cx="212" cy="118" r="2.5" fill="var(--art-soft)"/>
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
  '}',
  /* 預覽區的提示文字上方放小插圖 */
  '.pv-empty::before, .pv-empty::after { content: ""; display: block; width: 150px; height: 120px; margin: 0 auto 14px; mask: var(--m) center / contain no-repeat; }',
  `.pv-empty::before { --m: ${url(peek.fill)}; background: color-mix(in srgb, var(--art-soft) 55%, transparent); order: -2; }`,
  `.pv-empty::after { --m: ${url(peek.line)}; background: var(--soft); order: -1; margin-top: -134px; }`,
  '.preview .pv-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; }',
];

out('art.css', rules.join('\n') + '\n');
out('art-hero.svg', hero.replace(/\n\s*/g, '') + '\n');
out('art-logo.svg', logo.replace(/\n\s*/g, '') + '\n');
out('favicon.txt', `data:image/svg+xml,${encodeURIComponent(favicon.replace(/\n\s*/g, ''))}`);
console.log('art: css, hero, logo, favicon');
