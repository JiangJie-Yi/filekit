// 3D 模型在畫面上的部分：清單載入、右側可旋轉的預覽、各動作的執行。
import { PerspectiveCamera, WebGLRenderer, GridHelper, AxesHelper, Box3, Vector3, Spherical, EdgesGeometry, LineSegments, LineBasicMaterial, MeshBasicMaterial, Mesh, BackSide, BufferGeometry, Matrix4 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PDFDocument } from 'pdf-lib';
import { MODEL_EXT, OUT_FORMATS, loadModel, measure, exportModel, renderViews, stage, releaseEnvironment, VIEWS } from './model3d';
import { framePreview } from '../../shared/preview';
import { $, el, stem, store } from '../../shared/dom';
import type { Item, JobContext } from '../../app/types';

const num = (n: number) => String(+(Math.abs(n) >= 1000 ? n.toFixed(1) : n.toPrecision(4)));
const dims = (s: number[]) => `${s.map(num).join(' × ')} mm`;

export const modelKind = (f: File) => MODEL_EXT.test(f.name) ? 'model' : null;

export const MODEL_ACTIONS = {
  m3conv: { title: '3D 格式互轉', desc: 'STL、OBJ、GLB／glTF、PLY、3MF 互轉；FBX 可讀入再轉出', fits: it => it.kind === 'model', go: '開始轉換' },
  m3img: { title: '3D 轉圖片', desc: '正面、側面、上方、等角，存成 PNG 或放進 PDF', fits: it => it.kind === 'model', go: '開始轉換' },
  m3size: { title: '3D 縮放與單位換算', desc: '整體等比縮放，或 mm↔inch 換算，方便 3D 列印', fits: it => it.kind === 'model', go: '開始轉換' },
};
export const MODEL_TIPS = {
  m3conv: 'OBJ 的材質（MTL）與貼圖請跟模型一起放進來。FBX 只能讀入，不能輸出；尺寸照檔案記的單位換成 mm。',
  m3size: '尺寸以 mm 計算；STL、OBJ、PLY 本身沒有單位，換算只是把數字乘或除 25.4。',
};

const VIEW_NAME = { front: '正面', side: '側面', top: '上方', iso: '等角' };
const pick = { m3format: store('m3format') in OUT_FORMATS ? store('m3format') : 'stl' };

/** 3D 動作的設定：輸出格式按鈕、角度勾選，記住上次的選擇。 */
export function setupModelOptions(redraw: () => void) {
  $('m3formats').replaceChildren(...Object.entries(OUT_FORMATS).map(([k, label]) => {
    const input = el('input', { type: 'radio', name: 'm3format', value: k, checked: k === pick.m3format });
    input.onchange = () => { pick.m3format = k; store('m3format', k); redraw(); };
    return el('label', {}, input, el('span', { textContent: label }));
  }));
  const saved = (store('m3views') ?? 'front,side,top,iso').split(',');
  $('m3views').replaceChildren(...Object.entries(VIEW_NAME).map(([k, label]) => {
    const input = el('input', { type: 'checkbox', name: 'm3view', value: k, checked: saved.includes(k) });
    input.onchange = () => { store('m3views', [...document.querySelectorAll<HTMLInputElement>('input[name=m3view]:checked')].map(i => i.value).join(',')); redraw(); };
    return el('label', {}, input, el('span', { textContent: label }));
  }));
  for (const id of ['m3stl', 'm3bg', 'm3px', 'm3out', 'm3unit']) {
    const v = store('opt-' + id);
    if (v !== null && [...$(id).options].some(o => o.value === v)) $(id).value = v;
    $(id).addEventListener('change', () => { store('opt-' + id, $(id).value); redraw(); });
  }
  $('m3scale').addEventListener('input', redraw);
}
export const modelNeeds = () => ({ stlOut: pick.m3format === 'stl' });
export const modelLabel = (action: string) => ({ m3conv: OUT_FORMATS[pick.m3format], m3img: '圖片', m3size: '縮放' })[action];

/** 同一批放進來的附屬檔（MTL、貼圖、.bin），用檔名找。 */
const finder = (items: Item[]) => (name: string) => items.find(x => x.file && x.name.toLowerCase() === name)?.file ?? null;

