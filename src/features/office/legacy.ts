// 舊版 Office 檔：.doc 取出文字與表格做成 .docx；.xls 用 SheetJS 轉成 .xlsx。
// 轉好之後就能沿用 .docx、.xlsx 的預覽、編輯與轉 PDF。
import * as XLSX from 'xlsx/xlsx.mjs';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, PageBreak, TableLayoutType, VerticalMergeType, HeightRule } from 'docx';

const newName = (name, ext) => name.replace(/\.[^.]+$/, '') + ext;

/* ---------- .doc ---------- */

const ROW_END = '\ue0f0', CELL_PARA = '\ue0f1';

/** 表格列：結尾的 CP、各格左右邊界、合併旗標、列高 */
interface DocRow { cp: number; edges?: number[]; cells?: { h: number; v: number }[]; height?: number; inTable?: boolean }

/** 讀出 Word 97–2003 本文（不含頁首頁尾、註腳），以及每個表格列的欄寬、合併、列高。 */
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
  const pieces = [];
  for (let i = 0; i < n && text.length < ccpText; i++) {
    const a = td.getUint32(plc + i * 4, true), b = td.getUint32(plc + (i + 1) * 4, true);
    const raw = td.getUint32(plc + (n + 1) * 4 + i * 8 + 2, true);
    const len = Math.min(b, ccpText) - a;
    pieces.push({ cp: a, end: td.getUint32(plc + (i + 1) * 4, true), fc: raw & 0x40000000 ? (raw & 0x3fffffff) / 2 : raw, w: raw & 0x40000000 ? 1 : 2 });
    if (len <= 0) continue;
    if (raw & 0x40000000) { const fc = (raw & 0x3fffffff) / 2; text += cp1252.decode(main.slice(fc, fc + len)); }
    else text += utf16.decode(Uint8Array.from(main.slice(raw, raw + len * 2)));
  }
  text = text.slice(0, ccpText);
  let rows: DocRow[] & { inTable?: number[] } = [];
  try { rows = docRows(Uint8Array.from(main), wd, td, pieces); } catch (e) { console.warn('讀不到表格格式', e); }
  // 列結尾的 \x07 換成 ROW_END：空白格也是連續兩個 \x07，光看文字分不出來
  const inCell = (rows.inTable ?? []).filter(cp => text[cp] === '\r');
  rows = rows.filter(r => text[r.cp] === '\x07');
  if (rows.length) {
    const a = [...text];
    for (const r of rows) a[r.cp] = ROW_END;
    for (const cp of inCell) a[cp] = CELL_PARA; // 格子裡的換段
    text = a.join('');
  }
  let page = null;
  try { page = docPage(Uint8Array.from(main), wd, td); } catch (e) { console.warn('讀不到版面設定', e); }
  return Object.assign(new String(text), { rows, page });
}

/** 第一節的紙張大小與邊界（twips）：sprmSXaPage、sprmSYaPage、sprmSDxaLeft/Right、sprmSDyaTop/Bottom。 */
function docPage(main, wd, td) {
  const fc = wd.getUint32(0xca, true), lcb = wd.getUint32(0xce, true);
  if (lcb < 16) return null;
  const n = (lcb - 4) / 16, fcSepx = td.getUint32(fc + (n + 1) * 4 + 2, true);
  if (fcSepx === 0xffffffff || fcSepx + 2 > main.length) return null;
  const cb = main[fcSepx] | main[fcSepx + 1] << 8, g = main.subarray(fcSepx + 2, fcSepx + 2 + cb), page = {};
  const names = { 0xb01f: 'width', 0xb020: 'height', 0xb021: 'left', 0xb022: 'right', 0x9023: 'top', 0x9024: 'bottom' };
  for (let k = 0; k + 2 <= g.length;) {
    const sprm = g[k] | g[k + 1] << 8, o = k + 2, spra = sprm >> 13;
    const size = spra === 6 ? g[o] + 1 : [1, 1, 2, 4, 2, 2, 0, 3][spra];
    if (names[sprm]) page[names[sprm]] = Math.abs((g[o] | g[o + 1] << 8) << 16 >> 16);
    k = o + size;
  }
  return Object.keys(page).length ? page : null;
}

