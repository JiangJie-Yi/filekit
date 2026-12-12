// 百寶箱：檔案丟一次，再選要做什麼。
import JSZip from 'jszip';
import { degrees } from 'pdf-lib';
import * as C from './convert.js';
import { finishTextLayer } from './textlayer.js';
import { addWord } from './word-in.js';
import { wordBuilder } from './word-out.js';
import { ARCHIVE, ARCHIVE_LIMIT, pack, unpack } from './archive.js';
import { showPreview, clearPreview } from './preview.js';
import { openEditor } from './edit.js';
import { docToDocx, xlsToXlsx } from './legacy.js';
import { installFonts } from './fonts.js';
import { IMAGE_ACTIONS, IMAGE_TIPS, imageKind, isRawImage, loadRawImage, measureImage, showImage, imagePreviewStale, imageJobs, imageNeeds, imageLabel, setupImageOptions } from './image-tools.js';
import { MEDIA_ACTIONS, MEDIA_TIPS, mediaKind, isMedia, loadMedia, showMedia, mediaJobs, mediaNeeds, mediaLabel, setupMediaOptions } from './media-ui.js';
import { MODEL_ACTIONS, MODEL_TIPS, modelKind, loadModel3d, showModel, modelJobs, modelNeeds, modelLabel, setupModelOptions } from './model3d-ui.js';
import { PDF_ACTIONS, PDF_TIPS, pdfLoaded, pdfPane, pdfPaneChanged, pdfJobs, pdfNeeds, pdfLabel, setupPdfOptions } from './pdf-ui.js';
import { DATA_ACTIONS, DATA_TIPS, DATA_LABEL, dataKind, dataGuess, dataJobs, dataNeeds, dataLabel, setupDataOptions, showFont } from './data-ui.js';
// 介面中英並列由 i18n-boot.js 負責：它放在頁面結構後面、大塊資料前面，第一張畫面就有英文

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const sizeText = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const stem = name => name.replace(/\.[^.]+$/, '') || name;
const say = (text, bad) => { $('status').textContent = text; $('status').className = 'status' + (bad ? ' bad' : ''); };

const IMAGE = /\.(jpe?g|jfif|png|webp|gif|bmp|svg|avif)$/i;
const kindOf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf'
  : IMAGE.test(f.name) || imageKind(f) ? 'image' : /\.docx?$/i.test(f.name) ? 'word' : /\.xlsx?$/i.test(f.name) ? 'excel'
  : /\.txt$/i.test(f.name) ? 'text' : ARCHIVE.test(f.name) ? 'archive' : mediaKind(f) ?? modelKind(f) ?? dataKind(f) ?? 'other';
const LABEL = { pdf: 'PDF', word: 'Word', excel: 'Excel', text: 'TXT', archive: '壓縮檔', other: '檔案', folder: '資料夾', video: '影片', audio: '音訊', model: '3D', ...DATA_LABEL };

const FORMATS = { jpg: ['JPG', 'image/jpeg'], png: ['PNG', 'image/png'], webp: ['WebP', 'image/webp'], docx: ['Word'], txt: ['TXT'] };
const ACTIONS = {
  pdf: { title: '轉成 PDF', desc: '圖片、Word、TXT、PDF 合併或轉成 PDF，也能拆頁、旋轉', fits: it => /pdf|image|word|text/.test(it.kind), go: '開始轉換' },
  image: { title: 'PDF 轉成其他格式', desc: '轉成 JPG、PNG、WebP、Word 或 TXT', fits: it => it.kind === 'pdf', go: '開始轉換' },
  ...PDF_ACTIONS,
  ...IMAGE_ACTIONS,
  ...MEDIA_ACTIONS,
  ...MODEL_ACTIONS,
  ...DATA_ACTIONS,
  zip: { title: '壓縮', desc: '打包成 ZIP 或 7z，可加密碼', fits: () => true, go: '開始壓縮' },
  upgrade: { title: '轉成新版 Word／Excel', desc: '把舊版 .doc、.xls 存成 .docx、.xlsx', fits: it => !!it.legacy, go: '開始轉換' },
  unzip: { title: '解壓縮', desc: '解開 ZIP、RAR、7z、Mac 的 DMG 等壓縮檔', fits: it => it.kind === 'archive', go: '開始解壓縮' },
};