/** 加進清單時：讀模型、量尺寸、畫縮圖。items：整份清單（找附屬檔用）。 */
export async function loadModel3d(it: Item, items: Item[], done: () => void) {
  it.loading = true;
  await new Promise(r => setTimeout(r)); // 同一次放進來的附屬檔，等它們也進清單
  try {
    it.model = await loadModel(it.file, finder(items));
    it.stats = measure(it.model.root);
    it.model.open = !it.stats.closed;
    it.info = `${dims(it.stats.size)}，${it.stats.triangles} 個三角面`;
    if (it.model.missing.length) it.info += `，缺少 ${it.model.missing.join('、')}`;
    try {
      const [shot] = await renderViews(it.model, { views: ['iso'], size: 96, transparent: true });
      it.thumb = shot.canvas;
    } catch (e) { console.warn(e); }
  } catch (e: any) {
    if (!e.quiet) console.warn(e);
    it.error = e.message;
  }
  it.loading = false;
  if (!it.gone) done();
}

/* ---------- 預覽：拖曳旋轉、滾輪縮放、格線與座標軸 ---------- */

/** 格線每格的間距：1、2、5 的倍數，大約分 10 格。 */
const step = (span: number) => { const p = 10 ** Math.floor(Math.log10(span / 10)); return [1, 2, 5, 10].map(k => k * p).find(s => span / s <= 12); };

/* 預覽的檢視設定：換檔也沿用 */
const look = {
  mode: store('m3mode') ?? 'solid', // solid 實體、wire 線框、both 實體＋線框
  bg: store('m3stage') ?? null, // light、dark；沒選過就跟介面的深淺色
  back: false, // 背面標紅
};
const darkTheme = () => document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
const STAGE = { light: { bg: 0xf1f4f2, line: 0x1f2925 }, dark: { bg: 0x1a2320, line: 0xcdeedf } };
/** 模型材質的平均亮度（0 黑～1 白）：疊在實體上的線框要跟模型對比，不是跟背景 */
const brightness = meshes => { let s = 0, n = 0; for (const m of meshes) for (const mat of [m.material].flat()) if (mat?.color) { s += (mat.color.r + mat.color.g + mat.color.b) / 3; n++; } return n ? s / n : .5; };
const edgeCache = new WeakMap(); // 網格 → 邊線：算一次就好

/**
 * 每個網格的邊：平面上相鄰三角形的共用邊（四邊形的對角線）省略，曲面上照三角形畫。
 * EdgesGeometry 把座標取到 0.0001 來找同一點；GLB 是公尺，細的地方會黏成一點而少了線，所以先放大到約 1000 單位再算。
 * 回傳 { geometry, scale }：畫的時候要再縮回 1 / scale。
 */
function edgesOf(mesh) {
  let e = edgeCache.get(mesh.geometry);
  if (!e) {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const size = g.boundingBox.getSize(new Vector3()), scale = 1000 / (Math.max(size.x, size.y, size.z) || 1);
    const big = new BufferGeometry().setAttribute('position', g.attributes.position.clone());
    if (g.index) big.setIndex(g.index);
    big.scale(scale, scale, scale);
    e = { geometry: new EdgesGeometry(big, .01), scale }; // 夾角小於 0.01° 才算同一平面：只省略真正平的對角線，平滑曲面上的線都留著
    big.dispose();
    edgeCache.set(g, e);
  }
  return e;
}

