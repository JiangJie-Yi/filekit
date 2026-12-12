// 進階 PDF 處理（不碰介面）：壓縮、浮水印、頁碼、取出圖片、填表單、蓋簽名、OCR 文字層。
import { PDFDocument, PDFRawStream, PDFDict, PDFArray, PDFName, PDFNumber, PDFRef, PDFBool, PDFString, PDFHexString,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, StandardFonts, PDFOperator, PDFOperatorNames as Op,
  decodePDFRawStream, degrees } from 'pdf-lib';
import { fontsFor } from '../../shared/fonts';
import { addTextLayer, chunks } from '../../shared/textlayer';

const N = PDFName.of;
const isImage = o => o instanceof PDFRawStream && o.dict.lookup(N('Subtype')) === N('Image');
const filtersOf = dict => {
  const f = dict.lookup(N('Filter'));
  return f instanceof PDFName ? [f.decodeText()] : f instanceof PDFArray ? f.asArray().map(x => dict.context.lookup(x).decodeText()) : [];
};
/** OffscreenCanvas 或 <canvas>：這裡只用到 2D 繪圖與輸出圖片 */
interface AnyCanvas { width: number; height: number; getContext(id: '2d'): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D }
/** 長時間工作的選項：可中途停止、回報進度（0～1） */
interface Work { stopped?: () => boolean; progress?: (fraction: number) => void }
const canvasOf = (w, h): AnyCanvas => (typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const blobOf = (c, type, quality?: number) => (c.convertToBlob ? c.convertToBlob({ type, quality })
  : new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('瀏覽器無法輸出圖片'))), type, quality)));
const bytesOfBlob = async b => new Uint8Array(await b.arrayBuffer());

/* ---------- 圖片解碼：Flate 等壓縮 + PNG/TIFF 預測、各種色彩空間 → RGBA ---------- */

function unpredict(data, parms, colors, bpc, columns) {
  const pred = parms instanceof PDFDict ? (parms.lookup(N('Predictor')) as PDFNumber)?.asNumber?.() ?? 1 : 1;
  if (pred < 2) return data;
  const get = (k, d) => parms.lookup(N(k))?.asNumber?.() ?? d;
  colors = get('Colors', colors); bpc = get('BitsPerComponent', bpc); columns = get('Columns', columns);
  const bpp = Math.max(1, colors * bpc >> 3), row = colors * bpc * columns + 7 >> 3;
  if (pred === 2) {
    if (bpc !== 8) return data;
    const out = Uint8Array.from(data);
    for (let y = 0; y < out.length; y += row) for (let x = bpp; x < row && y + x < out.length; x++) out[y + x] = out[y + x] + out[y + x - bpp] & 255;
    return out;
  }
  const rows = Math.floor(data.length / (row + 1)), out = new Uint8Array(rows * row);
  for (let y = 0; y < rows; y++) {
    const type = data[y * (row + 1)], src = y * (row + 1) + 1, at = y * row;
    for (let x = 0; x < row; x++) {
      const raw = data[src + x], left = x >= bpp ? out[at + x - bpp] : 0, up = y ? out[at - row + x] : 0, ul = y && x >= bpp ? out[at - row + x - bpp] : 0;
      let v = raw;
      if (type === 1) v = raw + left;
      else if (type === 2) v = raw + up;
      else if (type === 3) v = raw + (left + up >> 1);
      else if (type === 4) { const p = left + up - ul, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul); v = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : ul); }
      out[at + x] = v & 255;
    }
  }
  return out;
}

