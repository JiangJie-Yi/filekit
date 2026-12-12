// 進階 PDF 在畫面上的部分：動作、設定、預覽區的簽名板與表單，以及各動作的執行。
import JSZip from 'jszip';
import { framePreview } from './preview.js';
import { renderPage, toBlob } from './convert.js';
import { openDecrypted, encryptPdf, WrongPassword } from './pdf-crypt.js';
import { compressPdf, addWatermark, addPageNumbers, stampImages, extractImages, readFields, fillForm, addOcrLayer, ocrText, placer } from './pdf-tools.js';
import { ocrAvailable, ocrWorker, recognize } from './ocr.js';
import { finishTextLayer } from './textlayer.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const sizeText = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const stem = name => name.replace(/\.[^.]+$/, '') || name;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* 無痕模式 */ } return null; };
const oops = text => Object.assign(new Error(text), { quiet: true }); // 使用者要補設定，不用記到主控台
const isPdf = it => it.kind === 'pdf' && !!it.doc;

export const PDF_ACTIONS = {
  compress: { title: '壓縮 PDF', desc: '縮小圖片、去掉重複與用不到的資料，文字仍可選取', fits: isPdf, go: '開始壓縮' },
  protect: { title: '加上密碼', desc: '設定開啟密碼與列印、複製等權限（AES-256）', fits: isPdf, go: '開始加密' },
  unprotect: { title: '移除密碼', desc: '輸入正確密碼，存成不用密碼的 PDF', fits: it => isPdf(it) && !!it.encrypted, go: '移除密碼' },
  watermark: { title: '浮水印', desc: '加上文字或圖片浮水印，可調位置、透明度、角度', fits: isPdf, go: '加上浮水印' },
  pagenum: { title: '加頁碼', desc: '每頁加上頁碼，可選位置、格式與起始號碼', fits: isPdf, go: '加上頁碼' },
  sign: { title: '簽名', desc: '手寫或上傳簽名，拖到頁面上蓋上去', fits: isPdf, go: '儲存簽名' },
  images: { title: '取出圖片', desc: '把 PDF 裡的圖片照原樣取出，打包成 ZIP', fits: isPdf, go: '取出圖片' },
  form: { title: '填寫表單', desc: '填寫 PDF 表單欄位後存回，可選擇攤平', fits: it => isPdf(it) && !!it.fields?.length, go: '儲存表單' },
  ocr: { title: '文字辨識（OCR）', desc: '辨識掃描檔裡的中英文字，變成可搜尋的 PDF', fits: isPdf, go: '開始辨識' },
};
export const PDF_TIPS = {
  compress: '圖片會重新壓縮成 JPEG；文字與向量圖形不變，仍可選取。',
  protect: '使用 AES-256 加密。開啟密碼留白的話，誰都能開，但會套用下面的權限。權限密碼留白就無法解除權限。',
  unprotect: '只能解開你知道密碼的 PDF。不用密碼就能開、只鎖住權限的檔案，請輸入權限密碼。',
  watermark: '浮水印的文字可以被搜尋；中文字型沿用網站的開源字型。',
  pagenum: '頁碼的文字可以被搜尋。',
  sign: '在右邊預覽區手寫或上傳簽名，按「放到這一頁」，再拖曳調整位置、拉右下角調大小。這是外觀簽名，不是數位憑證簽章。',
  images: '照片（JPEG）照原檔取出，其他圖片存成 PNG，畫素不變。',
  form: '在右邊預覽區填寫欄位，再按「儲存表單」。',
  ocr: ocrAvailable() ? '第一次使用會下載約 8 MB 的辨識程式與語言資料，之後會留在瀏覽器裡。'
    : '離線單檔版無法使用文字辨識：辨識需要的語言資料很大，沒有包在檔案裡。請改用網站版 https://jiangjie-yi.github.io/filekit/',
};
export const pdfLabel = action => ({ compress: '壓縮', protect: '加密', unprotect: '解密', watermark: '浮水印', pagenum: '頁碼', sign: '簽名', images: '圖片', form: '表單', ocr: 'OCR' })[action];
export const pdfNeeds = () => ({ wmText: $('wmkind')?.value !== 'image', wmImage: $('wmkind')?.value === 'image' });

