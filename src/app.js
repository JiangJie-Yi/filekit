import JSZip from 'jszip';
import * as C from './convert.js';
import { finishTextLayer } from './textlayer.js';
import { addWord } from './word-in.js';
import { wordBuilder } from './word-out.js';

const $ = id => document.getElementById(id);
const FORMATS = { jpg: ['JPG', 'image/jpeg'], png: ['PNG', 'image/png'], webp: ['WebP', 'image/webp'], docx: ['Word'], txt: ['TXT'], pdf: ['PDF'] };
const isImage = () => !/docx|txt|pdf/.test(format);
const organizing = () => reverse || format === 'pdf';
const IMAGE = /\.(jpe?g|jfif|png|webp|gif|bmp|svg|avif)$/i;
const kindOf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf'
  : IMAGE.test(f.name) ? 'image' : /\.docx$/i.test(f.name) ? 'word' : /\.txt$/i.test(f.name) ? 'text' : null;

let reverse = false;          // false：PDF → 其他；true：其他 → PDF
let format = 'jpg';
let running = false, stop = false;
const lists = { false: [], true: [] };
const items = () => lists[reverse];

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const sizeText = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const stem = name => name.replace(/\.[^.]+$/, '') || name;
const say = (text, bad) => { $('status').textContent = text; $('status').className = bad ? 'bad' : ''; };

/* ---------- 畫面 ---------- */

function drawDirection() {
  const other = reverse
    ? el('div', { className: 'kind', textContent: '圖片、Word、TXT、PDF' })
    : el('div', { className: 'formats' }, ...Object.entries(FORMATS).map(([key, [label]]) => {
      const input = el('input', { type: 'radio', name: 'format', value: key, checked: key === format });
      input.onchange = () => { format = key; say(''); drawOptions(); };
      return el('label', {}, input, el('span', { textContent: label }));
    }));
  const pdf = el('div', { className: 'kind', textContent: 'PDF' });
  $('from').replaceChildren(reverse ? other : pdf);
  $('to').replaceChildren(reverse ? pdf : other);
  $('file').accept = reverse ? '.jpg,.jpeg,.jfif,.png,.webp,.gif,.bmp,.svg,.avif,.docx,.txt,.pdf' : '.pdf';
}

function drawOptions() {
  const on = reverse ? ['make'] : format === 'pdf' ? ['organize'] : ['pdf', ...(isImage() ? ['image'] : []), ...(/jpg|webp/.test(format) ? ['lossy'] : [])];
  for (const l of document.querySelectorAll('#options label')) l.hidden = !on.includes(l.dataset.for);
  $('tip').hidden = format !== 'pdf' || reverse;
  drawList();
}

