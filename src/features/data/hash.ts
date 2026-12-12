import { breathe } from '../../shared/dom';
// 檔案校驗碼：MD5、SHA-1、SHA-256、SHA-512。
// 瀏覽器內建的 crypto.subtle 沒有 MD5，也不能分段計算；大檔案要一段一段讀，所以這裡自己算。

const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n));
const hex = (words: number[], little = false) => words.map(w => {
  const v = little ? ((w & 0xff) << 24 | (w >>> 8 & 0xff) << 16 | (w >>> 16 & 0xff) << 8 | w >>> 24) >>> 0 : w >>> 0;
  return v.toString(16).padStart(8, '0');
}).join('');

/** 共用的分塊邏輯：收滿一塊（64 或 128 bytes）就交給 block()。 */
abstract class Blocks {
  size: number; little: boolean; buf: Uint8Array; fill: number; total: number;
  constructor(size: number, little: boolean) { this.size = size; this.little = little; this.buf = new Uint8Array(size); this.fill = 0; this.total = 0; }
  abstract block(v: DataView, o: number): void;
  update(data: Uint8Array) {
    this.total += data.length;
    let i = 0;
    if (this.fill) {
      const n = Math.min(this.size - this.fill, data.length);
      this.buf.set(data.subarray(0, n), this.fill); this.fill += n; i = n;
      if (this.fill < this.size) return;
      this.block(new DataView(this.buf.buffer), 0); this.fill = 0;
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (; i + this.size <= data.length; i += this.size) this.block(view, i);
    this.buf.set(data.subarray(i)); this.fill = data.length - i;
  }
  finish() {
    // 補 0x80、補零，最後放總長度（位元數）
    const lenBytes = this.size === 128 ? 16 : 8, bits = this.total * 8;
    const pad = new Uint8Array(((this.fill + 1 + lenBytes + this.size - 1) / this.size | 0) * this.size - this.fill);
    pad[0] = 0x80;
    const v = new DataView(pad.buffer), end = pad.length, hi = Math.floor(bits / 2 ** 32), lo = bits >>> 0;
    if (this.little) { v.setUint32(end - 8, lo, true); v.setUint32(end - 4, hi, true); }
    else { v.setUint32(end - 8, hi); v.setUint32(end - 4, lo); }
    this.update(pad);
  }
}

const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
class MD5 extends Blocks {
  h: number[]; w: Int32Array;
  constructor() { super(64, true); this.h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]; this.w = new Int32Array(16); }
  block(v: DataView, o: number) {
    const w = this.w;
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4, true);
    let [a, b, c, d] = this.h;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
      else { f = c ^ (b | ~d); g = (7 * i) & 15; }
      const t = d; d = c; c = b;
      b = (b + rotl((a + f + MD5_K[i] + w[g]) | 0, MD5_S[(i >> 4) * 4 + (i & 3)])) | 0;
      a = t;
    }
    const h = this.h; h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
  }
  digest() { this.finish(); return hex(this.h, true); }
}

class SHA1 extends Blocks {
  h: number[]; w: Int32Array;
  constructor() { super(64, false); this.h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0]; this.w = new Int32Array(80); }
  block(v: DataView, o: number) {
    const w = this.w;
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = this.h;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? ((b & c) | (~b & d)) + 0x5a827999 : i < 40 ? (b ^ c ^ d) + 0x6ed9eba1 : i < 60 ? ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc : (b ^ c ^ d) + 0xca62c1d6;
      const t = (rotl(a, 5) + f + e + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    const h = this.h; h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0;
  }
  digest() { this.finish(); return hex(this.h); }
}

