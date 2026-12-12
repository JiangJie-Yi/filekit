import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, degrees } from 'pdf-lib';
import { fontsFor } from '../../shared/fonts';
import { addTextLayer, chunks } from '../../shared/textlayer';

// 頁面裡內嵌的 pdf.js worker、字元對照表、標準字型：第一次用到才讀（建置時預先畫頁面不會碰到）
let embedded: { worker: string; cmaps: Record<string, string>; fonts: Record<string, string> };
const assets = () => embedded ??= JSON.parse(document.getElementById('assets').textContent);
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

// pdf.js 用 requestAnimationFrame 分段繪圖，分頁切到背景就會停住；改用訊息佇列讓它繼續跑。（建置時在 Node 裡預先畫頁面，那裡沒有 window）
if (typeof window !== 'undefined') {
  const queue = new Map(); let id = 0; const ch = new MessageChannel();
  ch.port1.onmessage = e => { const f = queue.get(e.data); queue.delete(e.data); f?.(performance.now()); };
  window.requestAnimationFrame = f => { queue.set(++id, f); ch.port2.postMessage(id); return id; };
  window.cancelAnimationFrame = i => queue.delete(i);
}

let pdfWorker: pdfjs.PDFWorker;
const worker = () => pdfWorker ??= new pdfjs.PDFWorker({
  // pdf.js 的型別把 port 寫成 null（取自 JSDoc 預設值），實際收的是 Worker
  port: new Worker(URL.createObjectURL(new Blob([assets().worker], { type: 'text/javascript' }))) as any,
});
const lookup = (table, name) => {
  if (!table[name]) throw new Error(`缺少內建資料：${name}`);
  return bytes(table[name]);
};
class CMapReaderFactory {
  async fetch({ name }) { return { cMapData: lookup(assets().cmaps, name), isCompressed: true }; }
}
class StandardFontDataFactory {
  async fetch({ filename }) { return lookup(assets().fonts, filename); }
}

/** 開啟 PDF；onPassword(submit, wasWrong) 在需要密碼時被呼叫。 */
export function openPdf(data, onPassword) {
  const task = pdfjs.getDocument({
    data, worker: worker(), CMapReaderFactory, StandardFontDataFactory, cMapUrl: 'embedded/',
    standardFontDataUrl: 'embedded/', cMapPacked: true, useWorkerFetch: false, isEvalSupported: false,
    useSystemFonts: true, verbosity: 0,
  });
  task.onPassword = (submit, reason) => onPassword(submit, reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
  return task;
}

/** "1-3, 5, 8-" → 頁碼陣列；空白代表全部。格式錯誤回傳 null。 */
export function parsePages(text, total) {
  const t = text.normalize('NFKC').replace(/[、;]/g, ',').replace(/[~–—]/g, '-').replace(/\s+/g, '');
  if (!t) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set<number>();
  for (const part of t.split(',').filter(Boolean)) {
    const m = /^(\d+)(-(\d*))?$/.exec(part);
    if (!m) return null;
    const from = +m[1], to = m[2] ? (m[3] ? +m[3] : total) : from;
    if (from < 1 || (m[3] && to < from)) return null;
    for (let i = from; i <= Math.min(to, total); i++) set.add(i);
  }
  return [...set].sort((a, b) => a - b);
}

const MAX_SIDE = 16000, MAX_AREA = 120e6;

export async function renderPage(doc, number, dpi) {
  const page = await doc.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const wanted = dpi / 72;
  const scale = Math.min(wanted, MAX_SIDE / Math.max(base.width, base.height),
    Math.sqrt(MAX_AREA / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  page.cleanup();
  return { canvas, reduced: scale < wanted };
}

export const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((ok, no) =>
  canvas.toBlob(b => (b && b.type === type ? ok(b) : no(new Error('瀏覽器無法輸出這個格式或尺寸'))), type, quality));

/** 有些 PDF 會把「頁」存成外觀相同的部首字「⾴」，換回一般的字才搜尋得到。 */
const RADICALS = Object.fromEntries('⻑長⻄西⻘青⻝食⻤鬼⻩黃⻭歯⻯竜⻁虎⻆角⻅见⻉贝⻋车⻓长⻔门⻙韦⻚页⻛风⻜飞⻢马⻥鱼⻦鸟⻨麦⻬齐⻮齿⻰龙⻳龟⻲亀⻫斉⺟母⺠民'.match(/../gu).map(p => [...p]));
export const fixRadicals = s => s.replace(/[\u2e80-\u2fdf\uf900-\ufaff]/g, c => RADICALS[c] ?? c.normalize('NFKC'));

export async function pageText(doc, number) {
  const page = await doc.getPage(number);
  const { items } = await page.getTextContent();
  let out = '';
  for (const it of items) out += (it.str ?? '') + (it.hasEOL ? '\n' : '');
  page.cleanup();
  // 有些 PDF 會把「頁」存成外觀相同的部首字「⾴」，換回一般的字才搜尋得到
  return out.replace(/[⺀-⿟豈-﫿]/g, c => c.normalize('NFKC')).trimEnd();
}

/* ---------- 圖片／文字 → PDF ---------- */

const A4 = [595.28, 841.89];

/** 讀 JPEG 的 EXIF 方向（1 = 正常）。手機直拍照片靠這個標記轉正，PDF 不認得它。 */
export function jpegOrientation(buf) {
  const v = new DataView(buf);
  let p = 2;
  while (p + 4 <= v.byteLength && v.getUint8(p) === 0xff) {
    const marker = v.getUint8(p + 1), len = v.getUint16(p + 2);
    if (marker === 0xda) break;
    if (marker === 0xe1 && p + 18 < v.byteLength && v.getUint32(p + 4) === 0x45786966) {
      const t = p + 10, le = v.getUint16(t) === 0x4949, ifd = t + v.getUint32(t + 4, le);
      if (ifd + 2 > v.byteLength) return 1;
      for (let i = 0, n = v.getUint16(ifd, le); i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (e + 10 > v.byteLength) return 1;
        if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le);
      }
    }
    p += 2 + len;
  }
  return 1;
}

export async function decodeImage(file) {
  // <img> 支援 SVG，且會套用 EXIF 方向
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    const svg = file.type === 'image/svg+xml' ? 2 : 1;
    let w = (img.naturalWidth || 800) * svg, h = (img.naturalHeight || 600) * svg;
    const k = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)));
    canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch { throw new Error('這張圖片無法讀取，可能損壞或瀏覽器不支援'); }
  finally { URL.revokeObjectURL(url); }
}