/** 色彩空間 → { n：每像素幾個分量, toRGB(samples, i) } */
function colorSpace(context, cs) {
  cs = context.lookup(cs);
  if (cs instanceof PDFName) {
    const name = cs.decodeText();
    if (/^(DeviceGray|CalGray|G)$/.test(name)) return { n: 1, kind: 'gray' };
    if (/^(DeviceRGB|CalRGB|RGB)$/.test(name)) return { n: 3, kind: 'rgb' };
    if (/^(DeviceCMYK|CMYK)$/.test(name)) return { n: 4, kind: 'cmyk' };
    return null;
  }
  if (!(cs instanceof PDFArray)) return null;
  const head = context.lookup(cs.get(0))?.decodeText?.();
  if (head === 'ICCBased') {
    const n = context.lookup(cs.get(1))?.dict?.lookup(N('N'))?.asNumber?.() ?? 3;
    return { n, kind: n === 1 ? 'gray' : n === 4 ? 'cmyk' : 'rgb', icc: true };
  }
  if (head === 'CalRGB' || head === 'Lab') return head === 'Lab' ? null : { n: 3, kind: 'rgb' };
  if (head === 'CalGray') return { n: 1, kind: 'gray' };
  if (head === 'Indexed' || head === 'I') {
    const base = colorSpace(context, cs.get(1)); if (!base || base.kind === 'indexed') return null;
    const hival = context.lookup(cs.get(2)).asNumber(), lk = context.lookup(cs.get(3));
    const table = lk instanceof PDFRawStream ? decodePDFRawStream(lk).decode() : lk.asBytes();
    return { n: 1, kind: 'indexed', base, hival, table };
  }
  return null;
}

const toRGBA = (samples, w, h, cs, decodeInvert) => {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    let r, g, b;
    if (cs.kind === 'gray') { r = g = b = samples[i]; }
    else if (cs.kind === 'rgb') { r = samples[i * 3]; g = samples[i * 3 + 1]; b = samples[i * 3 + 2]; }
    else if (cs.kind === 'cmyk') {
      const c = samples[i * 4], m = samples[i * 4 + 1], y = samples[i * 4 + 2], k = samples[i * 4 + 3];
      r = 255 - Math.min(255, c + k); g = 255 - Math.min(255, m + k); b = 255 - Math.min(255, y + k);
    } else {
      const ix = Math.min(samples[i], cs.hival), n = cs.base.n, t = cs.table, at = ix * n;
      if (cs.base.kind === 'gray') r = g = b = t[at];
      else if (cs.base.kind === 'rgb') { r = t[at]; g = t[at + 1]; b = t[at + 2]; }
      else { const k = t[at + 3]; r = 255 - Math.min(255, t[at] + k); g = 255 - Math.min(255, t[at + 1] + k); b = 255 - Math.min(255, t[at + 2] + k); }
    }
    if (decodeInvert) { r = 255 - r; g = 255 - g; b = 255 - b; }
    out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
  }
  return out;
};

/** 把 1/2/4/8/16 位元的樣本展開成每個分量一個位元組（索引色保留原值）。 */
function unpack(data, w, h, n, bpc, indexed) {
  if (bpc === 8) return data;
  const out = new Uint8Array(w * h * n), row = w * n * bpc + 7 >> 3, max = (1 << Math.min(bpc, 8)) - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w * n; x++) {
      let v;
      if (bpc === 16) v = data[y * row + x * 2];
      else { const bit = x * bpc, byte = data[y * row + (bit >> 3)]; v = byte >> 8 - bpc - (bit & 7) & max; if (!indexed) v = v * 255 / max | 0; }
      out[y * w * n + x] = v;
    }
  }
  return out;
}