/** 設定：記住上次的選擇。redraw：設定改變後重畫。 */
export function setupPdfOptions(redraw) {
  for (const id of ['cmplevel', 'wmkind', 'wmpos', 'wmsize', 'wmop', 'wmangle', 'wmcolor', 'pnfmt', 'pnpos', 'pnsize', 'ocrlang']) {
    const v = store('opt-' + id);
    if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
    $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); redraw(); });
  }
}

/** PDF 讀好之後：記下是否加密、有沒有表單欄位。 */
export async function pdfLoaded(it) {
  try { it.encrypted = !!(await it.doc.getMetadata())?.info?.EncryptFilterName; } catch { it.encrypted = false; }
  try { const f = await it.doc.getFieldObjects(); it.fields = f ? Object.keys(f) : []; } catch { it.fields = []; }
}

/** 讀成可修改的 pdf-lib 文件；加密的檔案用解鎖時輸入的密碼解開。need：'edit'／'copy'，檔案的權限要允許。 */
async function loadPdf(it, need = null) {
  const bytes = new Uint8Array(await it.file.arrayBuffer());
  try { return await openDecrypted(bytes, it.password ?? '', { need }); }
  catch (e) { if (e instanceof WrongPassword) throw oops(`${it.name} 需要密碼，請先在清單中解鎖`); throw e; }
}

/* ---------- 預覽區：簽名板 ---------- */

let paneToken = 0;
/** 簽名、填表單時，右邊預覽區換成對應的操作畫面。有處理就回傳 true。 */
export function pdfPane(it, action, meta) {
  if (action === 'sign' && isPdf(it)) { signPane(it, meta); return true; }
  if (action === 'form' && isPdf(it) && it.fields?.length) { formPane(it, meta); return true; }
  return false;
}
/** 換動作時，預覽區要不要換畫面。 */
export const pdfPaneChanged = (from, to) => from !== to && [from, to].some(a => a === 'sign' || a === 'form');

const pngOf = async canvas => new Uint8Array(await (await toBlob(canvas, 'image/png')).arrayBuffer());

