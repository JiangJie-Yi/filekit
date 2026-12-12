// 在頁面圖像上疊一層看不見的文字，讓 PDF 可以選取、複製、搜尋（和掃描檔 OCR 的做法一樣）。
import { PDFName, PDFNumber, PDFString, PDFOperator, PDFOperatorNames as Op, PDFHexString } from 'pdf-lib';

/** 只有兩個空白字形的最小 TrueType 字型。 */
function blankFont() {
  const u16 = (...v) => v.flatMap(n => [n >> 8 & 255, n & 255]);
  const u32 = (...v) => v.flatMap(n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255]);
  const tables = {
    'OS/2': [...u16(4, 1000, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), ...Array(10).fill(0), ...u32(1, 0, 0, 0), ...u32(0x20202020), ...u16(64, 0, 0xffff, 800, -200, 0, 1000, 200), ...u32(1, 0), ...u16(500, 700, 0, 32, 1)],
    cmap: [...u16(0, 1, 3, 1), ...u32(12), ...u16(4, 24, 0, 2, 2, 0, 0, 0xffff, 0, 0xffff, 1, 0)],
    glyf: [0, 0, 0, 0],
    head: [...u32(0x10000, 0x10000, 0, 0x5f0f3cf5), ...u16(3, 1000), ...u32(0, 0, 0, 0), ...u16(0, -200, 1000, 800, 0, 8, 2, 0, 0)],
    hhea: [...u32(0x10000), ...u16(800, -200, 0, 1000, 0, 0, 1000, 1, 0, 0, 0, 0, 0, 0, 0, 2)],
    hmtx: u16(1000, 0, 1000, 0),
    loca: u16(0, 0, 0),
    maxp: [...u32(0x10000), ...u16(2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)],
    name: u16(0, 0, 6),
    post: [...u32(0x30000, 0), ...u16(0, 0), ...u32(0, 0, 0, 0, 0)],
  };
  const pad = b => { while (b.length % 4) b.push(0); return b; };
  const sum = b => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3])) >>> 0; return s; };
  const names = Object.keys(tables), dir = [...u32(0x10000), ...u16(names.length, 128, 3, names.length * 16 - 128)], body = [];
  for (const n of names) {
    const len = tables[n].length, b = pad(tables[n]);
    dir.push(...[...n].map(c => c.charCodeAt(0)), ...u32(sum(b), 12 + names.length * 16 + body.length, len));
    body.push(...b);
  }
  const font = [...dir, ...body];
  const adjust = (0xb1b0afba - sum(font)) >>> 0;
  font.splice(12 + names.length * 16 + names.slice(0, names.indexOf('head')).reduce((s, n) => s + tables[n].length, 0) + 8, 4, ...u32(adjust));
  return Uint8Array.from(font);
}

const fonts = new WeakMap(); // PDFDocument → { ref, codes }
const hex4 = n => n.toString(16).padStart(4, '0').toUpperCase();

/** segments：[{ text, x, y, w, size }]，單位為點，y 是從頁面下緣算起的基線。 */
export function addTextLayer(pdf, page, segments) {
  if (!segments.length) return;
  let font = fonts.get(pdf);
  if (!font) fonts.set(pdf, font = { ref: pdf.context.nextRef(), codes: new Map() });
  const key = page.node.newFontDictionary('Txt', font.ref);
  const op = (name, ...args) => PDFOperator.of(name, args.map(a => typeof a === 'number' ? PDFNumber.of(+a.toFixed(3)) : a));
  const ops = [op(Op.PushGraphicsState), op(Op.BeginText), op(Op.SetTextRenderingMode, 3)];
  for (const s of segments) {
    const chars = [...s.text];
    if (!chars.length || !(s.w > 0) || !(s.size > 0)) continue;
    const codes = chars.map(c => { if (!font.codes.has(c)) font.codes.set(c, font.codes.size + 1); return hex4(font.codes.get(c)); });
    ops.push(op(Op.SetFontAndSize, key, s.size), op(Op.SetTextHorizontalScaling, 100 * s.w / (chars.length * s.size)),
      op(Op.SetTextMatrix, 1, 0, 0, 1, s.x, s.y), op(Op.ShowText, PDFHexString.of(codes.join(''))));
  }
  ops.push(op(Op.EndText), op(Op.PopGraphicsState));
  page.pushOperators(...ops);
}

/** 存檔前呼叫一次，寫入字型與文字對照表。 */
export function finishTextLayer(pdf) {
  const font = fonts.get(pdf);
  if (!font) return;
  const c = pdf.context, N = PDFName.of, name = N('AAAAAA+Blank');
  const rows = [...font.codes].map(([ch, code]) => `<${hex4(code)}> <${[...Array(ch.length).keys()].map(i => hex4(ch.charCodeAt(i))).join('')}>`);
  let map = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for (let i = 0; i < rows.length; i += 100) { const part = rows.slice(i, i + 100); map += `${part.length} beginbfchar\n${part.join('\n')}\nendbfchar\n`; }
  map += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  const file = blankFont();
  const descriptor = c.register(c.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4, FontBBox: [0, -200, 1000, 800], ItalicAngle: 0, Ascent: 800, Descent: -200, CapHeight: 700, StemV: 80,
    FontFile2: c.register(c.flateStream(file, { Length1: file.length })) }));
  const gids = new Uint8Array((font.codes.size + 1) * 2).map((_, i) => i % 2); // 每個字都對到同一個空白字形
  const child = c.register(c.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, DW: 1000, FontDescriptor: descriptor, CIDToGIDMap: c.register(c.flateStream(gids)),
    CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 } }));
  c.assign(font.ref, c.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [child], ToUnicode: c.register(c.flateStream(map)) }));
  fonts.delete(pdf);
}

/** 英文按單字、中文按連續段切開，位置才對得準；空白跟著前一段。 */
export const chunks = text => text.match(/[!-ɏ]+\s*|[^!-ɏ\s]+\s*|\s+/gu) ?? [];