/**
 * 表格列的格式在段落屬性（PAPX）裡：每列結尾那個段落帶 sprmTDefTable，
 * 記著各格的左右邊界（twips）、合併旗標；sprmTDyaRowHeight 是列高。依 CP 順序回傳。
 */
function docRows(main, wd, td, pieces) {
  const fcToCp = fc => { for (const p of pieces) if (fc >= p.fc && fc < p.fc + (p.end - p.cp) * p.w) return p.cp + Math.floor((fc - p.fc) / p.w); return -1; };
  const fcB = wd.getUint32(0x102, true), lcbB = wd.getUint32(0x106, true), nb = (lcbB - 4) / 8, rows = Object.assign([] as DocRow[], { inTable: [] as number[] });
  if (!lcbB) return rows;
  for (let i = 0; i < nb; i++) {
    const base = (td.getUint32(fcB + (nb + 1) * 4 + i * 4, true) & 0x3fffff) * 512, crun = main[base + 511];
    for (let j = 0; j < crun; j++) {
      const bo = main[base + (crun + 1) * 4 + j * 13] * 2;
      if (!bo) continue;
      let cb = main[base + bo], at = base + bo + 1, len;
      if (cb === 0) { cb = main[at++]; len = cb * 2; } else len = cb * 2 - 1;
      const g = main.subarray(at + 2, at + len); // 跳過 istd
      const row: DocRow = { cp: fcToCp(wd.getUint32(base + (j + 1) * 4, true) - 1) };
      for (let k = 0; k + 2 <= g.length;) {
        const sprm = g[k] | g[k + 1] << 8, o = k + 2, spra = sprm >> 13;
        const size = sprm === 0xd608 ? (g[o] | g[o + 1] << 8) + 1 : spra === 6 ? g[o] + 1 : [1, 1, 2, 4, 2, 2, 0, 3][spra];
        if (sprm === 0xd608) {
          const nc = g[o + 2], c = o + 3, tc = c + (nc + 1) * 2;
          row.edges = Array.from({ length: nc + 1 }, (_, m) => (g[c + m * 2] | g[c + m * 2 + 1] << 8) << 16 >> 16);
          row.cells = Array.from({ length: nc }, (_, m) => {
            const f = tc + m * 20 + 1 < o + size ? g[tc + m * 20] | g[tc + m * 20 + 1] << 8 : 0;
            return { h: f & 3, v: f >> 5 & 3 };
          });
        } else if (sprm === 0x9407) row.height = (g[o] | g[o + 1] << 8) << 16 >> 16;
        else if (sprm === 0x2416 && g[o]) row.inTable = true;
        k = o + size;
      }
      if (row.cp >= 0 && row.edges) rows.push(row);
      else if (row.cp >= 0 && row.inTable) rows.inTable.push(row.cp);
    }
  }
  return Object.assign(rows.sort((a, b) => a.cp - b.cp), { inTable: rows.inTable });
}

