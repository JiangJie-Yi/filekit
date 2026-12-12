// PDF 標準加密（自行實作，不需外部套件）：
//   加密：AES-256（PDF 2.0 的 V5／R6），開啟密碼＋權限密碼與權限旗標。
//   解密：RC4 40～128 位元、AES-128、AES-256（R2～R6），要有正確的密碼。
// 雜湊與 AES 用瀏覽器內建的 Web Crypto；MD5、RC4 只在讀舊檔時用到，寫在下面。
import { PDFDocument, PDFParser, PDFObjectStreamParser, PDFXRefStreamParser, PDFRawStream, PDFDict, PDFArray, PDFName, PDFNumber, PDFBool,
  PDFString, PDFHexString } from 'pdf-lib';
import type { PDFRef, PDFObject } from 'pdf-lib';

const subtle = () => {
  if (!globalThis.crypto?.subtle) throw new Error('這個瀏覽器不支援加密運算');
  return crypto.subtle;
};
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const random = n => crypto.getRandomValues(new Uint8Array(n));
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const le32 = n => Uint8Array.of(n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24 & 255);
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

/* ---------- MD5、RC4（只用在讀舊式加密） ---------- */

const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
export function md5(data) {
  const n = data.length, total = ((n + 8 >> 6) + 1) * 64, m = new Uint8Array(total);
  m.set(data); m[n] = 0x80;
  const v = new DataView(m.buffer); v.setUint32(total - 8, n * 8 >>> 0, true); v.setUint32(total - 4, Math.floor(n / 2 ** 29), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const w = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(off + i * 4, true);
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = b & c | ~b & d; g = i; }
      else if (i < 32) { f = d & b | ~d & c; g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = 7 * i % 16; }
      const s = S[(i >> 4) * 4 + i % 4], t = (a + f + K[i] + w[g]) >>> 0;
      a = d; d = c; c = b; b = (b + (t << s | t >>> 32 - s)) >>> 0;
    }
    a0 = a0 + a >>> 0; b0 = b0 + b >>> 0; c0 = c0 + c >>> 0; d0 = d0 + d >>> 0;
  }
  return concat(le32(a0), le32(b0), le32(c0), le32(d0));
}

export function rc4(key, data) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = j + s[i] + key[i % key.length] & 255; [s[i], s[j]] = [s[j], s[i]]; }
  const out = new Uint8Array(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = i + 1 & 255; j = j + s[i] & 255; [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[s[i] + s[j] & 255];
  }
  return out;
}

/* ---------- AES（Web Crypto 的 CBC 一定帶補位；不補位的情況另外處理） ---------- */

const keys = new Map();
const aesKey = (raw, use) => {
  const id = hex(raw) + use;
  if (!keys.has(id)) { if (keys.size > 64) keys.clear(); keys.set(id, subtle().importKey('raw', raw, 'AES-CBC', false, [use])); }
  return keys.get(id);
};
const cbcEncrypt = async (key, iv, data) => new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'encrypt'), data));
/** 不補位的 CBC 加密：資料長度是 16 的倍數，丟掉最後一塊補位即可。 */
const cbcEncryptRaw = async (key, iv, data) => (await cbcEncrypt(key, iv, data)).subarray(0, data.length);
/** 不補位的 CBC 解密：在密文後面接一塊「解開剛好是補位」的區塊，Web Crypto 就會接受。 */
async function cbcDecryptRaw(key, iv, data) {
  const last = data.length ? data.subarray(data.length - 16) : iv;
  const pad = new Uint8Array(16).fill(16).map((x, i) => x ^ last[i]);
  const extra = (await cbcEncrypt(key, new Uint8Array(16), pad)).subarray(0, 16);
  return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'decrypt'), concat(data, extra)));
}
/** PDF 的 AES 字串與資料流：前 16 位元組是 IV，後面是補位過的密文。 */
async function aesOpen(key, data) {
  if (data.length < 32 || data.length % 16) return data.length === 16 ? new Uint8Array(0) : data;
  const iv = data.subarray(0, 16), body = data.subarray(16);
  try { return new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv }, await aesKey(key, 'decrypt'), body)); }
  catch { return cbcDecryptRaw(key, iv, body); } // 少數產生器沒有補位
}
const aesSeal = async (key, data) => { const iv = random(16); return concat(iv, await cbcEncrypt(key, iv, data)); };