function drawList() {
  const all = items();
  $('drop').classList.toggle('empty', !all.length);
  $('hint').textContent = all.length ? '也可以把檔案拖進來'
    : reverse ? '或把 JPG、PNG、WebP、GIF、BMP、SVG、Word、TXT、PDF 拖到這裡' : '或把 PDF 拖到這裡，可一次多個';
  $('list').replaceChildren(...all.map((it, i) => {
    const info = el('div', { className: 'info' }, el('div', { className: 'name', textContent: it.file.name, title: it.file.name }));
    const meta = el('div', { className: 'meta', textContent: [sizeText(it.file.size), it.pages && `${it.pages} 頁`, it.loading && !it.unlock && '讀取中…'].filter(Boolean).join('，') });
    if (it.error) { meta.textContent = it.error; meta.classList.add('bad'); }
    if (it.unlock) {
      const pw = el('input', { type: 'password', placeholder: it.wrong ? '密碼不對，再試一次' : '需要密碼才能開啟', autocomplete: 'off' });
      pw.setAttribute('aria-label', `${it.file.name} 的密碼`);
      const form = el('form', {}, pw, el('button', { textContent: '解鎖' }));
      form.onsubmit = e => { e.preventDefault(); const u = it.unlock; it.unlock = null; u(pw.value); drawList(); };
      info.append(form);
    } else info.append(meta);
    if (it.kind === 'pdf' && it.pages && organizing()) {
      // 每個 PDF 各自選要哪幾頁
      const range = el('input', { type: 'text', className: 'range', value: it.range ?? '', placeholder: '全部頁', autocomplete: 'off', disabled: running });
      range.setAttribute('aria-label', `${it.file.name} 要用的頁碼`);
      range.oninput = () => { it.range = range.value; };
      info.append(el('label', { className: 'pick' }, '頁碼 ', range));
    }
    const act = (text, label, fn, disabled) => {
      const b = el('button', { type: 'button', className: 'plain', textContent: text, title: label, disabled: running || disabled, onclick: fn });
      b.setAttribute('aria-label', `${label}：${it.file.name}`); return b;
    };
    const move = d => () => { all.splice(i, 1); all.splice(i + d, 0, it); drawList(); };
    const acts = el('div', { className: 'acts' });
    if (organizing() && all.length > 1) acts.append(act('↑', '上移', move(-1), i === 0), act('↓', '下移', move(1), i === all.length - 1));
    acts.append(act('✕', '移除', () => { drop(it); all.splice(all.indexOf(it), 1); say(''); drawList(); }));
    return el('li', {}, el('div', { className: 'thumb' }, it.thumb ?? ({ text: 'TXT', word: 'Word' }[it.kind] ?? '')), info, acts);
  }));
  $('go').textContent = running ? '停止' : '開始轉換';
  $('go').disabled = !running && (!all.some(it => !it.error) || all.some(it => it.loading));
  for (const c of document.querySelectorAll('#swap, #add, #clear, #options select, #options input, .formats input')) c.disabled = running;
}

function setDirection(r) { reverse = r; say(''); drawDirection(); drawOptions(); drawList(); }

/* ---------- 檔案 ---------- */

function drop(it) { it.gone = true; it.task?.destroy(); if (it.url) URL.revokeObjectURL(it.url); }

function addFiles(files) {
  if (running || !files.length) return;
  const known = files.map(file => ({ file, kind: kindOf(file) })).filter(x => x.kind);
  const fits = x => reverse || x.kind === 'pdf';
  // 拖進來的全是另一個方向的檔案時，直接幫忙對調
  if (known.length && !known.some(fits)) setDirection(!reverse);
  const good = known.filter(fits), skipped = files.length - good.length;
  const old = files.some(f => /\.doc$/i.test(f.name));
  say(old ? '舊版 .doc 無法讀取，請先用 Word 另存成 .docx' : skipped ? `略過 ${skipped} 個不適用的檔案` : '', true);
  for (const it of good) { items().push(it); load(it); }
  drawList();
}

async function load(it) {
  if (it.kind === 'image') {
    it.url = URL.createObjectURL(it.file);
    it.thumb = el('img', { src: it.url, alt: '' });
    it.thumb.onerror = () => { it.error = '這張圖片無法讀取'; it.thumb = null; drawList(); };
  }
  if (it.kind !== 'pdf') return;
  it.loading = true;
  try {
    it.task = C.openPdf(new Uint8Array(await it.file.arrayBuffer()), (submit, wrong) => { it.unlock = submit; it.wrong = wrong; drawList(); });
    if (it.gone) return void it.task.destroy();
    it.doc = await it.task.promise;
    it.pages = it.doc.numPages;
    const { canvas } = await C.renderPage(it.doc, 1, 14);
    it.thumb = canvas;
  } catch (e) {
    if (it.gone) return;
    console.warn(e);
    if (!it.doc) it.error = '無法開啟，檔案可能損壞或不是 PDF';
  }
  it.loading = false;
  drawList();
}