const items = [];
let action = null, chosen = null; // chosen：使用者自己點選過的動作
let format = 'jpg', zformat = 'zip';
let running = false, stop = false, dragged = null, selected = null;

// 讀不懂的檔案不能轉檔，但還是可以壓縮
const usable = (k, it) => (k === 'zip' || !it.error) && ACTIONS[k].fits(it);
const fitting = () => action ? items.filter(it => usable(action, it)) : [];
const usesPages = () => action === 'pdf' || action === 'image';
const ordered = () => action === 'pdf' || action === 'edit';

/* ---------- 預覽 ---------- */

let viewToken = 0;
function select(it) {
  selected = it;
  const my = ++viewToken;
  if (it && /word|text|excel/.test(it.kind)) installFonts(); // 預覽文件時才登記開源字型
  for (const li of document.querySelectorAll('#list li')) li.setAttribute('aria-current', li.item === it);
  if (!it) return clearPreview(items.length ? '點左邊清單中的檔案，就會在這裡預覽' : '把檔案拖進左邊，這裡就會顯示預覽');
  const meta = [sizeText(it.size ?? it.file.size), it.info, it.pages && `${it.pages} 頁`, it.kind === 'folder' && `${it.files.length} 個檔案`].filter(Boolean).join('，');
  if (it.kind === 'folder') return clearPreview(`資料夾「${it.name}」，${meta}，可以壓縮`);
  if (it.kind === 'archive') return clearPreview('壓縮檔要先解壓縮，解開後點檔名就能預覽');
  if (it.legacy && (it.loading || it.error)) return clearPreview(it.error ?? '讀取舊版檔案中…');
  if (it.kind === 'pdf' && !it.doc) return clearPreview(it.error ?? (it.unlock ? '有密碼保護，請先在左邊解鎖' : '讀取中…'));
  if (isMedia(it)) return showMedia(it, meta);
  if (it.kind === 'model') return showModel(it, meta);
  if (it.kind === 'font') return showFont(it, meta);
  if (it.kind === 'image') return it.error || it.loading ? clearPreview(it.error ?? '讀取中…') : showImage(it, meta, action, { save, add: file => addEntries([{ file, path: file.name }]), changed: () => drawList(), leave: () => select(it) });
  if (it.kind === 'word' || it.kind === 'excel') {
    clearPreview('開啟中…');
    const pane = el('div', { className: 'ed-pane' });
    $('preview').replaceChildren(pane);
    openEditor(it, pane, () => drawList()).catch(e => {
      console.warn(e);
      if (my === viewToken) $('preview').replaceChildren(el('p', { className: 'pv-empty bad', textContent: e.message }));
    });
    return;
  }
  if (it.kind === 'pdf' && pdfPane(it, action, meta)) return; // 簽名、填表單：預覽區換成操作畫面
  showPreview({ file: it.file, name: it.name, doc: it.doc, meta });
}

/* ---------- 畫面 ---------- */

function pickAction() {
  const ok = Object.keys(ACTIONS).filter(k => items.some(it => usable(k, it)));
  if (chosen && ok.includes(chosen)) action = chosen;
  else {
    // 沒選過就猜：全是壓縮檔→解開；全是 PDF→轉其他格式；其他→轉成 PDF；轉不了的→壓縮
    const kinds = new Set(items.filter(it => !it.error).map(it => it.kind));
    action = kinds.size && [...kinds].every(k => k === 'archive') ? 'unzip'
      : kinds.size && [...kinds].every(k => k === 'pdf') ? 'image'
      : ok.includes('iconv') && items.some(isRawImage) && items.every(it => it.error || isRawImage(it)) ? 'iconv'
      : kinds.size && [...kinds].every(k => k === 'video') ? 'vconv'
      : kinds.size && [...kinds].every(k => k === 'video' || k === 'audio') ? 'aconv'
      : kinds.has('model') ? 'm3conv' // 模型連同貼圖一起放進來時，也是要處理模型
      : ok.includes('upgrade') && items.every(it => it.error || it.legacy && it.kind === 'excel') ? 'upgrade'
      : dataGuess(kinds) ? dataGuess(kinds)
      : [...kinds].some(k => /image|word|text/.test(k)) ? 'pdf' : ok.includes('zip') ? 'zip' : null;
  }
  return ok;
}

