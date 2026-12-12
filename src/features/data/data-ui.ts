// 資料轉換與小工具在畫面上的部分：動作（表格互轉、Markdown、字型），以及拖放區下方的「小工具」（校驗碼、QR Code）。
import { readCsv, readJson, readWorkbook, toCsv, toJson, toXlsx, decodeText, DELIM_NAME } from './table';
import { markdownToHtml, markdownToDocx, imageResolver } from './markdown';
import { convertFont, fontFormat, FONT_EXT } from './font-convert';
import { checksums, matchChecksum } from './hash';
import { qrMatrix, qrSvg, qrPng, readQr, LEVELS } from './qr';
import { newPdf, toBlob } from '../convert/convert';
import { addWord } from '../convert/word-in';
import { finishTextLayer } from '../../shared/textlayer';
import { framePreview } from '../../shared/preview';
import { $, el, sizeText, stem, store, save, breathe } from '../../shared/dom';
import type { Item, JobContext } from '../../app/types';


/* ---------- 檔案種類與動作 ---------- */

export const dataKind = (f: File) => /\.(csv|tsv)$/i.test(f.name) ? 'csv' : /\.json$/i.test(f.name) ? 'json'
  : /\.(md|markdown)$/i.test(f.name) ? 'markdown' : FONT_EXT.test(f.name) ? 'font' : null;
export const DATA_LABEL = { csv: 'CSV', json: 'JSON', markdown: 'MD', font: '字型' };

export const DATA_ACTIONS = {
  table: { title: '表格資料互轉', desc: 'CSV、Excel、JSON 互相轉換', fits: (it: Item) => /^(csv|json|excel)$/.test(it.kind), go: '開始轉換' },
  md: { title: 'Markdown 轉換', desc: '轉成 PDF、Word 或 HTML', fits: (it: Item) => it.kind === 'markdown', go: '開始轉換' },
  font: { title: '字型格式轉換', desc: 'TTF、OTF、WOFF、WOFF2 互轉', fits: (it: Item) => it.kind === 'font', go: '開始轉換' },
};
export const DATA_TIPS = {
  table: 'CSV 會自動判斷編碼（UTF-8、Big5）與分隔符號；JSON 以第一列當欄名，輸出物件陣列。',
  md: '圖片請跟 .md 一起放進來（用檔名對應）；網路上的圖片不會下載，Word、PDF 裡改成連結。',
  font: 'TTF 與 OTF 的字形外框不同，無法互換；轉回桌面字型時會依內容存成 .ttf 或 .otf。',
};
/** 沒選過動作時的預設：全是表格→互轉；全是 Markdown→轉換；全是字型→轉換。 */
export function dataGuess(kinds: Iterable<string>) {
  const k = [...kinds];
  if (!k.length) return null;
  if (k.every(x => /^(csv|json|excel)$/.test(x)) && k.some(x => x !== 'excel')) return 'table';
  if (k.every(x => x === 'markdown')) return 'md';
  if (k.every(x => x === 'font')) return 'font';
  return null;
}

const TFORMATS = { csv: 'CSV', xlsx: 'Excel', json: 'JSON' };
const MFORMATS = { pdf: 'PDF', docx: 'Word', html: 'HTML' };
const FFORMATS = { sfnt: 'TTF／OTF', woff: 'WOFF', woff2: 'WOFF2' };
const pick = {
  tformat: store('tformat') in TFORMATS ? store('tformat') : 'xlsx',
  mformat: store('mformat') in MFORMATS ? store('mformat') : 'pdf',
  ffmt: store('ffmt') in FFORMATS ? store('ffmt') : 'woff2',
};

