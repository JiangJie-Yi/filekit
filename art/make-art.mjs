// 產生插圖：介面綠色為主、奶油與炭灰為輔的扁平手繪風，元素少、留白多。全部是本專案原創圖案。
//   src/styles/art.css        配色變數、動作圖示與預覽提示（CSS mask，跟著主題換色）
//   src/styles/art-hero.svg   空白拖放區的百寶箱（內嵌 SVG，顏色用 CSS 變數）
//   src/styles/art-logo.svg   左上角 LOGO（內嵌 SVG）
//   src/styles/favicon.txt    分頁圖示（固定顏色）
// 修改後執行：node art/make-art.mjs，再 npm run build
import fs from 'node:fs';

const out = (name, text) => fs.writeFileSync(new URL(`../src/styles/${name}`, import.meta.url), text);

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
  <g class="h-box"><path fill="var(--art-soft)" d="M62 88 L55 50 Q120 37 185 50 L178 88 Z"/>
  <path fill="none" stroke-width="2" d="M58 68 Q120 57 182 68"/>
  <path fill="var(--art-band)" stroke-width="2.4" d="M74 86 L69 46.5 L79 45 L84 86 Z M156 86 L161 45 L171 46.5 L166 86 Z"/>
  </g><g class="h-files"><g class="h-p1"><g transform="rotate(-5 104 60)">
    <path fill="var(--paper)" d="M80 98 L84 28 L126 31 L123 98 Z"/>
    <path fill="none" stroke-width="2.6" d="M93 43 L116 44.5 M92 52.5 L114 54 M91.5 62 L106 63"/>
  </g></g>
  <g class="h-p2"><g transform="rotate(6 142 62)">
    <path fill="var(--paper)" d="M120 98 L124 36 L164 39 L163 98 Z"/>
    <circle cx="151" cy="51" r="5" fill="var(--art-main)" stroke="none"/>
    <path fill="var(--art-soft)" stroke="none" d="M128 77 L139 61 L147 70 L152 65 L160 77 Z"/>
  </g></g>
  </g><g class="h-box">
  <path fill="var(--art-wood)" d="M58 87 Q120 79 182 87 L175 144 Q120 150 65 144 Z"/>
  <path fill="var(--art-band)" stroke-width="2.6" d="M58 87 Q120 79 182 87 L181 97 Q120 90 59 97 Z"/>
  <path fill="none" stroke-width="2" d="M62 116 Q92 112 108 113.5 M132 113 Q160 112 178.5 115.5 M64.5 131 Q120 126 177 131"/>
  <path fill="var(--art-band)" stroke-width="2.6" d="M75 96 L86 95 L86.5 146 L76.5 145.5 Z M154 95 L165 96 L163.5 145.5 L153.5 146 Z"/>
  <path fill="var(--cream)" stroke-width="2.6" d="M109 92 L131 92 L130 111 Q120 115 110 111 Z"/>
  <circle cx="120" cy="99.5" r="2.6" fill="var(--char)" stroke="none"/><path d="M120 101 L120 106" stroke-width="2.4"/>
  <ellipse cx="99" cy="125" rx="4.5" ry="2" fill="none" stroke-width="1.6"/>
  <path fill="none" stroke-width="2" d="M140 142 L149 133 M147 142.5 L155 134.5 M154 142 L160 136"/>
</g></g>
<g fill="var(--cream)"><circle cx="81" cy="101" r="1.7"/><circle cx="81.5" cy="139" r="1.7"/><circle cx="159.5" cy="101" r="1.7"/><circle cx="158.5" cy="139" r="1.7"/></g>
<path fill="none" stroke="var(--cream)" stroke-width="1.6" stroke-linecap="round" opacity=".55" d="M134 121 L146 118.5 M137 125.5 L145 124 M94 137 L103 135.5"/>
<path class="h-s h-s1" fill="var(--art-main)" d="${STAR(197, 36, 10)}"/><path class="h-s h-s2" fill="var(--art-main)" d="${STAR(46, 40, 7)}"/>
<g fill="var(--art-soft)"><circle class="h-m h-m1" cx="186" cy="80" r="2.2"/><circle class="h-m h-m2" cx="54" cy="80" r="1.8"/><circle class="h-m h-m3" cx="200" cy="104" r="1.6"/></g>
</svg>`;

/* ---------- LOGO：綠色鵝卵石形底，上面一個打開的百寶箱——蓋子掀起、紙張探出頭、旁邊一顆閃光。
   炭灰色手繪線條＋奶油色塊，跟拖放區的百寶箱同一套畫法 ---------- */
const BLOB = 'M6.5 17 C6 9 14 4.5 23 4.5 C33.5 4.5 43 9 43.5 19 C44 30 42 40.5 32 43.5 C23 46 11 45 6.5 37.5 C3.8 32.5 7 24.5 6.5 17 Z';
const logoBody = (c, id, small = false) => `<defs>${wobble(id, 1)}</defs><g filter="url(#${id})">
<path fill="${c.main}" d="${BLOB}"/>
<g stroke="${c.char}" stroke-width="${small ? 2.4 : 2}" ${INK}>
  <path fill="${c.cream}" transform="rotate(8 25 20)" d="M17 26 L18.5 11 L31 12 L30.5 26 Z"/>
  ${small ? '' : `<path fill="none" transform="rotate(8 25 20)" d="M21.5 15.5 L27.5 16 M21.3 19 L26 19.3"/>`}
  <path fill="${c.cream}" d="M10.5 27 L37.5 27 L36 39.5 Q24 41.5 12 39.5 Z"/>
  <path fill="${c.soft}" d="M9.5 27 L38.5 27 L38 31 L10 31 Z"/>
  <path fill="${c.soft}" transform="rotate(-14 22 21)" d="M8 19.5 L36 19.5 L35.5 24 L8.5 24 Z"/>
  <path fill="${c.char}" d="M22 31 L26 31 L25.6 34.5 Q24 35.3 22.4 34.5 Z"/>