export function showModel(it: Item, meta: string) {
  const { body, onLeave } = framePreview(it.name, meta);
  if (it.error || !it.model) return body.append(el('p', { className: 'pv-empty', textContent: it.error ?? '讀取中…' }));
  body.classList.add('m3');
  let r;
  try { r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); }
  catch (e) { console.warn(e); return body.append(el('p', { className: 'pv-empty', textContent: '瀏覽器無法使用 3D 繪圖（WebGL）' })); }
  const canvas = r.domElement;
  canvas.className = 'm3canvas';
  canvas.setAttribute('aria-label', `${it.name} 的 3D 預覽，拖曳旋轉、滾輪縮放`);
  r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  body.append(canvas);

  const { model, stats } = it, box = new Box3().setFromObject(model.root);
  const center = box.getCenter(new Vector3()), radius = Math.max(box.getSize(new Vector3()).length() / 2, 1e-6);
  const camera = new PerspectiveCamera(35, 1, radius / 100, radius * 100);
  const scene = stage(model, camera, r);
  // 圖層 0 是模型本身（出圖也會畫），1 是預覽才有的格線、座標軸、線框
  camera.layers.enable(1);
  const extra = (o, layer = 1) => { o.layers.set(layer); o.matrixAutoUpdate = false; scene.add(o); return o; };
  // 格線鋪在模型底下（XY 平面），座標軸放在模型的角落
  const span = Math.max(stats.size[0], stats.size[1], radius) * 2, gap = step(span), cells = Math.ceil(span / gap);
  const grid = new GridHelper(cells * gap, cells, 0x2f8f6b, 0x8a9a92);
  grid.rotation.x = Math.PI / 2;
  grid.position.set(Math.round(center.x / gap) * gap, Math.round(center.y / gap) * gap, box.min.z);
  grid.updateMatrix(); extra(grid);
  const axes = new AxesHelper(Math.max(...stats.size) * .6 || radius);
  axes.position.copy(box.min); axes.updateMatrix(); extra(axes);

  // 線框與背面：疊在每個網格上，跟著網格的位置
  const meshes = [];
  model.root.updateMatrixWorld(true);
  model.root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const mats = meshes.flatMap(m => [m.material].flat()).filter(Boolean);
  const lineMat = new LineBasicMaterial({ transparent: true, depthWrite: false });
  const backMat = new MeshBasicMaterial({ color: 0xe0453a, side: BackSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 }); // 只往前一點點：翻面的面蓋過原本的顏色，輪廓邊緣不滲出來
  let wires = null, backs = null;
  const darkModel = brightness(meshes) < .25;
  // 背景沒選過：深色模型用淺背景（黑色模型放在深色背景上幾乎看不到），其他跟介面的深淺色
  const stageName = () => look.bg ?? (darkModel || !darkTheme() ? 'light' : 'dark');
  const overlay = (make, layer) => meshes.map(m => { const o = extra(make(m), layer); o.matrix.copy(m.matrixWorld); return o; });

  camera.up.set(0, 0, 1);
  const home = () => {
    camera.position.copy(center).addScaledVector(new Vector3(...VIEWS.iso.dir).normalize(), radius / Math.sin(Math.PI * 35 / 360) * 1.15);
    controls.target.copy(center); controls.update();
  };
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = radius * .2; controls.maxDistance = radius * 30;
  home();

  let queued = false, frames = 0;
  const angle = new Spherical();
  const draw = () => { queued = false; r.render(scene, camera); canvas.dataset.frames = ++frames; }; // 測試用：畫了幾次
  const redraw = () => {
    angle.setFromVector3(camera.position.clone().sub(controls.target));
    canvas.dataset.view = `${angle.theta.toFixed(3)},${angle.phi.toFixed(3)},${angle.radius.toPrecision(4)}`; // 測試用：目前的角度與距離
    if (!queued) { queued = true; requestAnimationFrame(draw); }
  };
  controls.addEventListener('change', redraw);
  const fit = () => {
    const w = body.clientWidth, h = body.clientHeight;
    if (!w || !h) return;
    r.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); redraw();
  };

  // 下方工具列：檢視模式、背景、背面標紅、重設視角
  const pressed = (b, on) => b.setAttribute('aria-pressed', on);
  const group = (label: string, options: Record<string, string>, get: () => string, set: (k: string) => void) => {
    const btns = Object.entries(options).map(([k, text]) => {
      const b = el('button', { type: 'button', className: 'small', textContent: text });
      b.dataset.value = k;
      b.onclick = () => { set(k); for (const x of btns) pressed(x, x === b); apply(); };
      pressed(b, get() === k);
      return b;
    });
    const g = el('div', { className: 'm3seg', role: 'group' }, ...btns);
    g.setAttribute('aria-label', label);
    return el('div', { className: 'm3row m3tool' }, el('span', { className: 'm3k', textContent: label }), g);
  };
  const modes = group('檢視', { solid: '實體', wire: '線框', both: '實體＋線框' }, () => look.mode, k => { look.mode = k; store('m3mode', k); });
  const stages = group('背景', { light: '淺色', dark: '深色' }, stageName, k => { look.bg = k; store('m3stage', k); });
  const backBox = el('input', { type: 'checkbox', checked: look.back });
  backBox.onchange = () => { look.back = backBox.checked; apply(); };
  const backLabel = el('label', { className: 'm3row m3tool m3check', title: '模型的背面（內側或法線反了的面）畫成紅色，方便找破洞與翻面' }, backBox, el('span', { textContent: '背面標紅（檢查破面）' }));
  const wireNote = el('div', { className: 'm3row m3hint m3wire', textContent: '線框照三角面畫：平面上的四邊形對角線已省略，曲面上的四邊形仍會多一條對角線。' });

  /** 套用檢視設定 */
  function apply() {
    const s = STAGE[stageName()];
    for (const mat of mats) Object.assign(mat, { polygonOffset: look.mode === 'both', polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); // 實體＋線框：實體往後讓一點，線才不會閃
    r.setClearColor(s.bg, 1);
    const showWire = look.mode !== 'solid';
    if (showWire && !wires) wires = meshes.map(m => {
      const { geometry, scale } = edgesOf(m), o = extra(new LineSegments(geometry, lineMat));
      o.matrix.copy(m.matrixWorld).multiply(new Matrix4().makeScale(1 / scale, 1 / scale, 1 / scale));
      return o;
    });
    for (const w of wires ?? []) w.visible = showWire;
    if (wires) canvas.dataset.edges = wires.reduce((n, w) => n + w.geometry.attributes.position.count / 2, 0); // 測試用：畫了幾條邊
    // 只看線框：線跟背景對比；疊在實體上：線跟模型對比
    lineMat.color.setHex(look.mode === 'wire' ? s.line : darkModel ? STAGE.dark.line : STAGE.light.line);
    lineMat.opacity = look.mode === 'wire' ? .9 : .4;
    if (look.back && !backs) backs = overlay(m => new Mesh(m.geometry, backMat), 0);
    for (const b of backs ?? []) b.visible = look.back;
    if (look.mode === 'wire') camera.layers.disable(0); else camera.layers.enable(0); // 只看線框：模型本身不畫
    backLabel.hidden = look.mode === 'wire';
    wireNote.hidden = !showWire;
    canvas.dataset.mode = look.mode;
    redraw();
  }
  const ro = new ResizeObserver(fit); ro.observe(body); fit(); apply(); draw();
  const themeWatch = new MutationObserver(() => { if (!look.bg) { for (const b of stages.querySelectorAll('button')) pressed(b, b.dataset.value === stageName()); apply(); } });
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // 尺寸、三角面、體積
  const vol = stats.volume == null ? '不是封閉模型，無法計算'
    : stats.volume >= 1000 ? `${num(stats.volume / 1000)} cm³（${num(stats.volume)} mm³）` : `${num(stats.volume)} mm³`;
  const row = (label, value) => el('div', { className: 'm3row' }, el('span', { className: 'm3k', textContent: label }), el('span', { className: 'm3v', textContent: value }));
  const reset = el('button', { type: 'button', className: 'small', textContent: '重設視角' });
  reset.onclick = home;
  const bar = el('div', { className: 'm3stats' },
    el('div', { className: 'm3tools' }, modes, stages, backLabel, reset), wireNote,
    row('長 × 寬 × 高', dims(stats.size)), row('三角面', String(stats.triangles)), row('頂點', String(stats.vertices)), row('體積', vol),
    el('div', { className: 'm3row m3hint' }, el('span', { textContent: `格線每格 ${num(gap)} mm` }), el('span', { textContent: '座標軸：X 紅、Y 綠、Z 藍（朝上）' })));
  body.after(bar);
  onLeave(() => {
    ro.disconnect(); themeWatch.disconnect(); controls.dispose(); scene.remove(model.root);
    for (const h of [grid, axes]) { h.geometry.dispose(); h.material.dispose(); }
    lineMat.dispose(); backMat.dispose(); releaseEnvironment(r);
    r.dispose(); r.forceContextLoss(); bar.remove();
  });
}

