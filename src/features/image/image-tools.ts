// 圖片工具：縮小、裁切旋轉翻轉、轉格式（含 HEIC、TIFF 讀入）、去除照片資料、浮水印。
// 介面接法跟影音一樣：動作清單、設定、預覽、執行函式都從這裡給 app.js。
import { readMeta, stripJpeg, stripPng, stripWebp, decodeTiff, encodeBmp, encodeIco, encodeGif } from './image-codecs';
import { framePreview } from '../../shared/preview';
import { openPhotoEditor } from './photo-editor';
import { $, el, sizeText, stem, ext, clamp, store, oops } from '../../shared/dom';
import type { Item } from '../../app/types';

/** oops() 丟出的錯誤帶 quiet：給使用者看、不用記到主控台 */
type Oops = Error & { quiet?: boolean };
/** 裁切框：0～1 的比例 */
export interface CropRect { x: number; y: number; w: number; h: number }
/** 預覽時給編輯器用的工具 */
export interface ImageHooks { save: (blob: Blob, name: string) => void; add: (file: File) => void; changed?: () => void; leave: () => void }
/** 每個動作拿到的：輸出、提醒、不重複的檔名 */
interface JobTools { out: [string, Blob][]; notes: string[]; name: (base: string, e: string) => string }


/** 瀏覽器自己看不懂、要先解碼的圖片 */
const RAW = /\.(heic|heif|tiff?)$/i;
export const imageKind = (f: File) => RAW.test(f.name) || /\.ico$/i.test(f.name) || /^image\/(heic|heif|tiff)$/.test(f.type);
export const isRawImage = (it: Item) => it.kind === 'image' && RAW.test(it.name);

const isImage = (it: Item) => it.kind === 'image';
export const IMAGE_ACTIONS = {
  resize: { title: '縮小圖片', desc: '調整尺寸與畫質，或壓到指定檔案大小以下', fits: isImage, go: '開始處理' },
  crop: { title: '裁切／旋轉', desc: '拖拉裁切框，旋轉 90°、水平或垂直翻轉', fits: isImage, go: '開始處理' },
  iconv: { title: '圖片轉格式', desc: 'JPG、PNG、WebP、AVIF、BMP、GIF、ICO，也能讀 iPhone 的 HEIC', fits: isImage, go: '開始轉換' },
  exif: { title: '去除照片資料', desc: '拿掉 GPS 位置、相機、拍攝時間等 EXIF 資料', fits: isImage, go: '開始處理' },
  wmark: { title: '加浮水印', desc: '文字或圖片，可調位置、透明度、角度，或整面平鋪', fits: isImage, go: '開始處理' },
};
export const IMAGE_TIPS = {
  resize: '只會縮小、不會放大。設定目標大小時，會自動降低畫質，還不夠才縮小尺寸。',
  crop: '在預覽區拖拉裁切框，或點比例按鈕；每張圖可以各自設定。旋轉、翻轉在裁切後套用。',
  iconv: 'ICO 會包含 16～256 px 多種尺寸，可直接當網站圖示。GIF 動畫只取第一張。',
  exif: 'JPG、PNG、WebP 直接移除資料、不重新壓縮，畫質完全不變；照片方向會保留。點清單中的圖片可以在預覽區看到原本帶了哪些資料。',
};

