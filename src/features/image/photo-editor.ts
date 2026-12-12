// 輕量圖片編輯器：調整、濾鏡、繪圖、文字、馬賽克／模糊遮蔽、圖層、裁切旋轉、復原重做。
// 全部用 Canvas 2D 自己畫。調整是「不破壞原圖」的參數，存檔時才套用到原尺寸；預覽用縮小的畫面，拖滑桿也順。
// （WebGL 可以更快，但 Canvas 版在 1600 px 的預覽上已經夠即時，也不用擔心有些電腦不支援。）
import { framePreview } from '../../shared/preview';
import { fontsFor } from '../../shared/fonts';
import { attachCropBox, CROP_RATIOS } from './image-tools';
import type { CropRect, ImageHooks } from './image-tools';
import { el, stem, clamp } from '../../shared/dom';
import type { Item } from '../../app/types';

const canvas = (w: number, h: number) => el('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true });
const clone = (src: HTMLCanvasElement) => { const c = canvas(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; };
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('瀏覽器無法輸出這個格式或尺寸'))), type, q));

const PREVIEW = 1600; // 預覽畫面最長邊
const STEPS = 50;     // 最多復原幾步

/* ---------- 調整：亮度、對比…… ---------- */

const ADJ: Record<string, [string, number, number]> = {
  brightness: ['亮度', -100, 100], contrast: ['對比', -100, 100], saturation: ['飽和度', -100, 100], hue: ['色相', -180, 180],
  exposure: ['曝光', -100, 100], temperature: ['色溫', -100, 100], sharpness: ['銳利度', 0, 100], vignette: ['暈影', 0, 100],
};
const ZERO = { brightness: 0, contrast: 0, saturation: 0, hue: 0, exposure: 0, temperature: 0, sharpness: 0, vignette: 0, black: 0, white: 255 };
type Adjust = typeof ZERO;
const isZero = (a: Adjust) => Object.keys(ZERO).every(k => a[k] === ZERO[k]);

/** 色相旋轉矩陣（跟 CSS hue-rotate 相同） */
function hueMatrix(deg: number) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928,
    .213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283,
    .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072];
}

/** 簡單的反銳利遮罩（3×3 平均） */
function sharpen(img: ImageData, amount: number) {
  const { width: w, height: h, data: d } = img, src = d.slice();
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1) * w, y1 = y * w, y2 = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1), x2 = Math.min(w - 1, x + 1), o = (y1 + x) * 4;
      for (let c = 0; c < 3; c++) {
        const sum = src[(y0 + x0) * 4 + c] + src[(y0 + x) * 4 + c] + src[(y0 + x2) * 4 + c] + src[(y1 + x0) * 4 + c] + src[o + c]
          + src[(y1 + x2) * 4 + c] + src[(y2 + x0) * 4 + c] + src[(y2 + x) * 4 + c] + src[(y2 + x2) * 4 + c];
        d[o + c] = src[o + c] + amount * (src[o + c] - sum / 9);
      }
    }
  }
}