/* ---------- 密碼雜湊 ---------- */

const PAD = Uint8Array.from([0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a]);
/** 舊式（R2～R4）密碼：Latin-1，補到 32 位元組。 */
const padded = pw => { const b = Uint8Array.from([...pw].slice(0, 32), c => c.charCodeAt(0) & 255); return concat(b, PAD).subarray(0, 32); };
/** AES-256（R5、R6）密碼：UTF-8，最多 127 位元組。 */
const utf8 = pw => new TextEncoder().encode(pw.normalize('NFKC')).subarray(0, 127);
const sha = async (bits, data) => new Uint8Array(await subtle().digest(`SHA-${bits}`, data));

/** ISO 32000-2 演算法 2.B（R6）；R5 只做一次 SHA-256。 */
async function hash6(pw, salt, udata, r) {
  let k = await sha(256, concat(pw, salt, udata));
  if (r === 5) return k;
  for (let i = 0; ; i++) {
    const unit = concat(pw, k, udata), k1 = new Uint8Array(unit.length * 64);
    for (let j = 0; j < 64; j++) k1.set(unit, j * unit.length);
    const e = await cbcEncryptRaw(k.subarray(0, 16), k.subarray(16, 32), k1);
    let mod = 0; for (let j = 0; j < 16; j++) mod += e[j];
    k = await sha([256, 384, 512][mod % 3], e);
    // 規格的「輪數」從 1 算起：做完第 i+1 輪後，最後一個位元組 ≤ 輪數 − 32 才停（少算一輪會有約 3% 的密碼與其他軟體對不上）
    if (i >= 63 && e[e.length - 1] <= i + 1 - 32) break;
  }
  return k.subarray(0, 32);
}

/* ---------- 讀取加密設定、驗證密碼 ---------- */

const bytesOf = o => (o instanceof PDFString || o instanceof PDFHexString ? o.asBytes() : new Uint8Array(0));
const num = (d, k, def) => { const v = d.lookup(PDFName.of(k)); return v instanceof PDFNumber ? v.asNumber() : def; };

export class WrongPassword extends Error {
  declare quiet: boolean;
  constructor(text = '密碼不對') { super(text); this.quiet = true; }
}

function readSettings(context) {
  const enc = context.lookup(context.trailerInfo.Encrypt);
  if (!(enc instanceof PDFDict)) return null;
  const filter = enc.lookup(PDFName.of('Filter'));
  if (filter !== PDFName.of('Standard')) throw new Error('這份 PDF 使用憑證或其他特殊方式加密，無法用密碼解開');
  const V = num(enc, 'V', 0), R = num(enc, 'R', 2);
  let method = V >= 4 ? 'AESV2' : 'RC4', strMethod;
  if (V >= 4) {
    const cf = enc.lookup(PDFName.of('CF'));
    const pickMethod = key => {
      const name = enc.lookup(PDFName.of(key));
      if (!name || name === PDFName.of('Identity')) return 'None';
      const sub = cf instanceof PDFDict ? cf.lookup(name as PDFName) : null;
      const cfm = sub instanceof PDFDict ? sub.lookup(PDFName.of('CFM')) : null;
      return cfm ? (cfm as PDFName).asString().slice(1) : 'None';
    };
    method = pickMethod('StmF'); strMethod = pickMethod('StrF');
  }
  const em = enc.lookup(PDFName.of('EncryptMetadata'));
  const id = context.lookup(context.trailerInfo.ID);
  return {
    ref: context.trailerInfo.Encrypt, V, R, length: num(enc, 'Length', 40) / 8 | 0,
    O: bytesOf(enc.lookup(PDFName.of('O'))), U: bytesOf(enc.lookup(PDFName.of('U'))),
    OE: bytesOf(enc.lookup(PDFName.of('OE'))), UE: bytesOf(enc.lookup(PDFName.of('UE'))),
    P: num(enc, 'P', -1) | 0, metadata: !(em instanceof PDFBool) || em.asBoolean(),
    id: id instanceof PDFArray ? bytesOf(id.lookup(0)) : new Uint8Array(0),
    stm: method, str: strMethod ?? method,
  };
}