/** 本文字串 → 段落與表格。 */
export function docBlocks(text) {
  const defs = [...(text.rows ?? [])];
  text = String(text);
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
  const exact = out.includes(ROW_END);
  for (const ch of out) {
    if (ch === ROW_END) {
      if (para || cell.length) { cell.push(clean(para)); (row ??= []).push(cell); cell = []; para = ''; }
      row ??= []; row.def = defs.shift();
      (table ??= []).push(row); row = null; lastWasCell = false;
      continue;
    }
    if (ch === CELL_PARA) { row ??= []; cell.push(clean(para)); para = ''; lastWasCell = false; continue; }
    if (ch === '\x07') {
      if (!exact && lastWasCell && !para && !cell.length) {
        // 連續兩個 \x07：列結束
        row ??= []; row.def = defs.shift();
        (table ??= []).push(row); row = null; lastWasCell = false;
        continue;
      }
      cell.push(clean(para)); (row ??= []).push(cell); cell = []; para = ''; lastWasCell = true;
      continue;
    }
    lastWasCell = false;
    if (ch === '\r') {
      if (row && !exact) cell.push(clean(para));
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

const cellParas = c => (c.length ? c : ['']).map(p => new Paragraph({ children: runs(p) }));

/** 表格：有讀到欄位邊界就照原本的欄寬、合併、列高排；沒有就平均分欄。 */
function docTable(rows, line) {
  const borders = { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line };
  const ok = r => r.def && r.def.cells.length === r.length && r.def.edges.every((e, i) => !i || e > r.def.edges[i - 1]);
  if (!rows.some(ok)) {
    return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders,
      rows: rows.map(r => new TableRow({ children: r.map(c => new TableCell({ children: cellParas(c) })) })) });
  }
  const grid = [...new Set<number>(rows.filter(ok).flatMap(r => r.def.edges))].sort((a, b) => a - b);
  const widths = grid.slice(1).map((e, i) => e - grid[i]);
  const span = (a, b) => grid.indexOf(b) - grid.indexOf(a);
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' }, blank = { top: none, bottom: none, left: none, right: none };
  return new Table({
    width: { size: grid.at(-1) - grid[0], type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED, borders,
    rows: rows.map(r => {
      const height = r.def?.height ? { value: Math.abs(r.def.height), rule: r.def.height < 0 ? HeightRule.EXACT : HeightRule.ATLEAST } : undefined;
      if (!ok(r)) return new TableRow({ height, children: r.map((c, i) => new TableCell({ children: cellParas(c), columnSpan: i === r.length - 1 ? Math.max(1, widths.length - r.length + 1) : 1 })) });
      const { edges, cells } = r.def, out = [];
      if (edges[0] > grid[0]) out.push(new TableCell({ children: [new Paragraph('')], columnSpan: span(grid[0], edges[0]), borders: blank }));
      for (let i = 0; i < r.length; i++) {
        let to = i + 1;
        if (cells[i].h === 1) while (to < r.length && cells[to].h >= 2) to++; // 舊式橫向合併：後面幾格併進來
        const v = cells[i].v === 3 ? VerticalMergeType.RESTART : cells[i].v === 1 ? VerticalMergeType.CONTINUE : undefined;
        out.push(new TableCell({ children: cellParas(r.slice(i, to).flat()), columnSpan: span(edges[i], edges[to]), width: { size: edges[to] - edges[i], type: WidthType.DXA }, verticalMerge: v }));
        i = to - 1;
      }
      if (edges.at(-1) < grid.at(-1)) out.push(new TableCell({ children: [new Paragraph('')], columnSpan: span(edges.at(-1), grid.at(-1)), borders: blank }));
      return new TableRow({ height, children: out });
    }),
  });
}

/** .doc → .docx File（只保留文字、段落與表格）。 */
export async function docToDocx(file) {
  const text = docText(await file.arrayBuffer()), blocks = docBlocks(text), pg = text.page ?? {};
  if (!blocks.some(b => b.text?.trim() || b.table)) throw new Error('這份 Word 沒有可讀出的文字');
  const line = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
  const children = blocks.map(b => b.page ? new Paragraph({ children: [new PageBreak()] })
    : b.table ? docTable(b.table, line)
    : new Paragraph({ children: runs(b.text) }));
  const doc = new Document({
    styles: { default: { document: { run: { font: { ascii: 'Times New Roman', eastAsia: '新細明體' }, size: 24 } } } },
    sections: [{ children, properties: pg.width || pg.left !== undefined ? { page: {
      size: { width: pg.width ?? 11906, height: pg.height ?? 16838 },
      margin: { top: pg.top ?? 1440, bottom: pg.bottom ?? 1440, left: pg.left ?? 1800, right: pg.right ?? 1800 },
    } } : {} }],
  });
  return new File([await Packer.toBlob(doc)], newName(file.name, '.docx'), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------- .xls ---------- */

/** .xls → .xlsx File（數值、文字、公式、合併儲存格；部分格式會遺失）。 */
export async function xlsToXlsx(file) {
  let wb;
  try { wb = XLSX.read(await file.arrayBuffer(), { cellFormula: true, cellStyles: true, cellNF: true }); }
  catch (e) { throw new Error(/password|encrypt/i.test((e as Error).message) ? '檔案有密碼保護，請先在 Excel 取消密碼' : '無法開啟，檔案可能損壞或不是 Excel 檔'); }
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
  return new File([data], newName(file.name, '.xlsx'), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