export function setupDataOptions(redraw: () => void) {
  for (const [box, key, options] of [['tformats', 'tformat', TFORMATS], ['mformats', 'mformat', MFORMATS], ['ffmts', 'ffmt', FFORMATS]] as [string, keyof typeof pick, Record<string, string>][]) {
    $(box).replaceChildren(...Object.entries(options).map(([k, label]) => {
      const input = el('input', { type: 'radio', name: key, value: k, checked: k === pick[key] });
      input.onchange = () => { pick[key] = k; store(key, k); redraw(); };
      return el('label', {}, input, el('span', { textContent: label }));
    }));
  }
  const v = store('opt-tbom');
  if (v !== null && [...$('tbom').options].some(o => o.value === v)) $('tbom').value = v;
  $('tbom').addEventListener('change', () => { store('opt-tbom', $('tbom').value); redraw(); });
  setupTools();
}
export const dataNeeds = () => ({ csvOut: pick.tformat === 'csv' });
export const dataLabel = (action: string) => ({ table: TFORMATS[pick.tformat], md: MFORMATS[pick.mformat], font: FFORMATS[pick.ffmt]?.replace('／', '_') })[action];

/* ---------- 預覽：字型 ---------- */

let faceId = 0;
export function showFont(it: Item, meta: string) {
  const { body, alive } = framePreview(it.name, meta);
  (async () => {
    const bytes = new Uint8Array(await it.file.arrayBuffer());
    if (!fontFormat(bytes) || fontFormat(bytes) === 'ttc') throw new Error('bad');
    const family = `fk-preview-${++faceId}`, face = new FontFace(family, bytes);
    await face.load();
    if (!alive()) return;
    document.fonts.add(face);
    const sample = el('div', { className: 'pv-font' }, ...[48, 32, 22, 16].map(px => el('p', { textContent: '永遠的百寶箱 FileKit 0123456789', style: `font-size:${px}px` })),
      el('p', { textContent: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz', style: 'font-size:20px' }));
    sample.style.fontFamily = `"${family}", serif`;
    body.append(sample);
  })().catch(() => { if (alive()) body.append(el('p', { className: 'pv-empty', textContent: '無法預覽這個檔案' })); });
}

/* ---------- 執行：會下載檔案的動作 ---------- */

/** 跟其他動作一樣是 (list, out, notes)。all()：清單上所有檔案（Markdown 用來找圖片）。 */
/** 每個檔案的轉換：產出放進 out，提醒放進 notes，name() 取不重複的檔名 */
type Each = (it: Item, c: { out: [string, Blob][]; notes: string[]; name: (base: string, ext: string) => string }) => Promise<void>;
export function dataJobs({ stopped, say, all }: JobContext) {
  const namer = () => { const used = new Set<string>(); return (base: string, ext: string) => { let n = `${base}.${ext}`; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k}).${ext}`; used.add(n.toLowerCase()); return n; }; };
  const each = (fn: Each) => async (list: Item[], out: [string, Blob][], notes: string[]) => {
    const name = namer();
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      $<HTMLProgressElement>('bar').value = i / list.length;
      say(list.length > 1 ? `轉換中 ${i + 1} / ${list.length}` : '轉換中…');
      await breathe();
      try { await fn(it, { out, notes, name }); }
      catch (e: any) { if (stopped()) return; if (!e.quiet) console.warn(e); notes.push(`${it.name} 轉換失敗：${e.message}`); }
    }
  };
  return {
    table: each(async (it, { out, notes, name }) => {
      const buf = new Uint8Array(await it.file.arrayBuffer()), base = stem(it.name), to = pick.tformat;
      let sheets;
      if (it.kind === 'csv') {
        const { rows, encoding, delimiter } = readCsv(buf);
        sheets = [{ name: base, rows }];
        if (encoding !== 'UTF-8' || delimiter !== ',') notes.push(`${it.name}：${encoding} 編碼、${DELIM_NAME[delimiter]}分隔`);
      } else if (it.kind === 'json') sheets = [{ name: base, rows: readJson(buf).rows }];
      else {
        if (to === 'xlsx') { notes.push(`${it.name} 已經是 Excel`); return; }
        sheets = readWorkbook(buf);
      }
      sheets = sheets.filter(s => s.rows.length);
      if (!sheets.length) { notes.push(`${it.name} 沒有資料`); return; }
      const same = it.name.toLowerCase().endsWith('.' + to);
      if (to === 'xlsx') return void out.push([name(base, 'xlsx'), toXlsx(sheets)]);
      const bom = $('tbom').value === '1';
      for (const s of sheets) {
        const file = `${base}${sheets.length > 1 ? `_${s.name}` : ''}${same ? '_轉換' : ''}`;
        out.push(to === 'csv'
          ? [name(file, 'csv'), new Blob([toCsv(s.rows, { bom })], { type: 'text/csv' })]
          : [name(file, 'json'), new Blob([toJson(s.rows)], { type: 'application/json' })]);
      }
    }),
    md: each(async (it, { out, notes, name }) => {
      const md = decodeText(new Uint8Array(await it.file.arrayBuffer())).text, base = stem(it.name);
      const image = imageResolver(all().filter(x => x.kind === 'image' && x.file).map(x => x.file));
      if (pick.mformat === 'html') return void out.push([name(base, 'html'), new Blob([await markdownToHtml(md, { title: base, image })], { type: 'text/html' })]);
      const { blob, missing } = await markdownToDocx(md, { image });
      if (missing.length) notes.push(`${it.name}：有 ${missing.length} 張圖片沒有放進來，改成文字連結`);
      if (pick.mformat === 'docx') return void out.push([name(base, 'docx'), blob]);
      const pdf = await newPdf();
      await addWord(pdf, blob, { toBlob, stopped });
      if (stopped()) return;
      finishTextLayer(pdf);
      out.push([name(base, 'pdf'), new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })]);
    }),
    font: each(async (it, { out, notes, name }) => {
      const bytes = new Uint8Array(await it.file.arrayBuffer());
      const from = fontFormat(bytes);
      if (pick.ffmt === 'sfnt' ? /^(ttf|otf)$/.test(from) : from === pick.ffmt) { notes.push(`${it.name} 已經是 ${FFORMATS[pick.ffmt]}`); return; }
      const { bytes: data, ext } = await convertFont(bytes, pick.ffmt);
      out.push([name(stem(it.name), ext), new Blob([data], { type: `font/${ext}` })]);
    }),
  };
}

/* ---------- 結果卡片：校驗碼、QR Code 內容 ---------- */

/** 一個檔案的校驗碼卡片：四種結果、複製、貼上比對。 */
function hashCard(name: string, size: number, sums: Record<string, string>) {
  const verdict = el('span', { className: 'hv', role: 'status' });
  const input = el('input', { type: 'text', className: 'hexpect', placeholder: '貼上預期的校驗碼比對', autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', `${name} 預期的校驗碼`);
  const rows = Object.entries(sums).map(([algo, hex]) => {
    const copy = el('button', { type: 'button', className: 'small', textContent: '複製' });
    copy.setAttribute('aria-label', `複製 ${algo}`);
    copy.onclick = async () => { try { await navigator.clipboard.writeText(hex); copy.textContent = '已複製'; } catch { /* 不能用剪貼簿時忽略 */ } setTimeout(() => { copy.textContent = '複製'; }, 1500); };
    return el('div', { className: 'hrow' }, el('span', { className: 'halgo', textContent: algo }), el('code', { className: 'hhex', textContent: hex }), copy);
  });
  const check = () => {
    const hit = matchChecksum(input.value, sums);
    for (const r of rows) r.classList.toggle('hit', !!hit && r.firstChild.textContent === hit);
    verdict.className = 'hv' + (hit ? ' ok' : hit === false ? ' bad' : '');
    verdict.textContent = hit ? `相符（${hit}）` : hit === false ? '不符' : '';
  };
  input.oninput = check;
  return el('div', { className: 'hcard' }, el('div', { className: 'hname' }, el('span', { className: 'name', textContent: name, title: name }), el('span', { className: 'meta', textContent: sizeText(size) })),
    ...rows, el('div', { className: 'hcheck' }, input, verdict));
}

function qrResult(name: string, text: string | null, error: string | null) {
  const li = el('li', {}, el('span', { className: 'name', textContent: name, title: name }));
  if (text == null) { li.append(el('span', { className: 'meta bad', textContent: error ?? '沒有找到 QR Code' })); return li; }
  const out = el('pre', { className: 'qrtext' }); // pre：使用者的內容不補英文
  if (/^https?:\/\/\S+$/i.test(text)) out.append(el('a', { href: text, textContent: text, target: '_blank', rel: 'noopener noreferrer' }));
  else out.textContent = text;
  const copy = el('button', { type: 'button', className: 'small', textContent: '複製' });
  copy.setAttribute('aria-label', `複製 ${name} 的內容`);
  copy.onclick = async () => { try { await navigator.clipboard.writeText(text); copy.textContent = '已複製'; } catch { /* 忽略 */ } setTimeout(() => { copy.textContent = '複製'; }, 1500); };
  li.append(out, copy);
  return li;
}

/* ---------- 小工具：不用先加入檔案 ---------- */

const TOOLS = {
  hash: { title: '校驗碼', desc: '算出檔案的 MD5、SHA 並比對' },
  qrgen: { title: 'QR Code 產生', desc: '文字或網址做成 QR Code' },
  qrscan: { title: 'QR Code 讀取', desc: '從圖片讀出 QR Code' },
};

let toolOpen: string | null = null;
function setupTools() {
  $('toolbtns').replaceChildren(...Object.entries(TOOLS).map(([k, t]) => {
    const b = el('button', { type: 'button', className: 'toolbtn' }, el('span', { className: 't-title', textContent: t.title }), el('span', { className: 't-desc', textContent: t.desc }));
    b.dataset.tool = k;
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', 'toolpane');
    b.onclick = () => openTool(toolOpen === k ? null : k);
    return b;
  }));
}

function openTool(k: string | null) {
  toolOpen = k;
  for (const b of document.querySelectorAll<HTMLElement>('.toolbtn')) b.setAttribute('aria-expanded', String(b.dataset.tool === k));
  const pane = $<HTMLElement>('toolpane');
  pane.hidden = !k;
  pane.replaceChildren();
  if (!k) return;
  const close = el('button', { type: 'button', className: 'plain tclose', textContent: '✕', title: '關閉' });
  close.setAttribute('aria-label', '關閉小工具');
  close.onclick = () => openTool(null);
  pane.append(el('header', {}, el('h3', { textContent: TOOLS[k].title }), close));
  ({ hash: hashTool, qrgen: qrGenTool, qrscan: qrScanTool })[k](pane);
}

/** 一個「選擇檔案」按鈕，也接受拖放到工具區。 */
function filePicker(pane: HTMLElement, label: string, accept: string, onFile: (f: File) => void) {
  const input = el('input', { type: 'file', hidden: true, accept });
  const btn = el('button', { type: 'button', className: 'add', textContent: label });
  btn.onclick = () => input.click();
  input.onchange = () => { if (input.files[0]) onFile(input.files[0]); input.value = ''; };
  pane.ondragover = e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); pane.classList.add('over'); } };
  pane.ondragleave = () => pane.classList.remove('over');
  pane.ondrop = e => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault(); e.stopPropagation(); pane.classList.remove('over');
    const f = e.dataTransfer.files[0]; if (f) onFile(f);
  };
  return el('div', { className: 'tpick' }, btn, el('span', { className: 'hint', textContent: '或把檔案拖到這裡' }), input);
}

function hashTool(pane: HTMLElement) {
  const status = el('p', { className: 'status', role: 'status' });
  const bar = el('progress', { max: 1, value: 0, hidden: true });
  bar.setAttribute('aria-label', '計算進度');
  const result = el('div', { className: 'hcards' });
  let token = 0;
  const stopBtn = el('button', { type: 'button', className: 'small', textContent: '停止', hidden: true });
  stopBtn.onclick = () => { token++; status.textContent = '已停止'; stopBtn.hidden = true; bar.hidden = true; };
  const run = async (file: File) => {
    const my = ++token;
    result.replaceChildren(); bar.hidden = false; bar.value = 0; stopBtn.hidden = false;
    status.textContent = '計算中 0%';
    const sums = await checksums(file, {
      stopped: () => my !== token || !pane.isConnected,
      progress: (done, total) => { const p = total ? done / total : 1; bar.value = p; status.textContent = `計算中 ${Math.floor(p * 100)}%`; },
    });
    if (!sums || my !== token) return; // 按了停止，或已經換算別的檔案
    stopBtn.hidden = true; bar.hidden = true;
    status.textContent = '';
    result.replaceChildren(hashCard(file.name, file.size, sums));
    result.querySelector<HTMLInputElement>('.hexpect').focus();
  };
  pane.append(filePicker(pane, '選擇檔案', '', run), el('div', { className: 'hrun' }, status, stopBtn), bar, result);
}

function qrGenTool(pane: HTMLElement) {
  const text = el('textarea', { className: 'qrin', rows: 3, placeholder: '輸入文字或網址' });
  text.setAttribute('aria-label', 'QR Code 的內容');
  const size = el('select', { id: 'qrsize' }, ...[256, 512, 1024, 2048].map(n => el('option', { value: String(n), textContent: `${n} × ${n} px`, selected: n === 512 })));
  const level = el('select', { id: 'qrlevel' }, ...LEVELS.map((l, i) => el('option', { value: l, textContent: `${l}（可修復約 ${[7, 15, 25, 30][i]}%）`, selected: l === 'M' })));
  const view = el('div', { className: 'qrview' });
  const msg = el('p', { className: 'status', role: 'status' });
  const png = el('button', { type: 'button', className: 'small strong', textContent: '下載 PNG', disabled: true });
  const svg = el('button', { type: 'button', className: 'small strong', textContent: '下載 SVG', disabled: true });
  let m: boolean[][] | null = null;
  const draw = () => {
    m = null; view.replaceChildren(); msg.textContent = ''; msg.classList.remove('bad');
    if (text.value) {
      try { m = qrMatrix(text.value, level.value); view.innerHTML = qrSvg(m, 220); }
      catch (e: any) { msg.textContent = e.message; msg.classList.add('bad'); }
    }
    png.disabled = svg.disabled = !m;
  };
  text.oninput = draw; level.onchange = draw;
  const file = () => (text.value.trim().replace(/^https?:\/\//, '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'QR') + '_QR';
  png.onclick = async () => { if (m) save(await qrPng(m, +size.value), file() + '.png'); };
  svg.onclick = () => { if (m) save(new Blob([qrSvg(m, +size.value)], { type: 'image/svg+xml' }), file() + '.svg'); };
  pane.append(el('div', { className: 'qrgen' },
    el('div', { className: 'qrform' }, text,
      el('div', { className: 'qropts' }, el('label', {}, '大小', size), el('label', {}, '容錯等級', level)),
      el('div', { className: 'qrbtns' }, png, svg), msg),
    view));
  text.focus();
}

function qrScanTool(pane: HTMLElement) {
  const out = el('ul', { className: 'qrlist' });
  const msg = el('p', { className: 'status', role: 'status' });
  const run = async (file: File) => {
    msg.textContent = '讀取中…'; msg.classList.remove('bad'); out.replaceChildren();
    let text = null, error = null;
    try { text = await readQr(file); } catch (e: any) { error = e.message; }
    msg.textContent = text == null ? '' : '找到 QR Code';
    out.replaceChildren(qrResult(file.name, text, error));
  };
  // 也可以直接貼上截圖
  pane.onpaste = e => { const f = [...e.clipboardData.files].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); run(f); } };
  pane.tabIndex = -1;
  pane.append(filePicker(pane, '選擇圖片', 'image/*', run), el('p', { className: 'tip', textContent: '也可以按 Ctrl+V 貼上截圖。' }), msg, out);
}
