// 圖片工具用到的格式處理：照片資料（EXIF）讀取與無損移除、TIFF 讀入、BMP／ICO／GIF 輸出。
// 都是純位元組運算，不需要網路；HEIC、AVIF 這種大型編解碼器另外放在 image-tools.js 按需載入。
import { GIFEncoder, quantize, applyPalette } from 'gifenc';

const ascii = (u8: Uint8Array, at: number, n: number) => String.fromCharCode(...u8.subarray(at, at + n));
const isJpeg = (u8: Uint8Array) => u8[0] === 0xff && u8[1] === 0xd8;
const isPng = (u8: Uint8Array) => u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47;
const isWebp = (u8: Uint8Array) => ascii(u8, 0, 4) === 'RIFF' && ascii(u8, 8, 4) === 'WEBP';

/* ---------- EXIF（TIFF 結構）解析 ---------- */

const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

/** 讀一個 IFD：回傳 { 標籤: 值陣列 或 字串 }。t：TIFF 開頭在 v 裡的位置。 */
/** IFD 的值：數字陣列或字串（依標籤而定，讀的地方自己判斷） */
type Ifd = Record<number, any>; // 值的型別依標籤而定，屬於動態資料

function readIfd(v: DataView, t: number, at: number, le: boolean): Ifd {
  const out: Ifd = {};
  if (at < 0 || t + at + 2 > v.byteLength) return out;
  const n = v.getUint16(t + at, le);
  for (let i = 0; i < n; i++) {
    const e = t + at + 2 + i * 12;
    if (e + 12 > v.byteLength) break;
    const tag = v.getUint16(e, le), type = v.getUint16(e + 2, le), count = v.getUint32(e + 4, le);
    const size = (SIZE[type] ?? 1) * count;
    const p = size <= 4 ? e + 8 : t + v.getUint32(e + 8, le);
    if (p + size > v.byteLength || count > 1e6) continue;
    if (type === 2) { let s = ''; for (let k = 0; k < count; k++) { const c = v.getUint8(p + k); if (!c) break; s += String.fromCharCode(c); } out[tag] = s.trim(); continue; }
    const vals = [];
    for (let k = 0; k < Math.min(count, 4096); k++) {
      const q = p + k * SIZE[type];
      vals.push(type === 3 ? v.getUint16(q, le) : type === 4 ? v.getUint32(q, le) : type === 9 ? v.getInt32(q, le)
        : type === 5 ? v.getUint32(q, le) / (v.getUint32(q + 4, le) || 1) : type === 10 ? v.getInt32(q, le) / (v.getInt32(q + 4, le) || 1) : v.getUint8(q));
    }
    out[tag] = vals;
  }
  return out;
}

/** 解析 TIFF 格式的 EXIF 區塊（從「II*」或「MM*」開始）。 */
function parseTiffExif(u8: Uint8Array, t: number): { ifd0: Ifd; exif: Ifd; gps: Ifd } | null {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (t + 8 > v.byteLength) return null;
  const order = v.getUint16(t);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  const ifd0 = readIfd(v, t, v.getUint32(t + 4, le), le);
  const exif = ifd0[0x8769] ? readIfd(v, t, ifd0[0x8769][0], le) : {};
  const gps = ifd0[0x8825] ? readIfd(v, t, ifd0[0x8825][0], le) : {};
  return { ifd0, exif, gps };
}

const dms = (a: number[], ref: string) => {
  if (!Array.isArray(a) || a.length < 3) return null;
  const d = a[0] + a[1] / 60 + a[2] / 3600;
  return /[SW]/.test(ref ?? '') ? -d : d;
};

/**
 * 找出圖片帶的照片資料。回傳 [[項目, 內容], …]，沒有就是空陣列；另外回傳 orientation（1 = 正常）。
 * 支援 JPEG、PNG、WebP，HEIC／AVIF／TIFF 用通用搜尋找 EXIF。
 */