function signPane(it, meta) {
  const my = ++paneToken;
  const { body, onLeave } = framePreview(it.name, meta);
  const s = it.sig ??= { page: 1, spots: [], ink: null };
  const urls = new Map(); // png → 物件網址
  const urlOf = png => { if (!urls.has(png)) urls.set(png, URL.createObjectURL(new Blob([png], { type: 'image/png' }))); return urls.get(png); };
  onLeave(() => { for (const u of urls.values()) URL.revokeObjectURL(u); paneToken++; });

  const note = el('p', { className: 'sg-note', textContent: '外觀簽名：把簽名圖蓋在頁面上，不是數位憑證簽章，無法證明文件之後沒被修改。' });
  const pad = el('canvas', { className: 'sg-pad', width: 720, height: 240 });
  pad.setAttribute('aria-label', '手寫簽名區');
  const ctx = pad.getContext('2d');
  const paint = () => {
    ctx.clearRect(0, 0, pad.width, pad.height);
    if (s.ink) { const img = new Image(); img.onload = () => { const k = Math.min(pad.width / img.width, pad.height / img.height, 1); ctx.drawImage(img, (pad.width - img.width * k) / 2, (pad.height - img.height * k) / 2, img.width * k, img.height * k); }; img.src = urlOf(s.ink.png); }
  };
  let drawing = null, strokes = 0;
  const at = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.onpointerdown = e => {
    e.preventDefault(); pad.setPointerCapture(e.pointerId);
    if (s.ink && !strokes) { s.ink = null; ctx.clearRect(0, 0, pad.width, pad.height); }
    drawing = at(e); strokes++;
    ctx.lineWidth = 5; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#10204a';
    ctx.beginPath(); ctx.arc(drawing[0], drawing[1], 2.5, 0, 7); ctx.fillStyle = '#10204a'; ctx.fill();
  };
  pad.onpointermove = e => {
    if (!drawing) return;
    const p = at(e); ctx.beginPath(); ctx.moveTo(...drawing); ctx.lineTo(...p); ctx.stroke(); drawing = p;
  };
  pad.onpointerup = pad.onpointercancel = async () => {
    if (!drawing) return;
    drawing = null;
    // 裁掉空白，存成透明背景的 PNG
    const d = ctx.getImageData(0, 0, pad.width, pad.height).data;
    let x0 = pad.width, y0 = pad.height, x1 = -1, y1 = -1;
    for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return;
    const c = el('canvas', { width: x1 - x0 + 9, height: y1 - y0 + 9 });
    c.getContext('2d').drawImage(pad, x0 - 4, y0 - 4, c.width, c.height, 0, 0, c.width, c.height);
    s.ink = { png: await pngOf(c), ratio: c.height / c.width };
    place.disabled = false;
  };
  const clear = el('button', { type: 'button', className: 'small', textContent: '清除' });
  clear.onclick = () => { s.ink = null; strokes = 0; ctx.clearRect(0, 0, pad.width, pad.height); place.disabled = true; };
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
  file.setAttribute('aria-label', '簽名圖片檔');
  const upload = el('button', { type: 'button', className: 'small', textContent: '上傳簽名圖片' });
  upload.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      const c = el('canvas', { width: bmp.width, height: bmp.height }); c.getContext('2d').drawImage(bmp, 0, 0);
      s.ink = { png: await pngOf(c), ratio: c.height / c.width }; strokes = 0;
      paint(); place.disabled = false;
    } catch { alert('這張圖片無法讀取'); }
  };
  const place = el('button', { type: 'button', className: 'small strong', textContent: '放到這一頁', disabled: !s.ink });
  const prev = el('button', { type: 'button', className: 'small', textContent: '‹' }), next = el('button', { type: 'button', className: 'small', textContent: '›' });
  prev.setAttribute('aria-label', '上一頁'); next.setAttribute('aria-label', '下一頁');
  const where = el('span', { className: 'sg-where' });
  const fig = el('figure', { className: 'pv-page sg-page' }, el('canvas'));
  // 操作列放在預覽本體外面：介面文字才會補上英文（預覽本體是使用者的內容，不翻譯）
  const bar = el('div', { className: 'sg-bar' }, note, el('div', { className: 'sg-tools' }, el('span', { className: 'cap', textContent: '在框內用滑鼠或手指寫下簽名' }), pad, el('div', { className: 'sg-row' }, clear, upload, file, place)),
    el('div', { className: 'sg-row' }, prev, where, next));
  body.before(bar);
  onLeave(() => bar.remove());
  body.append(fig);
  paint();

  const boxes = () => {
    for (const b of fig.querySelectorAll('.sg-box')) b.remove();
    for (const spot of s.spots.filter(x => x.page === s.page)) {
      const img = el('img', { src: urlOf(spot.png), alt: '簽名', draggable: false });
      const grip = el('span', { className: 'sg-grip' }), del = el('button', { type: 'button', className: 'sg-del', textContent: '✕' });
      grip.setAttribute('aria-label', '調整簽名大小'); del.setAttribute('aria-label', '移除這個簽名');
      const box = el('div', { className: 'sg-box' }, img, grip, del);
      const put = () => Object.assign(box.style, { left: `${spot.x * 100}%`, top: `${spot.y * 100}%`, width: `${spot.w * 100}%`, height: `${spot.h * 100}%` });
      put();
      del.onclick = () => { s.spots.splice(s.spots.indexOf(spot), 1); boxes(); };
      box.onpointerdown = e => {
        if (e.target === del) return;
        e.preventDefault(); box.setPointerCapture(e.pointerId);
        const r = fig.getBoundingClientRect(), start = [e.clientX, e.clientY], from = { ...spot }, resize = e.target === grip;
        box.onpointermove = m => {
          const dx = (m.clientX - start[0]) / r.width, dy = (m.clientY - start[1]) / r.height;
          if (resize) {
            spot.w = Math.max(0.03, Math.min(1 - spot.x, from.w + dx));
            spot.h = spot.w * spot.ratio * r.width / r.height;
          } else {
            spot.x = Math.max(0, Math.min(1 - spot.w, from.x + dx));
            spot.y = Math.max(0, Math.min(1 - spot.h, from.y + dy));
          }
          put();
        };
        box.onpointerup = box.onpointercancel = () => { box.onpointermove = null; };
      };
      fig.append(box);
    }
  };
  const show = async () => {
    const total = it.doc.numPages;
    s.page = Math.min(Math.max(1, s.page), total);
    where.textContent = `第 ${s.page} / ${total} 頁`;
    prev.disabled = s.page <= 1; next.disabled = s.page >= total;
    const page = await it.doc.getPage(s.page);
    if (my !== paneToken) return;
    const vp = page.getViewport({ scale: 1 });
    fig.style.aspectRatio = `${vp.width} / ${vp.height}`;
    const canvas = fig.querySelector('canvas'), w = Math.max(200, body.clientWidth - 34), k = w / vp.width * Math.min(2, devicePixelRatio || 1);
    const view = page.getViewport({ scale: k });
    canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
    boxes();
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise.catch(() => {});
  };
  prev.onclick = () => { s.page--; show(); };
  next.onclick = () => { s.page++; show(); };
  place.onclick = () => {
    const r = fig.getBoundingClientRect(), w = 0.3, h = w * s.ink.ratio * r.width / r.height;
    s.spots.push({ page: s.page, png: s.ink.png, ratio: s.ink.ratio, w, h, x: 0.62, y: Math.max(0, Math.min(1 - h, 0.78)) });
    boxes();
  };
  show();
}

