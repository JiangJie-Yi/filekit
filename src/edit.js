// 編輯分頁：Word 改文字、Excel 改儲存格。只動改過的地方，其他格式原樣保留。
import JSZip from 'jszip';
import { renderAsync } from 'docx-preview';
import * as XLSX from 'xlsx/xlsx.mjs';
import { fixTextDirection } from './docx-fix.js';

let $edit = null;
const $ = () => $edit;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const S = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const sizeText = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const MAX_ROWS = 2000, MAX_COLS = 200;

const xml = async (zip, path) => new DOMParser().parseFromString(await zip.file(path).async('string'), 'application/xml');
const put = (zip, path, doc) => zip.file(path, new XMLSerializer().serializeToString(doc));

/* ---------- Word ---------- */

// 每個 w:t 前面先塞一段看不見的編號，排版後再換成可編輯的區塊，就知道哪段字對到哪個 w:t
const tag = (part, i) => '' + [...`${part}.${i}`].map(c => c === '.' ? '' : String.fromCharCode(0xe010 + +c)).join('') + '';
const TAG = /([-]+)([-]+)/g;
const num = s => +[...s].map(c => c.charCodeAt(0) - 0xe010).join('');

async function openWord(file) {
  const zip = await JSZip.loadAsync(file).catch(() => { throw new Error('檔案有密碼保護、已損壞，或不是 .docx'); });
  const parts = ['word/document.xml', ...Object.keys(zip.files).filter(p => /^word\/(header|footer)\d*\.xml$/.test(p))].filter(p => zip.file(p));
  const docs = [], marked = await JSZip.loadAsync(file);
  for (const [k, path] of parts.entries()) {
    const doc = await xml(zip, path), ts = [...doc.getElementsByTagNameNS(W, 't')];
    docs.push({ path, doc, ts });
    const copy = doc.cloneNode(true);
    fixTextDirection(copy); // 只影響畫面，存檔用的是原本的 doc
    [...copy.getElementsByTagNameNS(W, 't')].forEach((t, i) => { t.textContent = tag(k, i) + t.textContent; });
    put(marked, path, copy);
  }
  const blob = await marked.generateAsync({ type: 'blob' });
  return { file, kind: 'word', zip, docs, blob, edits: new Map() };
}

async function showWord(it) {
  const body = el('div', { className: 'ed-body ed-word' }), style = el('div');
  $edit.replaceChildren(header(it), el('div', { className: 'pv-body' }, style, body));
  await renderAsync(it.blob, body, style, { className: 'eddocx', inWrapper: true, ignoreLastRenderedPageBreak: false, experimental: true });
  // 把編號換成可編輯的 span
  const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT), nodes = [];
  for (let n; (n = walk.nextNode());) if (n.data.includes('')) nodes.push(n);
  for (const n of nodes) {
    const parts = n.data.split(TAG); // [前文, part, index, 文字, part, index, 文字…]
    const frag = document.createDocumentFragment();
    if (parts[0]) frag.append(parts[0]);
    for (let i = 1; i < parts.length; i += 3) {
      const key = `${num(parts[i])}.${num(parts[i + 1])}`;
      const span = el('span', { className: 'ed-run', textContent: it.edits.get(key) ?? parts[i + 2], spellcheck: false });
      span.contentEditable = 'plaintext-only';
      span.dataset.key = key;
      frag.append(span);
    }
    n.replaceWith(frag);
  }
  body.addEventListener('beforeinput', e => { if (/insertParagraph|insertLineBreak/.test(e.inputType)) e.preventDefault(); });
  body.addEventListener('input', e => {
    const s = e.target.closest?.('.ed-run');
    if (!s) return;
    it.edits.set(s.dataset.key, s.textContent);
    dirty(it);
  });
  const fit = () => { const w = body.querySelector('section')?.offsetWidth; if (w) body.style.zoom = Math.min(1, (body.parentElement.clientWidth - 24) / w); };
  fit(); new ResizeObserver(fit).observe(body.parentElement);
}

