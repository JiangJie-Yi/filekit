// CSV、Excel、JSON 互轉。表格一律先變成「列的陣列」（第一列是欄名），再輸出成要的格式。
import * as XLSX from 'xlsx';

const oops = text => Object.assign(new Error(text), { quiet: true }); // 檔案內容的問題，給使用者看，不用記到主控台

/* ---------- 讀 CSV：自動判斷編碼與分隔符號 ---------- */

/** 位元組 → 文字：有 BOM 照 BOM；能用 UTF-8 解就用 UTF-8，否則當成 Big5（台灣舊版 Excel 存的 CSV）。 */
export function decodeText(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(buf.subarray(3)), encoding: 'UTF-8' };
  if (buf[0] === 0xff && buf[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(buf.subarray(2)), encoding: 'UTF-16' };
  if (buf[0] === 0xfe && buf[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(buf.subarray(2)), encoding: 'UTF-16' };
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'UTF-8' }; }
  catch { return { text: new TextDecoder('big5').decode(buf), encoding: 'Big5' }; }
}

const DELIMS = [',', '\t', ';', '|'];
export const DELIM_NAME = { ',': '逗號', '\t': 'Tab', ';': '分號', '|': '直線' };

/** 每一列（引號外）各有幾個某分隔符號；取前 50 列。 */
function counts(text, d) {
  const out = []; let n = 0, quoted = false;
  for (let i = 0; i < text.length && out.length < 50; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === d) n++;
    else if (!quoted && (c === '\n' || c === '\r')) { if (c === '\r' && text[i + 1] === '\n') i++; out.push(n); n = 0; }
  }
  if (n || out.length === 0) out.push(n);
  return out;
}

/** 猜分隔符號：每列數量一致、而且不是 0 的那個勝出。 */
export function sniffDelimiter(text, fallback = ',') {
  let best = null;
  for (const d of DELIMS) {
    const c = counts(text, d).filter((n, i, a) => n || i < a.length - 1); // 最後一列空行不算
    if (!c.length || !c.some(Boolean)) continue;
    const mode = [...c].sort((a, b) => c.filter(x => x === b).length - c.filter(x => x === a).length)[0];
    if (!mode) continue;
    const score = c.filter(x => x === mode).length / c.length + Math.min(mode, 10) / 1000;
    if (!best || score > best.score) best = { d, score };
  }
  return best?.d ?? fallback;
}

