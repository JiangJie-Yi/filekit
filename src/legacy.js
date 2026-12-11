// 舊版 Office 檔：.doc 取出文字與表格做成 .docx；.xls 用 SheetJS 轉成 .xlsx。
// 轉好之後就能沿用 .docx、.xlsx 的預覽、編輯與轉 PDF。
import * as XLSX from 'xlsx/xlsx.mjs';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, PageBreak } from 'docx';

const newName = (name, ext) => name.replace(/\.[^.]+$/, '') + ext;

/* ---------- .doc ---------- */

/** 讀出 Word 97–2003 本文（不含頁首頁尾、註腳）。 */
export function docText(buf) {
  let cfb;
  try { cfb = XLSX.CFB.read(new Uint8Array(buf), { type: 'array' }); } catch { throw new Error('無法開啟，檔案可能損壞或不是 Word 檔'); }
  const stream = name => XLSX.CFB.find(cfb, name)?.content;
  const main = stream('WordDocument');
  if (!main) throw new Error('無法開啟，檔案可能損壞或不是 Word 檔');
  const wd = new DataView(Uint8Array.from(main).buffer);
  if (wd.getUint16(0, true) !== 0xa5ec) throw new Error('這不是 Word 97–2003 文件（太舊的 Word 6／95 格式無法讀取）');
  const flags = wd.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('檔案有密碼保護，請先在 Word 取消密碼');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('無法開啟，檔案可能損壞');
  const td = new DataView(Uint8Array.from(table).buffer);
  const ccpText = wd.getInt32(0x4c, true);
  const fcClx = wd.getUint32(0x1a2, true), lcbClx = wd.getUint32(0x1a6, true);
  // Clx：先跳過 Prc，再讀片段表（Pcdt）
  let at = fcClx;
  const end = fcClx + lcbClx;
  while (at < end && td.getUint8(at) === 1) at += 3 + td.getUint16(at + 1, true);
  if (td.getUint8(at) !== 2) throw new Error('無法讀取這份 Word 的內容');
  const lcb = td.getUint32(at + 1, true), plc = at + 5, n = (lcb - 4) / 12;
  const cp1252 = new TextDecoder('windows-1252'), utf16 = new TextDecoder('utf-16le');
  let text = '';
  for (let i = 0; i < n && text.length < ccpText; i++) {
    const a = td.getUint32(plc + i * 4, true), b = td.getUint32(plc + (i + 1) * 4, true);
    const raw = td.getUint32(plc + (n + 1) * 4 + i * 8 + 2, true);
    const len = Math.min(b, ccpText) - a;
    if (len <= 0) continue;
    if (raw & 0x40000000) { const fc = (raw & 0x3fffffff) / 2; text += cp1252.decode(main.slice(fc, fc + len)); }
    else text += utf16.decode(Uint8Array.from(main.slice(raw, raw + len * 2)));
  }
  return text.slice(0, ccpText);
}

/** 本文字串 → 段落與表格。 */
export function docBlocks(text) {
  // 欄位：\x13 指令 \x14 結果 \x15，只留結果
  let out = '', depth = [];
  for (const ch of text) {
    if (ch === '\x13') depth.push(true);
    else if (ch === '\x14') { if (depth.length) depth[depth.length - 1] = false; }
    else if (ch === '\x15') depth.pop();
    else if (!depth.some(Boolean)) out += ch;
  }
  const clean = s => s.replace(/[\x00-\x06\x08\x0e-\x1f\x01\x08]/g, '').replace(/\x0b/g, '\n').replace(/ /g, ' ');
  const blocks = [];
  let row = null, cell = [], para = '', table = null, lastWasCell = false;
  for (const ch of out) {
    if (ch === '\x07') {
      if (lastWasCell && !para && !cell.length) {
        // 連續兩個 \x07：列結束
        (table ??= []).push(row ?? []); row = null; lastWasCell = false;
        continue;
      }
      cell.push(clean(para)); (row ??= []).push(cell); cell = []; para = ''; lastWasCell = true;
      continue;
    }
    lastWasCell = false;
    if (ch === '\r') {
      if (row) cell.push(clean(para));
      else { if (table) { blocks.push({ table }); table = null; } blocks.push({ text: clean(para) }); }
      para = '';
    } else if (ch === '\x0c') {
      if (!row) { if (table) { blocks.push({ table }); table = null; } blocks.push({ text: clean(para) }, { page: true }); para = ''; }
    } else para += ch;
  }
  if (row) (table ??= []).push(row);
  if (table) blocks.push({ table });
  if (para) blocks.push({ text: clean(para) });
  return blocks;
}

const runs = text => text.split('\n').map((t, i) => new TextRun({ text: t, break: i ? 1 : 0 }));

/** .doc → .docx File（只保留文字、段落與表格）。 */
export async function docToDocx(file) {
  const blocks = docBlocks(docText(await file.arrayBuffer()));
  if (!blocks.some(b => b.text?.trim() || b.table)) throw new Error('這份 Word 沒有可讀出的文字');
  const line = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
  const children = blocks.map(b => b.page ? new Paragraph({ children: [new PageBreak()] })
    : b.table ? new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      rows: b.table.map(r => new TableRow({ children: r.map(c => new TableCell({ children: (c.length ? c : ['']).map(p => new Paragraph({ children: runs(p) })) })) })),
    })
    : new Paragraph({ children: runs(b.text) }));
  const doc = new Document({
    styles: { default: { document: { run: { font: { ascii: 'Times New Roman', eastAsia: '新細明體' }, size: 24 } } } },
    sections: [{ children }],
  });
  return new File([await Packer.toBlob(doc)], newName(file.name, '.docx'), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------- .xls ---------- */

/** .xls → .xlsx File（數值、文字、公式、合併儲存格；部分格式會遺失）。 */
export async function xlsToXlsx(file) {
  let wb;
  try { wb = XLSX.read(await file.arrayBuffer(), { cellFormula: true, cellStyles: true, cellNF: true }); }
  catch (e) { throw new Error(/password|encrypt/i.test(e.message) ? '檔案有密碼保護，請先在 Excel 取消密碼' : '無法開啟，檔案可能損壞或不是 Excel 檔'); }
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
  return new File([data], newName(file.name, '.xlsx'), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