export function readMeta(buf: ArrayBuffer): { found: string[][]; orientation: number } {
  const u8 = new Uint8Array(buf);
  const found: string[][] = [], extra = new Set<string>();
  let tiff: ReturnType<typeof parseTiffExif> = null;
  const take = (at: number) => { if (!tiff) tiff = parseTiffExif(u8, at); };
  if (isJpeg(u8)) {
    for (let p = 2; p + 4 <= u8.length && u8[p] === 0xff;) {
      const m = u8[p + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
      if (m === 0xda) break;
      const len = u8[p + 2] << 8 | u8[p + 3], body = p + 4;
      if (m === 0xe1 && ascii(u8, body, 6) === 'Exif\0\0') take(body + 6);
      else if (m === 0xe1 && ascii(u8, body, 28) === 'http://ns.adobe.com/xap/1.0/') extra.add('XMP 資料');
      else if (m === 0xed) extra.add('IPTC 資料');
      else if (m === 0xfe) extra.add('註解');
      else if (m >= 0xe3 && m <= 0xef && m !== 0xee) extra.add('相機廠商資料');
      p += 2 + len;
    }
  } else if (isPng(u8)) {
    for (let p = 8; p + 12 <= u8.length;) {
      const len = (u8[p] << 24 | u8[p + 1] << 16 | u8[p + 2] << 8 | u8[p + 3]) >>> 0, type = ascii(u8, p + 4, 4);
      if (type === 'eXIf') take(p + 8);
      else if (/^(tEXt|zTXt|iTXt)$/.test(type)) {
        let k = p + 8; while (k < p + 8 + len && u8[k]) k++;
        const key = ascii(u8, p + 8, k - p - 8);
        extra.add(key === 'XML:com.adobe.xmp' ? 'XMP 資料' : `文字：${key}`);
      } else if (type === 'tIME') extra.add('修改時間');
      if (type === 'IEND') break;
      p += 12 + len;
    }
  } else if (isWebp(u8)) {
    for (let p = 12; p + 8 <= u8.length;) {
      const type = ascii(u8, p, 4), len = u8[p + 4] | u8[p + 5] << 8 | u8[p + 6] << 16 | u8[p + 7] << 24;
      if (type === 'EXIF') take(ascii(u8, p + 8, 6) === 'Exif\0\0' ? p + 14 : p + 8);
      if (type === 'XMP ') extra.add('XMP 資料');
      p += 8 + len + (len & 1);
    }
  } else {
    // HEIC、AVIF 等：EXIF 放在檔案某處，以「Exif\0\0」開頭
    const n = Math.min(u8.length, 1 << 20);
    for (let i = 0; i + 14 < n; i++) {
      if (u8[i] === 0x45 && u8[i + 1] === 0x78 && u8[i + 2] === 0x69 && u8[i + 3] === 0x66 && !u8[i + 4] && !u8[i + 5]) { take(i + 6); if (tiff) break; }
    }
  }
  let orientation = 1;
  if (tiff) {
    const { ifd0, exif, gps } = tiff;
    const lat = dms(gps[2], gps[1]), lon = dms(gps[4], gps[3]);
    if (lat != null && lon != null) found.push(['GPS 位置', `${lat.toFixed(5)}, ${lon.toFixed(5)}`]);
    else if (Object.keys(gps).length) found.push(['GPS 位置', '有']);
    const camera = [ifd0[0x010f], ifd0[0x0110]].filter(s => typeof s === 'string' && s).join(' ');
    if (camera) found.push(['相機', camera]);
    if (typeof exif[0xa434] === 'string' && exif[0xa434]) found.push(['鏡頭', exif[0xa434]]);
    const time = exif[0x9003] || exif[0x9004] || ifd0[0x0132];
    if (typeof time === 'string' && time) found.push(['拍攝時間', time.replace(/^(\d{4}):(\d\d):(\d\d)/, '$1-$2-$3')]);
    for (const [tag, label] of [[0x0131, '軟體'], [0x013b, '作者'], [0x8298, '版權'], [0x010e, '說明']] as const) {
      if (typeof ifd0[tag] === 'string' && ifd0[tag]) found.push([label, ifd0[tag]]);
    }
    for (const [tag, label] of [[0xa430, '相機主人'], [0xa431, '相機序號']] as const) {
      if (typeof exif[tag] === 'string' && exif[tag]) found.push([label, exif[tag]]);
    }
    if (exif[0x829a] || exif[0x829d] || exif[0x8827] || exif[0x920a]) found.push(['拍攝設定', [
      exif[0x829a] && (exif[0x829a][0] < 1 ? `1/${Math.round(1 / exif[0x829a][0])} 秒` : `${exif[0x829a][0]} 秒`),
      exif[0x829d] && `f/${+exif[0x829d][0].toFixed(1)}`, exif[0x8827] && `ISO ${exif[0x8827][0]}`, exif[0x920a] && `${+exif[0x920a][0].toFixed(1)} mm`,
    ].filter(Boolean).join('，')]);
    orientation = ifd0[0x0112]?.[0] ?? 1;
    if (!found.length) found.push(['EXIF', '有']);
  }
  for (const x of extra) found.push(x.includes('：') ? x.split('：') : [x, '有']);
  return { found, orientation };
}

/* ---------- 無損移除照片資料 ---------- */

/** 只帶方向的最小 EXIF：照片轉正靠它，不含任何個人資料。 */
function orientationApp1(o: number) {
  const b = new Uint8Array(36);
  const v = new DataView(b.buffer);
  b.set([0xff, 0xe1]); v.setUint16(2, 34);
  b.set([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8], 4);
  v.setUint16(18, 1); v.setUint16(20, 0x0112); v.setUint16(22, 3); v.setUint32(24, 1); v.setUint16(28, o);
  return b; // 後面 4 個 0 是「沒有下一個 IFD」
}

/**
 * 移除 JPEG 的 EXIF、XMP、IPTC、註解等，影像資料原封不動（不重新壓縮）。
 * 保留 JFIF、ICC 色彩設定檔與 Adobe 標記（影響顏色）；照片方向另外補一個只含方向的 EXIF。
 */
export function stripJpeg(buf: ArrayBuffer): Blob {
  const u8 = new Uint8Array(buf);
  if (!isJpeg(u8)) throw new Error('不是 JPEG 檔');
  const { orientation } = readMeta(buf);
  const parts = [u8.subarray(0, 2)];
  let p = 2, inserted = orientation === 1;
  const addOrientation = () => { if (!inserted) { parts.push(orientationApp1(orientation)); inserted = true; } };
  while (p + 4 <= u8.length && u8[p] === 0xff) {
    const m = u8[p + 1];
    if (m === 0xff) { p++; continue; } // 填充用的 FF
    if (m === 0xda) break;
    const len = u8[p + 2] << 8 | u8[p + 3], seg = u8.subarray(p, p + 2 + len), body = p + 4;
    const keep = (m === 0xe0 && /^JF(IF|XX)\0$/.test(ascii(u8, body, 5))) || (m === 0xe2 && ascii(u8, body, 12) === 'ICC_PROFILE\0') || m === 0xee
      || !((m >= 0xe0 && m <= 0xef) || m === 0xfe);
    if (m !== 0xe0) addOrientation(); // 放在 JFIF 之後
    if (keep) parts.push(seg);
    p += 2 + len;
  }
  addOrientation();
  parts.push(u8.subarray(p));
  return new Blob(parts, { type: 'image/jpeg' });
}

/** 移除 PNG 的文字、EXIF 與時間區塊，影像不動。 */
export function stripPng(buf: ArrayBuffer): Blob {
  const u8 = new Uint8Array(buf);
  const parts = [u8.subarray(0, 8)];
  for (let p = 8; p + 12 <= u8.length;) {
    const len = (u8[p] << 24 | u8[p + 1] << 16 | u8[p + 2] << 8 | u8[p + 3]) >>> 0, type = ascii(u8, p + 4, 4);
    if (!/^(tEXt|zTXt|iTXt|eXIf|tIME)$/.test(type)) parts.push(u8.subarray(p, p + 12 + len));
    p += 12 + len;
    if (type === 'IEND') break;
  }
  return new Blob(parts, { type: 'image/png' });
}

/** 移除 WebP 的 EXIF 與 XMP 區塊，影像不動。 */
export function stripWebp(buf: ArrayBuffer): Blob {
  const u8 = new Uint8Array(buf);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let p = 12; p + 8 <= u8.length;) {
    const type = ascii(u8, p, 4), len = u8[p + 4] | u8[p + 5] << 8 | u8[p + 6] << 16 | u8[p + 7] << 24;
    const chunk = u8.slice(p, p + 8 + len + (len & 1));
    if (type === 'VP8X') chunk[8] &= ~0x0c; // 拿掉「有 EXIF／XMP」的旗標
    if (type !== 'EXIF' && type !== 'XMP ') parts.push(chunk);
    p += 8 + len + (len & 1);
  }
  const size = parts.reduce((n, c) => n + c.length, 4);
  const head = new Uint8Array(12);
  head.set(u8.subarray(0, 12)); new DataView(head.buffer).setUint32(4, size, true);
  return new Blob([head, ...parts], { type: 'image/webp' });
}