/* ---------- 預覽區：表單欄位 ---------- */

async function formPane(it, meta) {
  const my = ++paneToken;
  const { body, onLeave } = framePreview(it.name, meta);
  body.append(el('p', { className: 'pv-empty', textContent: '讀取表單欄位中…' }));
  let fields;
  try { fields = readFields(await loadPdf(it)); } catch (e) { fields = null; if (my === paneToken) body.replaceChildren(el('p', { className: 'pv-empty bad', textContent: e.message })); return; }
  if (my !== paneToken) return;
  it.formValues ??= {};
  const v = it.formValues;
  const rows = fields.map(f => {
    const cur = f.name in v ? v[f.name] : f.value;
    let input;
    if (f.type === 'check') {
      input = el('input', { type: 'checkbox', checked: !!cur });
      input.onchange = () => { v[f.name] = input.checked; };
    } else if (f.type === 'text') {
      input = el(f.multiline ? 'textarea' : 'input', { value: cur ?? '' });
      if (!f.multiline) input.type = 'text';
      input.oninput = () => { v[f.name] = input.value; };
    } else {
      input = el('select', {}, ...(f.type === 'radio' ? [] : [el('option', { value: '', textContent: '（不選）' })]), ...f.options.map(o => el('option', { value: o, textContent: o })));
      input.value = cur ?? '';
      input.onchange = () => { v[f.name] = input.value; };
    }
    input.disabled = f.readOnly;
    input.setAttribute('aria-label', f.name);
    return el('label', { className: `fm-row fm-${f.type}` }, el('span', { className: 'fm-name', textContent: f.name }), input);
  });
  const note = el('p', { className: 'sg-note fm-note', textContent: `共 ${fields.length} 個欄位，填好後按左邊的「儲存表單」。` });
  body.before(note); onLeave(() => note.remove());
  body.replaceChildren(el('div', { className: 'fm-list' }, ...rows));
}

/* ---------- 執行 ---------- */

const readImage = async file => {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (head[0] === 0x89 && head[1] === 0x50) return { image: new Uint8Array(await file.arrayBuffer()), imageType: 'png' };
  if (head[0] === 0xff && head[1] === 0xd8) return { image: new Uint8Array(await file.arrayBuffer()), imageType: 'jpg' };
  try {
    const bmp = await createImageBitmap(file);
    const c = el('canvas', { width: bmp.width, height: bmp.height }); c.getContext('2d').drawImage(bmp, 0, 0);
    return { image: await pngOf(c), imageType: 'png' };
  } catch { throw oops('浮水印圖片無法讀取'); }
};
const pdfBlob = bytes => new Blob([bytes], { type: 'application/pdf' });