/** 舊式：演算法 2，由（補好的）使用者密碼算出檔案金鑰。 */
function legacyKey(s, pw32) {
  const n = s.R === 2 ? 5 : Math.max(5, Math.min(16, s.length || 5));
  let k = md5(concat(pw32, s.O, le32(s.P), s.id, s.R >= 4 && !s.metadata ? Uint8Array.of(255, 255, 255, 255) : new Uint8Array(0)));
  if (s.R >= 3) for (let i = 0; i < 50; i++) k = md5(k.subarray(0, n));
  return k.subarray(0, n);
}
function legacyUserOk(s, key) {
  if (s.R === 2) return same(rc4(key, PAD), s.U.subarray(0, 32));
  let x = rc4(key, md5(concat(PAD, s.id)));
  for (let i = 1; i <= 19; i++) x = rc4(key.map(b => b ^ i), x);
  return same(x, s.U.subarray(0, 16));
}
function legacyOwnerToUser(s, pw32) {
  const n = s.R === 2 ? 5 : Math.max(5, Math.min(16, s.length || 5));
  let k = md5(pw32);
  if (s.R >= 3) for (let i = 0; i < 50; i++) k = md5(k);
  k = k.subarray(0, n);
  let x = s.O.subarray(0, 32);
  if (s.R === 2) return rc4(k, x);
  for (let i = 19; i >= 0; i--) x = rc4(k.map(b => b ^ i), x);
  return x;
}

/** 回傳 { key, as: 'user' | 'owner' }；密碼不對回傳 null。 */
async function unlockKey(s, password) {
  if (s.R >= 5) {
    const pw = utf8(password), U48 = s.U.subarray(0, 48);
    if (same(await hash6(pw, s.O.subarray(32, 40), U48, s.R), s.O.subarray(0, 32))) {
      return { key: await cbcDecryptRaw(await hash6(pw, s.O.subarray(40, 48), U48, s.R), new Uint8Array(16), s.OE.subarray(0, 32)), as: 'owner' };
    }
    if (same(await hash6(pw, s.U.subarray(32, 40), new Uint8Array(0), s.R), s.U.subarray(0, 32))) {
      return { key: await cbcDecryptRaw(await hash6(pw, s.U.subarray(40, 48), new Uint8Array(0), s.R), new Uint8Array(16), s.UE.subarray(0, 32)), as: 'user' };
    }
    return null;
  }
  const user = padded(password);
  let key = legacyKey(s, user);
  if (legacyUserOk(s, key)) return { key, as: 'user' };
  key = legacyKey(s, legacyOwnerToUser(s, user));
  if (legacyUserOk(s, key)) return { key, as: 'owner' };
  return null;
}

/** 物件金鑰：AES-256 全部共用一把；舊式依物件編號各自算。 */
function objectKey(s, key, ref, method) {
  if (method === 'AESV3') return key;
  const salt = method === 'AESV2' ? Uint8Array.of(0x73, 0x41, 0x6c, 0x54) : new Uint8Array(0);
  const k = md5(concat(key, Uint8Array.of(ref.objectNumber & 255, ref.objectNumber >> 8 & 255, ref.objectNumber >> 16 & 255, ref.generationNumber & 255, ref.generationNumber >> 8 & 255), salt));
  return k.subarray(0, Math.min(16, key.length + 5));
}
async function open(s, key, ref, method, data) {
  if (method === 'None') return data;
  const k = objectKey(s, key, ref, method);
  return method === 'RC4' || method === 'V2' ? rc4(k, data) : aesOpen(k, data);
}

/* ---------- 讀取：物件資料流要先解密才能解析，所以自己控制解析流程 ---------- */

const ENDOBJ = [...'endobj'].map(c => c.charCodeAt(0));
/** parseRaw 記錄的東西：物件資料流、一般物件（含出現順序） */
interface CryptLog { streams: { ref: PDFRef; object: PDFRawStream; order: number }[]; plain: Map<PDFRef, { object: PDFObject; order: number }>; order: number }
// 改寫 pdf-lib 的 parseIndirectObject：它與下面用到的方法在型別上是 private，只能當 any 用
const proto = PDFParser.prototype as any;
const parseIndirect = proto.parseIndirectObject;
proto.parseIndirectObject = async function (this: any) {
  const log: CryptLog = this.cryptLog;
  if (!log) return parseIndirect.call(this);
  const ref = this.parseIndirectObjectHeader();
  this.skipWhitespaceAndComments();
  const object = this.parseObject();
  this.skipWhitespaceAndComments();
  this.matchKeyword(ENDOBJ);
  const type = object instanceof PDFRawStream ? object.dict.lookup(PDFName.of('Type')) : null;
  if (type === PDFName.of('ObjStm')) log.streams.push({ ref, object, order: log.order++ });
  else if (type === PDFName.of('XRef')) PDFXRefStreamParser.forStream(object as PDFRawStream).parseIntoContext();
  else { this.context.assign(ref, object); log.plain.set(ref, { object, order: log.order++ }); }
  return ref;
};