/** 讀出圖片的 RGBA 像素；不支援的編碼回傳 null。 */
export async function decodeImage(context, stream) {
  const d = stream.dict, w = d.lookup(N('Width'))?.asNumber(), h = d.lookup(N('Height'))?.asNumber();
  if (!(w > 0 && h > 0) || w * h > 60e6) return null;
  const filters = filtersOf(d), last = filters.at(-1);
  if (last === 'DCTDecode') {
    let bytes = stream.getContents();
    if (filters.length > 1) { try { bytes = decodePDFRawStream({ dict: withoutLast(context, d), contents: bytes } as PDFRawStream).decode(); } catch { return null; } }
    try {
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      const c = canvasOf(bmp.width, bmp.height), x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
      return { w: bmp.width, h: bmp.height, data: x.getImageData(0, 0, bmp.width, bmp.height).data };
    } catch { return null; }
  }
  if (filters.some(f => /JPX|JBIG2|CCITT/.test(f))) return null;
  let raw;
  try { raw = decodePDFRawStream(stream).decode(); } catch { return null; }
  const mask = d.lookup(N('ImageMask')) instanceof PDFBool && d.lookup(N('ImageMask')).asBoolean();
  const bpc = mask ? 1 : d.lookup(N('BitsPerComponent'))?.asNumber() ?? 8;
  const cs = mask ? { n: 1, kind: 'gray' } : colorSpace(context, d.get(N('ColorSpace')));
  if (!cs) return null;
  const parms = d.lookup(N('DecodeParms')), parm = parms instanceof PDFArray ? parms.lookup(parms.size() - 1) : parms;
  raw = unpredict(raw, parm, cs.n, bpc, w);
  const samples = unpack(raw, w, h, cs.n, bpc, cs.kind === 'indexed');
  if (samples.length < w * h * cs.n) return null;
  const dec = d.lookup(N('Decode')), invert = dec instanceof PDFArray && (dec.lookup(0) as PDFNumber)?.asNumber() === 1 && cs.kind !== 'indexed';
  const data = toRGBA(samples, w, h, cs, invert);
  if (mask) for (let p = 0; p < data.length; p += 4) { const paint = data[p] < 128; data[p] = data[p + 1] = data[p + 2] = 0; data[p + 3] = paint ? 255 : 0; }
  return { w, h, data };
}
function withoutLast(context, d) {
  const copy = d.clone(context), f = d.lookup(N('Filter'));
  copy.set(N('Filter'), context.obj(f.asArray().slice(0, -1)));
  copy.delete(N('DecodeParms'));
  return copy;
}

/* ---------- 走訪物件 ---------- */

function* refsIn(o) {
  if (o instanceof PDFRef) yield o;
  else if (o instanceof PDFDict) for (const [, v] of o.entries()) yield* refsIn(v);
  else if (o instanceof PDFArray) for (const v of o.asArray()) yield* refsIn(v);
  else if (o?.dict instanceof PDFDict) yield* refsIn(o.dict);
}
function replaceRefs(o, map) {
  const fix = v => (v instanceof PDFRef && map.has(v) ? map.get(v) : (replaceRefs(v, map), v));
  if (o instanceof PDFDict) for (const [k, v] of o.entries()) o.set(k, fix(v));
  else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) o.set(i, fix(o.get(i)));
  else if (o?.dict instanceof PDFDict) replaceRefs(o.dict, map);
}
function reachable(context) {
  const seen = new Set(), todo = [context.trailerInfo.Root, context.trailerInfo.Info].filter(r => r instanceof PDFRef);
  while (todo.length) {
    const r = todo.pop();
    if (seen.has(r)) continue;
    seen.add(r);
    for (const x of refsIn(context.lookup(r))) if (!seen.has(x)) todo.push(x);
  }
  return seen;
}
const contentBytes = (context, page) => {
  const c = page.node.Contents();
  const parts = c instanceof PDFArray ? c.asArray().map(x => context.lookup(x)) : [c];
  return parts.map(s => (s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s?.getContents?.() ?? new Uint8Array(0)));
};
const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s; };
const unescapeName = s => s.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

/* ---------- 壓縮 ---------- */

export const LEVELS = { light: { side: 2400, q: 0.85 }, medium: { side: 1600, q: 0.72 }, strong: { side: 1000, q: 0.5 } };

async function digest(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join(''); }