const IFORMATS: Record<string, string> = { jpg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', bmp: 'BMP', gif: 'GIF', ico: 'ICO' };
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', gif: 'image/gif', ico: 'image/x-icon' };
const pick = { iformat: store('iformat') in IFORMATS ? store('iformat') : 'jpg' };
let wmImage: ImageBitmap = null; // 浮水印圖片（ImageBitmap）

const OPTION_IDS = ['rmode', 'rpct', 'rformat', 'rqual', 'crot', 'cflip', 'iqual', 'wtype', 'wpos', 'wopac', 'wangle', 'wsize', 'wcolor'];

/** 圖片工具的設定：格式按鈕、浮水印圖片、記住上次的選擇。redraw：設定改變後重畫。 */
export function setupImageOptions(redraw: () => void) {
  $('iformats').replaceChildren(...Object.entries(IFORMATS).map(([k, label]) => {
    const input = el('input', { type: 'radio', name: 'iformat', value: k, checked: k === pick.iformat });
    input.onchange = () => { pick.iformat = k; store('iformat', k); redraw(); };
    return el('label', {}, input, el('span', { textContent: label }));
  }));
  for (const id of OPTION_IDS) {
    const v = store('opt-' + id);
    if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
    $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); redraw(); });
  }
  for (const id of ['rpx', 'rtarget', 'wtext']) {
    const v = store('opt-' + id);
    if (v !== null) $(id).value = v;
    $(id).addEventListener('input', () => store('opt-' + id, $(id).value));
  }
  $('wpick').onclick = () => $('wimg').click();
  $('wimg').onchange = async e => {
    const input = e.target as HTMLInputElement;
    const f = input.files[0];
    input.value = '';
    if (!f) return;
    try {
      wmImage = await createImageBitmap(f);
      $('wname').textContent = f.name;
      $('wname').classList.remove('bad');
    } catch {
      wmImage = null;
      $('wname').textContent = '這張圖片無法讀取，可能損壞或瀏覽器不支援';
      $('wname').classList.add('bad');
    }
  };
}
export const imageNeeds = () => ({
  rpx: /width|long/.test($('rmode').value), rpct: $('rmode').value === 'percent',
  rlossy: !/png/.test($('rformat').value), ilossy: /jpg|webp|avif/.test(pick.iformat),
  wtext: $('wtype').value === 'text', wimage: $('wtype').value === 'image',
});
export const imageLabel = (action: string) => ({ resize: '縮小', crop: '裁切', iconv: IFORMATS[pick.iformat], exif: '無EXIF', wmark: '浮水印' })[action];

/* ---------- 讀入：HEIC、TIFF 先解碼 ---------- */

/** 需要網路下載的大型編解碼器：線上版放在 codecs/，用到才下載；離線單檔版沒有。 */
/** 按需載入的編解碼器（codecs/avif.ts、codecs/heic.ts） */
interface Codec { decode?: (buf: ArrayBuffer) => Promise<ImageData>; encode?: (img: ImageData, opts?: { quality?: number }) => Promise<ArrayBuffer> }
const codecs = new Map<string, Promise<Codec>>();
export const ONLINE = 'https://jiangjie-yi.github.io/filekit/';
function loadCodec(name: string): Promise<Codec> {
  if (!/^https?:$/.test(location.protocol)) {
    return Promise.reject(oops(`${name === 'heic' ? 'HEIC' : 'AVIF'} 需要線上版才能使用，離線單檔版沒有這項功能：${ONLINE}`));
  }
  if (!codecs.has(name)) {
    const url = new URL(`codecs/${name}.js`, document.baseURI).href;
    codecs.set(name, import(/* @vite-ignore */ url).then(m => m.default ?? m).catch(e => {
      codecs.delete(name);
      console.warn(e);
      throw oops(`無法下載 ${name === 'heic' ? 'HEIC' : 'AVIF'} 解碼器，請確認網路連線`);
    }));
  }
  return codecs.get(name);
}

const toCanvas = (img: ImageData) => {
  const c = el('canvas', { width: img.width, height: img.height });
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
};
const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((ok, no) =>
  canvas.toBlob(b => (b && b.type === type ? ok(b) : no(new Error('瀏覽器無法輸出這個格式或尺寸'))), type, quality));

/** HEIC、TIFF：加進清單時先解碼成 PNG，之後所有動作（連同轉 PDF）都能用；原檔留在 it.orig。 */
export async function loadRawImage(it: Item, done: () => void) {
  it.loading = true;
  it.orig = it.file;
  try {
    const buf = await it.file.arrayBuffer();
    const img = /\.tiff?$/i.test(it.name) ? await decodeTiff(buf) : await (await loadCodec('heic')).decode(buf);
    it.file = new File([await blobOf(toCanvas(img), 'image/png')], `${stem(it.name)}.png`, { type: 'image/png' });
    it.url = URL.createObjectURL(it.file);
    it.thumb = el('img', { src: it.url, alt: '' });
    it.info = `${img.width}×${img.height}`;
  } catch (err) {
    const e = err as Oops;
    if (!e.quiet) console.warn(e);
    it.error = e.quiet ? e.message : '這張圖片無法讀取，可能損壞或瀏覽器不支援';
  }
  it.loading = false;
  if (!it.gone) done();
}