/** 把調整套用到一張畫布，回傳新的畫布（原圖不動） */
export function applyAdjust(src: HTMLCanvasElement, a: Adjust) {
  const out = clone(src);
  if (isZero(a)) return out;
  const x = ctx2d(out), img = x.getImageData(0, 0, out.width, out.height), d = img.data;
  const exp = 2 ** (a.exposure / 50), bright = a.brightness * 2.55;
  const cv = a.contrast * 2.55, cf = (259 * (cv + 255)) / (255 * (259 - cv));
  const sat = 1 + a.saturation / 100, temp = a.temperature * 0.6;
  const lo = a.black, span = Math.max(1, a.white - a.black);
  const m = a.hue ? hueMatrix(a.hue) : null;
  const W = out.width, H = out.height, vig = a.vignette / 100;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (lo !== 0 || span !== 255) { r = (r - lo) * 255 / span; g = (g - lo) * 255 / span; b = (b - lo) * 255 / span; }
    if (exp !== 1) { r *= exp; g *= exp; b *= exp; }
    r += bright; g += bright; b += bright;
    if (cv) { r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; b = cf * (b - 128) + 128; }
    if (temp) { r += temp; b -= temp; }
    if (sat !== 1) { const l = 0.299 * r + 0.587 * g + 0.114 * b; r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
    if (m) { const R = r, G = g, B = b; r = m[0] * R + m[1] * G + m[2] * B; g = m[3] * R + m[4] * G + m[5] * B; b = m[6] * R + m[7] * G + m[8] * B; }
    if (vig) {
      const px = (p % W) / W - 0.5, py = Math.floor(p / W) / H - 0.5, k = 1 - vig * 0.85 * Math.min(1, (px * px + py * py) * 2) ** 1.5;
      r *= k; g *= k; b *= k;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  if (a.sharpness) sharpen(img, a.sharpness / 40);
  x.putImageData(img, 0, 0);
  return out;
}

/** 自動色階：亮度最暗、最亮的 0.5% 拉到黑與白 */
function autoLevels(src: HTMLCanvasElement) {
  const d = ctx2d(src).getImageData(0, 0, src.width, src.height).data, hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
  const total = d.length / 4, cut = total * 0.005;
  let black = 0, white = 255;
  for (let n = 0; black < 255 && n + hist[black] <= cut; black++) n += hist[black];
  for (let n = 0; white > 0 && n + hist[white] <= cut; white--) n += hist[white];
  return white - black < 10 ? { black: 0, white: 255 } : { black, white };
}

/* ---------- 濾鏡（一鍵預設，直接改圖層像素） ---------- */

const FILTERS: [string, [string, string][]][] = [
  ['黑白', [['標準', 'grayscale(1)'], ['高反差', 'grayscale(1) contrast(1.6)'], ['柔和', 'grayscale(1) contrast(.8) brightness(1.08)']]],
  ['懷舊', [['淡', 'sepia(.5)'], ['濃', 'sepia(1) contrast(1.1)'], ['老照片', 'sepia(.8) saturate(.7) contrast(.9) brightness(1.05)']]],
  ['模糊', [['輕', 'blur:2'], ['中', 'blur:5'], ['強', 'blur:12']]],
  ['銳化', [['輕', 'sharp:0.6'], ['強', 'sharp:1.5']]],
  ['反相', [['反相', 'invert(1)']]],
];

function applyFilter(src: HTMLCanvasElement, f: string) {
  const out = canvas(src.width, src.height), x = ctx2d(out);
  if (f.startsWith('sharp:')) {
    x.drawImage(src, 0, 0);
    const img = x.getImageData(0, 0, out.width, out.height); sharpen(img, +f.slice(6)); x.putImageData(img, 0, 0);
  } else if (f.startsWith('blur:')) {
    // 邊緣用原圖墊底，模糊後邊框不會變透明
    x.drawImage(src, 0, 0); x.filter = `blur(${+f.slice(5) * Math.max(1, Math.max(src.width, src.height) / 1000)}px)`; x.drawImage(src, 0, 0);
  } else { x.filter = f; x.drawImage(src, 0, 0); }
  return out;
}

/* ---------- 遮蔽：馬賽克、模糊 ---------- */

const MASK_LEVELS = { 0.025: '小', 0.045: '中', 0.08: '大' };
export const mosaicBlock = (w: number, h: number, level: number) => Math.max(4, Math.round(Math.min(w, h) * level));

function hidden(src: HTMLCanvasElement, how: string, level: number) {
  if (how === 'blur') return applyFilter(src, `blur:${Math.round(level * 250)}`);
  const b = mosaicBlock(src.width, src.height, level), sw = Math.ceil(src.width / b), sh = Math.ceil(src.height / b);
  const small = canvas(sw, sh), sx = small.getContext('2d');
  sx.imageSmoothingQuality = 'high'; sx.drawImage(src, 0, 0, sw * b, sh * b, 0, 0, sw, sh);
  const out = canvas(src.width, src.height), x = out.getContext('2d');
  x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, sw * b, sh * b);
  return out;
}

/* ---------- 編輯器 ---------- */

const TABS = { adjust: '調整', filter: '濾鏡', draw: '繪圖', text: '文字', mask: '遮蔽', layers: '圖層', crop: '裁切' };
const TOOLS = { brush: '筆刷', eraser: '橡皮擦', line: '直線', rect: '矩形', ellipse: '圓形', arrow: '箭頭', move: '移動圖層' };
const FONTS = [['system-ui, "Microsoft JhengHei", "PingFang TC", sans-serif', '系統字型'], ['Noto Sans TC', '思源黑體'], ['Noto Serif TC', '思源宋體'],
  ['LXGW WenKai TC', '霞鶩文楷'], ['Arimo', 'Arimo'], ['Tinos', 'Tinos'], ['Cousine', 'Cousine']];
let seq = 0;

/** 一個圖層：base 底圖、draw 繪圖、text 文字、image 圖片 */
interface Layer { id: number; kind: string; name: string; x: number; y: number; visible: boolean; opacity: number; canvas: HTMLCanvasElement }
/** 復原用的一步：圖層資料與各層像素 */
interface Step { meta: { W: number; H: number; adjust: Adjust; active: number; layers: Omit<Layer, 'canvas'>[] }; px: Map<number, HTMLCanvasElement> }
/** 工具設定 */
interface ToolOpt {
  tool: string; color: string; size: number; opacity: number; text: string; font: string; fontSize: number;
  textColor: string; strokeColor: string; strokeWidth: number; bold: boolean; maskHow: string; maskShape: string; maskLevel: number; maskSize: number;
}
/** 編輯狀態（存在 it.photo） */
interface PhotoState {
  W: number; H: number; adjust: Adjust; baseVer: number; hist: Step[]; at: number; savedAt: number; layers: Layer[]; opt: ToolOpt;
  active?: number; tab?: string; format?: string; crop?: CropRect | null; cropRatio?: string;
}

/** 進入編輯：把預覽區換成編輯器。it.photo 保存編輯狀態，切到別的檔案再回來還在。hooks：{ save(blob, name), add(file), leave() } */
export async function openPhotoEditor(it: Item, hooks: ImageHooks) {
  const { onLeave, alive } = framePreview(it.name, '');
  const root = el('div', { className: 'pe' });
  document.getElementById('preview').replaceChildren(root);
  root.append(el('p', { className: 'pv-empty', textContent: '開啟中…' }));
  const S: PhotoState = it.photo ??= await newState(it);
  if (!alive()) return;
  const view = { tab: S.tab ?? 'adjust' };

  /* ----- 畫面 ----- */
  const name = el('div', { className: 'name', textContent: it.name, title: it.name });
  const status = el('div', { className: 'meta' });
  const btn = (text, label, fn, cls = 'tb-btn') => { const b = el('button', { type: 'button', className: cls, textContent: text, title: label }); b.setAttribute('aria-label', label); b.onclick = fn; return b; };
  const undoB = btn('↶', '復原（Ctrl+Z）', () => undo()), redoB = btn('↷', '重做（Ctrl+Y）', () => redo());
  const fmt = el('select', { className: 'tb-select' }, ...['png', 'jpg', 'webp'].map(v => el('option', { value: v, textContent: v.toUpperCase(), selected: v === (S.format ?? 'png') })));
  fmt.setAttribute('aria-label', '存檔格式'); fmt.onchange = () => { S.format = fmt.value; };
  const saveB = btn('儲存並下載', '儲存並下載（Ctrl+S）', () => saveAs(), 'small strong');
  const backB = btn('放回清單', '放回清單', () => saveAs(true), 'small');
  backB.title = '把編輯結果加入左邊清單，可以再轉檔或壓縮';
  const doneB = btn('結束編輯', '結束編輯', () => leave(), 'small');
  const head = el('header', { className: 'pe-head' }, el('div', { className: 'info' }, name, status), el('div', { className: 'pe-acts' }, undoB, redoB, fmt, saveB, backB, doneB));
  const tabs = el('div', { className: 'pe-tabs', role: 'tablist' });
  tabs.setAttribute('aria-label', '編輯工具');
  const panel = el('div', { className: 'pe-panel' });
  const view2 = canvas(1, 1); view2.className = 'pe-canvas';
  const stageInner = el('div', { className: 'pe-inner' }, view2);
  const stage = el('div', { className: 'pe-stage' }, stageInner);
  root.replaceChildren(head, tabs, panel, stage);

  /* ----- 狀態、復原 ----- */
  const base = () => S.layers.find(l => l.kind === 'base');
  const layerById = (id: number) => S.layers.find(l => l.id === id);
  const active = () => layerById(S.active) ?? base();
  const meta = () => ({ W: S.W, H: S.H, adjust: { ...S.adjust }, active: S.active, layers: S.layers.map(({ canvas: _, ...m }) => ({ ...m })) });
  function commit(changed: 'all' | number[] = 'all') {
    const prev = S.hist[S.at], px = new Map();
    for (const l of S.layers) px.set(l.id, changed === 'all' || changed.includes(l.id) || !prev?.px.has(l.id) ? clone(l.canvas) : prev.px.get(l.id));
    S.hist.splice(S.at + 1);
    S.hist.push({ meta: meta(), px });
    if (S.hist.length > STEPS + 1) S.hist.shift();
    S.at = S.hist.length - 1;
    touched();
  }
  function restore(st: Step) {
    S.W = st.meta.W; S.H = st.meta.H; S.adjust = { ...st.meta.adjust }; S.active = st.meta.active;
    S.layers = st.meta.layers.map(m => ({ ...m, canvas: clone(st.px.get(m.id)) }));
    S.baseVer++; touched(); buildPanel(); render();
  }
  const undo = () => { if (S.at > 0) restore(S.hist[--S.at]); };
  const redo = () => { if (S.at < S.hist.length - 1) restore(S.hist[++S.at]); };
  function touched() {
    it.dirty = S.at !== S.savedAt;
    undoB.disabled = S.at <= 0; redoB.disabled = S.at >= S.hist.length - 1;
    status.textContent = `${S.W} × ${S.H} px，${S.layers.length} 個圖層${it.dirty ? '，已修改' : ''}`;
    hooks.changed?.();
  }

  /* ----- 繪製畫面 ----- */
  let k = 1, adjCache = null, adjKey = '', scratch = null, overlay = null, queued = false;
  function fit() {
    k = Math.min(1, PREVIEW / Math.max(S.W, S.H));
    if (view2.width !== Math.round(S.W * k) || view2.height !== Math.round(S.H * k)) { view2.width = Math.round(S.W * k); view2.height = Math.round(S.H * k); }
    view2.style.aspectRatio = `${S.W} / ${S.H}`;
  }
  /** 預覽用：底圖縮小後套用調整（只有參數或底圖改了才重算） */
  function adjusted() {
    const key = JSON.stringify(S.adjust) + S.baseVer + k;
    if (key !== adjKey) {
      const b = base(), small = canvas(b.canvas.width * k, b.canvas.height * k);
      small.getContext('2d').drawImage(b.canvas, 0, 0, small.width, small.height);
      adjCache = applyAdjust(small, S.adjust); adjKey = key;
    }
    return adjCache;
  }
  function render() {
    queued = false;
    fit();
    const x = view2.getContext('2d');
    x.clearRect(0, 0, view2.width, view2.height);
    for (const l of S.layers) {
      if (!l.visible) continue;
      x.globalAlpha = l.opacity;
      if (l.kind === 'base') x.drawImage(adjusted(), l.x * k, l.y * k);
      else x.drawImage(l.canvas, l.x * k, l.y * k, l.canvas.width * k, l.canvas.height * k);
      if (scratch && l.id === scratch.target) {
        x.globalAlpha = l.opacity * scratch.alpha; x.globalCompositeOperation = scratch.erase ? 'destination-out' : 'source-over';
        x.drawImage(scratch.canvas, 0, 0, view2.width, view2.height); x.globalCompositeOperation = 'source-over';
      }
    }
    x.globalAlpha = 1;
    if (overlay) overlay(x);
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(render); } };

  /** 原尺寸合成（存檔用）：底圖套用調整，再疊上其他可見圖層 */
  function flatten() {
    const out = canvas(S.W, S.H), x = out.getContext('2d');
    for (const l of S.layers) {
      if (!l.visible) continue;
      x.globalAlpha = l.opacity;
      x.drawImage(l.kind === 'base' ? applyAdjust(l.canvas, S.adjust) : l.canvas, l.x, l.y);
    }
    return out;
  }

  /* ----- 存檔、離開 ----- */
  async function saveAs(back?: boolean) {
    const f = fmt.value, type = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[f];
    let out = flatten();
    if (f === 'jpg') { const w = canvas(out.width, out.height), x = w.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w.width, w.height); x.drawImage(out, 0, 0); out = w; }
    const blob = await blobOf(out, type, 0.92), file = `${stem(it.name)}_編輯.${f}`;
    if (back) hooks.add(new File([blob], file, { type }));
    else hooks.save(blob, file);
    S.savedAt = S.at; touched();
    status.textContent = back ? `已放回清單：${file}` : `已下載 ${file}`;
  }
  function leave() {
    if (it.dirty && !confirm('編輯還沒存，確定結束？（之後再按「編輯」會重新開始）')) return;
    it.photo = null; it.dirty = false; it.editing = false;
    hooks.leave();
  }
  it.editing = true;

  /* ----- 指標操作：畫筆、圖形、移動、框選 ----- */
  const toDoc = e => { const r = view2.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * S.W, y: (e.clientY - r.top) / r.height * S.H }; };
  const opt = S.opt;
  /** 畫筆、文字要畫在哪一層：目前選的層是同類就用它，否則用最上面那個同類圖層 */
  const targetOf = kind => { const a = active(); if (a.kind === kind) return a; return [...S.layers].reverse().find(l => l.kind === kind) ?? addLayer(kind, false); };
  let drag = null;
  function strokeStyle(x) { x.strokeStyle = x.fillStyle = opt.color; x.lineWidth = opt.size; x.lineCap = x.lineJoin = 'round'; }
  function shape(x, a, b) {
    strokeStyle(x); x.beginPath();
    if (opt.tool === 'line' || opt.tool === 'arrow') {
      x.moveTo(a.x, a.y); x.lineTo(b.x, b.y);
      if (opt.tool === 'arrow') {
        const ang = Math.atan2(b.y - a.y, b.x - a.x), len = Math.max(12, opt.size * 4);
        x.moveTo(b.x, b.y); x.lineTo(b.x - len * Math.cos(ang - 0.45), b.y - len * Math.sin(ang - 0.45));
        x.moveTo(b.x, b.y); x.lineTo(b.x - len * Math.cos(ang + 0.45), b.y - len * Math.sin(ang + 0.45));
      }
    } else if (opt.tool === 'rect') x.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    else x.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
    x.stroke();
  }
  view2.onpointerdown = e => {
    if (view.tab === 'crop' || e.button) return;
    e.preventDefault(); view2.setPointerCapture(e.pointerId);
    const p = toDoc(e);
    if (view.tab === 'text') return void placeText(p);
    if (view.tab === 'mask') {
      drag = { mode: 'mask', a: p, b: p };
      if (opt.maskShape === 'brush') { drag.mask = canvas(S.W, S.H); dab(drag.mask, p, p, opt.maskSize, '#000'); scratch = { target: base().id, canvas: drag.mask, alpha: 0.45 }; }
      return render();
    }
    if (view.tab !== 'draw') return;
    if (opt.tool === 'move') { const l = active(); drag = { mode: 'move', l, a: p, x0: l.x, y0: l.y }; return; }
    const target = opt.tool === 'eraser' ? active() : targetOf('draw');
    scratch = { target: target.id, canvas: canvas(S.W, S.H), alpha: opt.opacity, erase: opt.tool === 'eraser' };
    drag = { mode: 'paint', target, a: p, last: p };
    if (/brush|eraser/.test(opt.tool)) dab(scratch.canvas, p, p, opt.size, opt.color);
    render();
  };
  view2.onpointermove = e => {
    if (!drag) return;
    const p = toDoc(e);
    if (drag.mode === 'move') { drag.l.x = Math.round(drag.x0 + p.x - drag.a.x); drag.l.y = Math.round(drag.y0 + p.y - drag.a.y); return later(); }
    if (drag.mode === 'mask') {
      drag.b = p;
      if (drag.mask) dab(drag.mask, drag.last ?? drag.a, p, opt.maskSize, '#000');
      else overlay = x => { x.setLineDash([6, 4]); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(Math.min(drag.a.x, p.x) * k, Math.min(drag.a.y, p.y) * k, Math.abs(p.x - drag.a.x) * k, Math.abs(p.y - drag.a.y) * k); x.setLineDash([]); };
      drag.last = p; return later();
    }
    if (/brush|eraser/.test(opt.tool)) dab(scratch.canvas, drag.last, p, opt.size, opt.color);
    else { const x = scratch.canvas.getContext('2d'); x.clearRect(0, 0, S.W, S.H); shape(x, drag.a, p); }
    drag.last = p; later();
  };
  view2.onpointerup = view2.onpointercancel = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.mode === 'move') { if (d.l.x !== d.x0 || d.l.y !== d.y0) commit([]); return; }
    if (d.mode === 'mask') {
      overlay = null; scratch = null;
      const p = toDoc(e);
      if (d.mask) applyMask(d.mask);
      else applyMaskRect(d.a, p);
      return;
    }
    // 筆畫先畫在暫存層，放開時才依透明度合進圖層，重疊的地方不會變深
    const x = d.target.canvas.getContext('2d');
    x.globalAlpha = scratch.alpha; x.globalCompositeOperation = scratch.erase ? 'destination-out' : 'source-over';
    x.drawImage(scratch.canvas, -d.target.x, -d.target.y);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    scratch = null;
    if (d.target.kind === 'base') S.baseVer++;
    commit([d.target.id]); render();
  };
  function dab(c, a, b, size, color) {
    const x = c.getContext('2d');
    x.strokeStyle = x.fillStyle = color; x.lineWidth = size; x.lineCap = x.lineJoin = 'round';
    x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x + (a.x === b.x && a.y === b.y ? 0.01 : 0), b.y); x.stroke();
  }

  /* ----- 遮蔽 ----- */
  function applyMaskRect(a, b) {
    const bl = base(), blk = mosaicBlock(S.W, S.H, opt.maskLevel);
    let x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
    if (x1 - x0 < 2 || y1 - y0 < 2) return render();
    if (opt.maskHow === 'mosaic') { x0 = Math.floor(x0 / blk) * blk; y0 = Math.floor(y0 / blk) * blk; x1 = Math.ceil(x1 / blk) * blk; y1 = Math.ceil(y1 / blk) * blk; } // 對齊色塊
    const m = canvas(S.W, S.H); m.getContext('2d').fillRect(x0, y0, x1 - x0, y1 - y0);
    applyMask(m);
  }
  function applyMask(mask) {
    const bl = base(), cover = hidden(bl.canvas, opt.maskHow, opt.maskLevel), x = cover.getContext('2d');
    x.globalCompositeOperation = 'destination-in'; x.drawImage(mask, 0, 0);
    bl.canvas.getContext('2d').drawImage(cover, 0, 0);
    S.baseVer++; commit([bl.id]); render();
  }

  /* ----- 文字 ----- */
  async function placeText(p) {
    const text = opt.text.trim();
    if (!text) { status.textContent = '請先在上方輸入文字'; return; }
    const font = `${opt.bold ? 'bold ' : ''}${opt.fontSize}px ${opt.font.includes(',') ? opt.font : `"${opt.font}"`}`;
    await fontsFor(font, text);
    const l = targetOf('text'), x = l.canvas.getContext('2d');
    x.font = font; x.textBaseline = 'middle'; x.textAlign = 'center'; x.lineJoin = 'round';
    const lines = text.split('\n'), lh = opt.fontSize * 1.25;
    lines.forEach((t, i) => {
      const y = p.y - l.y + (i - (lines.length - 1) / 2) * lh;
      if (opt.strokeWidth > 0) { x.strokeStyle = opt.strokeColor; x.lineWidth = opt.strokeWidth * 2; x.strokeText(t, p.x - l.x, y); }
      x.fillStyle = opt.textColor; x.fillText(t, p.x - l.x, y);
    });
    commit([l.id]); render();
  }

  /* ----- 圖層 ----- */
  function addLayer(kind: string, record = true, img?: ImageBitmap) {
    const n = S.layers.filter(l => l.kind === kind).length + 1;
    const l: Layer = { id: ++seq, kind, name: `${{ draw: '繪圖', text: '文字', image: '圖片' }[kind]} ${n}`, x: 0, y: 0, visible: true, opacity: 1, canvas: canvas(S.W, S.H) };
    if (img) {
      // 貼上的圖片：縮到畫面一半以內，放在中間；之後可以用「移動圖層」拖
      const s = Math.min(1, S.W * 0.5 / img.width, S.H * 0.5 / img.height);
      l.canvas = canvas(img.width * s, img.height * s); l.canvas.getContext('2d').drawImage(img, 0, 0, l.canvas.width, l.canvas.height);
      l.x = Math.round((S.W - l.canvas.width) / 2); l.y = Math.round((S.H - l.canvas.height) / 2);
    }
    S.layers.push(l); S.active = l.id;
    if (record) { commit([l.id]); buildPanel(); render(); }
    return l;
  }
  async function addImageLayer(file: File) {
    try { const img = await createImageBitmap(file); addLayer('image', true, img); img.close(); view.tab = 'layers'; buildTabs(); buildPanel(); }
    catch { status.textContent = '這張圖片無法讀取，可能損壞或瀏覽器不支援'; }
  }
  function mergeAll() {
    // 先把調整套用到底圖，再把可見圖層由下往上疊進去
    const b = base(), out = flatten();
    b.canvas = out; b.x = b.y = 0; b.opacity = 1; b.visible = true;
    S.layers = [b]; S.adjust = { ...ZERO }; S.active = b.id; S.baseVer++;
    commit('all'); buildPanel(); render();
  }

  /* ----- 裁切、旋轉、翻轉、改尺寸（所有圖層一起） ----- */
  function transformAll(w: number, h: number, draw: (x: CanvasRenderingContext2D, full: HTMLCanvasElement) => void) {
    for (const l of S.layers) {
      const full = canvas(S.W, S.H); full.getContext('2d').drawImage(l.canvas, l.x, l.y); // 先攤成整張，位置一起轉
      const out = canvas(w, h), x = out.getContext('2d'); draw(x, full);
      l.canvas = out; l.x = l.y = 0;
    }
    S.W = Math.round(w); S.H = Math.round(h); S.baseVer++; S.crop = null;
    commit('all'); buildPanel(); render();
  }
  const rotate = (deg: number) => transformAll(S.H, S.W, (x, c) => { x.translate(S.H / 2, S.W / 2); x.rotate(deg * Math.PI / 180); x.drawImage(c, -S.W / 2, -S.H / 2); });
  const flip = (h: boolean) => transformAll(S.W, S.H, (x, c) => { x.translate(h ? S.W : 0, h ? 0 : S.H); x.scale(h ? -1 : 1, h ? 1 : -1); x.drawImage(c, 0, 0); });
  function applyCrop() {
    const r = S.crop; if (!r) return;
    const sx = Math.round(r.x * S.W), sy = Math.round(r.y * S.H), sw = Math.max(1, Math.round(r.w * S.W)), sh = Math.max(1, Math.round(r.h * S.H));
    transformAll(sw, sh, (x, c) => x.drawImage(c, -sx, -sy));
  }
  function resize(w: number, h: number) {
    if (!(w >= 1 && h >= 1) || w > 16384 || h > 16384) { status.textContent = '尺寸請填 1～16384 的數字'; return; }
    transformAll(w, h, (x, c) => { x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); });
  }

  /* ----- 工具面板 ----- */
  function buildTabs() {
    tabs.replaceChildren(...Object.entries(TABS).map(([key, label]) => {
      const b = el('button', { type: 'button', className: 'pe-tab', textContent: label, role: 'tab' });
      b.setAttribute('aria-selected', String(key === view.tab));
      b.onclick = () => { view.tab = S.tab = key; buildTabs(); buildPanel(); render(); };
      return b;
    }));
  }
  const field = (label: string, input: HTMLElement) => el('label', { className: 'pe-field' }, el('span', { textContent: label }), input);
  const range = (label: string, min: number, max: number, step: number, value: number, onInput: (v: number) => void, onChange?: (v: number) => void) => {
    const out = el('output', { textContent: String(value) });
    const r = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
    r.setAttribute('aria-label', label);
    r.oninput = () => { out.textContent = r.value; onInput(+r.value); };
    r.onchange = () => onChange?.(+r.value);
    return el('label', { className: 'pe-field pe-range' }, el('span', { textContent: label }), r, out);
  };
  const select = (label: string, options: string[][], value: string | number, onChange: (v: string) => void) => {
    const s = el('select', { className: 'tb-select' }, ...options.map(([v, t]) => el('option', { value: v, textContent: t, selected: String(v) === String(value) })));
    s.setAttribute('aria-label', label); s.onchange = () => onChange(s.value);
    return field(label, s);
  };
  const color = (label: string, value: string, onChange: (v: string) => void) => { const c = el('input', { type: 'color', className: 'tb-color', value }); c.setAttribute('aria-label', label); c.oninput = () => onChange(c.value); return field(label, c); };
  const group = (title: string, ...kids: HTMLElement[]) => el('div', { className: 'pe-group' }, el('span', { className: 'pe-cap', textContent: title }), ...kids);

  let cropOff = null;
  function buildPanel() {
    cropOff?.(); cropOff = null;
    stageInner.querySelector('.ic-box')?.remove();
    view2.style.cursor = { draw: opt.tool === 'move' ? 'move' : 'crosshair', text: 'text', mask: 'crosshair' }[view.tab] ?? 'default';
    const t = view.tab, P = [];
    if (t === 'adjust') {
      const adj = (key: string, [label, min, max]: [string, number, number]) => range(label, min, max, 1, S.adjust[key], v => { S.adjust[key] = v; later(); }, () => commit([]));
      P.push(group('調整', ...Object.entries(ADJ).map(([key, v]) => adj(key, v))),
        group('色階', range('黑點', 0, 254, 1, S.adjust.black, v => { S.adjust.black = Math.min(v, S.adjust.white - 1); later(); }, () => commit([])),
          range('白點', 1, 255, 1, S.adjust.white, v => { S.adjust.white = Math.max(v, S.adjust.black + 1); later(); }, () => commit([])),
          btn('自動色階', '自動色階', () => { Object.assign(S.adjust, autoLevels(base().canvas)); commit([]); buildPanel(); render(); }, 'small'),
          btn('全部歸零', '調整全部歸零', () => { S.adjust = { ...ZERO }; commit([]); buildPanel(); render(); }, 'small')));
    } else if (t === 'filter') {
      P.push(...FILTERS.map(([title, presets]) => group(title, ...presets.map(([label, f]) => btn(label, `${title}：${label}`, () => {
        const l = active().kind === 'base' || active().kind === 'image' ? active() : base();
        l.canvas = applyFilter(l.canvas, f); if (l.kind === 'base') S.baseVer++;
        commit([l.id]); render();
      }, 'small')))), el('p', { className: 'pe-note', textContent: '濾鏡套用在底圖或目前選取的圖片圖層。' }));
    } else if (t === 'draw') {
      P.push(group('工具', ...Object.entries(TOOLS).map(([key, label]) => {
        const b = btn(label, label, () => { opt.tool = key; buildPanel(); }, 'small'); b.setAttribute('aria-pressed', String(opt.tool === key)); return b;
      })), group('筆',
        color('顏色', opt.color, v => { opt.color = v; }),
        range('粗細', 1, 120, 1, opt.size, v => { opt.size = v; }),
        range('不透明度', 5, 100, 5, Math.round(opt.opacity * 100), v => { opt.opacity = v / 100; })));
    } else if (t === 'text') {
      const area = el('textarea', { className: 'pe-text', value: opt.text, rows: 2, placeholder: '輸入文字，再點圖片上要放的位置' });
      area.setAttribute('aria-label', '文字內容'); area.oninput = () => { opt.text = area.value; };
      P.push(group('文字', area, el('p', { className: 'pe-note', textContent: '輸入後，點圖片上要放的位置（文字的中心）。' })),
        group('樣式', select('字型', FONTS, opt.font, v => { opt.font = v; }),
          range('大小', 8, 400, 1, opt.fontSize, v => { opt.fontSize = v; }),
          color('文字顏色', opt.textColor, v => { opt.textColor = v; }),
          color('描邊顏色', opt.strokeColor, v => { opt.strokeColor = v; }),
          range('描邊粗細', 0, 30, 1, opt.strokeWidth, v => { opt.strokeWidth = v; }),
          select('粗細', [['1', '粗體'], ['0', '一般']], opt.bold ? '1' : '0', v => { opt.bold = v === '1'; })));
    } else if (t === 'mask') {
      P.push(group('遮蔽隱私', select('方式', [['mosaic', '馬賽克'], ['blur', '模糊']], opt.maskHow, v => { opt.maskHow = v; }),
        select('範圍', [['rect', '框選'], ['brush', '筆刷塗抹']], opt.maskShape, v => { opt.maskShape = v; buildPanel(); }),
        select('強度', Object.entries(MASK_LEVELS), opt.maskLevel, v => { opt.maskLevel = +v; }),
        ...(opt.maskShape === 'brush' ? [range('筆刷粗細', 5, 200, 1, opt.maskSize, v => { opt.maskSize = v; })] : [])),
      el('p', { className: 'pe-note', textContent: opt.maskShape === 'brush' ? '在圖片上塗抹要遮住的地方（臉、車牌、個資），放開就套用。' : '在圖片上拖出方框，放開就把框內遮住（臉、車牌、個資）。' }));
    } else if (t === 'layers') {
      const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
      file.onchange = () => { if (file.files[0]) addImageLayer(file.files[0]); file.value = ''; };
      const rows = [...S.layers].reverse().map(l => {
        const i = S.layers.indexOf(l);
        const pickL = el('input', { type: 'radio', name: 'pe-layer', checked: l.id === S.active });
        pickL.setAttribute('aria-label', `選取圖層 ${l.name}`); pickL.onchange = () => { S.active = l.id; buildPanel(); };
        const eye = el('input', { type: 'checkbox', checked: l.visible });
        eye.setAttribute('aria-label', `顯示 ${l.name}`); eye.onchange = () => { l.visible = eye.checked; commit([]); render(); };
        const op = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(l.opacity * 100)) });
        op.setAttribute('aria-label', `${l.name} 的不透明度`); op.oninput = () => { l.opacity = +op.value / 100; later(); }; op.onchange = () => commit([]);
        const move = (d: number) => () => { const j = i + d; if (j < 0 || j >= S.layers.length) return; S.layers.splice(i, 1); S.layers.splice(j, 0, l); commit([]); buildPanel(); render(); };
        const up = btn('↑', `${l.name} 往上`, move(1)), down = btn('↓', `${l.name} 往下`, move(-1));
        up.disabled = i === S.layers.length - 1; down.disabled = i === 0;
        const del = btn('✕', `刪除 ${l.name}`, () => { S.layers.splice(i, 1); if (S.active === l.id) S.active = base().id; commit([]); buildPanel(); render(); });
        del.disabled = l.kind === 'base';
        const li = el('li', { className: 'pe-layer' }, pickL, eye, el('span', { className: 'pe-lname', textContent: l.name }), op, up, down, del);
        li.setAttribute('aria-current', String(l.id === S.active));
        return li;
      });
      P.push(group('圖層（上面的蓋住下面的）', el('ul', { className: 'pe-layers' }, ...rows)),
        group('', btn('新增繪圖圖層', '新增繪圖圖層', () => addLayer('draw'), 'small'), btn('新增文字圖層', '新增文字圖層', () => addLayer('text'), 'small'),
          btn('加入圖片', '加入圖片當作新圖層（也可以直接貼上 Ctrl+V）', () => file.click(), 'small'), file,
          btn('合併所有圖層', '合併所有圖層（隱藏的不保留）', () => mergeAll(), 'small')));
    } else if (t === 'crop') {
      const w = el('input', { type: 'number', min: '1', max: '16384', value: String(S.W), className: 'pe-num' }), h = el('input', { type: 'number', min: '1', max: '16384', value: String(S.H), className: 'pe-num' });
      const keep = el('input', { type: 'checkbox', checked: true });
      w.setAttribute('aria-label', '新的寬度'); h.setAttribute('aria-label', '新的高度'); keep.setAttribute('aria-label', '維持比例');
      w.oninput = () => { if (keep.checked) h.value = String(Math.max(1, Math.round(+w.value * S.H / S.W))); };
      h.oninput = () => { if (keep.checked) w.value = String(Math.max(1, Math.round(+h.value * S.W / S.H))); };
      const ratioBtns = Object.entries(CROP_RATIOS).map(([key, [label]]) => {
        const b = btn(label, `裁切比例 ${label}`, () => crop.setRatio(key), 'small'); b.dataset.r = key; return b;
      });
      P.push(group('裁切', ...ratioBtns, btn('套用裁切', '套用裁切', () => applyCrop(), 'small strong')),
        group('旋轉翻轉', btn('向左轉 90°', '向左轉 90°', () => rotate(-90), 'small'), btn('向右轉 90°', '向右轉 90°', () => rotate(90), 'small'),
          btn('水平翻轉', '水平翻轉', () => flip(true), 'small'), btn('垂直翻轉', '垂直翻轉', () => flip(false), 'small')),
        group('改尺寸', field('寬', w), field('高', h), el('label', { className: 'pe-field' }, keep, el('span', { textContent: '維持比例' })),
          btn('套用尺寸', '套用尺寸', () => resize(+w.value, +h.value), 'small')));
      // 裁切框跟圖片工具共用
      const box = el('div', { className: 'ic-box', tabIndex: 0 });
      box.setAttribute('aria-label', '裁切框');
      stageInner.append(box);
      const crop = attachCropBox({ stage: stageInner, box, size: () => [S.W, S.H], get: () => S.crop, set: r => { S.crop = r; }, ratio: S.cropRatio ?? 'free',
        onRatio: r => { S.cropRatio = r; for (const b of ratioBtns) b.setAttribute('aria-pressed', String(b.dataset.r === r)); } });
      for (const b of ratioBtns) b.setAttribute('aria-pressed', String(b.dataset.r === (S.cropRatio ?? 'free')));
      cropOff = () => crop.off();
    }
    panel.replaceChildren(...P);
  }

  /* ----- 快捷鍵、貼上 ----- */
  const keys = e => {
    if (!root.isConnected || !(e.ctrlKey || e.metaKey)) return;
    const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox' && e.target.type !== 'radio';
    const key = e.key.toLowerCase();
    if (key === 's') { e.preventDefault(); saveAs(); }
    else if (typing) return;
    else if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  };
  const paste = e => {
    const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/'));
    if (f && root.isConnected) { e.preventDefault(); addImageLayer(f); }
  };
  document.addEventListener('keydown', keys); document.addEventListener('paste', paste);
  const ro = new ResizeObserver(() => later()); ro.observe(stage);
  onLeave(() => { document.removeEventListener('keydown', keys); document.removeEventListener('paste', paste); ro.disconnect(); cropOff?.(); });

  if (!S.hist.length) commit('all');
  buildTabs(); buildPanel(); touched(); render();
}

async function newState(it: Item): Promise<PhotoState> {
  const bmp = await createImageBitmap(it.file);
  const c = canvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
  const S: PhotoState = {
    W: c.width, H: c.height, adjust: { ...ZERO }, baseVer: 0, hist: [], at: -1, savedAt: 0,
    layers: [{ id: ++seq, kind: 'base', name: '底圖', x: 0, y: 0, visible: true, opacity: 1, canvas: c }],
    opt: { tool: 'brush', color: '#e0302a', size: 12, opacity: 1, text: '', font: FONTS[0][0], fontSize: Math.max(16, Math.round(Math.min(c.width, c.height) / 12)),
      textColor: '#ffffff', strokeColor: '#000000', strokeWidth: 2, bold: true, maskHow: 'mosaic', maskShape: 'rect', maskLevel: 0.045, maskSize: 40 },
  };
  // 一開始就準備好繪圖、文字兩層，跟底圖分開
  for (const [kind, name] of [['draw', '繪圖 1'], ['text', '文字 1']]) S.layers.push({ id: ++seq, kind, name, x: 0, y: 0, visible: true, opacity: 1, canvas: canvas(c.width, c.height) });
  S.active = S.layers[1].id;
  return S;
}