function hasAlpha(canvas) {
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < canvas.height; y += 512) {
    const d = ctx.getImageData(0, y, canvas.width, Math.min(512, canvas.height - y)).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
  }
  return false;
}

async function embed(pdf, file) {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  try {
    // JPG、PNG 原檔直接放入，不重新壓縮
    if (head[0] === 0xff && head[1] === 0xd8 && jpegOrientation(buf) === 1) return await pdf.embedJpg(buf);
    if (head[0] === 0x89 && head[1] === 0x50) return await pdf.embedPng(buf);
  } catch { /* 少見的編碼方式，改走下面重新繪製 */ }
  const canvas = await decodeImage(file);
  const [type, fn] = hasAlpha(canvas) || /svg|gif|bmp/.test(file.type) ? ['image/png', 'embedPng'] : ['image/jpeg', 'embedJpg'];
  return pdf[fn](await (await toBlob(canvas, type, 0.95)).arrayBuffer());
}

export async function addImage(pdf, file, { size, margin }) {
  const img = await embed(pdf, file);
  const m = margin * 72 / 25.4;
  if (size === 'width') {
    // 統一寬度：每頁都是 A4 寬，高度照圖片比例
    const W = A4[0], k = (W - 2 * m) / img.width, h = Math.min(img.height * k, 14400 - 2 * m);
    pdf.addPage([W, h + 2 * m]).drawImage(img, { x: m, y: m, width: W - 2 * m, height: h });
    return;
  }
  if (size === 'orig' || size === 'fit') {
    // 以 96 DPI 換算；PDF 單邊上限 14400 點
    const k = Math.min(0.75, (14400 - 2 * m) / Math.max(img.width, img.height));
    const w = img.width * k, h = img.height * k;
    pdf.addPage([w + 2 * m, h + 2 * m]).drawImage(img, { x: m, y: m, width: w, height: h });
    return;
  }
  const [W, H] = img.width > img.height ? [A4[1], A4[0]] : A4;
  const k = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height);
  const w = img.width * k, h = img.height * k;
  pdf.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
}

/**
 * 把每頁縮放成一樣的大小：a4＝A4（依頁面方向自動直橫，置中）；width＝A4 寬、高度照比例。
 * 已經是目標大小的頁面原樣保留；要縮放的頁面會變成內嵌頁面（文字仍可搜尋，連結與註解會消失）。
 */
export async function uniformPages(pdf, size) {
  if (size !== 'a4' && size !== 'width') return pdf;
  const pages = pdf.getPages();
  const plan = pages.map(p => {
    const { width: w, height: h } = p.getSize(), r = ((p.getRotation().angle % 360) + 360) % 360;
    const [vw, vh] = r % 180 ? [h, w] : [w, h];
    let W, H, k;
    if (size === 'a4') { [W, H] = vw > vh ? [A4[1], A4[0]] : A4; k = Math.min(W / vw, H / vh); }
    else { W = A4[0]; k = W / vw; H = Math.min(vh * k, 14400); }
    const same = Math.abs(vw - W) < 1 && Math.abs(vh - H) < 1;
    return { r, w, h, vw, vh, W, H, k, same };
  });
  if (plan.every(x => x.same)) return pdf;
  const out = await PDFDocument.create();
  for (const [i, x] of plan.entries()) {
    if (x.same) { out.addPage((await out.copyPages(pdf, [i]))[0]); continue; }
    const [form] = await out.embedPdf(pdf, [i]);
    const page = out.addPage([x.W, x.H]);
    // 原頁面若有旋轉，畫的時候一併轉正；再置中
    const ox = (x.W - x.vw * x.k) / 2, oy = (x.H - x.vh * x.k) / 2;
    const shift = { 0: [0, 0], 90: [0, x.w], 180: [x.w, x.h], 270: [x.h, 0] }[x.r];
    page.drawPage(form, { x: ox + shift[0] * x.k, y: oy + shift[1] * x.k, xScale: x.k, yScale: x.k, rotate: degrees(-x.r) });
  }
  return out;
}