/** 一般圖片：補上尺寸 */
export function measureImage(it: Item, done: () => void) {
  const img = it.thumb as HTMLImageElement;
  img?.decode().then(() => { if (it.gone || it.kind !== 'image') return; it.info = `${img.naturalWidth}×${img.naturalHeight}`; done(); }, () => {});
}

/* ---------- 預覽：照片資料、裁切框 ---------- */

let shownCrop: boolean = null; // 目前預覽是不是裁切模式；切換動作時要重畫
export const imagePreviewStale = (action: string) => shownCrop !== null && (action === 'crop') !== shownCrop;

export const CROP_RATIOS: Record<string, [string, number?]> = { free: ['自由'], orig: ['原比例'], '1:1': ['1:1', 1], '4:3': ['4:3', 4 / 3], '3:4': ['3:4', 3 / 4], '16:9': ['16:9', 16 / 9], '9:16': ['9:16', 9 / 16] };

/**
 * 裁切框（圖片工具與編輯器共用）。位置用 0～1 的比例，跟預覽大小無關。
 * stage：裝圖片、box 的外框；size()：[原圖寬, 高]；get()／set(r)：讀寫目前的框；onPaint：框改變後呼叫。
 */
export function attachCropBox({ stage, box, size, get, set, ratio = 'free', onRatio, onPaint }: {
  stage: HTMLElement; box: HTMLElement; size: () => number[]; get: () => CropRect | null; set: (r: CropRect) => void;
  ratio?: string; onRatio?: (k: string) => void; onPaint?: (r: CropRect) => void;
}) {
  const MIN = 0.02;
  box.replaceChildren(...['nw', 'ne', 'sw', 'se'].map(c => { const h = el('span', { className: `ic-h ic-${c}` }); h.dataset.c = c; return h; }));
  let key = ratio;
  const rect = () => get() ?? { x: 0, y: 0, w: 1, h: 1 };
  const factor = () => { const [W, H] = size(); const r = key === 'orig' ? W / H : CROP_RATIOS[key]?.[1]; return r ? r * H / W : null; }; // 比例換成 0～1 座標下的寬／高
  function paint() {
    const r = rect();
    Object.assign(box.style, { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });
    onPaint?.(r);
  }
  function setRatio(k: string) {
    key = k; onRatio?.(k);
    const f = factor();
    if (f) { const w = Math.min(1, f), h = Math.min(1, 1 / f); set({ x: (1 - w) / 2, y: (1 - h) / 2, w, h }); }
    paint();
  }
  let drag: { c: string; x: number; y: number; r: CropRect; sw: number; sh: number } = null;
  box.onpointerdown = e => {
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    const s = stage.getBoundingClientRect();
    drag = { c: (e.target as HTMLElement).dataset.c, x: e.clientX, y: e.clientY, r: { ...rect() }, sw: s.width, sh: s.height };
  };
  box.onpointermove = e => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) / drag.sw, dy = (e.clientY - drag.y) / drag.sh, r0 = drag.r;
    if (!drag.c) { set({ ...r0, x: clamp(r0.x + dx, 0, 1 - r0.w), y: clamp(r0.y + dy, 0, 1 - r0.h) }); return paint(); }
    const east = drag.c.includes('e'), south = drag.c.includes('s');
    const ax = east ? r0.x : r0.x + r0.w, ay = south ? r0.y : r0.y + r0.h; // 對角固定不動
    const px = clamp((east ? r0.x + r0.w : r0.x) + dx, 0, 1), py = clamp((south ? r0.y + r0.h : r0.y) + dy, 0, 1);
    let w = Math.max(MIN, Math.abs(px - ax)), h = Math.max(MIN, Math.abs(py - ay));
    const maxW = east ? 1 - ax : ax, maxH = south ? 1 - ay : ay, f = factor();
    if (f) {
      if (w / h > f) h = w / f; else w = h * f;
      if (w > maxW) { w = maxW; h = w / f; }
      if (h > maxH) { h = maxH; w = h * f; }
    }
    w = Math.min(w, maxW); h = Math.min(h, maxH);
    set({ x: east ? ax : ax - w, y: south ? ay : ay - h, w, h });
    paint();
  };
  box.onpointerup = box.onpointercancel = () => { drag = null; };
  box.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = rect();
    set({ ...r, x: clamp(r.x + d[0] * 0.01, 0, 1 - r.w), y: clamp(r.y + d[1] * 0.01, 0, 1 - r.h) });
    paint();
  };
  paint();
  return { setRatio, paint, off: () => { box.onpointerdown = box.onpointermove = box.onpointerup = box.onpointercancel = box.onkeydown = null; } };
}

