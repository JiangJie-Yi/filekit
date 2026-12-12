// 字型檔轉換：TTF／OTF（桌面字型）、WOFF、WOFF2 互轉。
// WOFF 是把字型表一張張用 zlib 壓縮，瀏覽器內建的 CompressionStream 就能做；
// WOFF2 用 Google 的 woff2（MIT）編成的 wasm（wawoff2 套件，MIT），用到時才載入。

const oops = text => Object.assign(new Error(text), { quiet: true }); // 檔案內容的問題，給使用者看，不用記到主控台
const tag = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
const pad4 = n => (n + 3) & ~3;

/** 看檔頭判斷格式：ttf、otf、woff、woff2，認不得回傳 null。 */
export function fontFormat(bytes) {
  if (bytes.length < 12) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), t = tag(v, 0);
  if (t === 'wOFF') return 'woff';
  if (t === 'wOF2') return 'woff2';
  if (t === 'OTTO') return 'otf';
  if (v.getUint32(0) === 0x00010000 || t === 'true') return 'ttf';
  if (t === 'ttcf') return 'ttc';
  return null;
}

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const deflate = bytes => pipe(bytes, new CompressionStream('deflate'));
const inflate = bytes => pipe(bytes, new DecompressionStream('deflate'));

function checksum(bytes, off, len) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  const end = off + (len & ~3);
  for (let i = off; i < end; i += 4) sum = (sum + v.getUint32(i)) >>> 0;
  if (len & 3) { let last = 0; for (let k = 0; k < 4; k++) last = (last << 8) | (k < (len & 3) ? bytes[end + k] : 0); sum = (sum + (last >>> 0)) >>> 0; }
  return sum;
}

/** 讀桌面字型（sfnt）的字型表。 */
function sfntTables(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = v.getUint16(4), tables = [];
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16, offset = v.getUint32(o + 8), length = v.getUint32(o + 12);
    if (offset + length > bytes.length) throw oops('字型檔不完整或已損壞');
    tables.push({ tag: tag(v, o), checksum: v.getUint32(o + 4), data: bytes.subarray(offset, offset + length) });
  }
  return { flavor: v.getUint32(0), tables };
}

/** 字型表 → 桌面字型（sfnt）：表照字母排序、4 位元組對齊，重算 head 的 checkSumAdjustment。 */
function buildSfnt(flavor, tables) {
  tables = [...tables].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const n = tables.length, size = 12 + 16 * n + tables.reduce((s, t) => s + pad4(t.data.length), 0);
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  const pow = 2 ** Math.floor(Math.log2(n));
  v.setUint32(0, flavor); v.setUint16(4, n); v.setUint16(6, pow * 16); v.setUint16(8, Math.log2(pow)); v.setUint16(10, n * 16 - pow * 16);
  let at = 12 + 16 * n, headAt = -1;
  tables.forEach((t, i) => {
    const o = 12 + i * 16;
    for (let k = 0; k < 4; k++) v.setUint8(o + k, t.tag.charCodeAt(k));
    out.set(t.data, at);
    if (t.tag === 'head') { headAt = at; v.setUint32(at + 8, 0); }
    v.setUint32(o + 4, checksum(out, at, t.data.length)); v.setUint32(o + 8, at); v.setUint32(o + 12, t.data.length);
    at += pad4(t.data.length);
  });
  if (headAt >= 0) v.setUint32(headAt + 8, (0xb1b0afba - checksum(out, 0, out.length)) >>> 0);
  return out;
}

async function sfntToWoff(bytes) {
  const { flavor, tables } = sfntTables(bytes);
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const packed = await Promise.all(tables.map(async t => {
    const z = await deflate(t.data);
    return z.length < t.data.length ? z : t.data; // 壓了沒有變小就存原樣（規格允許）
  }));
  const n = tables.length, total = 44 + 20 * n + packed.reduce((s, p) => s + pad4(p.length), 0);
  const out = new Uint8Array(total), v = new DataView(out.buffer);
  const sfntSize = 12 + 16 * n + tables.reduce((s, t) => s + pad4(t.data.length), 0);
  const head = tables.find(t => t.tag === 'head');
  const version = head && head.data.length >= 8 ? new DataView(head.data.buffer, head.data.byteOffset).getUint32(4) : 0x10000;
  v.setUint32(0, 0x774f4646); v.setUint32(4, flavor); v.setUint32(8, total); v.setUint16(12, n); v.setUint32(16, sfntSize);
  v.setUint16(20, version >>> 16); v.setUint16(22, version & 0xffff); // 主、次版本號沿用字型自己的版本
  let at = 44 + 20 * n;
  tables.forEach((t, i) => {
    const o = 44 + i * 20;
    for (let k = 0; k < 4; k++) v.setUint8(o + k, t.tag.charCodeAt(k));
    out.set(packed[i], at);
    v.setUint32(o + 4, at); v.setUint32(o + 8, packed[i].length); v.setUint32(o + 12, t.data.length); v.setUint32(o + 16, checksum(t.data, 0, t.data.length));
    at += pad4(packed[i].length);
  });
  return out;
}

async function woffToSfnt(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flavor = v.getUint32(4), n = v.getUint16(12), tables = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, offset = v.getUint32(o + 4), comp = v.getUint32(o + 8), orig = v.getUint32(o + 12);
    if (offset + comp > bytes.length) throw oops('字型檔不完整或已損壞');
    const raw = bytes.subarray(offset, offset + comp);
    const data = comp < orig ? await inflate(raw) : raw;
    if (data.length !== orig) throw oops('字型檔不完整或已損壞');
    tables.push({ tag: tag(v, o), data });
  }
  return buildSfnt(flavor, tables);
}

// wasm 很大（約 1 MB），用到 WOFF2 時才初始化
const woff2 = { compress: () => import('wawoff2/compress.js').then(m => m.default ?? m), decompress: () => import('wawoff2/decompress.js').then(m => m.default ?? m) };

/** 任一格式 → 桌面字型（sfnt） */
async function toSfnt(bytes, from) {
  if (from === 'ttf' || from === 'otf') return bytes;
  if (from === 'woff') return woffToSfnt(bytes);
  if (from === 'woff2') {
    try { return new Uint8Array(await (await woff2.decompress())(bytes)); }
    catch { throw oops('字型檔不完整或已損壞'); }
  }
  throw oops(from === 'ttc' ? '字型集合（.ttc）無法轉換，請先拆成單一字型' : '這不是 TTF、OTF、WOFF 或 WOFF2 字型');
}

export const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

/**
 * 轉換字型。to：'sfnt'（桌面字型，依外框存成 .ttf 或 .otf）、'woff'、'woff2'。
 * 回傳 { bytes, ext }。
 */
export async function convertFont(input, to) {
  const from = fontFormat(input);
  const sfnt = await toSfnt(input, from);
  const ext = sfntTables(sfnt).flavor === 0x4f54544f ? 'otf' : 'ttf';
  if (to === 'sfnt') return { bytes: sfnt, ext };
  if (to === 'woff') return { bytes: await sfntToWoff(sfnt), ext: 'woff' };
  if (to === 'woff2') {
    let out;
    try { out = await (await woff2.compress())(sfnt); } catch { out = null; }
    if (!out?.length) throw oops('這個字型無法壓成 WOFF2');
    return { bytes: new Uint8Array(out), ext: 'woff2' };
  }
  throw oops('不支援的格式');
}