/** 圖片重新取樣成 JPEG、合併重複物件、刪掉用不到的資源與物件。回傳新的位元組。 */
export async function compressPdf(pdf, level = 'medium', { stopped = () => false, progress = () => {} }: Work = {}) {
  const c = pdf.context, opt = LEVELS[level] ?? LEVELS.medium;
  // 1. 清掉頁面資源裡內容沒有用到的名稱（共用同一份資源的頁面一起算）
  const usage = new Map();
  for (const page of pdf.getPages()) {
    const res = page.node.Resources();
    if (!res) continue;
    let names = usage.get(res);
    if (names === null) continue;
    try {
      let text = contentBytes(c, page).map(latin1).join('\n');
      // 沒有自己資源的表單物件會沿用頁面的資源，裡面用到的名稱也要算
      const xo = res.lookup(N('XObject'));
      if (xo instanceof PDFDict) {
        for (const [, v] of xo.entries()) {
          const f = c.lookup(v);
          if (f instanceof PDFRawStream && f.dict.lookup(N('Subtype')) === N('Form') && !f.dict.get(N('Resources'))) text += '\n' + latin1(decodePDFRawStream(f).decode());
        }
      }
      if (!names) usage.set(res, names = new Set());
      for (const m of text.matchAll(/\/([^\s/[\]()<>{}%]+)/g)) names.add(unescapeName(m[1]));
    } catch { usage.set(res, null); }
  }
  for (const [res, names] of usage) {
    if (!names) continue;
    for (const kind of ['XObject', 'Font', 'ExtGState', 'Shading', 'Pattern']) {
      const sub = res.lookup(N(kind));
      if (!(sub instanceof PDFDict)) continue;
      for (const k of sub.keys()) if (!names.has(k.decodeText())) sub.delete(k);
    }
  }
  // 2. 圖片：重新取樣、轉 JPEG（遮罩、特殊編碼不動）
  const masks = new Set();
  for (const [, o] of c.enumerateIndirectObjects()) {
    if (!isImage(o)) continue;
    for (const k of ['SMask', 'Mask']) { const m = o.dict.get(N(k)); if (m instanceof PDFRef) masks.add(m); }
  }
  const images = c.enumerateIndirectObjects().filter(([r, o]) => isImage(o) && !masks.has(r) && o.getContentsSize() > 16000);
  for (const [i, [ref, img]] of images.entries()) {
    if (stopped()) return null;
    progress(i / Math.max(1, images.length));
    const d = img.dict;
    if (d.lookup(N('ImageMask')) || d.lookup(N('Mask')) instanceof PDFArray || d.lookup(N('Decode'))) continue;
    const cs = colorSpace(c, d.get(N('ColorSpace')));
    if (!cs || cs.kind === 'cmyk' && filtersOf(d).includes('DCTDecode')) continue;
    const px = await decodeImage(c, img);
    if (!px) continue;
    const k = Math.min(1, opt.side / Math.max(px.w, px.h)), w = Math.max(1, Math.round(px.w * k)), h = Math.max(1, Math.round(px.h * k));
    const src = canvasOf(px.w, px.h); src.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0);
    const dst = canvasOf(w, h), x = dst.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(src as CanvasImageSource, 0, 0, w, h);
    const jpg = await bytesOfBlob(await blobOf(dst, 'image/jpeg', opt.q));
    if (jpg.length >= img.getContentsSize() * 0.92) continue;
    const nd = d.clone(c);
    for (const key of ['Filter', 'DecodeParms', 'Length', 'Decode']) nd.delete(N(key));
    nd.set(N('Width'), PDFNumber.of(w)); nd.set(N('Height'), PDFNumber.of(h)); nd.set(N('BitsPerComponent'), PDFNumber.of(8));
    if (!(cs.kind === 'rgb' && cs.icc)) nd.set(N('ColorSpace'), N('DeviceRGB'));
    nd.set(N('Filter'), N('DCTDecode'));
    c.assign(ref, PDFRawStream.of(nd, jpg));
  }
  // 3. 合併內容完全相同的資料流與字型（做兩輪：字型檔合併後，字型本身也可能變得相同）
  for (let round = 0; round < 2; round++) {
    const seen = new Map(), dup = new Map();
    for (const [ref, o] of c.enumerateIndirectObjects()) {
      let key;
      if (o instanceof PDFRawStream) {
        const entries = o.dict.entries().filter(([k]) => k !== N('Length')).map(([k, v]) => `${k}${v}`).sort().join('');
        key = 's' + entries + await digest(o.getContents());
      } else if (o instanceof PDFDict && /^\/(Font|FontDescriptor|ExtGState)$/.test(String(o.lookup(N('Type'))))) key = 'd' + o.toString();
      else continue;
      if (seen.has(key)) dup.set(ref, seen.get(key)); else seen.set(key, ref);
    }
    if (!dup.size) break;
    for (const [, o] of c.enumerateIndirectObjects()) replaceRefs(o, dup);
    for (const r of dup.keys()) c.delete(r);
  }
  // 4. 沒壓縮的資料流改用 Flate；刪掉沒有被引用的物件
  for (const [ref, o] of c.enumerateIndirectObjects()) {
    if (!(o instanceof PDFRawStream) || o.dict.get(N('Filter')) || o.getContentsSize() < 64) continue;
    if (o.dict.lookup(N('Type')) === N('Metadata')) continue;
    const s = c.flateStream(o.getContents());
    for (const [k, v] of o.dict.entries()) if (k !== N('Length')) s.dict.set(k, v);
    c.assign(ref, s);
  }
  const keep = reachable(c);
  for (const [ref] of c.enumerateIndirectObjects()) if (!keep.has(ref)) c.delete(ref);
  progress(1);
  return pdf.save({ useObjectStreams: true, updateFieldAppearances: false, addDefaultPage: false });
}