/* ---------- TIFF 讀入 ---------- */

function lzw(src: Uint8Array) {
  const out: number[] = [];
  let dict: number[][] = [], bits = 9, pos = 0, prev: number[] = null;
  const reset = () => { dict = []; for (let i = 0; i < 256; i++) dict.push([i]); dict.push(null, null); bits = 9; };
  const read = () => {
    let v = 0;
    for (let i = 0; i < bits; i++) {
      const byte = src[pos >> 3];
      if (byte === undefined) return 257;
      v = v << 1 | (byte >> (7 - (pos & 7)) & 1); pos++;
    }
    return v;
  };
  reset();
  for (;;) {
    const code = read();
    if (code === 257) break;
    if (code === 256) { reset(); prev = null; continue; }
    let entry: number[];
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (prev) entry = prev.concat(prev[0]);
    else break;
    for (const b of entry) out.push(b);
    if (prev) dict.push(prev.concat(entry[0]));
    prev = entry;
    if (dict.length + 1 >= 1 << bits && bits < 12) bits++;
  }
  return Uint8Array.from(out);
}

function packbits(src: Uint8Array, size: number) {
  const out = new Uint8Array(size);
  let i = 0, o = 0;
  while (i < src.length && o < size) {
    const n = src[i] << 24 >> 24; i++;
    if (n >= 0) { out.set(src.subarray(i, i + n + 1), o); o += n + 1; i += n + 1; }
    else if (n !== -128) { out.fill(src[i], o, o + 1 - n); o += 1 - n; i++; }
  }
  return out;
}