/* ---------- 轉換 ---------- */

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const uniqueNamer = () => {
  const used = new Set();
  return (base, ext = '') => {
    let name = base + ext;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})${ext}`;
    used.add(name.toLowerCase());
    return name;
  };
};

const progress = (done, total) => { $('bar').value = total ? done / total : 0; say(`轉換中 ${done} / ${total}`); };
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

async function fromPdf(list, out, notes) {
  const jobs = [];
  for (const it of list) {
    const pages = C.parsePages($('pages').value, it.pages);
    if (!pages) throw new Error('頁碼格式不對，請寫成 1-3, 5 這樣');
    if (pages.length) jobs.push({ it, pages });
    else notes.push(`${it.file.name} 只有 ${it.pages} 頁，沒有符合的頁碼`);
  }
  const total = jobs.reduce((n, j) => n + j.pages.length, 0);
  const name = uniqueNamer();
  const [, mime] = FORMATS[format], dpi = +$('dpi').value, quality = +$('quality').value;
  let done = 0;
  for (const { it, pages } of jobs) {
    const base = name(stem(it.file.name));
    const many = pages.length > 1, dir = many && jobs.length > 1 ? `${base}/` : '';
    const texts = [], word = format === 'docx' ? wordBuilder() : null; let reduced = 0, failed = [];
    for (const p of pages) {
      if (stop) return;
      progress(done, total);
      await breathe();
      try {
        if (format === 'txt') texts.push(await C.pageText(it.doc, p));
        else if (word) { await word.addPage(it.doc, p); }
        else {
          const r = await C.renderPage(it.doc, p, dpi);
          if (r.reduced) reduced++;
          const blob = await C.toBlob(r.canvas, mime, quality);
          r.canvas.width = r.canvas.height = 0;
          out.push([`${dir}${base}${it.pages > 1 ? `_${String(p).padStart(String(it.pages).length, '0')}` : ''}.${format}`, blob]);
        }
      } catch (e) { console.warn(e); failed.push(p); }
      done++;
    }
    if (failed.length) notes.push(`${it.file.name} 第 ${failed.join('、')} 頁轉換失敗`);
    if (reduced) notes.push(`${it.file.name} 有 ${reduced} 頁尺寸太大，已自動降低解析度`);
    if (word && failed.length < pages.length) {
      out.push([`${base}.docx`, await word.finish()]);
      if (word.scanned) notes.push(`${it.file.name} 有 ${word.scanned} 頁是掃描圖，以圖片放入，文字不能編輯`);
    }
    if (format === 'txt' && texts.length) {
      if (texts.some(t => t.trim())) out.push([`${base}.txt`, new Blob([texts.join('\n\n').replace(/\n/g, '\r\n')], { type: 'text/plain' })]);
      else notes.push(`${it.file.name} 沒有文字可取出，可能是掃描檔`);
    }
  }
}

const rangeOf = it => {
  const pages = C.parsePages(it.range ?? '', it.pages);
  if (!pages) throw new Error(`${it.file.name} 的頁碼格式不對，請寫成 1-3, 5 這樣`);
  if (!pages.length) throw new Error(`${it.file.name} 只有 ${it.pages} 頁，沒有符合的頁碼`);
  return pages;
};

async function addPdf(target, it, rotate, notes, pages = rangeOf(it)) {
  const src = it.src === undefined ? (it.src = await C.loadSource(it.file)) : it.src;
  if (!src && !it.warned) { it.warned = true; notes.push(`${it.file.name} 有加密，頁面改以圖像放入（文字仍可搜尋）`); }
  await C.appendPages(target, src, it.doc, pages, rotate);
}

/** PDF → PDF：合併、每個檔案各自輸出、或拆成單頁。 */
async function organize(list, out, notes) {
  const mode = $('split').value, rotate = +$('rotate').value, name = uniqueNamer();
  const jobs = list.map(it => ({ it, pages: rangeOf(it) }));
  const total = jobs.reduce((n, j) => n + j.pages.length, 0);
  const finish = async (pdf, base) => { finishTextLayer(pdf); out.push([name(base, '.pdf'), new Blob([await pdf.save()], { type: 'application/pdf' })]); };
  const merged = mode === 'merge' ? await C.newPdf() : null;
  let done = 0;
  try {
    for (const { it, pages } of jobs) {
      if (stop) return;
      progress(done, total);
      await breathe();
      if (mode === 'page') {
        const base = stem(it.file.name), dir = jobs.length > 1 ? `${name(base)}/` : '';
        for (const p of pages) {
          if (stop) return;
          const one = await C.newPdf();
          await addPdf(one, it, rotate, notes, [p]);
          await finish(one, `${dir}${base}_${String(p).padStart(String(it.pages).length, '0')}`);
          progress(++done, total);
        }
        continue;
      }
      const target = merged ?? await C.newPdf();
      await addPdf(target, it, rotate, notes, pages);
      if (!merged) await finish(target, `${stem(it.file.name)}_整理`);
      done += pages.length;
    }
    if (merged) await finish(merged, stem(list[0].file.name) + (list.length > 1 ? '_合併' : '_整理'));
  } finally { for (const it of list) delete it.src; }
}

async function toPdf(list, out, notes) {
  const opt = { size: $('size').value, margin: +$('margin').value }, merge = !!$('merge').value;
  const name = uniqueNamer();
  const finish = async (pdf, base) => { finishTextLayer(pdf); out.push([name(base, '.pdf'), new Blob([await pdf.save()], { type: 'application/pdf' })]); };
  let pdf = merge ? await C.newPdf() : null;
  for (const [i, it] of list.entries()) {
    if (stop) return;
    progress(i, list.length);
    await breathe();
    try {
      const target = pdf ?? await C.newPdf();
      if (it.kind === 'pdf') await addPdf(target, it, 0, notes);
      else await ({ text: C.addText, word: addWord }[it.kind] ?? C.addImage)(target, it.file, { ...opt, toBlob: C.toBlob, stopped: () => stop });
      if (stop) return;
      if (!merge) await finish(target, stem(it.file.name));
    } catch (e) { console.warn(e); notes.push(`${it.file.name} 轉換失敗：${e.message}`); }
    finally { delete it.src; }
  }
  if (merge && pdf.getPageCount()) await finish(pdf, stem(list[0].file.name) + (list.length > 1 ? '_合併' : ''));
}

async function run() {
  const list = items().filter(it => !it.error), out = [], notes = [];
  running = true; stop = false;
  $('bar').hidden = false; $('bar').value = 0;
  drawList();
  try {
    await (reverse ? toPdf : format === 'pdf' ? organize : fromPdf)(list, out, notes);
    if (stop) say('已停止，沒有存檔');
    else if (!out.length) say(['沒有產生檔案', ...notes].join('\n'), true);
    else {
      let saved = out[0][0], blob = out[0][1];
      if (out.length > 1) {
        say('打包中…');
        const zip = new JSZip();
        for (const [n, b] of out) zip.file(n, b, { compression: /\.txt$/.test(n) ? 'DEFLATE' : 'STORE' });
        blob = await zip.generateAsync({ type: 'blob' });
        saved = `${stem(list[0].file.name)}_${reverse ? 'PDF' : FORMATS[format][0]}.zip`;
      }
      save(blob, saved);
      say([`完成，已下載 ${saved}（${out.length > 1 ? `${out.length} 個檔案，` : ''}${sizeText(blob.size)}）`, ...notes].join('\n'));
    }
  } catch (e) { console.warn(e); say(e.message, true); }
  running = false;
  $('bar').hidden = true;
  drawList();
}

/* ---------- 事件 ---------- */

$('swap').onclick = () => setDirection(!reverse);
$('add').onclick = () => $('file').click();
$('file').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
$('clear').onclick = () => { items().forEach(drop); items().length = 0; say(''); drawList(); };
$('go').onclick = () => { if (running) { stop = true; say('停止中…'); } else run(); };
let depth = 0;
const over = on => $('drop').classList.toggle('over', on && !running);
addEventListener('dragenter', e => { e.preventDefault(); depth++; over(true); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; over(false); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; over(false); addFiles([...e.dataTransfer.files]); });
addEventListener('beforeunload', e => { if (running) e.preventDefault(); });

setDirection(false);