const K256 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2].map(x => x | 0);
class SHA256 extends Blocks {
  h: number[]; w: Int32Array;
  constructor() { super(64, false); this.h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map(x => x | 0); this.w = new Int32Array(64); }
  block(v: DataView, o: number) {
    const w = this.w;
    for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      w[i] = (w[i - 16] + (rotl(x, 25) ^ rotl(x, 14) ^ (x >>> 3)) + w[i - 7] + (rotl(y, 15) ^ rotl(y, 13) ^ (y >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, h] = this.h;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotl(e, 26) ^ rotl(e, 21) ^ rotl(e, 7)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
      const t2 = ((rotl(a, 30) ^ rotl(a, 19) ^ rotl(a, 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    const s = this.h;
    s[0] = (s[0] + a) | 0; s[1] = (s[1] + b) | 0; s[2] = (s[2] + c) | 0; s[3] = (s[3] + d) | 0;
    s[4] = (s[4] + e) | 0; s[5] = (s[5] + f) | 0; s[6] = (s[6] + g) | 0; s[7] = (s[7] + h) | 0;
  }
  digest() { this.finish(); return hex(this.h); }
}

// SHA-512 用 64 位元運算；JavaScript 沒有，拆成高低兩個 32 位元
const K512 = [
  '428a2f98d728ae22', '7137449123ef65cd', 'b5c0fbcfec4d3b2f', 'e9b5dba58189dbbc', '3956c25bf348b538', '59f111f1b605d019', '923f82a4af194f9b', 'ab1c5ed5da6d8118',
  'd807aa98a3030242', '12835b0145706fbe', '243185be4ee4b28c', '550c7dc3d5ffb4e2', '72be5d74f27b896f', '80deb1fe3b1696b1', '9bdc06a725c71235', 'c19bf174cf692694',
  'e49b69c19ef14ad2', 'efbe4786384f25e3', '0fc19dc68b8cd5b5', '240ca1cc77ac9c65', '2de92c6f592b0275', '4a7484aa6ea6e483', '5cb0a9dcbd41fbd4', '76f988da831153b5',
  '983e5152ee66dfab', 'a831c66d2db43210', 'b00327c898fb213f', 'bf597fc7beef0ee4', 'c6e00bf33da88fc2', 'd5a79147930aa725', '06ca6351e003826f', '142929670a0e6e70',
  '27b70a8546d22ffc', '2e1b21385c26c926', '4d2c6dfc5ac42aed', '53380d139d95b3df', '650a73548baf63de', '766a0abb3c77b2a8', '81c2c92e47edaee6', '92722c851482353b',
  'a2bfe8a14cf10364', 'a81a664bbc423001', 'c24b8b70d0f89791', 'c76c51a30654be30', 'd192e819d6ef5218', 'd69906245565a910', 'f40e35855771202a', '106aa07032bbd1b8',
  '19a4c116b8d2d0c8', '1e376c085141ab53', '2748774cdf8eeb99', '34b0bcb5e19b48a8', '391c0cb3c5c95a63', '4ed8aa4ae3418acb', '5b9cca4f7763e373', '682e6ff3d6b2b8a3',
  '748f82ee5defb2fc', '78a5636f43172f60', '84c87814a1f0ab72', '8cc702081a6439ec', '90befffa23631e28', 'a4506cebde82bde9', 'bef9a3f7b2c67915', 'c67178f2e372532b',
  'ca273eceea26619c', 'd186b8c721c0c207', 'eada7dd6cde0eb1e', 'f57d4f7fee6ed178', '06f067aa72176fba', '0a637dc5a2c898a6', '113f9804bef90dae', '1b710b35131c471b',
  '28db77f523047d84', '32caab7b40c72493', '3c9ebe0a15c9bebc', '431d67c49c100d4c', '4cc5d4becb3e42b6', '597f299cfc657e2a', '5fcb6fab3ad6faec', '6c44198c4a475817',
].flatMap(s => [parseInt(s.slice(0, 8), 16) | 0, parseInt(s.slice(8), 16) | 0]);
class SHA512 extends Blocks {
  h: Int32Array; w: Int32Array;
  constructor() {
    super(128, false);
    this.h = Int32Array.from(['6a09e667f3bcc908', 'bb67ae8584caa73b', '3c6ef372fe94f82b', 'a54ff53a5f1d36f1', '510e527fade682d1', '9b05688c2b3e6c1f', '1f83d9abfb41bd6b', '5be0cd19137e2179']
      .flatMap(s => [parseInt(s.slice(0, 8), 16) | 0, parseInt(s.slice(8), 16) | 0]));
    this.w = new Int32Array(160);
  }
  block(v: DataView, o: number) {
    const W = this.w, H = this.h;
    for (let i = 0; i < 32; i++) W[i] = v.getInt32(o + i * 4);
    for (let i = 16; i < 80; i++) {
      // σ0 = rotr1 ^ rotr8 ^ shr7；σ1 = rotr19 ^ rotr61 ^ shr6
      let xh = W[(i - 15) * 2], xl = W[(i - 15) * 2 + 1];
      const s0h = ((xh >>> 1) | (xl << 31)) ^ ((xh >>> 8) | (xl << 24)) ^ (xh >>> 7);
      const s0l = ((xl >>> 1) | (xh << 31)) ^ ((xl >>> 8) | (xh << 24)) ^ ((xl >>> 7) | (xh << 25));
      xh = W[(i - 2) * 2]; xl = W[(i - 2) * 2 + 1];
      const s1h = ((xh >>> 19) | (xl << 13)) ^ ((xl >>> 29) | (xh << 3)) ^ (xh >>> 6);
      const s1l = ((xl >>> 19) | (xh << 13)) ^ ((xh >>> 29) | (xl << 3)) ^ ((xl >>> 6) | (xh << 26));
      let lo = (s0l >>> 0) + (s1l >>> 0) + (W[(i - 7) * 2 + 1] >>> 0) + (W[(i - 16) * 2 + 1] >>> 0);
      const hi = s0h + s1h + W[(i - 7) * 2] + W[(i - 16) * 2] + Math.floor(lo / 2 ** 32);
      W[i * 2] = hi | 0; W[i * 2 + 1] = lo | 0;
    }
    let ah = H[0], al = H[1], bh = H[2], bl = H[3], ch = H[4], cl = H[5], dh = H[6], dl = H[7];
    let eh = H[8], el = H[9], fh = H[10], fl = H[11], gh = H[12], gl = H[13], hh = H[14], hl = H[15];
    for (let i = 0; i < 80; i++) {
      // Σ1(e) = rotr14 ^ rotr18 ^ rotr41
      const S1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
      const S1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
      const chh = (eh & fh) ^ (~eh & gh), chl = (el & fl) ^ (~el & gl);
      let lo = (hl >>> 0) + (S1l >>> 0) + (chl >>> 0) + (K512[i * 2 + 1] >>> 0) + (W[i * 2 + 1] >>> 0);
      const t1h = (hh + S1h + chh + K512[i * 2] + W[i * 2] + Math.floor(lo / 2 ** 32)) | 0, t1l = lo | 0;
      // Σ0(a) = rotr28 ^ rotr34 ^ rotr39
      const S0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
      const S0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
      const mh = (ah & bh) ^ (ah & ch) ^ (bh & ch), ml = (al & bl) ^ (al & cl) ^ (bl & cl);
      lo = (S0l >>> 0) + (ml >>> 0);
      const t2h = (S0h + mh + Math.floor(lo / 2 ** 32)) | 0, t2l = lo | 0;
      hh = gh; hl = gl; gh = fh; gl = fl; fh = eh; fl = el;
      lo = (dl >>> 0) + (t1l >>> 0); eh = (dh + t1h + Math.floor(lo / 2 ** 32)) | 0; el = lo | 0;
      dh = ch; dl = cl; ch = bh; cl = bl; bh = ah; bl = al;
      lo = (t1l >>> 0) + (t2l >>> 0); ah = (t1h + t2h + Math.floor(lo / 2 ** 32)) | 0; al = lo | 0;
    }
    const add = (k: number, h: number, l: number) => { const lo = (H[k + 1] >>> 0) + (l >>> 0); H[k] = (H[k] + h + Math.floor(lo / 2 ** 32)) | 0; H[k + 1] = lo | 0; };
    add(0, ah, al); add(2, bh, bl); add(4, ch, cl); add(6, dh, dl); add(8, eh, el); add(10, fh, fl); add(12, gh, gl); add(14, hh, hl);
  }
  digest() { this.finish(); return hex([...this.h]); }
}

export const HASHES = { 'MD5': MD5, 'SHA-1': SHA1, 'SHA-256': SHA256, 'SHA-512': SHA512 };
export const CHUNK = 4 << 20; // 一次讀 4 MB：記憶體只用這麼多，檔案再大也不會整個讀進來


/**
 * 分段讀檔，同時算四種校驗碼。
 * progress(done, total)：讀到哪裡；stopped()：回傳 true 就中止（回傳 null）。
 */
export async function checksums(file: Blob, { progress, stopped }: { progress?: (done: number, total: number) => void; stopped?: () => boolean } = {}) {
  const all = Object.entries(HASHES).map(([name, H]): [string, Blocks & { digest(): string }] => [name, new H()]);
  for (let at = 0; at < file.size || at === 0; at += CHUNK) {
    if (stopped?.()) return null;
    const part = new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer());
    // 一次只交一小段給雜湊，中間讓畫面喘口氣
    for (let i = 0; i < part.length; i += 1 << 20) {
      const piece = part.subarray(i, i + (1 << 20));
      for (const [, h] of all) h.update(piece);
      progress?.(Math.min(file.size, at + i + piece.length), file.size);
      await breathe();
    }
    if (!file.size) break;
  }
  return Object.fromEntries(all.map(([name, h]) => [name, h.digest()]));
}

/** 使用者貼上的校驗碼：去掉空白、冒號、前綴（例如「SHA256: 」），比對時不分大小寫。 */
export function matchChecksum(text: string, sums: Record<string, string>) {
  const want = text.trim().replace(/^[\w-]+\s*[:=]\s*/, '').replace(/[\s:]/g, '').toLowerCase();
  if (!want) return null;
  const hit = Object.entries(sums).find(([, v]) => v === want);
  return hit ? hit[0] : false;
}