/** 不管加密，先把檔案結構讀進來；物件資料流先放著，等解密後再解析。 */
async function parseRaw(bytes) {
  const parser = PDFParser.forBytesWithOptions(bytes, Infinity, false, false);
  const log: CryptLog = { streams: [], plain: new Map(), order: 0 };
  (parser as PDFParser & { cryptLog?: CryptLog }).cryptLog = log;
  const context = await parser.parseDocument();
  return { context, log };
}

/** 在物件裡找出所有字串，逐一換掉（fn 回傳新的位元組）。 */
async function eachString(obj, fn) {
  const fix = async v => {
    if (v instanceof PDFString || v instanceof PDFHexString) return PDFHexString.of(hex(await fn(v.asBytes())));
    await walk(v); return v;
  };
  const walk = async o => {
    if (o instanceof PDFDict) for (const [k, v] of o.entries()) o.set(k, await fix(v));
    else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) o.set(i, await fix(o.get(i)));
    else if (o instanceof PDFRawStream) await walk(o.dict);
  };
  await walk(obj);
}

/** 物件資料流（已解密）解析進來；檔案後面有同編號的一般物件時，以後面的為準。回傳這個串流實際放進來的物件編號。 */
async function parseObjectStream(context, log, st, stream) {
  const before = new Map(context.enumerateIndirectObjects());
  await PDFObjectStreamParser.forStream(stream).parseIntoContext();
  const added = [];
  for (const [r, o] of context.enumerateIndirectObjects()) {
    if (before.get(r) === o) continue; // 不是這個串流裡的物件
    const p = log.plain.get(r);
    if (p && p.order > st.order) context.assign(r, p.object);
    else added.push(r);
  }
  return added;
}

export class Restricted extends Error {
  declare quiet: boolean;
  constructor(text) { super(text); this.quiet = true; }
}
// 權限位元（ISO 32000 表 22）：修改內容、複製內容
const NEED = { edit: [1 << 3, '這份 PDF 的權限不允許修改；請先用「移除密碼」輸入權限密碼解開'], copy: [1 << 4, '這份 PDF 的權限不允許取出內容；請先用「移除密碼」輸入權限密碼解開'] };

/**
 * 解開加密的 PDF，回傳沒有加密的 pdf-lib 文件。沒加密的檔案直接讀入。
 * strict：移除密碼時用——不用密碼就打得開、只有權限限制的檔案，要輸入權限密碼才算知道密碼。
 * need：'edit'／'copy'——用開啟密碼（不是權限密碼）打開時，檔案的權限要允許這件事。
 */