/** RFC 4180：引號內可以有分隔符號、換行；兩個引號代表一個引號。 */
export function parseCsv(text, d) {
  const rows = []; let row = [], cell = '', quoted = false, i = 0, wasQuoted = false;
  const endCell = () => { row.push(cell); cell = ''; wasQuoted = false; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && cell === '' && !wasQuoted) { quoted = true; wasQuoted = true; }
    else if (c === d) endCell();
    else if (c === '\r' || c === '\n') { if (c === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cell += c;
  }
  if (cell !== '' || row.length || wasQuoted) endRow();
  return rows;
}

// 看起來像數字、而且轉成數字再轉回文字完全一樣，才當成數字（0 開頭的編號、電話保持文字）
const NUM = /^-?(0|[1-9]\d{0,14})(\.\d{1,10})?$/;
const typed = s => (NUM.test(s) && String(+s) === s ? +s : s);

export function readCsv(buf) {
  const { text, encoding } = decodeText(buf);
  const delimiter = sniffDelimiter(text);
  const rows = parseCsv(text, delimiter).map(r => r.map(typed));
  return { rows, encoding, delimiter };
}

/* ---------- 讀 JSON、Excel ---------- */

const cellText = v => v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v;

/** JSON 物件陣列 → 列（第一列是所有出現過的欄名）；也接受「陣列的陣列」。 */
export function readJson(buf) {
  let data;
  try { data = JSON.parse(decodeText(buf).text); } catch { throw oops('JSON 格式不對'); }
  if (!Array.isArray(data)) {
    // { "資料": [ … ] } 這種外面包一層的，取第一個陣列
    const inner = data && typeof data === 'object' && Object.values(data).find(Array.isArray);
    if (!inner) throw oops('JSON 要是物件陣列，例如 [{"姓名":"王小明"}]');
    data = inner;
  }
  if (data.every(Array.isArray)) return { rows: data.map(r => r.map(cellText)) };
  const keys = [];
  for (const o of data) if (o && typeof o === 'object') for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
  if (!keys.length) throw oops('JSON 要是物件陣列，例如 [{"姓名":"王小明"}]');
  return { rows: [keys, ...data.map(o => keys.map(k => cellText(o && typeof o === 'object' ? o[k] : o)))] };
}

/** Excel → 每個工作表各一組列。日期保留成畫面上看到的文字，其他照原本的值。 */
export function readWorkbook(buf) {
  let wb;
  try { wb = XLSX.read(buf, { cellNF: true, cellDates: false }); }
  catch (e) { throw oops(/password|encrypt/i.test(e.message) ? '檔案有密碼保護，請先在 Excel 取消密碼' : '無法開啟，檔案可能損壞或不是 Excel 檔'); }
  return wb.SheetNames.map(name => {
    const ws = wb.Sheets[name];
    if (!ws['!ref']) return { name, rows: [] };
    const r = XLSX.utils.decode_range(ws['!ref']), rows = [];
    for (let y = r.s.r; y <= r.e.r; y++) {
      const row = [];
      for (let x = r.s.c; x <= r.e.c; x++) {
        const c = ws[XLSX.utils.encode_cell({ r: y, c: x })];
        row.push(c == null || c.v == null ? '' : c.t === 'n' && c.z && XLSX.SSF.is_date(c.z) ? c.w ?? c.v : c.t === 'e' ? c.w ?? '' : c.v);
      }
      rows.push(row);
    }
    return { name, rows: trim(rows) };
  }).filter(s => s.rows.length);
}

/** 去掉尾端整列、整欄都空白的部分。 */
function trim(rows) {
  const empty = v => v === '' || v == null;
  while (rows.length && rows.at(-1).every(empty)) rows.pop();
  const width = Math.max(0, ...rows.map(r => { let n = r.length; while (n && empty(r[n - 1])) n--; return n; }));
  return rows.map(r => r.slice(0, width));
}

/* ---------- 輸出 ---------- */

/** 列 → CSV 文字。bom：加 UTF-8 BOM，Excel 才會用 UTF-8 開啟中文。 */
export function toCsv(rows, { bom = false, delimiter = ',' } = {}) {
  const width = Math.max(0, ...rows.map(r => r.length));
  const esc = v => {
    const s = v == null ? '' : String(v);
    return /["\r\n]/.test(s) || s.includes(delimiter) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = rows.map(r => Array.from({ length: width }, (_, i) => esc(r[i])).join(delimiter)).join('\r\n') + '\r\n';
  return (bom ? '﻿' : '') + body;
}

/** 列 → 物件陣列（第一列當欄名；空白欄名改成「欄1」這樣，重複的加上 _2）。 */
export function toObjects(rows) {
  const [head = [], ...body] = rows, used = new Set();
  const keys = head.map((h, i) => {
    let k = String(h ?? '').trim() || `欄${i + 1}`;
    for (let n = 2; used.has(k); n++) k = `${String(h).trim() || `欄${i + 1}`}_${n}`;
    used.add(k); return k;
  });
  const width = Math.max(keys.length, ...body.map(r => r.length));
  for (let i = keys.length; i < width; i++) { let k = `欄${i + 1}`; while (used.has(k)) k += '_'; used.add(k); keys.push(k); }
  return body.filter(r => r.some(v => v !== '' && v != null)).map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}

export const toJson = rows => JSON.stringify(toObjects(rows), null, 2) + '\n';

const sheetName = s => (s.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet1');

/** 一或多個工作表 → .xlsx */
export function toXlsx(sheets) {
  const wb = XLSX.utils.book_new();
  for (const { name, rows } of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName(name));
  return new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
