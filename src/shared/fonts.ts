// 開源字型：線上版從 fonts/ 按需下載；電腦上已有同名字型（新細明體、標楷體、Times New Roman…）就優先用電腦的。
// 離線單檔版沒有 fonts/，就照舊用電腦內建字型。

let manifest;
const base = () => new URL('fonts/', document.baseURI);

function load() {
  if (!/^https?:$/.test(location.protocol)) return Promise.resolve(null);
  return manifest ??= fetch(new URL('faces.json', base())).then(r => (r.ok ? r.json() : null)).catch(() => null);
}

// aliases：正式名稱 → [[同一套字型的各種名稱], …]
const names = (m, family) => [family, ...m.aliases[family].flat()];
const group = (m, family, n) => n === family ? [family] : m.aliases[family].find(g => g.includes(n));
const quote = s => `"${s.replace(/["\\]/g, '')}"`;
/** 電腦上有這個名稱（或同一套字型的其他名稱）就用電腦的，否則用開源字型 */
const locals = (m, family, n, weight) => [...new Set([...group(m, family, n), family])]
  .flatMap(x => [`local(${quote(x)})`, ...(weight >= 700 ? [`local(${quote(x + ' Bold')})`] : [])]).join(', ');

const installed = new WeakSet();
/** 把字型登記到這份文件（不會馬上下載，排版用到才下載）。 */
export async function installFonts(doc = document) {
  if (installed.has(doc)) return;
  installed.add(doc);
  const m = await load();
  if (!m) return;
  const Face = doc.defaultView.FontFace;
  for (const [family, weight, italic, file, r] of m.faces) {
    const url = `url(${new URL(file, base())}) format("woff2")`;
    const opt: FontFaceDescriptors = { weight: String(weight), style: italic ? 'italic' : 'normal', display: 'swap', ...(r >= 0 ? { unicodeRange: m.ranges[r] } : {}) };
    for (const n of names(m, family)) doc.fonts.add(new Face(n, `${locals(m, family, n, weight)}, ${url}`, opt));
  }
}

/** 等某段文字要用的字型下載好（畫到 canvas 之前要先等）。 */
export async function fontsFor(font, text, doc = document) {
  await installFonts(doc);
  try { await doc.fonts.load(font, [...new Set(text)].join('').slice(0, 4000) || 'a'); } catch { /* 字型名稱不合法時忽略 */ }
}

/* ---------- 給 SVG 圖片用：圖片裡讀不到網頁的字型，要把字型檔直接嵌進去 ---------- */

const parsed = new Map();
function ranges(s) {
  if (!parsed.has(s)) {
    parsed.set(s, s.split(',').map(p => {
      const [a, b] = p.trim().replace(/^U\+/i, '').split('-');
      if (a.includes('?')) return [parseInt(a.replace(/\?/g, '0'), 16), parseInt(a.replace(/\?/g, 'F'), 16)];
      return [parseInt(a, 16), parseInt(b ?? a, 16)];
    }));
  }
  return parsed.get(s);
}

const data = new Map();
const base64 = file => {
  if (!data.has(file)) {
    data.set(file, fetch(new URL(file, base())).then(r => (r.ok ? r.arrayBuffer() : null)).then(buf => {
      if (!buf) return null;
      const bytes = new Uint8Array(buf); let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    }).catch(() => null));
  }
  return data.get(file);
};

/** 電腦上實際裝了哪些字型名稱。要在 installFonts(doc) 之前呼叫，否則量到的是我們登記的字型。 */
export async function localFonts(doc) {
  const m = await load(), have = new Set();
  if (!m) return have;
  const ctx = doc.createElement('canvas').getContext('2d'), sample = 'mmmwwwiill永字八法Ag';
  const width = f => { ctx.font = `40px ${f}`; return ctx.measureText(sample).width; };
  const mono = width('monospace'), serif = width('serif');
  for (const family of Object.keys(m.aliases)) {
    for (const n of names(m, family)) if (width(`${quote(n)}, monospace`) !== mono || width(`${quote(n)}, serif`) !== serif) have.add(n);
  }
  return have;
}

/** 回傳 @font-face CSS：只含 css 裡有引用、且 text 用得到的字型分塊；電腦已有的（have）不嵌入。 */
export async function embedFonts(css, text, have = new Set()) {
  const m = await load();
  if (!m) return '';
  const lower = css.toLowerCase();
  const codes = [...new Set([...text].map(c => c.codePointAt(0)))];
  const rules = [];
  await Promise.all(Object.keys(m.aliases).flatMap(family => {
    const used = names(m, family).filter(n => lower.includes(n.toLowerCase()) && !group(m, family, n).some(x => have.has(x)));
    if (!used.length) return [];
    return m.faces.filter(f => f[0] === family).map(async ([, weight, italic, file, r]) => {
      if (r >= 0) { const rs = ranges(m.ranges[r]); if (!codes.some(c => rs.some(([a, b]) => c >= a && c <= b))) return; }
      const b64 = await base64(file);
      if (!b64) return;
      for (const n of used) {
        rules.push(`@font-face{font-family:${quote(n)};src:${locals(m, family, n, weight)},url(data:font/woff2;base64,${b64}) format("woff2");font-weight:${weight};font-style:${italic ? 'italic' : 'normal'}${r >= 0 ? `;unicode-range:${m.ranges[r]}` : ''}}`);
      }
    });
  }));
  return rules.join('\n');
}
