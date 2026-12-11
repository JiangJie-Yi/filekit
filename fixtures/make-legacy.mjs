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

export function sampleXls() {
  const ws = XLSX.utils.aoa_to_sheet([['品項', '單價', '數量', '小計'], ['蘋果', 30, 4], ['香蕉', 15, 10]]);
  ws.D2 = { t: 'n', f: 'B2*C2', v: 120 }; ws.D3 = { t: 'n', f: 'B3*C3', v: 150 };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '舊表');
  return Buffer.from(XLSX.write(wb, { bookType: 'biff8', type: 'array' }));
}