</g>
<path fill="${c.cream}" stroke="${c.char}" stroke-width="1.5" ${INK} d="${STAR(37.5, 10.5, 4.6)}"/></g>`;
const logo = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${logoBody({ main: 'var(--art-main)', soft: 'var(--art-soft)', cream: 'var(--cream)', char: 'var(--char)' }, 'lw')}</svg>`;
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${logoBody({ main: '#2f8f6b', soft: '#a9d8c4', cream: '#f3eee2', char: '#1f2925' }, 'f', true)}</svg>`;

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
  // 影音編輯：畫面加上滑桿
  edit: {
    fill: '<path d="M7 9 L41 8.5 L41.5 30 L7.5 30.5 Z"/>',
    line: '<path d="M7 9 Q24 8.5 41 8.5 Q41.3 19 41.5 30 Q24 30.6 7.5 30.5 Q7.2 20 7 9 Z"/><path d="M20 14 L28 19.5 L20 25 Z"/><path d="M7 37.5 L41 37.2"/><path d="M7 44 L41 43.8"/><circle cx="16" cy="37.4" r="2.6"/><circle cx="31" cy="43.9" r="2.6"/>',
  },
  // 擷取畫面：相機
  frame: {
    fill: '<path d="M6 16 L42 15.5 L42.5 39 L6.5 39.5 Z"/>',
    line: '<path d="M6 16 Q24 15.5 42 15.5 Q42.3 27 42.5 39 Q24 39.5 6.5 39.5 Q6.2 28 6 16 Z"/><path d="M16 15.8 L19 10 L29 9.8 L32 15.6"/><circle cx="24" cy="27.5" r="7"/><path d="M36 21 L38 21"/>',
  },
  // 3D 格式互轉：方塊，下面一個轉過去的箭頭
  m3conv: {
    fill: '<path d="M22 6 L35.5 13.2 L35.5 28.8 L22 36 L8.5 28.8 L8.5 13.2 Z"/>',
    line: '<path d="M22 6 Q29 9.5 35.5 13.2 Q35.7 21 35.5 28.8 Q29 32.6 22 36 Q15 32.6 8.5 28.8 Q8.3 21 8.5 13.2 Q15 9.5 22 6 Z"/><path d="M8.8 13.4 L22 20.6 L35.2 13.4"/><path d="M22 20.6 L22 35.6"/><path d="M8 41 Q24 47 40.5 40.5"/><path d="M35.5 38.2 L40.8 40.4 L37.6 45"/>',
  },
  // 3D 轉圖片：畫框裡一個方塊
  m3img: {
    fill: '<path d="M24 12.5 L33.5 17.6 L33.5 28.6 L24 33.7 L14.5 28.6 L14.5 17.6 Z"/>',
    line: '<path d="M6 8 Q24 7.5 42 8 Q42.4 24 42 40 Q24 40.5 6 40 Q5.6 24 6 8 Z"/><path d="M24 12.5 L33.5 17.6 L33.5 28.6 L24 33.7 L14.5 28.6 L14.5 17.6 Z"/><path d="M14.8 17.8 L24 22.8 L33.2 17.8"/><path d="M24 22.8 L24 33.4"/>',
  },
  // 3D 縮放：方塊下面一把尺
  m3size: {
    fill: '<path d="M24 3.5 L36 10 L36 23.5 L24 30 L12 23.5 L12 10 Z"/>',
    line: '<path d="M24 3.5 Q30 6.6 36 10 Q36.2 17 36 23.5 Q30 27 24 30 Q18 27 12 23.5 Q11.8 17 12 10 Q18 6.6 24 3.5 Z"/><path d="M12.3 10.2 L24 16.6 L35.7 10.2"/><path d="M24 16.6 L24 29.7"/><path d="M5 36 Q24 35.6 43 35.6 L43 43.6 Q24 43.8 5 44 Z"/><path d="M11 36 L11 39.6 M17 35.9 L17 38.4 M23 35.8 L23 39.6 M29 35.7 L29 38.4 M35 35.7 L35 39.6"/>',
  },
};
// 進階 PDF 的動作圖示
const PAGE = 'M12 8 Q22 7.6 30 8 L37 15 Q37.3 28 37 41 Q24 41.4 12.5 41 Q12.2 25 12 8 Z';
Object.assign(icons, {
  // 壓縮 PDF：上下兩個箭頭把紙往中間壓
  compress: {
    fill: '<path d="M13 15 L35 14.6 L35.4 33 L13.4 33.4 Z"/>',
    line: '<path d="M13 15 Q24 14.5 35 14.6 Q35.3 24 35.4 33 Q24 33.6 13.4 33.4 Q13.1 24 13 15 Z"/><path d="M18 21.5 L30 21.3"/><path d="M18 27 L26 26.9"/><path d="M24 2.5 L24 10"/><path d="M20.4 6.8 L24 10.4 L27.6 6.8"/><path d="M24 45.5 L24 38"/><path d="M20.4 41.2 L24 37.6 L27.6 41.2"/>',
  },
  // 加上密碼：鎖上的鎖頭
  protect: {
    fill: '<path d="M11 22 L37 21.6 L37.5 43 L11.5 43.4 Z"/>',
    line: '<path d="M11 22 Q24 21.4 37 21.6 Q37.4 32 37.5 43 Q24 43.6 11.5 43.4 Q11.2 33 11 22 Z"/><path d="M16.5 21.8 L16.5 14.5 Q16.5 5.5 24 5.5 Q31.5 5.5 31.5 14.5 L31.5 21.7"/><circle cx="24" cy="30.5" r="2.6"/><path d="M24 33 L24 37.5"/>',
  },
  // 移除密碼：打開的鎖頭
  unprotect: {
    fill: '<path d="M11 24 L37 23.6 L37.5 44 L11.5 44.4 Z"/>',
    line: '<path d="M11 24 Q24 23.4 37 23.6 Q37.4 34 37.5 44 Q24 44.6 11.5 44.4 Q11.2 35 11 24 Z"/><path d="M16.5 23.8 L16.5 12.5 Q16.5 3.5 24 3.5 Q31.2 3.5 31.5 11.5 L31.6 14"/><circle cx="24" cy="32.5" r="2.6"/><path d="M24 35 L24 39.5"/>',
  },
  // 浮水印：紙上淡淡的一滴水
  watermark: {
    fill: '<path d="M24 16 Q31.5 25.5 31.5 30.5 Q31.5 37.5 24 37.5 Q16.5 37.5 16.5 30.5 Q16.5 25.5 24 16 Z"/>',
    line: `<path d="${PAGE}"/><path d="M30 8.3 L30.2 15 L36.8 15"/><path d="M24 16 Q31.5 25.5 31.5 30.5 Q31.5 37.5 24 37.5 Q16.5 37.5 16.5 30.5 Q16.5 25.5 24 16 Z"/><path d="M20.5 31 Q21 34 24 34.3"/>`,
  },
  // 加頁碼：紙張下方的號碼牌
  pagenum: {
    fill: '<path d="M16 31 L32 30.7 L32.3 44.5 L16.3 44.8 Z"/>',
    line: `<path d="M12 4 Q22 3.6 30 4 L37 11 Q37.3 22 37 33"/><path d="M12 4 Q12.1 18 12.4 33"/><path d="M30 4.3 L30.2 11 L36.8 11"/><path d="M17.5 13 L30 12.8"/><path d="M17.5 19 L27 18.9"/><path d="M16 31 Q24 30.6 32 30.7 Q32.2 38 32.3 44.5 Q24 45 16.3 44.8 Q16.1 38 16 31 Z"/><path d="M22 35 L24.6 33.6 L24.6 41.5"/>`,
  },
  // 簽名：鋼筆寫出一道簽名
  sign: {
    fill: '<path d="M25 25 L38 8 L44 13 L30.5 30 Z"/>',
    line: '<path d="M25 25 L38 8 Q41.5 7.5 44 13 L30.5 30 L24 32 Z"/><path d="M35 12 L41 17"/><path d="M4 41 Q8 33 11.5 39.5 Q14.5 45 18 38.5 Q20 35 22.5 40 Q25 43.5 28 40"/><path d="M4 45.5 L44 45"/>',
  },
  // 取出圖片：照片往外跳出一個箭頭
  images: {
    fill: '<circle cx="18" cy="23" r="3.4"/><path d="M9 39 L17.5 29.5 L23 35 L28 30 L35 39 Z"/>',
    line: '<path d="M6 15 Q20 14.5 34 14.8 Q34.3 28 34.5 42 Q20 42.5 6.4 42.4 Q6.1 29 6 15 Z"/><path d="M27 21 L44 4.5"/><path d="M34.5 4.2 L44.2 4.3 L44.2 14"/>',
  },
  // 填寫表單：板夾上的勾選框
  form: {
    fill: '<path d="M14.5 17 L20.5 16.8 L20.7 23 L14.7 23.2 Z"/><path d="M14.5 29 L20.5 28.8 L20.7 35 L14.7 35.2 Z"/>',
    line: '<path d="M9 8 Q24 7.4 39 8 Q39.4 26 39 44 Q24 44.6 9.4 44 Q9.1 26 9 8 Z"/><path d="M18 4.5 L30 4.4 L30.2 11 L18.2 11.1 Z"/><path d="M14.5 17 L20.5 16.8 L20.7 23 L14.7 23.2 Z"/><path d="M15.8 19.8 L17.5 21.5 L22.5 15.5"/><path d="M14.5 29 L20.5 28.8 L20.7 35 L14.7 35.2 Z"/><path d="M25 20.5 L34 20.3"/><path d="M25 32.5 L32 32.4"/>',
  },
  // 文字辨識：放大鏡掃過一段文字
  ocr: {
    fill: '<circle cx="27" cy="25" r="9"/>',
    line: '<path d="M5 12 L5 5.5 L11.5 5.3"/><path d="M36.5 5.3 L43 5.5 L43 12"/><path d="M5 36 L5 42.5 L11.5 42.7"/><path d="M10 16 L22 15.8"/><path d="M10 23 L16 22.9"/><path d="M10 30 L17 29.9"/><circle cx="27" cy="25" r="9"/><path d="M33.5 31.5 L43 41"/>',
  },
});

// 圖片工具
Object.assign(icons, {
  // 縮小圖片：大框裡的小畫，斜箭頭往內縮
  resize: {
    fill: '<path d="M6 22 L26 21.6 L26.4 42 L6.4 42.3 Z"/>',
    line: '<path d="M6 6.5 Q24 6 42 6.2 Q42.3 24 42 42 Q24 42.4 6.2 42.2 Q5.8 24 6 6.5 Z" stroke-dasharray="4 4.5"/><path d="M6 22 Q16 21.6 26 21.6 Q26.3 32 26.4 42"/><path d="M40 8.5 L30 18.5"/><path d="M29.5 11.5 L29.8 18.8 L37 18.5"/>',
  },
  // 裁切／旋轉：兩個交錯的直角裁切尺，加一個旋轉箭頭
  crop: {
    fill: '<path d="M14 14 L34 14 L34 34 L14 34 Z"/>',
    line: '<path d="M14 4 L14 34 Q26 34.3 44 34"/><path d="M4 14 L34 14 Q34.3 28 34 44"/><path d="M27 6 Q38 5 41.5 13"/><path d="M42.5 7.5 L41.6 13.4 L36 12.2"/>',
  },
  // 圖片轉格式：一幅畫，左右兩個箭頭互換
  iconv: {
    fill: '<circle cx="30" cy="13" r="3.2"/><path d="M9 30 L17 20 L23 26 L27 22 L35 30 Z"/>',
    line: '<path d="M6 6 Q22 5.5 38 6 Q38.3 18 38 30.5 Q22 31 6.2 30.6 Q5.8 18 6 6 Z"/><path d="M10 38.5 L40 38.2"/><path d="M36 35 L40.2 38.3 L36 41.6"/><path d="M38 45.5 L12 45.3"/><path d="M15.8 42.2 L11.8 45.3 L15.8 48"/>',
  },
  // 去除照片資料：地點標記，一條線劃掉
  exif: {
    fill: '<path d="M24 44 Q11 29 11 19 Q11 6 24 5.5 Q37 6 37 19 Q37 29 24 44 Z"/>',
    line: '<path d="M24 44 Q11 29 11 19 Q11 6 24 5.5 Q37 6 37 19 Q37 29 24 44 Z"/><circle cx="24" cy="18.5" r="5"/><path d="M6 6.5 L42 42"/>',
  },
  // 加浮水印：一幅畫上面斜斜的一行字
  wmark: {
    fill: '<path d="M9 38 L19 26 L27 33 L32 28 L41 38 Z"/>',
    line: '<path d="M6 7 Q24 6.4 42 6.6 Q42.4 24 42 41.5 Q24 42 6.4 41.6 Q5.8 24 6 7 Z"/><path d="M12 24 L36 12"/><path d="M14 30 L26 24"/><path d="M33 22.5 L36 21"/>',
  },
});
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