/** hooks：{ save(blob, name), add(file), changed(), leave() }，給圖片編輯器用 */
export function showImage(it: Item, meta: string, action: string, hooks: ImageHooks) {
  if (it.editing) { shownCrop = null; return void openPhotoEditor(it, hooks); }
  const { body, onLeave } = framePreview(it.name, meta);
  shownCrop = action === 'crop';
  onLeave(() => { shownCrop = null; });
  const url = URL.createObjectURL(it.file);
  onLeave(() => URL.revokeObjectURL(url));
  const img = el('img', { className: 'pv-img', src: url, alt: it.name });
  // 照片資料：原檔帶了哪些
  const info = el('section', { className: 'imeta' });
  info.setAttribute('aria-label', '照片資料');
  (it.orig ?? it.file).arrayBuffer().then(buf => {
    const { found } = readMeta(buf);
    it.meta = found;
    info.replaceChildren(el('h3', { textContent: found.length ? '照片資料' : '沒有照片資料（EXIF）' }),
      ...(found.length ? [el('dl', {}, ...found.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]))] : []));
  });
  // 進入圖片編輯器
  const edit = el('button', { type: 'button', className: 'small strong', textContent: '編輯', title: '用圖片編輯器修改：調整、濾鏡、繪圖、文字、馬賽克、圖層' });
  edit.onclick = () => { it.editing = true; openPhotoEditor(it, hooks); };
  const editBar = el('div', { className: 'pv-edit' }, edit);
  if (!shownCrop) { body.append(img, info); body.after(editBar); onLeave(() => editBar.remove()); return; }

  // 裁切框：位置用 0～1 的比例記在 it.crop，每張圖各自設定
  const box = el('div', { className: 'ic-box', tabIndex: 0 });
  box.setAttribute('aria-label', `${it.name} 的裁切框`);
  const stage = el('div', { className: 'ic-stage' }, img, box);
  const size = el('span', { className: 'ic-size' });
  const ratioBtns = Object.entries(CROP_RATIOS).map(([k, [label]]) => {
    const b = el('button', { type: 'button', className: 'small', textContent: label });
    b.dataset.r = k;
    b.setAttribute('aria-label', `裁切比例 ${label}`);
    b.onclick = () => crop.setRatio(k);
    return b;
  });
  const reset = el('button', { type: 'button', className: 'small', textContent: '不裁切' });
  reset.onclick = () => { it.crop = null; crop.setRatio('free'); };
  const bar = el('div', { className: 'icrop' }, el('span', { className: 'cap', textContent: '比例' }), ...ratioBtns, reset, size);
  body.append(stage, info);
  body.after(bar);
  onLeave(() => bar.remove());
  const crop = attachCropBox({
    stage, box, size: () => [img.naturalWidth, img.naturalHeight], get: () => it.crop, set: r => { it.crop = r; }, ratio: it.cropRatio ?? 'free',
    onRatio: k => { it.cropRatio = k; for (const b of ratioBtns) b.setAttribute('aria-pressed', String(b.dataset.r === k)); },
    onPaint: r => { if (img.naturalWidth) size.textContent = `裁切後 ${Math.round(r.w * img.naturalWidth)} × ${Math.round(r.h * img.naturalHeight)} px`; },
  });
  for (const b of ratioBtns) b.setAttribute('aria-pressed', String(b.dataset.r === (it.cropRatio ?? 'free')));
  img.decode().then(() => crop.paint(), () => {});
}

/* ---------- 解碼、輸出 ---------- */

const MAX_SIDE = 16384;

/** 讀成 canvas（已依 EXIF 轉正）。SVG 沒有尺寸時用 1024 px；long：SVG 要畫多大（向量圖可以放大）。 */
async function decode(it: Item, { long }: { long?: number } = {}) {
  const file = it.file;
  if (/\.svg$/i.test(it.name) || file.type === 'image/svg+xml') {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      let w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
      const k = long ? long / Math.max(w, h) : 1;
      w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
      const c = el('canvas', { width: w, height: h });
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return c;
    } catch { throw oops('這張圖片無法讀取，可能損壞或瀏覽器不支援'); }
    finally { URL.revokeObjectURL(url); }
  }
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw oops('這張圖片無法讀取，可能損壞或瀏覽器不支援'); }
  const c = el('canvas', { width: bmp.width, height: bmp.height });
  c.getContext('2d').drawImage(bmp, 0, 0);
  bmp.close();
  return c;
}