export async function openDecrypted(bytes, password = '', { strict = false, need = null } = {}) {
  const { context, log } = await parseRaw(bytes);
  const s = readSettings(context);
  // PDFDocument 的建構子在型別上是 private；直接用已解析好的 context 建文件
  const finish = (): PDFDocument => new (PDFDocument as any)(context, true, false);
  if (!s) {
    for (const st of log.streams) await parseObjectStream(context, log, st, st.object);
    return finish();
  }
  const got = await unlockKey(s, password);
  if (!got && !password) throw new WrongPassword('需要密碼');
  if (!got) throw new WrongPassword();
  if (strict && !password) {
    throw new WrongPassword('這份 PDF 不用密碼就能開，但設有權限限制；要移除限制，請輸入權限密碼');
  }
  if (need && got.as === 'user' && !(s.P & NEED[need][0])) throw new Restricted(NEED[need][1]);
  const { key } = got;
  // 物件資料流：整個串流解密後再解析，裡面的物件不用再個別解密
  const fromStreams = new Set();
  for (const st of log.streams) {
    const plainText = await open(s, key, st.ref, s.stm, st.object.getContents());
    for (const r of await parseObjectStream(context, log, st, PDFRawStream.of(st.object.dict, plainText))) fromStreams.add(r);
  }
  for (const [ref, { object }] of log.plain) {
    if (ref === s.ref || fromStreams.has(ref) || context.lookup(ref) !== object) continue;
    if (object instanceof PDFRawStream) {
      const d = object.dict, type = d.lookup(PDFName.of('Type'));
      if (type === PDFName.of('XRef')) continue;
      const filter = d.lookup(PDFName.of('Filter'));
      const crypt = filter === PDFName.of('Crypt') || (filter instanceof PDFArray && filter.lookup(0) === PDFName.of('Crypt'));
      if (!(type === PDFName.of('Metadata') && !s.metadata) && !crypt) {
        context.assign(ref, PDFRawStream.of(d, await open(s, key, ref, s.stm, object.getContents())));
      }
    }
    if (s.str !== 'None') await eachString(context.lookup(ref), b => open(s, key, ref, s.str, b));
  }
  context.delete(s.ref);
  delete context.trailerInfo.Encrypt;
  return finish();
}

/* ---------- 加密：AES-256（R6） ---------- */

/** 權限旗標（ISO 32000 表 22）：print 列印、copy 複製、edit 修改、annot 註解與填表。 */
export function permissions({ print = true, copy = true, edit = true, annot = true } = {}) {
  let p = 0xfffff0c0 | 0; // 保留位元全設 1，第 3～6、9～12 位元依設定
  if (print) p |= 1 << 2 | 1 << 11;
  if (edit) p |= 1 << 3 | 1 << 10;
  if (copy) p |= 1 << 4 | 1 << 9;
  if (annot) p |= 1 << 5 | 1 << 8;
  return p | 0;
}

/**
 * 把 pdf-lib 文件加密存成位元組。userPassword：開啟密碼（可空白，只限制權限）；
 * ownerPassword：權限密碼，空白就用隨機值（沒人能解除限制，但開啟密碼仍可開）。
 */
export async function encryptPdf(pdf, { userPassword = '', ownerPassword = '', perms = {} } = {}) {
  // 先存成沒有物件資料流的檔案再讀回：所有資料流都變成已編碼的原始位元組，才能逐一加密
  const plain = await pdf.save({ useObjectStreams: false, updateFieldAppearances: false });
  const doc = await PDFDocument.load(plain, { updateMetadata: false });
  const c = doc.context, key = random(32), P = permissions(perms);
  const upw = utf8(userPassword), opw = ownerPassword ? utf8(ownerPassword) : random(32);
  const uv = random(8), uk = random(8), ov = random(8), ok = random(8);
  const U = concat(await hash6(upw, uv, new Uint8Array(0), 6), uv, uk);
  const UE = await cbcEncryptRaw(await hash6(upw, uk, new Uint8Array(0), 6), new Uint8Array(16), key);
  const O = concat(await hash6(opw, ov, U, 6), ov, ok);
  const OE = await cbcEncryptRaw(await hash6(opw, ok, U, 6), new Uint8Array(16), key);
  const perm = concat(le32(P), Uint8Array.of(255, 255, 255, 255, 0x54, 0x61, 0x64, 0x62), random(4));
  const Perms = await cbcEncryptRaw(key, new Uint8Array(16), perm);

  for (const [ref, obj] of c.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      if (obj.dict.lookup(PDFName.of('Type')) === PDFName.of('XRef')) continue;
      c.assign(ref, PDFRawStream.of(obj.dict, await aesSeal(key, obj.getContents())));
    }
    await eachString(c.lookup(ref), b => aesSeal(key, b));
  }
  const H = b => PDFHexString.of(hex(b));
  const enc = c.obj({
    Filter: 'Standard', V: 5, R: 6, Length: 256, P,
    CF: { StdCF: { AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF',
    EncryptMetadata: true,
  });
  for (const [k, v] of Object.entries({ O, U, OE, UE, Perms })) enc.set(PDFName.of(k), H(v));
  c.trailerInfo.Encrypt = c.register(enc);
  const idBytes = random(16);
  c.trailerInfo.ID = c.obj([H(idBytes), H(idBytes)]);
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false, addDefaultPage: false });
}

