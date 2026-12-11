// 產生測試用的舊版 Office 檔（這台電腦沒有 Office，依格式規格組出最小檔案）。
import * as XLSX from 'xlsx';

/** 最小的 Word 97 檔：一段 8-bit 片段 + 一段 UTF-16 片段，含表格與欄位。 */
export function sampleDoc() {
  const ascii = 'Hello Word 97\r';
  const uni = '中文段落：舊版文件\r姓名\x07江同學\x07\x07科系\x07資訊\x07\x07頁碼 \x13PAGE\x141\x15 結束\r';
  const fcAscii = 0x800, fcUni = 0xa00;
  const main = new Uint8Array(0xc00);
  const w = new DataView(main.buffer);
  w.setUint16(0, 0xa5ec, true); w.setUint16(2, 0xc1, true); w.setUint16(0x0a, 0x0200, true); // 用 1Table
  w.setUint16(0x20, 14, true); w.setUint16(0x3e, 22, true); w.setInt32(0x4c, ascii.length + uni.length, true);
  w.setUint16(0x98, 93, true);
  main.set(new TextEncoder().encode(ascii), fcAscii);
  for (let i = 0; i < uni.length; i++) w.setUint16(fcUni + i * 2, uni.charCodeAt(i), true);
  // 1Table：Clx = Prc（空）+ Pcdt
  const cps = [0, ascii.length, ascii.length + uni.length];
  const pcd = [(fcAscii * 2) | 0x40000000, fcUni];
  const plc = new DataView(new ArrayBuffer(cps.length * 4 + pcd.length * 8));
  cps.forEach((c, i) => plc.setUint32(i * 4, c, true));
  pcd.forEach((f, i) => plc.setUint32(cps.length * 4 + i * 8 + 2, f, true));
  const clx = new Uint8Array(3 + 5 + plc.byteLength);
  clx.set([1, 0, 0], 0); clx[3] = 2; new DataView(clx.buffer).setUint32(4, plc.byteLength, true); clx.set(new Uint8Array(plc.buffer), 8);
  const table = new Uint8Array(0x100 + clx.length); table.set(clx, 0x100);
  w.setUint32(0x1a2, 0x100, true); w.setUint32(0x1a6, clx.length, true);
  const cfb = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(cfb, '/WordDocument', main);
  XLSX.CFB.utils.cfb_add(cfb, '/1Table', table);
  return Buffer.from(XLSX.CFB.write(cfb, { type: 'array' }));
}

/** 有表格格式（PAPX）的 Word 97 檔：空白格、格內兩段、跨欄、直向合併、列高。 */
export function sampleDocTable() {
  // 第 1 列三格：姓名｜（空）｜甲↵乙；第 2 列兩格：（併到上一格）｜台北，第 2 格跨兩欄
  const text = '表頭\r姓名\x07\x07甲\r乙\x07\x07\x07台北\x07\x07結尾\r';
  const fcText = 0x800, main = new Uint8Array(0xe00), w = new DataView(main.buffer);
  w.setUint16(0, 0xa5ec, true); w.setUint16(2, 0xc1, true); w.setUint16(0x0a, 0x0200, true);
  w.setInt32(0x4c, text.length, true);
  for (let i = 0; i < text.length; i++) w.setUint16(fcText + i * 2, text.charCodeAt(i), true);
  // 段落屬性：每個段落／儲存格結尾各一個 run
  const tdef = (edges, flags) => {
    const n = edges.length - 1, body = [n, ...edges.flatMap(e => [e & 255, e >> 8 & 255]), ...flags.flatMap(f => [f & 255, f >> 8, ...new Array(18).fill(0)])];
    return [0x08, 0xd6, (body.length + 1) & 255, (body.length + 1) >> 8, ...body];
  };
  const inTable = [0x16, 0x24, 1];
  const rowEnd = (edges, flags, h) => [...inTable, 0x17, 0x24, 1, 0x07, 0x94, h & 255, h >> 8 & 255, ...tdef(edges, flags)];
  const marks = [];
  [...text].forEach((ch, i) => { if (ch === '\r' || ch === '\x07') marks.push(i); });
  const ends = { 2: null }; // CP → grpprl；沒列出的是表格外段落
  const rows = [rowEnd([0, 2000, 4000, 9000], [3 << 5, 0, 0], 600), rowEnd([0, 2000, 9000], [1 << 5, 0], 600)];
  let row = 0;
  for (const cp of marks) {
    const inside = cp > 2 && cp < text.indexOf('結尾');
    const isRowEnd = text[cp] === '\x07' && text[cp - 1] === '\x07' && (cp === text.indexOf('\x07\x07\x07') + 1 || cp === text.lastIndexOf('\x07'));
    ends[cp] = !inside ? null : isRowEnd ? rows[row++] : inTable;
  }
  const crun = marks.length, fkp = new Uint8Array(512), f = new DataView(fkp.buffer);
  let start = fcText, papAt = 512 - 2;
  marks.forEach((cp, j) => {
    f.setUint32(j * 4, start, true); start = fcText + (cp + 1) * 2;
    const g = ends[cp];
    if (!g) return;
    const body = [0, 0, ...g]; if (body.length % 2) body.push(0); // istd + grpprl，補成偶數
    papAt -= body.length + 2; papAt &= ~1;
    fkp[papAt] = 0; fkp[papAt + 1] = body.length / 2; fkp.set(body, papAt + 2);
    fkp[(crun + 1) * 4 + j * 13] = papAt / 2;
  });
  f.setUint32(crun * 4, start, true); fkp[511] = crun;
  main.set(fkp, 0xc00);
  // 1Table：Clx（一個 UTF-16 片段）+ PlcBtePapx（指到第 6 頁）
  const plc = new DataView(new ArrayBuffer(8 + 8));
  plc.setUint32(0, 0, true); plc.setUint32(4, text.length, true); plc.setUint32(8 + 2, fcText, true);
  const clx = new Uint8Array(3 + 5 + 16);
  clx.set([1, 0, 0], 0); clx[3] = 2; new DataView(clx.buffer).setUint32(4, 16, true); clx.set(new Uint8Array(plc.buffer), 8);
  const bte = new DataView(new ArrayBuffer(12));
  bte.setUint32(0, fcText, true); bte.setUint32(4, start, true); bte.setUint32(8, 6, true);
  const table = new Uint8Array(0x200); table.set(clx, 0x100); table.set(new Uint8Array(bte.buffer), 0x180);
  w.setUint32(0x1a2, 0x100, true); w.setUint32(0x1a6, clx.length, true);
  w.setUint32(0x102, 0x180, true); w.setUint32(0x106, 12, true);
  const cfb = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(cfb, '/WordDocument', main);
  XLSX.CFB.utils.cfb_add(cfb, '/1Table', table);
  return Buffer.from(XLSX.CFB.write(cfb, { type: 'array' }));
}

export function sampleXls() {
  const ws = XLSX.utils.aoa_to_sheet([['品項', '單價', '數量', '小計'], ['蘋果', 30, 4], ['香蕉', 15, 10]]);
  ws.D2 = { t: 'n', f: 'B2*C2', v: 120 }; ws.D3 = { t: 'n', f: 'B3*C3', v: 150 };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '舊表');
  return Buffer.from(XLSX.write(wb, { bookType: 'biff8', type: 'array' }));
}