/* ---------- 執行 ---------- */

/** 3D 動作的執行函式，介面跟其他動作一樣：(list, out, notes)。 */
/** 每個檔案的轉換：產出放進 out，提醒放進 notes，name() 取不重複的檔名 */
type Each = (it: Item, c: { out: [string, Blob][]; notes: string[]; name: (base: string) => string }) => Promise<void>;
export function modelJobs({ stopped, say }: Pick<JobContext, 'stopped' | 'say'>) {
  const each = (fn: Each) => async (list: Item[], out: [string, Blob][], notes: string[]) => {
    const used = new Set<string>();
    const name = (base: string) => { let n = base; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k})`; used.add(n.toLowerCase()); return n; };
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      $<HTMLProgressElement>('bar').value = i / list.length;
      say(`轉換中 ${i + 1} / ${list.length}`);
      await new Promise(r => setTimeout(r));
      try { await fn(it, { out, notes, name }); }
      catch (e: any) { if (!e.quiet) console.warn(e); notes.push(`${it.name} 轉換失敗：${e.message}`); }
    }
  };
  const write = async (it: Item, out: [string, Blob][], base: string, opt: { scale?: number; unit?: string }) => {
    const format = pick.m3format;
    for (const f of await exportModel(it.model, format, base, { ...opt, ascii: format === 'stl' && $('m3stl').value === 'ascii' })) out.push(f);
  };
  return {
    m3conv: each(async (it, { out, notes, name }) => {
      const same = it.name.toLowerCase().endsWith('.' + pick.m3format);
      await write(it, out, name(stem(it.name) + (same ? '_轉檔' : '')), {});
      if (pick.m3format === 'stl' || pick.m3format === 'ply' || pick.m3format === '3mf') {
        if (hasTexture(it.model.root)) notes.push(`${it.name}：${OUT_FORMATS[pick.m3format]} 不存貼圖，只保留形狀`);
      }
    }),
    m3size: each(async (it, { out, notes, name }) => {
      const pct = +$('m3scale').value, conv = $('m3unit').value;
      if (!(pct > 0)) throw Object.assign(new Error('縮放比例要大於 0'), { quiet: true });
      const scale = pct / 100 * (conv === 'mm2in' ? 1 / 25.4 : conv === 'in2mm' ? 25.4 : 1);
      const tag = [pct !== 100 && `${num(pct)}%`, conv === 'mm2in' && 'inch', conv === 'in2mm' && 'mm'].filter(Boolean).join('_') || '縮放';
      await write(it, out, name(`${stem(it.name)}_${tag}`), { scale, unit: conv === 'mm2in' ? 'inch' : 'mm' });
      notes.push(`${it.name}：${dims(it.stats.size).replace(' mm', '')} → ${it.stats.size.map(v => num(v * scale)).join(' × ')}${conv === 'mm2in' ? ' inch' : ' mm'}`);
    }),
    m3img: each(async (it, { out, notes, name }) => {
      const views = [...document.querySelectorAll<HTMLInputElement>('input[name=m3view]:checked')].map(i => i.value);
      if (!views.length) throw Object.assign(new Error('請至少勾選一個角度'), { quiet: true });
      const shots = await renderViews(it.model, { views, size: +$('m3px').value, transparent: $('m3bg').value === 'clear' });
      const base = name(stem(it.name));
      if ($('m3out').value === 'pdf') {
        const pdf = await PDFDocument.create();
        for (const s of shots) {
          const png = await pdf.embedPng(await s.blob.arrayBuffer());
          const page = pdf.addPage([png.width * .75, png.height * .75]);
          page.drawImage(png, { x: 0, y: 0, width: png.width * .75, height: png.height * .75 });
        }
        out.push([`${base}.pdf`, new Blob([await pdf.save() as BlobPart], { type: 'application/pdf' })]);
      } else for (const s of shots) out.push([`${base}_${VIEW_NAME[s.view]}.png`, s.blob]);
      if (views.length && $('m3bg').value === 'clear' && $('m3out').value === 'pdf') notes.push('PDF 的透明背景會以白色顯示');
    }),
  };
}

const hasTexture = root => { let t = false; root.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) if (m?.map) t = true; }); return t; };
