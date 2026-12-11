// 把開源字型（Fontsource 的 woff2 分塊）複製到 fonts/，並產生 fonts/faces.json。
// 網頁只在用到某些字時才下載對應的分塊；電腦上已有同名字型就直接用電腦的。
import fs from 'node:fs';
import path from 'node:path';

// 正式名稱 → [Fontsource 套件, 會被 Word 文件引用的別名（電腦上有就優先用）]
// 正式名稱 → [Fontsource 套件, 同一套字型的各種名稱（中英文名算一組；電腦上有這組裡的字型就優先用）]
export const FAMILIES = {
  'Noto Serif TC': ['noto-serif-tc', [['新細明體', 'PMingLiU'], ['細明體', 'MingLiU'], ['思源宋體', 'Source Han Serif TC']]],
  'Noto Sans TC': ['noto-sans-tc', [['微軟正黑體', 'Microsoft JhengHei', 'Microsoft JhengHei UI'], ['思源黑體', 'Source Han Sans TC']]],
  'LXGW WenKai TC': ['lxgw-wenkai-tc', [['標楷體', 'DFKai-SB', 'BiauKai'], ['霞鶩文楷']]],
  Tinos: ['tinos', [['Times New Roman', 'Times'], ['Liberation Serif']]],
  Arimo: ['arimo', [['Arial', 'Helvetica'], ['Liberation Sans']]],
  Cousine: ['cousine', [['Courier New', 'Courier'], ['Liberation Mono']]],
  Carlito: ['carlito', [['Calibri']]],
  Caladea: ['caladea', [['Cambria']]],
};
const STYLES = ['400', '700', '400-italic', '700-italic'];

export function buildFonts(out = 'fonts') {
  fs.mkdirSync(out, { recursive: true });
  const ranges = [], rangeIndex = new Map(), faces = [], keep = new Set(['faces.json']);
  for (const [family, [pkg]] of Object.entries(FAMILIES)) {
    const dir = path.join('node_modules/@fontsource', pkg);
    fs.copyFileSync(path.join(dir, 'LICENSE'), path.join(out, `OFL-${pkg}.txt`)); // OFL 要求授權跟字型一起散布
    keep.add(`OFL-${pkg}.txt`);
    for (const s of STYLES) {
      const css = path.join(dir, `${s}.css`);
      if (!fs.existsSync(css)) continue;
      for (const block of fs.readFileSync(css, 'utf8').split('@font-face').slice(1)) {
        const file = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block)?.[1];
        const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1].trim();
        const weight = +/font-weight:\s*(\d+)/.exec(block)[1], style = /font-style:\s*(\w+)/.exec(block)[1];
        if (!file) continue;
        const target = path.join(out, file);
        const from = path.join(dir, 'files', file);
        if (!fs.existsSync(target) || fs.statSync(target).size !== fs.statSync(from).size) fs.copyFileSync(from, target);
        keep.add(file);
        let r = -1;
        if (range) { if (!rangeIndex.has(range)) { rangeIndex.set(range, ranges.length); ranges.push(range); } r = rangeIndex.get(range); }
        faces.push([family, weight, style === 'italic' ? 1 : 0, file, r]);
      }
    }
  }
  for (const f of fs.readdirSync(out)) if (!keep.has(f)) fs.rmSync(path.join(out, f));
  const aliases = Object.fromEntries(Object.entries(FAMILIES).map(([k, [, a]]) => [k, a]));
  fs.writeFileSync(path.join(out, 'faces.json'), JSON.stringify({ aliases, ranges, faces }));
  const size = [...keep].filter(f => f.endsWith('.woff2')).reduce((n, f) => n + fs.statSync(path.join(out, f)).size, 0);
  return { files: [...keep].filter(f => f.endsWith('.woff2')).length, size };
}