/* ---------- 版面位置：頁面旋轉時，換算成看到的方向 ---------- */

export function placer(page) {
  const box = page.getMediaBox(), r = ((page.getRotation().angle % 360) + 360) % 360;
  const { width: w, height: h, x: x0, y: y0 } = box;
  const [vw, vh] = r % 180 ? [h, w] : [w, h];
  // 看到的座標（左下為原點）→ 頁面座標
  const toPage = (u, v) => ({ 0: [u, v], 90: [w - v, u], 180: [w - u, h - v], 270: [v, h - u] })[r].map((n, i) => n + (i ? y0 : x0));
  return { vw, vh, r, toPage };
}

/** 把圖片畫在「看到的」位置：(u, v) 是中心、寬高 w×h、逆時針 angle 度。 */
function drawCentered(page, img, { u, v, w, h, angle = 0, opacity = 1 }) {
  const P = placer(page), a = (angle + P.r) * Math.PI / 180;
  const [cx, cy] = P.toPage(u, v);
  const x = cx - (w / 2 * Math.cos(a) - h / 2 * Math.sin(a)), y = cy - (w / 2 * Math.sin(a) + h / 2 * Math.cos(a));
  page.drawImage(img, { x, y, width: w, height: h, rotate: degrees(angle + P.r), opacity });
}

/* ---------- 文字畫成圖（中文字型用網站的開源字型），再疊上看不見的文字讓它可搜尋 ---------- */

const FACE = '"Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';
const textCache = new WeakMap();
/** 回傳 { img, w, h }（單位：點，字級 size 點）。 */
async function textImage(pdf, text, size, color = '#000', bold = false) {
  let cache = textCache.get(pdf); if (!cache) textCache.set(pdf, cache = new Map());
  const id = `${text}|${size}|${color}|${bold}`;
  if (cache.has(id)) return cache.get(id);
  const k = Math.min(8, 1200 / size), px = size * k, font = `${bold ? 'bold ' : ''}${px}px ${FACE}`;
  await fontsFor(font, text);
  // 用網頁上的 canvas：字型是登記在網頁上的
  const probe = document.createElement('canvas').getContext('2d'); probe.font = font;
  const tw = Math.ceil(probe.measureText(text).width), th = Math.ceil(px * 1.3);
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, tw + 4), height: th }), x = c.getContext('2d');
  x.font = font; x.fillStyle = color; x.textBaseline = 'alphabetic'; x.fillText(text, 2, px * 1.02);
  const img = await pdf.embedPng(await bytesOfBlob(await blobOf(c, 'image/png')));
  const out = { img, w: c.width / k, h: th / k, base: px * 1.02 / k, tw: tw / k };
  cache.set(id, out);
  return out;
}
/** 疊上看不見的文字：(u, v) 是文字左下（看到的方向），寬 w。 */
function hiddenText(pdf, page, text, u, v, w, size) {
  const P = placer(page);
  if (P.r) { const [x, y] = P.toPage(u, v); u = x; v = y; } // 轉過的頁面：位置大致對上即可，搜尋得到就好
  let x = u;
  const parts = chunks(text), total = [...text].length;
  addTextLayer(pdf, page, parts.map(t => { const seg = { text: t, x, y: v, w: w * [...t].length / total, size }; x += seg.w; return seg; }));
}