export async function readText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('big5').decode(buf); }
}

export function wrapLine(line, width, measure) {
  // 英文單字與數字不拆開，中文逐字換行，收尾標點不放行首
  const tokens = line.match(/[!-~À-ɏ]+|\s|[^\s][，。、；：？！）」』】》〉]*/gu) ?? [];
  const out = []; let cur = '';
  for (const tok of tokens) {
    if (measure(cur + tok) <= width) { cur += tok; continue; }
    if (cur) { out.push(cur.trimEnd()); cur = ''; }
    if (measure(tok) <= width) { cur = /^\s$/.test(tok) ? '' : tok; continue; }
    for (const ch of tok) {
      if (measure(cur + ch) > width) { out.push(cur); cur = ''; }
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** 文字以圖像畫進 A4，再疊上可選取的透明文字：不必內嵌十幾 MB 的中文字型。 */
export async function addText(pdf, file, { margin }) {
  const S = 200 / 72, m = Math.max(margin, 15) * 72 / 25.4 * S, size = 12 * S, lead = size * 1.6;
  const W = Math.round(A4[0] * S), H = Math.round(A4[1] * S);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const font = `${size}px "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif`;
  const text = (await readText(file)).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\f/g, '\n').trimEnd();
  await fontsFor(font, text); // 線上版：沒有正黑體的電腦改用思源黑體
  ctx.font = font;
  const lines = text.split('\n').flatMap(l => wrapLine(l, W - 2 * m, s => ctx.measureText(s).width));
  const per = Math.floor((H - 2 * m) / lead);
  for (let i = 0; i < lines.length; i += per) {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000'; ctx.font = font; ctx.textBaseline = 'top';
    lines.slice(i, i + per).forEach((l, n) => ctx.fillText(l, m, m + n * lead));
    const img = await pdf.embedPng(await (await toBlob(canvas, 'image/png')).arrayBuffer());
    const page = pdf.addPage(A4);
    page.drawImage(img, { x: 0, y: 0, width: A4[0], height: A4[1] });
    addTextLayer(pdf, page, lines.slice(i, i + per).flatMap((l, n) => {
      let x = m;
      return chunks(l).map(text => {
        const w = ctx.measureText(text).width, seg = { text, x: x / S, y: A4[1] - (m + n * lead + size) / S, w: w / S, size: 12 };
        x += w; return seg;
      });
    }));
  }
}

export const newPdf = () => PDFDocument.create();

/* ---------- PDF 整理：合併、拆分、擷取、旋轉 ---------- */

/** 讀成可複製頁面的 PDF；加密檔回傳 null，改用畫面重繪。 */
export async function loadSource(file) {
  try { return await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false }); }
  catch (e) { if (/encrypt/i.test((e as Error).message)) return null; throw e; }
}

export async function appendPages(target, src, doc, pages, rotate) {
  const turn = p => p.setRotation(degrees((p.getRotation().angle + rotate) % 360));
  if (src) {
    for (const p of await target.copyPages(src, pages.map(n => n - 1))) { target.addPage(p); if (rotate) turn(p); }
    return;
  }
  // 加密的 PDF 不能直接複製頁面：畫成圖，再疊上原本的文字讓它仍可搜尋
  for (const n of pages) {
    const { canvas } = await renderPage(doc, n, 200);
    const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
    const img = await target.embedJpg(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
    canvas.width = canvas.height = 0;
    const sheet = target.addPage([view.width, view.height]);
    sheet.drawImage(img, { x: 0, y: 0, width: view.width, height: view.height });
    const { items } = await page.getTextContent();
    addTextLayer(target, sheet, items.filter(i => i.str?.trim() && i.width > 0).map(i => {
      const t = pdfjs.Util.transform(view.transform, i.transform), size = Math.hypot(t[2], t[3]);
      const w = Math.abs(t[0]) >= Math.abs(t[1]) ? i.width * view.scale : 0;
      return { text: fixRadicals(i.str), x: t[4], y: view.height - t[5], w, size };
    }).filter(s => s.w > 0 && s.size > 0));
    if (rotate) turn(sheet);
    page.cleanup();
  }
}