function draw() {
  const ok = pickAction();
  $('todo').hidden = !items.length;
  $('actions').replaceChildren(...ok.map(k => {
    const input = el('input', { type: 'radio', name: 'action', value: k, checked: k === action, disabled: running });
    input.onchange = () => { const was = action; chosen = action = k; say(''); draw(); if (selected && pdfPaneChanged(was, k)) select(selected); };
    const n = items.filter(it => usable(k, it)).length;
    return el('label', { className: 'action' }, input,
      el('span', { className: 'a-title', textContent: ACTIONS[k].title }),
      el('span', { className: 'a-desc', textContent: n < items.length ? `${ACTIONS[k].desc}（${n} 個檔案適用）` : ACTIONS[k].desc }));
  }));
  // 只顯示這個動作用得到的設定
  const has = k => fitting().some(it => it.kind === k);
  const need = {
    raster: /jpg|png|webp/.test(format), lossy: /jpg|webp/.test(format),
    pictures: has('image') || has('text'),
    sized: fitting().length > 0,
    ...mediaNeeds(fitting(), action),
    ...modelNeeds(), ...pdfNeeds(), ...dataNeeds(), ...imageNeeds(),
  };
  for (const n of document.querySelectorAll('#options [data-for]')) {
    n.hidden = !n.dataset.for.split(' ').includes(action) || (n.dataset.need && !need[n.dataset.need]);
  }
  $('options').hidden = !action;
  for (const i of document.querySelectorAll('input[name=format], input[name=zformat]')) {
    i.checked = i.value === (i.name === 'format' ? format : zformat); i.disabled = running;
  }
  const tips = {
    pdf: fitting().length > 1 ? '用 ↑↓ 或拖曳調整順序；每個 PDF 可以各自填要用的頁碼。' : '',
    image: '每個 PDF 可以各自填要轉的頁碼，不填就是全部。',
    zip: zformat === 'zip' && $('zpass').value ? 'ZIP 加密使用 AES-256。Windows 內建的解壓縮打不開加密 ZIP，對方需要 7-Zip 或 WinRAR。' : 'RAR 是商業格式，只能解開不能製作；要更小的檔案請選 7z。',
    unzip: '分割壓縮檔（例如 part1.rar、part2.rar）請一次全部放進來。',
    ...MEDIA_TIPS,
    ...MODEL_TIPS, ...PDF_TIPS, ...DATA_TIPS, ...IMAGE_TIPS,
  };
  $('tip').textContent = tips[action] ?? ''; $('tip').hidden = !tips[action];
  $('runbar').hidden = !action;
  $('go').textContent = running ? (/zip|unzip/.test(action) ? '處理中…' : '停止') : ACTIONS[action]?.go ?? '開始';
  if (!$('zname').value || $('zname').dataset.auto) { $('zname').value = items[0] ? stem(items[0].name) : ''; $('zname').dataset.auto = '1'; }
  drawList();
  if (selected?.kind === 'image' && imagePreviewStale(action)) select(selected); // 裁切時預覽要有裁切框
}

function segmented(box, name, options, current, onPick) {
  if (box.childElementCount) return;
  box.append(...
Object.entries(options).map(([key, [label]]) => {
    const input = el('input', { type: 'radio', name, value: key, checked: key === current, disabled: running });
    input.onchange = () => onPick(key);
    return el('label', {}, input, el('span', { textContent: label }));
  }));
}