export const COLORS = { gray: '#808080', red: '#d32f2f', blue: '#1e5bd8', black: '#000000' };

/**
 * 浮水印。opt：{ text | image(Uint8Array) + imageType, position: center|tile|tl|tr|bl|br, size: s|m|l, opacity 0～1, angle, color }
 */
export async function addWatermark(pdf, opt) {
  const sizeK = { s: 0.6, m: 1, l: 1.6 }[opt.size] ?? 1;
  let mark;
  if (opt.image) {
    const img = opt.imageType === 'png' ? await pdf.embedPng(opt.image) : await pdf.embedJpg(opt.image);
    mark = { img, ratio: img.height / img.width };
  } else {
    if (!opt.text?.trim()) throw new Error('請輸入浮水印文字');
    const t = await textImage(pdf, opt.text.trim(), 48 * sizeK, COLORS[opt.color] ?? opt.color ?? '#808080', true);
    mark = { ...t, text: opt.text.trim(), size: 48 * sizeK };
  }
  for (const page of pdf.getPages()) {
    const { vw, vh } = placer(page);
    const w = mark.text ? mark.w : Math.min(vw, vh) * 0.4 * sizeK, h = mark.text ? mark.h : w * mark.ratio;
    const m = Math.min(vw, vh) * 0.06;
    const spots = opt.position === 'tile'
      ? Array.from({ length: Math.ceil(vh / (h * 4)) + 1 }, (_, j) => Array.from({ length: Math.ceil(vw / (w * 1.6)) + 1 }, (_, i) => [w * 1.6 * (i + (j % 2) / 2), vh - h * 4 * j - h * 2])).flat()
      : [({ center: [vw / 2, vh / 2], tl: [m + w / 2, vh - m - h / 2], tr: [vw - m - w / 2, vh - m - h / 2], bl: [m + w / 2, m + h / 2], br: [vw - m - w / 2, m + h / 2] })[opt.position] ?? [vw / 2, vh / 2]];
    for (const [u, v] of spots) drawCentered(page, mark.img, { u, v, w, h, angle: opt.angle ?? 0, opacity: opt.opacity ?? 0.3 });
    if (mark.text) { const [u, v] = spots[0]; hiddenText(pdf, page, mark.text, u - mark.tw / 2, v - h / 2 + (mark.h - mark.base), mark.tw, mark.size); }
  }
}

export const PAGE_FORMATS = {
  n: n => `${n}`,
  dash: n => `- ${n} -`,
  slash: (n, t) => `${n} / ${t}`,
  zh: (n, t) => `第 ${n} 頁／共 ${t} 頁`,
  en: (n, t) => `Page ${n} of ${t}`,
};

/** 頁碼。opt：{ format, position: bl|bc|br|tl|tc|tr, start, size（點） } */
export async function addPageNumbers(pdf, { format = 'n', position = 'bc', start = 1, size = 11 } = {}) {
  const pages = pdf.getPages(), total = pages.length + start - 1, fmt = PAGE_FORMATS[format] ?? PAGE_FORMATS.n;
  for (const [i, page] of pages.entries()) {
    const label = fmt(i + start, total), t = await textImage(pdf, label, size, '#000');
    const { vw, vh } = placer(page), m = Math.max(18, Math.min(vw, vh) * 0.045);
    const u = position[1] === 'l' ? m + t.w / 2 : position[1] === 'r' ? vw - m - t.w / 2 : vw / 2;
    const v = position[0] === 't' ? vh - m - t.h / 2 : m + t.h / 2;
    drawCentered(page, t.img, { u, v, w: t.w, h: t.h });
    hiddenText(pdf, page, label, u - t.tw / 2, v - t.h / 2 + (t.h - t.base), t.tw, size);
  }
}

/* ---------- 簽名：把圖片蓋到頁面上 ---------- */