async function saveWord(it) {
  for (const [key, text] of it.edits) {
    const [k, i] = key.split('.').map(Number), t = it.docs[k].ts[i];
    t.textContent = text;
    if (/^\s|\s$|\s\s/.test(text)) t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
  }
  for (const d of it.docs) put(it.zip, d.path, d.doc);
  return it.zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------- Excel ---------- */

async function openExcel(file) {
  const data = await file.arrayBuffer();
  let wb;
  try { wb = XLSX.read(data, { cellFormula: true, cellNF: true, cellDates: false, dense: false }); }
  catch (e) { throw new Error(/password|encrypt/i.test(e.message) ? '檔案有密碼保護，請先在 Excel 取消密碼' : '無法開啟，檔案可能損壞'); }
  const zip = await JSZip.loadAsync(data).catch(() => null);
  if (!zip?.file('xl/workbook.xml')) throw new Error('只能編輯 .xlsx（舊版 .xls 請先另存成 .xlsx）');
  await addBareFormulas(wb, zip).catch(e => console.warn(e));
  return { file, kind: 'excel', wb, zip, sheet: wb.SheetNames[0], edits: new Map() };
}

const display = c => c == null ? '' : c.f && (c.v == null || c.v === '') ? '=' + c.f : c.w ?? (c.v == null ? '' : String(c.v));
const raw = c => c == null ? '' : c.f ? '=' + c.f : c.v == null ? '' : String(c.v);

function showExcel(it) {
  const ws = it.wb.Sheets[it.sheet];
  const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1:A1');
  const rows = Math.min(range.e.r + 6, MAX_ROWS), cols = Math.min(Math.max(range.e.c + 3, 8), MAX_COLS);
  const tabs = el('div', { className: 'ed-sheets', role: 'tablist' }, ...it.wb.SheetNames.map(n => {
    const b = el('button', { type: 'button', role: 'tab', textContent: n });
    b.setAttribute('aria-selected', n === it.sheet);
    b.onclick = () => { it.sheet = n; showExcel(it); };
    return b;
  }));
  const bar = el('input', { type: 'text', className: 'ed-formula', placeholder: '選一格後在這裡輸入；公式以 = 開頭', autocomplete: 'off' });
  bar.setAttribute('aria-label', '儲存格內容');
  const where = el('span', { className: 'ed-where', textContent: '' });
  const table = el('table', { className: 'ed-grid' });
  const head = el('tr', {}, el('th'), ...Array.from({ length: cols }, (_, c) => el('th', { textContent: XLSX.utils.encode_col(c) })));
  table.append(el('thead', {}, head));
  const tbody = el('tbody');
  for (let r = 0; r < rows; r++) {
    const tr = el('tr', {}, el('th', { textContent: r + 1 }));
    for (let c = 0; c < cols; c++) {
      const ref = XLSX.utils.encode_cell({ r, c }), key = `${it.sheet}!${ref}`;
      const td = el('td', { tabIndex: -1, textContent: it.edits.has(key) ? it.edits.get(key) : display(ws[ref]) });
      td.dataset.ref = ref;
      if (it.edits.has(key)) td.classList.add('ed-changed');
      if (typeof ws[ref]?.v === 'number' && !it.edits.has(key)) td.classList.add('ed-num');
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(tbody);
  let sel = null, barDirty = false;
  // 選取的儲存格上蓋一個透明輸入框：直接打字（含中文輸入法）就開始編輯
  const catcher = el('input', { type: 'text', className: 'ed-catch', autocomplete: 'off' });
  catcher.setAttribute('aria-label', '輸入儲存格內容');
  const scroll = el('div', { className: 'pv-body ed-scroll' }, table, catcher);
  const place = td => {
    const box = scroll.getBoundingClientRect(), r = td.getBoundingClientRect();
    Object.assign(catcher.style, { left: `${r.left - box.left + scroll.scrollLeft}px`, top: `${r.top - box.top + scroll.scrollTop}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  const value = ref => { const key = `${it.sheet}!${ref}`; return it.edits.has(key) ? it.edits.get(key) : raw(ws[ref]); };
  const pick = td => {
    sel?.classList.remove('ed-sel');
    sel = td; td.classList.add('ed-sel'); td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    where.textContent = td.dataset.ref; bar.value = value(td.dataset.ref); barDirty = false;
    place(td); catcher.value = ''; catcher.focus({ preventScroll: true });
  };
  const commit = (td, text) => {
    const key = `${it.sheet}!${td.dataset.ref}`;
    if (text === raw(ws[td.dataset.ref]) && !it.edits.has(key)) return;
    it.edits.set(key, text);
    td.textContent = text; td.classList.add('ed-changed'); td.classList.remove('ed-num');
    dirty(it);
  };
  const edit = (td, start) => {
    pick(td);
    const input = el('input', { type: 'text', className: 'ed-cell', value: start ?? value(td.dataset.ref) });
    td.replaceChildren(input); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
    let done = false;
    const finish = save => { if (done) return; done = true; const v = input.value; td.textContent = ''; if (save) commit(td, v); else td.textContent = it.edits.get(`${it.sheet}!${td.dataset.ref}`) ?? display(ws[td.dataset.ref]); bar.value = value(td.dataset.ref); };
    input.onkeydown = e => {
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); finish(true); move(td, e.key === 'Tab' ? 0 : 1, e.key === 'Tab' ? 1 : 0); }
      if (e.key === 'Escape') { finish(false); pick(td); }
    };
    input.onblur = () => finish(true);
  };
  const move = (td, dr, dc) => {
    const tr = td.parentElement, r = [...tbody.children].indexOf(tr) + dr, c = [...tr.children].indexOf(td) + dc;
    const next = tbody.children[r]?.children[c];
    if (next && next.localName === 'td') pick(next);
  };
  table.onclick = e => { const td = e.target.closest('td'); if (td && !td.querySelector('input')) pick(td); };
  table.ondblclick = e => { const td = e.target.closest('td'); if (td) edit(td); };
  catcher.oninput = e => { if (!e.isComposing && sel && catcher.value) { const v = catcher.value; catcher.value = ''; edit(sel, v); } };
  catcher.addEventListener('compositionstart', () => catcher.classList.add('composing'));
  catcher.addEventListener('compositionend', () => {
    catcher.classList.remove('composing');
    if (sel && catcher.value) { const v = catcher.value; catcher.value = ''; edit(sel, v); }
  });
  catcher.onkeydown = e => {
    const td = sel;
    if (!td || e.isComposing || td.querySelector('input')) return;
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] };
    if (arrows[e.key]) { e.preventDefault(); move(td, ...arrows[e.key]); }
    else if (e.key === 'F2') { e.preventDefault(); edit(td); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); commit(td, ''); bar.value = ''; }
  };
  bar.oninput = () => { barDirty = true; };
  bar.onkeydown = e => { if (e.key === 'Enter' && sel) { e.preventDefault(); barDirty = false; commit(sel, bar.value); move(sel, 1, 0); } };
  bar.onchange = () => { if (sel && barDirty) { barDirty = false; commit(sel, bar.value); } };
  const note = range.e.r + 1 > MAX_ROWS || range.e.c + 1 > MAX_COLS ? el('p', { className: 'tip', textContent: `表格很大，只顯示前 ${MAX_ROWS} 列、${MAX_COLS} 欄；其餘內容存檔時會原樣保留。` }) : '';
  $edit.replaceChildren(header(it), tabs, el('div', { className: 'ed-bar' }, where, bar), note, scroll);
  pick(tbody.querySelector('td'));
}

/** 工作表名稱 → 壓縮檔裡的 XML 路徑 */
async function sheetTargets(zip, book) {
  book ??= await xml(zip, 'xl/workbook.xml');
  const rels = await xml(zip, 'xl/_rels/workbook.xml.rels');
  return name => {
    const sheet = [...book.getElementsByTagNameNS(S, 'sheet')].find(s => s.getAttribute('name') === name);
    const id = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const t = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === id).getAttribute('Target');
    return t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
  };
}

/** 沒有計算結果的公式格（例如程式產生的檔案），SheetJS 會整格略過，這裡補回來。 */
async function addBareFormulas(wb, zip) {
  const target = await sheetTargets(zip);
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name], file = zip.file(target(name));
    if (!file) continue;
    const text = await file.async('string');
    for (const m of text.matchAll(/<c\b[^>]*\br="([A-Z]+\d+)"[^>]*>\s*<f(?:\s[^>]*)?>([^<]+)<\/f>/g)) {
      if (ws[m[1]]) continue;
      ws[m[1]] = { t: 'n', f: m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&') };
      const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1:A1'), at = XLSX.utils.decode_cell(m[1]);
      range.e.r = Math.max(range.e.r, at.r); range.e.c = Math.max(range.e.c, at.c);
      ws['!ref'] = XLSX.utils.encode_range(range);
    }
  }
}

async function saveExcel(it) {
  const zip = it.zip;
  const book = await xml(zip, 'xl/workbook.xml');
  const target = await sheetTargets(zip, book);
  const bySheet = new Map();
  for (const [key, text] of it.edits) { const i = key.lastIndexOf('!'); const s = key.slice(0, i); if (!bySheet.has(s)) bySheet.set(s, []); bySheet.get(s).push([key.slice(i + 1), text]); }
  for (const [name, list] of bySheet) {
    const path = target(name), doc = await xml(zip, path);
    const data = doc.getElementsByTagNameNS(S, 'sheetData')[0];
    const make = (tag, attrs = {}) => { const n = doc.createElementNS(S, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    const ws = it.wb.Sheets[name], cells = [...data.getElementsByTagNameNS(S, 'c')];
    for (const [ref] of list) {
      // 改到共用公式的格子：同一組的格子先各自寫成完整公式，才不會連帶壞掉
      const f = cells.find(x => x.getAttribute('r') === ref)?.getElementsByTagNameNS(S, 'f')[0];
      if (f?.getAttribute('t') !== 'shared') continue;
      const si = f.getAttribute('si');
      for (const x of cells) {
        const g = x.getElementsByTagNameNS(S, 'f')[0];
        if (g?.getAttribute('t') !== 'shared' || g.getAttribute('si') !== si) continue;
        const full = ws[x.getAttribute('r')]?.f;
        if (!full) continue;
        g.textContent = full; g.removeAttribute('t'); g.removeAttribute('si'); g.removeAttribute('ref');
      }
    }
    for (const [ref, text] of list) {
      const { r, c } = XLSX.utils.decode_cell(ref);
      let row = [...data.children].find(x => +x.getAttribute('r') === r + 1);
      if (!row) {
        row = make('row', { r: r + 1 });
        const after = [...data.children].find(x => +x.getAttribute('r') > r + 1);
        data.insertBefore(row, after ?? null);
      }
      let cell = [...row.children].find(x => x.getAttribute('r') === ref);
      if (!cell) {
        cell = make('c', { r: ref });
        const after = [...row.children].find(x => XLSX.utils.decode_cell(x.getAttribute('r')).c > c);
        row.insertBefore(cell, after ?? null);
      }
      const style = cell.getAttribute('s');
      for (const a of [...cell.attributes]) if (a.name !== 'r') cell.removeAttribute(a.name);
      if (style) cell.setAttribute('s', style);
      cell.replaceChildren();
      const t = text.trim();
      if (t.startsWith('=') && t.length > 1) cell.append(Object.assign(make('f'), { textContent: t.slice(1) }));
      else if (t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) cell.append(Object.assign(make('v'), { textContent: String(+t) }));
      else if (t !== '') { cell.setAttribute('t', 'inlineStr'); const is = make('is'), tt = make('t'); tt.textContent = text; tt.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); is.append(tt); cell.append(is); }
    }
    put(zip, path, doc);
  }
  // 改過數值後讓 Excel 開檔時重算公式；舊的計算順序表刪掉，Excel 會自己重建
  if (it.edits.size) {
    let calc = book.getElementsByTagNameNS(S, 'calcPr')[0];
    if (!calc) { calc = book.createElementNS(S, 'calcPr'); book.documentElement.append(calc); }
    calc.setAttribute('fullCalcOnLoad', '1');
    put(zip, 'xl/workbook.xml', book);
    if (zip.file('xl/calcChain.xml')) {
      zip.remove('xl/calcChain.xml');
      for (const r of [...rels.getElementsByTagName('Relationship')]) if (/calcChain/.test(r.getAttribute('Target'))) r.remove();
      put(zip, 'xl/_rels/workbook.xml.rels', rels);
      const types = await xml(zip, '[Content_Types].xml');
      for (const o of [...types.getElementsByTagName('Override')]) if (/calcChain/.test(o.getAttribute('PartName'))) o.remove();
      put(zip, '[Content_Types].xml', types);
    }
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- 給主程式用 ---------- */

let changed = () => {};

function header(it) {
  const save = el('button', { type: 'button', className: 'small strong', textContent: '儲存並下載', disabled: !it.dirty });
  save.id = 'esave';
  save.onclick = () => saveItem(it);
  const status = el('span', { className: 'meta', id: 'estatus', textContent: it.dirty ? `已修改 ${it.edits.size} 處` : it.legacy ? `舊版 ${it.kind === 'word' ? '.doc 只讀出文字與表格' : '.xls 部分格式可能遺失'}，可直接修改，存檔會存成 ${it.kind === 'word' ? '.docx' : '.xlsx'}` : it.kind === 'word' ? '點文字直接修改；格式、圖片、表格會原樣保留' : '雙擊儲存格或直接打字修改，Enter 確認；公式以 = 開頭' });
  return el('header', { className: 'ed-head' }, el('div', { className: 'info' }, el('div', { className: 'name', textContent: it.file.name }), status), save);
}

function dirty(it) {
  it.dirty = true;
  const b = document.getElementById('esave'), s = document.getElementById('estatus');
  if (b) b.disabled = false;
  if (s) s.textContent = `已修改 ${it.edits.size} 處，記得按「儲存並下載」`;
  changed(it);
}

async function saveItem(it) {
  const b = document.getElementById('esave'), s = document.getElementById('estatus');
  b.disabled = true; s.textContent = '儲存中…';
  try {
    document.activeElement?.blur?.(); // 先收下正在輸入的儲存格
    const blob = await (it.kind === 'word' ? saveWord : saveExcel)(it);
    const name = it.file.name.replace(/(\.[^.]+)$/, '_已編輯$1');
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    it.dirty = false; it.zip = await JSZip.loadAsync(blob);
    if (it.kind === 'word') it.docs = await Promise.all(it.docs.map(async d => { const doc = await xml(it.zip, d.path); return { ...d, doc, ts: [...doc.getElementsByTagNameNS(W, 't')] }; }));
    s.textContent = `已下載 ${name}`;
    changed(it);
  } catch (e) { console.warn(e); s.textContent = '儲存失敗：' + e.message; b.disabled = false; }
}

/** 在 pane 裡開啟可編輯的 Word／Excel；回傳 false 代表打不開。 */
export async function openEditor(it, pane, onChange) {
  changed = onChange;
  it.edits ??= new Map();
  if (!it.ready) Object.assign(it, await (it.kind === 'word' ? openWord : openExcel)(it.file), { ready: true, edits: it.edits });
  $edit = pane;
  await (it.kind === 'word' ? showWord : showExcel)(it);
}