/** 進階 PDF 動作的執行函式，介面跟其他動作一樣：(list, out, notes)。 */
export function pdfJobs({ stopped, say }) {
  const each = (fn, verb = '處理中') => async (list, out, notes) => {
    const used = new Set();
    const name = (base, ext) => { let n = `${base}.${ext}`; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k}).${ext}`; used.add(n.toLowerCase()); return n; };
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      const progress = (p, text) => {
        $('bar').value = (i + Math.min(1, p)) / list.length;
        say(`${text ?? verb}${list.length > 1 ? ` ${i + 1} / ${list.length}` : ''}`);
      };
      progress(0);
      try { await fn(it, { out, notes, name, progress }); }
      catch (e) {
        if (stopped()) return;
        if (!e.quiet) console.warn(e);
        notes.push(`${it.name}：${e.message}`);
      }
    }
  };
  return {
    compress: each(async (it, { out, notes, name, progress }) => {
      const pdf = await loadPdf(it, 'edit'), before = it.file.size;
      const bytes = await compressPdf(pdf, $('cmplevel').value, { stopped, progress });
      if (!bytes) return;
      if (bytes.length >= before) {
        notes.push(`${it.name} 已經很精簡，壓縮後沒有變小（${sizeText(before)}）`);
        out.push([name(`${stem(it.name)}_壓縮`, 'pdf'), it.file]);
        return;
      }
      out.push([name(`${stem(it.name)}_壓縮`, 'pdf'), pdfBlob(bytes)]);
      notes.push(`${it.name}：${sizeText(before)} → ${sizeText(bytes.length)}（小了 ${Math.round((1 - bytes.length / before) * 100)}%）`);
      if (it.encrypted) notes.push(`${it.name} 原本有密碼，壓縮後的檔案沒有密碼`);
    }, '壓縮中'),
    protect: each(async (it, { out, name }) => {
      const user = $('ppass').value, owner = $('powner').value;
      const perms = { print: $('pprint').checked, copy: $('pcopy').checked, edit: $('pedit').checked, annot: $('pedit').checked };
      if (!user && !owner) throw oops('請輸入開啟密碼或權限密碼');
      const bytes = await encryptPdf(await loadPdf(it, 'edit'), { userPassword: user, ownerPassword: owner || '', perms });
      out.push([name(`${stem(it.name)}_加密`, 'pdf'), pdfBlob(bytes)]);
    }, '加密中'),
    unprotect: each(async (it, { out, name }) => {
      const pw = $('upass').value || it.password || '';
      let pdf;
      try { pdf = await openDecrypted(new Uint8Array(await it.file.arrayBuffer()), pw, { strict: true }); }
      catch (e) { if (e instanceof WrongPassword) throw oops(e.message === '需要密碼' ? '請在「目前的密碼」欄輸入密碼' : e.message); throw e; }
      out.push([name(`${stem(it.name)}_解密`, 'pdf'), pdfBlob(await pdf.save({ updateFieldAppearances: false }))]);
    }, '解密中'),
    watermark: each(async (it, { out, name }) => {
      const image = $('wmkind').value === 'image';
      if (image && !$('wmimg').files[0]) throw oops('請選擇浮水印圖片');
      const pdf = await loadPdf(it, 'edit');
      await addWatermark(pdf, {
        ...(image ? await readImage($('wmimg').files[0]) : { text: $('wmtext').value }),
        position: $('wmpos').value, size: $('wmsize').value, opacity: +$('wmop').value, angle: +$('wmangle').value, color: $('wmcolor').value,
      });
      finishTextLayer(pdf);
      out.push([name(`${stem(it.name)}_浮水印`, 'pdf'), pdfBlob(await pdf.save({ updateFieldAppearances: false }))]);
    }),
    pagenum: each(async (it, { out, name }) => {
      const start = Number($('pnstart').value || 1);
      if (!Number.isInteger(start) || start < 0) throw oops('起始頁碼要是 0 以上的整數');
      const pdf = await loadPdf(it, 'edit');
      await addPageNumbers(pdf, { format: $('pnfmt').value, position: $('pnpos').value, start, size: +$('pnsize').value });
      finishTextLayer(pdf);
      out.push([name(`${stem(it.name)}_頁碼`, 'pdf'), pdfBlob(await pdf.save({ updateFieldAppearances: false }))]);
    }),
    sign: each(async (it, { out, name }) => {
      const spots = it.sig?.spots ?? [];
      if (!spots.length) throw oops('還沒有放簽名：請點這個檔案，在預覽區簽名後按「放到這一頁」');
      const pdf = await loadPdf(it, 'edit');
      await stampImages(pdf, spots);
      out.push([name(`${stem(it.name)}_簽名`, 'pdf'), pdfBlob(await pdf.save({ updateFieldAppearances: false }))]);
    }),
    images: each(async (it, { out, notes, name, progress }) => {
      const r = await extractImages(await loadPdf(it, 'copy'), { stopped, progress });
      if (!r) return;
      if (r.skipped.length) notes.push(`${it.name} 有 ${r.skipped.length} 張圖片的格式無法取出（${r.skipped.slice(0, 5).join('、')}${r.skipped.length > 5 ? '…' : ''}）`);
      if (!r.files.length) { notes.push(`${it.name} 沒有可以取出的圖片`); return; }
      const z = new JSZip();
      for (const f of r.files) z.file(f.name, f.data, { compression: 'STORE' });
      out.push([name(`${stem(it.name)}_圖片`, 'zip'), await z.generateAsync({ type: 'blob' })]);
      notes.push(`${it.name} 取出 ${r.files.length} 張圖片`);
    }),
    form: each(async (it, { out, name }) => {
      const pdf = await loadPdf(it, 'edit');
      await fillForm(pdf, it.formValues ?? {}, { flatten: $('fflat').checked });
      out.push([name(`${stem(it.name)}_表單`, 'pdf'), pdfBlob(await pdf.save({ updateFieldAppearances: false }))]);
    }),
    ocr: each(async (it, { out, notes, name, progress }) => {
      if (!ocrAvailable()) throw oops('離線單檔版無法使用文字辨識，請改用網站版');
      const total = it.doc.numPages, langs = $('ocrlang').value;
      let page = 0;
      const status = { 'loading tesseract core': '載入辨識程式', 'loading language traineddata': '下載語言資料', 'initializing api': '準備辨識', 'recognizing text': '辨識中' };
      const worker = await ocrWorker(langs, (s, p) => {
        const label = status[s];
        if (label) progress((page + (s === 'recognizing text' ? p : 0)) / total, `${label}${s === 'recognizing text' ? ` 第 ${page + 1} / ${total} 頁` : ''}`);
      });
      const pdf = await loadPdf(it, 'edit'), pages = pdf.getPages(), texts = [], skipped = [];
      for (; page < total; page++) {
        if (stopped()) return;
        progress(page / total, `辨識中 第 ${page + 1} / ${total} 頁`);
        const pg = await it.doc.getPage(page + 1);
        const own = (await pg.getTextContent()).items.map(x => x.str).join('').trim();
        if (own.length > 20) { skipped.push(page + 1); texts.push(own); continue; }
        const dpi = 300, { canvas } = await renderPage(it.doc, page + 1, dpi);
        const lines = await recognize(worker, await toBlob(canvas, 'image/png'));
        const scale = canvas.width / placer(pages[page]).vw;
        canvas.width = canvas.height = 0;
        addOcrLayer(pdf, pages[page], lines, scale);
        texts.push(ocrText(lines));
      }
      finishTextLayer(pdf);
      out.push([name(`${stem(it.name)}_OCR`, 'pdf'), pdfBlob(await pdf.save({ updateFieldAppearances: false }))]);
      if ($('ocrtxt').checked) out.push([name(`${stem(it.name)}_OCR`, 'txt'), new Blob([texts.join('\n\n').replace(/\n/g, '\r\n')], { type: 'text/plain' })]);
      if (skipped.length) notes.push(`${it.name} 第 ${skipped.join('、')} 頁本來就有文字，沒有重新辨識`);
    }, '辨識中'),
  };
}