const scaled = (src: HTMLCanvasElement, w: number, h: number) => {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (w === src.width && h === src.height) return src;
  // 縮很多時分幾次減半，邊緣比較平順
  let cur = src;
  while (cur.width / 2 >= w && cur.height / 2 >= h) {
    const half = el('canvas', { width: Math.round(cur.width / 2), height: Math.round(cur.height / 2) }), x = half.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, half.width, half.height); cur = half;
  }
  const c = el('canvas', { width: w, height: h }), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, w, h);
  return c;
};

const pixelsOf = (c: HTMLCanvasElement) => c.getContext('2d').getImageData(0, 0, c.width, c.height);
const hasAlpha = (c: HTMLCanvasElement) => { const d = pixelsOf(c).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true; return false; };

/** 用白色墊底（JPG、BMP 沒有透明） */
const flatten = (src: HTMLCanvasElement) => {
  const c = el('canvas', { width: src.width, height: src.height }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
  return c;
};

async function encode(canvas: HTMLCanvasElement, format: string, quality = 0.9): Promise<Blob> {
  if (format === 'jpg') return blobOf(flatten(canvas), 'image/jpeg', quality);
  if (format === 'png' || format === 'webp') return blobOf(canvas, MIME[format], quality);
  if (format === 'bmp') return encodeBmp(pixelsOf(canvas));
  if (format === 'gif') return encodeGif(pixelsOf(canvas));
  if (format === 'avif') {
    const avif = await loadCodec('avif');
    return new Blob([await avif.encode(pixelsOf(canvas), { quality: Math.round(quality * 100) })], { type: 'image/avif' });
  }
  if (format === 'ico') {
    const long = Math.max(canvas.width, canvas.height);
    const sizes = [16, 32, 48, 64, 128, 256].filter(s => s <= Math.max(48, long));
    const pngs = [];
    for (const s of sizes) {
      // 放進正方形，比例不變，旁邊透明
      const k = s / long, w = Math.max(1, Math.round(canvas.width * k)), h = Math.max(1, Math.round(canvas.height * k));
      const sq = el('canvas', { width: s, height: s });
      sq.getContext('2d').drawImage(scaled(canvas, w, h), (s - w) / 2 | 0, (s - h) / 2 | 0);
      pngs.push({ size: s, bytes: new Uint8Array(await (await blobOf(sq, 'image/png')).arrayBuffer()) });
    }
    return encodeIco(pngs);
  }
  throw new Error('瀏覽器無法輸出這個格式或尺寸');
}

/** 原檔格式能直接輸出就沿用，否則：照片類存 JPG，其他存 PNG */
const sameFormat = (it: Item) => {
  const e = ext(it.orig?.name ?? it.name);
  return e === 'jpeg' || e === 'jfif' ? 'jpg' : /^(jpg|png|webp)$/.test(e) ? e : /^(heic|heif|avif)$/.test(e) ? 'jpg' : 'png';
};

/* ---------- 各動作 ---------- */

async function resize(it: Item, { out, notes, name }: JobTools) {
  const mode = $('rmode').value, format = $('rformat').value === 'same' ? sameFormat(it) : $('rformat').value;
  const target = parseFloat($('rtarget').value) * 1024;
  if ($('rtarget').value.trim() && !(target > 0)) throw oops('目標大小請填數字（KB）');
  const px = parseInt($('rpx').value, 10);
  if (/width|long/.test(mode) && !(px > 0)) throw oops('請填寬度或長邊要幾 px');
  const svg = /\.svg$/i.test(it.name);
  let src = await decode(it);
  const W = src.width, H = src.height;
  let k = mode === 'width' ? px / W : mode === 'long' ? px / Math.max(W, H) : mode === 'percent' ? +$('rpct').value / 100 : 1;
  if (k > 1 && !svg) { k = 1; notes.push(`${it.name} 原本就比較小（${W}×${H}），尺寸不變`); }
  if (svg && k !== 1) src = await decode(it, { long: Math.max(W, H) * k });
  let canvas = scaled(src, W * k, H * k);
  let quality = +$('rqual').value;
  let blob = await encode(canvas, format, quality);
  if (target > 0 && blob.size > target) {
    // 先降畫質（二分搜尋），還是太大再縮小尺寸
    const lossy = /jpg|webp|avif/.test(format);
    for (let round = 0; round < 8 && blob.size > target; round++) {
      if (lossy) {
        let lo = 0.05, hi = quality, best = null;
        for (let i = 0; i < 7; i++) {
          const q = (lo + hi) / 2, b = await encode(canvas, format, q);
          if (b.size <= target) { best = b; lo = q; } else hi = q;
        }
        if (best) { blob = best; break; }
        const low = await encode(canvas, format, 0.05);
        if (low.size <= target) { blob = low; break; }
        blob = low;
      }
      const s = Math.max(0.5, Math.min(0.95, Math.sqrt(target / blob.size) * 0.95));
      canvas = scaled(canvas, canvas.width * s, canvas.height * s);
      blob = await encode(canvas, format, quality);
    }
    if (blob.size > target) notes.push(`${it.name} 壓不到 ${sizeText(target)} 以下，目前 ${sizeText(blob.size)}`);
    else if (canvas.width < Math.round(W * k)) notes.push(`${it.name} 為了符合檔案大小，縮小成 ${canvas.width}×${canvas.height}`);
  }
  out.push([name(`${stem(it.name)}_縮小`, format), blob]);
  notes.push(`${it.name}：${sizeText((it.orig ?? it.file).size)} → ${sizeText(blob.size)}`);
}

async function crop(it: Item, { out, name }: JobTools) {
  const src = await decode(it), r: CropRect = it.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.round(r.x * src.width), sy = Math.round(r.y * src.height);
  const sw = Math.max(1, Math.min(src.width - sx, Math.round(r.w * src.width))), sh = Math.max(1, Math.min(src.height - sy, Math.round(r.h * src.height)));
  const rot = +$('crot').value, flip = $('cflip').value, turn = rot % 180 !== 0;
  if (!it.crop && !rot && flip === 'none') throw oops(`${it.name} 沒有裁切、旋轉或翻轉`);
  const c = el('canvas', { width: turn ? sh : sw, height: turn ? sw : sh }), x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2);
  x.scale(/h|both/.test(flip) ? -1 : 1, /v|both/.test(flip) ? -1 : 1); // 翻轉以轉好的方向為準
  x.rotate(rot * Math.PI / 180);
  x.drawImage(src, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  const format = sameFormat(it);
  out.push([name(`${stem(it.name)}_裁切`, format), await encode(c, format, 0.92)]);
}

async function iconv(it: Item, { out, notes, name }: JobTools) {
  const format = pick.iformat;
  const src = await decode(it, /\.svg$/i.test(it.name) ? {} : undefined);
  if (format === 'gif' && /\.gif$/i.test(it.name)) notes.push(`${it.name} 只取第一張`);
  if ((format === 'jpg' || format === 'bmp') && hasAlpha(src)) notes.push(`${it.name} 的透明部分改成白色`);
  const blob = await encode(src, format, +$('iqual').value);
  out.push([name(stem(it.name) + (ext(it.name) === format || ext(it.name) === 'jpeg' && format === 'jpg' ? '_轉檔' : ''), format), blob]);
}

async function exif(it: Item, { out, notes, name }: JobTools) {
  const file = it.orig ?? it.file, buf = await file.arrayBuffer(), u8 = new Uint8Array(buf, 0, 12);
  const { found } = readMeta(buf);
  let blob: Blob, format: string;
  if (u8[0] === 0xff && u8[1] === 0xd8) [blob, format] = [stripJpeg(buf), 'jpg'];
  else if (u8[0] === 0x89 && u8[1] === 0x50) [blob, format] = [stripPng(buf), 'png'];
  else if (String.fromCharCode(...u8.subarray(8, 12)) === 'WEBP') [blob, format] = [stripWebp(buf), 'webp'];
  else {
    // 其他格式：重新存一份，就不會帶任何資料
    format = sameFormat(it);
    blob = await encode(await decode(it), format, 0.92);
    notes.push(`${it.name} 重新存成 ${IFORMATS[format]}`);
  }
  out.push([name(`${stem(it.name)}_無EXIF`, format), blob]);
  notes.push(found.length ? `${it.name} 已移除：${found.map(([k]) => k).join('、')}` : `${it.name} 原本就沒有照片資料`);
}

const POS: Record<string, number[]> = { tl: [0, 0], tc: [.5, 0], tr: [1, 0], ml: [0, .5], mc: [.5, .5], mr: [1, .5], bl: [0, 1], bc: [.5, 1], br: [1, 1] };

async function wmark(it: Item, { out, name }: JobTools) {
  const src = await decode(it), W = src.width, H = src.height, short = Math.min(W, H);
  const type = $('wtype').value, pos = $('wpos').value, angle = +$('wangle').value * Math.PI / 180, size = +$('wsize').value;
  const c = el('canvas', { width: W, height: H }), x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  // 浮水印本身先畫在一張小畫布上
  let mark: HTMLCanvasElement;
  if (type === 'image') {
    if (!wmImage) throw oops('請先選擇浮水印圖片');
    const w = Math.max(1, Math.round(W * size * 3.5)), h = Math.max(1, Math.round(w * wmImage.height / wmImage.width));
    mark = el('canvas', { width: w, height: h });
    mark.getContext('2d').drawImage(wmImage, 0, 0, w, h);
  } else {
    const text = $('wtext').value.trim();
    if (!text) throw oops('請輸入浮水印文字');
    const px = Math.max(8, Math.round(short * size)), font = `bold ${px}px system-ui, "Microsoft JhengHei", "PingFang TC", sans-serif`;
    const m = el('canvas').getContext('2d'); m.font = font;
    mark = el('canvas', { width: Math.ceil(m.measureText(text).width) + 2, height: Math.ceil(px * 1.3) });
    const mx = mark.getContext('2d');
    mx.font = font; mx.fillStyle = $('wcolor').value; mx.textBaseline = 'middle'; mx.fillText(text, 1, mark.height / 2);
  }
  x.globalAlpha = +$('wopac').value;
  const stamp = (cx, cy) => {
    x.save(); x.translate(cx, cy); x.rotate(angle); x.drawImage(mark, -mark.width / 2, -mark.height / 2); x.restore();
  };
  if (pos === 'tile') {
    const gx = mark.width + short * 0.12, gy = mark.height + short * 0.18;
    for (let row = 0, y = gy / 2; y < H + gy; y += gy, row++) {
      for (let cx = (row % 2 ? gx / 2 : 0) + gx / 2; cx < W + gx; cx += gx) stamp(cx, y);
    }
  } else {
    // 轉過角度後的外框，算出貼齊邊緣的位置
    const bw = Math.abs(mark.width * Math.cos(angle)) + Math.abs(mark.height * Math.sin(angle));
    const bh = Math.abs(mark.width * Math.sin(angle)) + Math.abs(mark.height * Math.cos(angle));
    const margin = Math.round(short * 0.03), [u, v] = POS[pos] ?? POS.br;
    stamp(margin + bw / 2 + u * (W - bw - 2 * margin), margin + bh / 2 + v * (H - bh - 2 * margin));
  }
  const format = sameFormat(it);
  out.push([name(`${stem(it.name)}_浮水印`, format), await encode(c, format, 0.92)]);
}

/**
 * 圖片動作的執行函式，介面跟其他動作一樣：(list, out, notes)。
 * stopped()：使用者按了停止；say(text)：顯示進度文字。
 */
export function imageJobs({ stopped, say }: { stopped: () => boolean; say: (text: string) => void }) {
  const each = (fn: (it: Item, t: JobTools) => Promise<void>) => async (list: Item[], out: [string, Blob][], notes: string[]) => {
    const used = new Set<string>();
    const name = (base: string, e: string) => { let n = `${base}.${e}`; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k}).${e}`; used.add(n.toLowerCase()); return n; };
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      $<HTMLProgressElement>('bar').value = i / list.length;
      say(`處理中 ${i + 1} / ${list.length}`);
      await new Promise(r => setTimeout(r));
      try { await fn(it, { out, notes, name }); }
      catch (err) {
        const e = err as Oops;
        if (!e.quiet) console.warn(e);
        notes.push(`${it.name} 轉換失敗：${e.message}`);
      }
    }
  };
  return { resize: each(resize), crop: each(crop), iconv: each(iconv), exif: each(exif), wmark: each(wmark) };
}