/** placements：[{ page（從 1 起）, x, y, w, h（佔頁面寬高的比例，從左上角量）, png }] */
export async function stampImages(pdf, placements) {
  const pages = pdf.getPages(), embedded = new Map();
  for (const p of placements) {
    const page = pages[p.page - 1];
    if (!page) continue;
    if (!embedded.has(p.png)) embedded.set(p.png, await pdf.embedPng(p.png));
    const { vw, vh } = placer(page);
    drawCentered(page, embedded.get(p.png), { u: (p.x + p.w / 2) * vw, v: vh - (p.y + p.h / 2) * vh, w: p.w * vw, h: p.h * vh });
  }
}

/* ---------- 取出圖片 ---------- */

/** 回傳 [{ name, data(Uint8Array) }]；照片（JPEG）、JPEG 2000 照原檔取出，其他轉成 PNG（畫素不變，透明遮罩一併套上）。 */
export async function extractImages(pdf, { stopped = () => false, progress = () => {} }: Work = {}) {
  const c = pdf.context, found = [], seen = new Set();
  const visit = (res, pageNo, depth = 0) => {
    const xo = res instanceof PDFDict ? res.lookup(N('XObject')) : null;
    if (!(xo instanceof PDFDict) || depth > 8) return;
    for (const [, v] of xo.entries()) {
      const o = c.lookup(v);
      if (!(o instanceof PDFRawStream) || seen.has(v)) continue;
      seen.add(v);
      if (isImage(o)) found.push({ ref: v, img: o, pageNo });
      else if (o.dict.lookup(N('Subtype')) === N('Form')) visit(o.dict.lookup(N('Resources')), pageNo, depth + 1);
    }
  };
  pdf.getPages().forEach((p, i) => visit(p.node.Resources(), i + 1));
  const out = [], skipped = [], count = new Map();
  for (const [i, { img, pageNo }] of found.entries()) {
    if (stopped()) return null;
    progress(i / Math.max(1, found.length));
    const n = (count.get(pageNo) ?? 0) + 1; count.set(pageNo, n);
    const base = `第${pageNo}頁_${n}`, filters = filtersOf(img.dict);
    if (filters.length === 1 && filters[0] === 'DCTDecode') { out.push({ name: `${base}.jpg`, data: img.getContents() }); continue; }
    if (filters.length === 1 && filters[0] === 'JPXDecode') { out.push({ name: `${base}.jp2`, data: img.getContents() }); continue; }
    const px = await decodeImage(c, img);
    if (!px) { skipped.push(base); continue; }
    const smask = c.lookup(img.dict.get(N('SMask')));
    if (smask instanceof PDFRawStream) {
      const m = await decodeImage(c, smask);
      if (m) {
        for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
          const mx = Math.min(m.w - 1, x * m.w / px.w | 0), my = Math.min(m.h - 1, y * m.h / px.h | 0);
          px.data[(y * px.w + x) * 4 + 3] = m.data[(my * m.w + mx) * 4];
        }
      }
    }
    const cv = canvasOf(px.w, px.h); cv.getContext('2d').putImageData(new ImageData(px.data, px.w, px.h), 0, 0);
    out.push({ name: `${base}.png`, data: await bytesOfBlob(await blobOf(cv, 'image/png')) });
  }
  progress(1);
  return { files: out, skipped };
}

/* ---------- 表單 ---------- */

const fieldType = f => (f instanceof PDFTextField ? 'text' : f instanceof PDFCheckBox ? 'check' : f instanceof PDFDropdown ? 'select'
  : f instanceof PDFRadioGroup ? 'radio' : f instanceof PDFOptionList ? 'list' : null);

/** 讀出可以填的欄位：[{ name, type, value, options, multiline, readOnly }] */
export function readFields(pdf) {
  let form;
  try { form = pdf.getForm(); } catch { return []; }
  return form.getFields().map(f => {
    const type = fieldType(f);
    if (!type) return null;
    const base = { name: f.getName(), type, readOnly: f.isReadOnly() };
    if (type === 'text') return { ...base, value: f.getText() ?? '', multiline: f.isMultiline() };
    if (type === 'check') return { ...base, value: f.isChecked() };
    if (type === 'radio') return { ...base, value: f.getSelected() ?? '', options: f.getOptions() };
    return { ...base, value: f.getSelected()[0] ?? '', options: f.getOptions() };
  }).filter(Boolean);
}