function drawList() {
  $('drop').classList.toggle('empty', !items.length);
  $('hint').textContent = items.length ? '也可以把檔案拖進來' : '或把任何檔案、資料夾拖到這裡';
  const use = new Set(fitting());
  const active = document.activeElement;
  const typing = active?.closest?.('#list li') && /^(password|text)$/.test(active.type)
    ? { item: active.closest('li').item, sel: active.type === 'password' ? 'input[type=password]' : '.range', at: active.selectionStart } : null;
  $('list').replaceChildren(...items.map((it, i) => {
    const info = el('div', { className: 'info' }, el('div', { className: 'name', textContent: it.name, title: it.name }));
    const meta = el('div', { className: 'meta', textContent: [sizeText(it.size ?? it.file.size), it.info, it.pages && `${it.pages} 頁`, it.kind === 'folder' && `${it.files.length} 個檔案`, it.legacy && `舊版 ${it.kind === 'word' ? '.doc' : '.xls'}`, it.dirty && '已修改', it.loading && !it.unlock && '讀取中…'].filter(Boolean).join('，') });
    if (it.error) { meta.textContent = it.error; meta.classList.add('bad'); }
    else if (action && !use.has(it)) meta.textContent += '　・這個動作用不到';
    if (it.unlock) {
      const pw = el('input', { type: 'password', placeholder: it.wrong ? '密碼不對，再試一次' : '需要密碼才能開啟', autocomplete: 'off' });
      pw.value = it.pw ?? ''; pw.oninput = () => { it.pw = pw.value; }; // 清單重畫時保留已輸入的密碼
      pw.setAttribute('aria-label', `${it.name} 的密碼`);
      const form = el('form', {}, pw, el('button', { textContent: '解鎖' }));
      form.onsubmit = e => { e.preventDefault(); const u = it.unlock; it.unlock = null; it.pw = ''; it.password = pw.value; u(pw.value); drawList(); };
      info.append(form);
    } else info.append(meta);
    if (it.kind === 'pdf' && it.pages && usesPages()) {
      const range = el('input', { type: 'text', className: 'range', value: it.range ?? '', placeholder: '全部頁', autocomplete: 'off', disabled: running });
      range.setAttribute('aria-label', `${it.name} 要用的頁碼`);
      range.oninput = () => { it.range = range.value; };
      info.append(el('label', { className: 'pick' }, '頁碼 ', range));
    }
    const act = (text, label, fn, disabled) => {
      const b = el('button', { type: 'button', className: 'plain', textContent: text, title: label, disabled: running || disabled, onclick: fn });
      b.setAttribute('aria-label', `${label}：${it.name}`); return b;
    };
    const move = d => () => { items.splice(i, 1); items.splice(i + d, 0, it); drawList(); };
    const acts = el('div', { className: 'acts' });
    if (ordered() && items.length > 1) acts.append(act('↑', '上移', move(-1), i === 0), act('↓', '下移', move(1), i === items.length - 1));
    acts.append(act('✕', '移除', () => remove(it)));
    const li = el('li', { draggable: ordered() && items.length > 1 && !running });
    li.classList.toggle('unused', !!action && !use.has(it) && !it.error);
    if (li.draggable) {
      li.ondragstart = e => { dragged = it; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-row', ''); };
      li.ondragend = () => { dragged = null; drawList(); };
      li.ondragover = e => { if (!dragged || dragged === it) return; e.preventDefault(); e.stopPropagation(); li.classList.add('target'); };
      li.ondragleave = () => li.classList.remove('target');
      li.ondrop = e => {
        if (!dragged) return;
        e.preventDefault(); e.stopPropagation();
        items.splice(items.indexOf(dragged), 1); items.splice(items.indexOf(it), 0, dragged);
        dragged = null; drawList();
      };
    }
    li.item = it;
    li.setAttribute('aria-current', it === selected);
    li.onclick = e => { if (!e.target.closest('button, input, form')) select(it); };
    li.append(el('div', { className: 'thumb' }, it.thumb ?? LABEL[it.kind] ?? ''), info, acts);
    return li;
  }));
  // 重畫前正在輸入密碼或頁碼的話，把游標放回去
  if (typing) {
    const li = [...$('list').children].find(x => x.item === typing.item);
    const box = li?.querySelector(typing.sel);
    if (box) { box.focus(); box.setSelectionRange?.(typing.at, typing.at); }
  }
  const size = fitting().reduce((n, it) => n + (it.size ?? it.file.size), 0);
  const tooBig = /zip|unzip/.test(action) && size > ARCHIVE_LIMIT;
  $('go').disabled = /zip|unzip/.test(action) && running || !running && (!fitting().length || fitting().some(it => it.loading) || tooBig);
  if (tooBig) say(`檔案合計 ${sizeText(size)}，超過瀏覽器能壓縮的 1.5 GB`, true);
  for (const c of document.querySelectorAll('#add, #addDir, #clear, #options select, #options input')) c.disabled = running;
}

/* ---------- 加入檔案 ---------- */

function remove(it) {
  if (it.dirty && !confirm(`「${it.name}」的修改還沒存，確定移除？`)) return;
  it.gone = true; it.task?.destroy(); if (it.url) URL.revokeObjectURL(it.url);
  items.splice(items.indexOf(it), 1);
  say('');
  if (selected === it) select(items[0] ?? null);
  draw();
}

/** entries：[{ file, path }]；同一個資料夾的檔案合成一列。 */
function addEntries(entries) {
  if (running || !entries.length) return;
  const added = [], folders = new Map();
  for (const { file, path } of entries) {
    if (path.includes('/')) {
      const top = path.split('/')[0];
      if (!folders.has(top)) folders.set(top, { kind: 'folder', name: top, files: [], size: 0 });
      const f = folders.get(top); f.files.push({ file, path }); f.size += file.size;
      continue;
    }
    if (items.some(x => x.file && x.name === file.name && x.file.size === file.size && x.file.lastModified === file.lastModified)) continue;
    const it = { file, name: file.name, kind: kindOf(file), size: file.size };
    // 舊版 .doc、.xls：先轉成 .docx、.xlsx，之後就能預覽、編輯、轉 PDF
    if (/\.(doc|xls)$/i.test(file.name)) Object.assign(it, { legacy: true, orig: file });
    added.push(it);
  }
  added.push(...folders.values());
  for (const it of added) { items.push(it); load(it); }
  const old = entries.some(e => /\.(ppt|pps)$/i.test(e.file.name));
  say(old ? 'PowerPoint 檔目前只能壓縮' : '');
  draw();
  if (!items.includes(selected) && added[0]) select(added[0]);
}

async function load(it) {
  if (isMedia(it)) return loadMedia(it, () => { draw(); if (selected === it) select(it); });
  if (it.kind === 'model') return loadModel3d(it, items, () => { draw(); if (selected === it) select(it); });
  if (isRawImage(it)) return loadRawImage(it, () => { draw(); if (selected === it) select(it); });
  if (it.kind === 'image') {
    it.url = URL.createObjectURL(it.file);
    it.thumb = el('img', { src: it.url, alt: '' });
    it.thumb.onerror = () => { it.kind = 'other'; it.thumb = null; draw(); };
    measureImage(it, drawList);
  }
  if (it.legacy) {
    it.loading = true;
    try { it.file = await (it.kind === 'word' ? docToDocx : xlsToXlsx)(it.orig); }
    catch (e) { console.warn(e); it.error = e.message; }
    it.loading = false;
    if (it.gone) return;
    draw();
    if (selected === it) select(it);
    return;
  }
  if (it.kind !== 'pdf') return;
  it.loading = true;
  try {
    it.task = C.openPdf(new Uint8Array(await it.file.arrayBuffer()), (submit, wrong) => { it.unlock = submit; it.wrong = wrong; drawList(); if (selected === it) select(it); });
    if (it.gone) return void it.task.destroy();
    it.doc = await it.task.promise;
    await pdfLoaded(it);
    it.pages = it.doc.numPages;
    it.thumb = (await C.renderPage(it.doc, 1, 14)).canvas;
  } catch (e) {
    if (it.gone) return;
    console.warn(e);
    if (!it.doc) it.error = '無法開啟，檔案可能損壞或不是 PDF';
  }
  it.loading = false;
  draw();
  if (selected === it) select(it);
}

async function readEntry(entry, prefix = '') {
  if (entry.isFile) return [{ file: await new Promise((ok, no) => entry.file(ok, no)), path: prefix + entry.name }];
  const reader = entry.createReader(), out = [];
  for (let batch; (batch = await new Promise((ok, no) => reader.readEntries(ok, no))).length;) {
    for (const e of batch) out.push(...await readEntry(e, `${prefix}${entry.name}/`));
  }
  return out;
}

/* ---------- 執行 ---------- */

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

const progress = (done, total, verb = '轉換中') => { $('bar').value = total ? done / total : 0; say(`${verb} ${done} / ${total}`); };
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

const rangeOf = it => {
  const pages = C.parsePages(it.range ?? '', it.pages);
  if (!pages) throw new Error(`${it.name} 的頁碼格式不對，請寫成 1-3, 5 這樣`);
  if (!pages.length) throw new Error(`${it.name} 只有 ${it.pages} 頁，沒有符合的頁碼`);
  return pages;
};

/** PDF → 圖片、Word、TXT */
async function fromPdf(list, out, notes) {
  const jobs = list.map(it => ({ it, pages: rangeOf(it) }));
  const total = jobs.reduce((n, j) => n + j.pages.length, 0);
  const name = uniqueNamer();
  const [, mime] = FORMATS[format], dpi = +$('dpi').value, quality = +$('quality').value;
  let done = 0;
  for (const { it, pages } of jobs) {
    const base = name(stem(it.name));
    const dir = pages.length > 1 && jobs.length > 1 ? `${base}/` : '';
    const texts = [], word = format === 'docx' ? wordBuilder() : null; let reduced = 0; const failed = [];
    for (const p of pages) {
      if (stop) return;
      progress(done, total);
      await breathe();
      try {
        if (format === 'txt') texts.push(await C.pageText(it.doc, p));
        else if (word) await word.addPage(it.doc, p);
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
    if (failed.length) notes.push(`${it.name} 第 ${failed.join('、')} 頁轉換失敗`);
    if (reduced) notes.push(`${it.name} 有 ${reduced} 頁尺寸太大，已自動降低解析度`);
    if (word && failed.length < pages.length) {
      out.push([`${base}.docx`, await word.finish()]);
      if (word.scanned) notes.push(`${it.name} 有 ${word.scanned} 頁是掃描圖，以圖片放入，文字不能編輯`);
    }
    if (format === 'txt' && texts.length) {
      if (texts.some(t => t.trim())) out.push([`${base}.txt`, new Blob([texts.join('\n\n').replace(/\n/g, '\r\n')], { type: 'text/plain' })]);
      else notes.push(`${it.name} 沒有文字可取出，可能是掃描檔`);
    }
  }
}

/** 圖片、Word、TXT、PDF → PDF：合併、各自輸出或每頁拆開，可旋轉。 */
async function toPdf(list, out, notes) {
  const opt = { size: $('size').value, margin: +$('margin').value, toBlob: C.toBlob, stopped: () => stop };
  const mode = $('split').value, rotate = +$('rotate').value, name = uniqueNamer();
  const ranges = new Map(list.filter(it => it.kind === 'pdf').map(it => [it, rangeOf(it)]));
  const bytes = async pdf => { finishTextLayer(pdf); return pdf.save(); };
  const emit = async (pdf, base) => out.push([name(base, '.pdf'), new Blob([await bytes(pdf)], { type: 'application/pdf' })]);
  const merged = mode === 'merge' ? await C.newPdf() : null;
  for (const [i, it] of list.entries()) {
    if (stop) return;
    progress(i, list.length);
    await breathe();
    try {
      // 每個檔案先各自做成一份 PDF，再依輸出方式合併或拆開
      let one = await C.newPdf();
      if (it.kind === 'pdf') {
        const src = await C.loadSource(it.file);
        if (!src) notes.push(`${it.name} 有加密，頁面改以圖像放入（文字仍可搜尋）`);
        await C.appendPages(one, src, it.doc, ranges.get(it), 0);
      } else await ({ text: C.addText, word: addWord }[it.kind] ?? C.addImage)(one, it.file, opt);
      if (stop) return;
      finishTextLayer(one);
      one = await C.uniformPages(one, opt.size); // 合併的頁面統一大小，不會忽大忽小
      if (rotate) for (const p of one.getPages()) p.setRotation(degrees((p.getRotation().angle + rotate) % 360));
      finishTextLayer(one);
      const base = it.kind === 'pdf' ? `${stem(it.name)}_整理` : stem(it.name);
      if (merged) for (const p of await merged.copyPages(one, one.getPageIndices())) merged.addPage(p);
      else if (mode === 'each') await emit(one, base);
      else {
        const n = one.getPageCount(), dir = list.length > 1 ? `${name(stem(it.name))}/` : '';
        const label = k => it.kind === 'pdf' ? ranges.get(it)[k] : k + 1;
        for (let k = 0; k < n; k++) {
          const single = await C.newPdf();
          single.addPage((await single.copyPages(one, [k]))[0]);
          await emit(single, `${dir}${stem(it.name)}${n > 1 || it.kind === 'pdf' ? `_${String(label(k)).padStart(String(it.pages ?? n).length, '0')}` : ''}`);
        }
      }
    } catch (e) { console.warn(e); notes.push(`${it.name} 轉換失敗：${e.message}`); }
  }
  if (merged?.getPageCount()) await emit(merged, stem(list[0].name) + (list.length > 1 ? '_合併' : list[0].kind === 'pdf' ? '_整理' : ''));
}

async function upgrade(list, out, notes) {
  const name = uniqueNamer();
  for (const it of list) out.push([name(stem(it.file.name), it.kind === 'word' ? '.docx' : '.xlsx'), it.file]);
  if (list.some(it => it.kind === 'word')) notes.push('舊版 Word 只保留文字、段落與表格，字型、圖片等格式不會帶過去');
}

async function zip(list, out, notes) {
  say('壓縮中…');
  const entries = list.flatMap(it => it.kind === 'folder' ? it.files : [{ file: it.orig ?? it.file, path: it.name }]);
  const name = ($('zname').value.trim() || '壓縮檔').replace(/[\\/:*?"<>|]/g, '_');
  const blob = await pack(entries, { format: zformat, level: +$('zlevel').value, password: $('zpass').value, name });
  out.push([`${name}.${zformat}`, blob]);
  notes.push(`原本 ${sizeText(entries.reduce((n, e) => n + e.file.size, 0))}`);
}

async function unzip(list) {
  const outputs = await unpack(list.map(it => ({ file: it.file, path: it.name })), $('zpass').value, (i, n) => progress(i, n, '解壓縮中'));
  showResults(outputs);
}

function showResults(outputs) {
  const box = $('results'), done = outputs.filter(o => o.files);
  const every = done.flatMap(o => o.files.map(f => ({ ...f, path: done.length > 1 ? `${stem(o.name)}/${f.path}` : f.path })));
  const all = el('button', { type: 'button', className: 'small strong', textContent: '全部下載（ZIP）', disabled: !every.length });
  all.onclick = async () => {
    all.disabled = true;
    const z = new JSZip();
    for (const f of every) z.file(f.path, f.data, { compression: 'STORE' });
    save(await z.generateAsync({ type: 'blob' }), `${done.length === 1 ? stem(done[0].name) : '解壓縮'}.zip`);
    all.disabled = false;
  };
  const add = el('button', { type: 'button', className: 'small', textContent: '放回清單繼續處理', disabled: !every.length, title: '把解出的檔案加入上面的清單，可以再轉檔或壓縮' });
  add.onclick = () => { addEntries(every.map(f => ({ file: new File([f.data], f.path.split('/').pop()), path: f.path.split('/').pop() }))); };
  box.replaceChildren(el('header', {}, el('span', { textContent: `解出 ${every.length} 個檔案` }), add, all),
    el('ul', {}, ...every.slice(0, 500).map(f => {
      const b = el('button', { type: 'button', className: 'small', textContent: '下載' });
      b.setAttribute('aria-label', `下載 ${f.path}`);
      b.onclick = () => save(new Blob([f.data]), f.path.split('/').pop());
      const open = el('button', { type: 'button', textContent: f.path, title: `預覽 ${f.path}` });
      const li = el('li', {}, el('span', { className: 'name' }, open), el('span', { className: 'meta', textContent: sizeText(f.data.length) }), b);
      open.onclick = () => {
        for (const x of box.querySelectorAll('li')) x.setAttribute('aria-current', x === li);
        selected = null; viewToken++;
        for (const x of document.querySelectorAll('#list li')) x.setAttribute('aria-current', false);
        showPreview({ file: new Blob([f.data]), name: f.path.split('/').pop(), meta: sizeText(f.data.length) });
      };
      return li;
    })));
  box.hidden = !every.length;
  const notes = [...outputs.filter(o => o.locked).map(o => o.wrong ? `${o.name} 密碼不對，請修改密碼欄後再按一次` : `${o.name} 有加密，請在「密碼」欄填入後再按一次`),
    ...outputs.filter(o => o.error).map(o => `${o.name}：${o.error}`),
    ...outputs.filter(o => o.partial).map(o => `${o.name} 有部分檔案損壞，只解出能讀的部分`),
    ...(every.length > 500 ? ['清單只列出前 500 個，請用「全部下載」取得全部'] : [])];
  say([every.length ? '完成，請在下方下載' : '沒有解出任何檔案', ...notes].join('\n'), !every.length);
  if (outputs.some(o => o.locked)) $('zpass').focus();
}

async function run() {
  const list = fitting(), out = [], notes = [];
  running = true; stop = false;
  $('bar').hidden = false; $('bar').value = 0; $('results').hidden = true;
  draw();
  try {
    if (action === 'unzip') await unzip(list);
    else {
      await { image: fromPdf, pdf: toPdf, zip, upgrade, ...mediaJobs({ stopped: () => stop, say }), ...modelJobs({ stopped: () => stop, say }), ...pdfJobs({ stopped: () => stop, say }), ...dataJobs({ stopped: () => stop, say, all: () => items }), ...imageJobs({ stopped: () => stop, say }) }[action](list, out, notes);
      if (stop) say('已停止，沒有存檔');
      else if (!out.length) say(['沒有產生檔案', ...notes].join('\n'), true);
      else {
        let saved = out[0][0], blob = out[0][1];
        if (out.length > 1) {
          say('打包中…');
          const z = new JSZip();
          for (const [n, b] of out) z.file(n, b, { compression: /\.txt$/.test(n) ? 'DEFLATE' : 'STORE' });
          blob = await z.generateAsync({ type: 'blob' });
          saved = `${stem(list[0].name)}_${action === 'pdf' ? 'PDF' : action === 'upgrade' ? '新版' : imageLabel(action) ?? mediaLabel(action) ?? modelLabel(action) ?? pdfLabel(action) ?? dataLabel(action) ?? FORMATS[format][0]}.zip`;
        }
        save(blob, saved);
        say([`完成，已下載 ${saved}（${out.length > 1 ? `${out.length} 個檔案，` : ''}${sizeText(blob.size)}）`, ...notes].join('\n'));
      }
    }
  } catch (e) { console.warn(e); say(e.message, true); }
  running = false;
  $('bar').hidden = true;
  draw();
}

/* ---------- 事件 ---------- */

const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* 無痕模式 */ } return null; };

$('add').onclick = () => $('file').click();
$('addDir').onclick = () => $('dir').click();
for (const id of ['file', 'dir']) $(id).onchange = e => { addEntries([...e.target.files].map(file => ({ file, path: file.webkitRelativePath || file.name }))); e.target.value = ''; };
$('clear').onclick = () => {
  if (items.some(it => it.dirty) && !confirm('有 Word／Excel 的修改還沒存，確定全部清除？')) return;
  for (const it of items.splice(0)) { it.gone = true; it.task?.destroy(); if (it.url) URL.revokeObjectURL(it.url); }
  chosen = null; say(''); $('results').hidden = true; select(null); draw();
};
$('go').onclick = () => { if (running) { stop = true; say('停止中…'); } else run(); };
$('zpass').oninput = draw;
$('zname').oninput = () => { delete $('zname').dataset.auto; };

let depth = 0;
const over = on => $('drop').classList.toggle('over', on && !running);
const isFiles = e => [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (!isFiles(e)) return; e.preventDefault(); depth++; over(true); });
addEventListener('dragleave', e => { if (!isFiles(e)) return; if (--depth <= 0) { depth = 0; over(false); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => {
  e.preventDefault(); depth = 0; over(false);
  if (!isFiles(e)) return;
  const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  addEntries(entries.length ? (await Promise.all(entries.map(x => readEntry(x)))).flat() : [...e.dataTransfer.files].map(file => ({ file, path: file.name })));
});
addEventListener('beforeunload', e => { if (running || items.some(it => it.dirty)) e.preventDefault(); });

// 記住上次用的設定
for (const id of ['dpi', 'quality', 'size', 'margin', 'split', 'zlevel']) {
  const v = store('opt-' + id);
  if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
  $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); draw(); });
}
if (FORMATS[store('format')]) format = store('format');

segmented($('formats'), 'format', FORMATS, format, k => { format = k; store('format', k); draw(); });
setupMediaOptions(() => draw());
setupModelOptions(() => draw());
setupPdfOptions(() => draw());
setupDataOptions(() => draw());
setupImageOptions(() => draw());
segmented($('zformats'), 'zformat', { zip: ['ZIP'], '7z': ['7z'] }, zformat, k => { zformat = k; draw(); });
draw();
select(null);