const inflate = async (data: Uint8Array<ArrayBuffer>) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());

/** 讀 TIFF 的第一張圖：回傳 ImageData。支援未壓縮、LZW、PackBits、Deflate；RGB、灰階、調色盤、CMYK。 */
export async function decodeTiff(buf: ArrayBuffer): Promise<ImageData> {
  const u8 = new Uint8Array(buf), v = new DataView(buf);
  const order = v.getUint16(0), le = order === 0x4949;
  if (!(le || order === 0x4d4d) || v.getUint16(2, le) !== 42) throw new Error('不是 TIFF 檔');
  const t = readIfd(v, 0, v.getUint32(4, le), le);
  const one = (tag: number, def?: number): number => t[tag]?.[0] ?? def;
  const W = one(256), H = one(257), spp = one(277, 1), bps = one(258, 1), comp = one(259, 1), photo = one(262, 1), predictor = one(317, 1);
  if (!W || !H) throw new Error('TIFF 缺少尺寸');
  if (one(284, 1) !== 1 || ![1, 8, 16].includes(bps) || ![1, 5, 8, 32773, 32946].includes(comp) || ![0, 1, 2, 3, 5].includes(photo)) {
    throw new Error('這種 TIFF 編碼目前不支援');
  }
  const tiled = !!t[322];
  const cw = tiled ? one(322) : W, ch = tiled ? one(323) : Math.min(H, one(278, H));
  const offsets = t[tiled ? 324 : 273] ?? [], counts = t[tiled ? 325 : 279] ?? [];
  const rowBytes = (w: number) => Math.ceil(w * spp * bps / 8);
  const chunkSize = rowBytes(cw) * ch;
  const raw = new Uint8Array(rowBytes(W) * H);
  const across = Math.ceil(W / cw);
  for (let k = 0; k < offsets.length; k++) {
    let data = u8.subarray(offsets[k], offsets[k] + (counts[k] ?? u8.length));
    if (comp === 5) data = lzw(data);
    else if (comp === 32773) data = packbits(data, chunkSize);
    else if (comp === 8 || comp === 32946) data = await inflate(data);
    if (predictor === 2 && bps === 8) {
      const rb = rowBytes(cw), d = data = Uint8Array.from(data);
      for (let y = 0; y < ch; y++) for (let x = spp; x < rb; x++) d[y * rb + x] = d[y * rb + x] + d[y * rb + x - spp] & 255;
    }
    if (!tiled) { raw.set(data.subarray(0, Math.min(data.length, raw.length - k * chunkSize)), k * chunkSize); continue; }
    if (bps === 1) throw new Error('這種 TIFF 編碼目前不支援');
    const tx = (k % across) * cw, ty = Math.floor(k / across) * ch, bpp = spp * bps / 8;
    for (let y = 0; y < ch && ty + y < H; y++) {
      const w = Math.min(cw, W - tx);
      raw.set(data.subarray(y * cw * bpp, (y * cw + w) * bpp), ((ty + y) * W + tx) * bpp);
    }
  }
  const img = new ImageData(W, H), px = img.data, rb = rowBytes(W);
  const sample = (y: number, i: number) => {
    if (bps === 8) return raw[y * rb + i];
    if (bps === 16) return raw[y * rb + i * 2 + (le ? 1 : 0)];
    return (raw[y * rb + (i >> 3)] >> (7 - (i & 7)) & 1) * 255;
  };
  const map = t[320], mapMax = 1 << bps;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4, s = (i: number) => sample(y, x * spp + i);
      let r, g, b, a = 255;
      if (photo === 2) { r = s(0); g = s(1); b = s(2); if (spp > 3) a = s(3); }
      else if (photo === 3) {
        const i = bps === 8 ? raw[y * rb + x * spp] : bps === 16 ? (le ? raw[y * rb + x * 2] | raw[y * rb + x * 2 + 1] << 8 : raw[y * rb + x * 2] << 8 | raw[y * rb + x * 2 + 1]) : s(0) / 255;
        r = map[i] >> 8; g = map[mapMax + i] >> 8; b = map[2 * mapMax + i] >> 8;
      } else if (photo === 5) { const k = 255 - s(3); r = (255 - s(0)) * k / 255; g = (255 - s(1)) * k / 255; b = (255 - s(2)) * k / 255; }
      else { r = g = b = photo === 0 ? 255 - s(0) : s(0); if (spp > 1) a = s(1); }
      px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a;
    }
  }
  return img;
}