/** 用圖片當欄位外觀（中文等標準字型寫不出的字）。 */
async function imageAppearance(pdf, field, text) {
  for (const widget of field.acroField.getWidgets()) {
    const { width: w, height: h } = widget.getRectangle();
    if (!(w > 0 && h > 0)) continue;
    const size = Math.min(12, h * 0.7);
    const t = await textImage(pdf, text, size, '#000');
    const dw = Math.min(t.w, w - 4), dh = t.h * dw / t.w;
    const op = (name, ...args) => PDFOperator.of(name, args.map(a => (typeof a === 'number' ? PDFNumber.of(+a.toFixed(3)) : a)));
    const stream = pdf.context.formXObject([
      op(Op.PushGraphicsState), op(Op.ConcatTransformationMatrix, dw, 0, 0, dh, 2, (h - dh) / 2), op(Op.DrawObject, N('Im0')), op(Op.PopGraphicsState),
    ], { BBox: [0, 0, w, h], Resources: { XObject: { Im0: t.img.ref } } });
    widget.setNormalAppearance(pdf.context.register(stream));
  }
}

/** 填入欄位值；flatten：攤平成一般內容，之後不能再改。 */
export async function fillForm(pdf, values, { flatten = false } = {}) {
  const form = pdf.getForm(), helv = await pdf.embedFont(StandardFonts.Helvetica);
  const latin = s => { try { helv.encodeText(s); return true; } catch { return false; } };
  for (const f of form.getFields()) {
    const name = f.getName();
    if (!(name in values) || f.isReadOnly()) continue;
    const v = values[name], type = fieldType(f);
    if (type === 'check') { if (v) f.check(); else f.uncheck(); f.defaultUpdateAppearances(); continue; }
    if (type === 'radio') { if (v) f.select(v); f.defaultUpdateAppearances(); continue; }
    if (type === 'text') f.setText(v || undefined);
    else if (type === 'select' || type === 'list') { if (v) f.select(v); else f.clear(); }
    else continue;
    const shown = String(v ?? '');
    if (latin(shown) && (type === 'text' || f.getOptions().every(latin))) f.defaultUpdateAppearances(helv);
    else await imageAppearance(pdf, f, shown);
  }
  // 其餘沒改的欄位若缺外觀，交給閱讀器自己畫
  form.acroForm.dict.set(N('NeedAppearances'), PDFBool.True);
  if (flatten) { form.acroForm.dict.delete(N('NeedAppearances')); form.flatten({ updateFieldAppearances: false }); }
}

/* ---------- OCR：辨識結果變成看不見的文字層 ---------- */

/** lines：[{ words: [{ text, x0, y0, x1, y1 }] }]，座標是頁面圖像的像素；scale：像素／點。 */
export function addOcrLayer(pdf, page, lines, scale) {
  const P = placer(page), segs = [];
  for (const line of lines) {
    for (const w of line.words) {
      if (!w.text.trim()) continue;
      const hgt = (w.y1 - w.y0) / scale, u = w.x0 / scale, v = P.vh - w.y1 / scale + hgt * 0.12;
      const [x, y] = P.r ? P.toPage(u, v) : [u + page.getMediaBox().x, v + page.getMediaBox().y];
      segs.push({ text: w.text + ' ', x, y, w: (w.x1 - w.x0) / scale + hgt * 0.3, size: hgt * 1.15 });
    }
  }
  addTextLayer(pdf, page, segs);
}

/** 辨識結果的純文字：中文字之間不留空白。 */
export const ocrText = lines => lines.map(l => l.words.map(w => w.text).reduce((s, t) => (!s ? t : /[　-鿿＀-￯]$/.test(s) && /^[　-鿿＀-￯]/.test(t) ? s + t : `${s} ${t}`), '')).join('\n');

export { PDFDocument, PDFString, PDFHexString };