/* ---------- 輸出：BMP、ICO、GIF ---------- */

/** 24 位元 BMP（透明的地方用白色墊底）。 */
export function encodeBmp(img: ImageData): Blob {
  const { width: W, height: H, data } = img, row = Math.ceil(W * 3 / 4) * 4, size = 54 + row * H;
  const b = new Uint8Array(size), v = new DataView(b.buffer);
  b.set([0x42, 0x4d]); v.setUint32(2, size, true); v.setUint32(10, 54, true);
  v.setUint32(14, 40, true); v.setInt32(18, W, true); v.setInt32(22, H, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true);
  v.setUint32(34, row * H, true); v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
  for (let y = 0; y < H; y++) {
    const o = 54 + (H - 1 - y) * row;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, a = data[i + 3] / 255, mix = (c: number) => Math.round(c * a + 255 * (1 - a));
      b[o + x * 3] = mix(data[i + 2]); b[o + x * 3 + 1] = mix(data[i + 1]); b[o + x * 3 + 2] = mix(data[i]);
    }
  }
  return new Blob([b], { type: 'image/bmp' });
}

/** 多尺寸 ICO：每個尺寸一張 PNG。pngs：[{ size, bytes }] */
export function encodeIco(pngs: { size: number; bytes: Uint8Array<ArrayBuffer> }[]): Blob {
  const head = new Uint8Array(6 + 16 * pngs.length), v = new DataView(head.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, pngs.length, true);
  let offset = head.length;
  pngs.forEach(({ size, bytes }, i) => {
    const e = 6 + 16 * i;
    head[e] = size >= 256 ? 0 : size; head[e + 1] = size >= 256 ? 0 : size;
    v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, bytes.length, true); v.setUint32(e + 12, offset, true);
    offset += bytes.length;
  });
  return new Blob([head, ...pngs.map(p => p.bytes)], { type: 'image/x-icon' });
}

/** 單張 GIF（256 色）；有透明的話保留一個透明色。 */
export function encodeGif(img: ImageData): Blob {
  const { width, height, data } = img;
  const alpha = data.some((c, i) => (i & 3) === 3 && c < 128);
  const palette = quantize(data, 256, alpha ? { format: 'rgba4444', oneBitAlpha: true } : {});
  const index = applyPalette(data, palette, alpha ? 'rgba4444' : 'rgb565');
  const gif = GIFEncoder();
  const transparentIndex = alpha ? palette.findIndex(p => p[3] === 0) : -1;
  gif.writeFrame(index, width, height, { palette, ...(transparentIndex >= 0 ? { transparent: true, transparentIndex } : {}) });
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}
