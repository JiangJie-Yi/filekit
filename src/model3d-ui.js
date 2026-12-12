// 3D 模型在畫面上的部分：清單載入、右側可旋轉的預覽、各動作的執行。
import { PerspectiveCamera, WebGLRenderer, GridHelper, AxesHelper, Box3, Vector3, Spherical } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PDFDocument } from 'pdf-lib';
import { MODEL_EXT, OUT_FORMATS, loadModel, measure, exportModel, renderViews, stage, VIEWS } from './model3d.js';
import { framePreview } from './preview.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const stem = name => name.replace(/\.[^.]+$/, '') || name;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* 無痕模式 */ } return null; };
const num = n => String(+(Math.abs(n) >= 1000 ? n.toFixed(1) : n.toPrecision(4)));
const dims = s => `${s.map(num).join(' × ')} mm`;

export const modelKind = f => MODEL_EXT.test(f.name) ? 'model' : null;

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
export function setupModelOptions(redraw) {
  $('m3formats').replaceChildren(...Object.entries(OUT_FORMATS).map(([k, label]) => {
    const input = el('input', { type: 'radio', name: 'm3format', value: k, checked: k === pick.m3format });
    input.onchange = () => { pick.m3format = k; store('m3format', k); redraw(); };
    return el('label', {}, input, el('span', { textContent: label }));
  }));
  const saved = (store('m3views') ?? 'front,side,top,iso').split(',');
  $('m3views').replaceChildren(...Object.entries(VIEW_NAME).map(([k, label]) => {
    const input = el('input', { type: 'checkbox', name: 'm3view', value: k, checked: saved.includes(k) });
    input.onchange = () => { store('m3views', [...document.querySelectorAll('input[name=m3view]:checked')].map(i => i.value).join(',')); redraw(); };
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
export const modelLabel = action => ({ m3conv: OUT_FORMATS[pick.m3format], m3img: '圖片', m3size: '縮放' })[action];

/** 同一批放進來的附屬檔（MTL、貼圖、.bin），用檔名找。 */
const finder = items => name => items.find(x => x.file && x.name.toLowerCase() === name)?.file ?? null;

/** 加進清單時：讀模型、量尺寸、畫縮圖。items：整份清單（找附屬檔用）。 */
export async function loadModel3d(it, items, done) {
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
  } catch (e) {
    if (!e.quiet) console.warn(e);
    it.error = e.message;
  }
  it.loading = false;
  if (!it.gone) done();
}

/* ---------- 預覽：拖曳旋轉、滾輪縮放、格線與座標軸 ---------- */

/** 格線每格的間距：1、2、5 的倍數，大約分 10 格。 */
const step = span => { const p = 10 ** Math.floor(Math.log10(span / 10)); return [1, 2, 5, 10].map(k => k * p).find(s => span / s <= 12); };

export function showModel(it, meta) {
  const { body, onLeave } = framePreview(it.name, meta);
  if (it.error || !it.model) return body.append(el('p', { className: 'pv-empty', textContent: it.error ?? '讀取中…' }));
  body.classList.add('m3');
  let r;
  try { r = new WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { console.warn(e); return body.append(el('p', { className: 'pv-empty', textContent: '瀏覽器無法使用 3D 繪圖（WebGL）' })); }
  const canvas = r.domElement;
  canvas.className = 'm3canvas';
  canvas.setAttribute('aria-label', `${it.name} 的 3D 預覽，拖曳旋轉、滾輪縮放`);
  r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  body.append(canvas);

  const { model, stats } = it, box = new Box3().setFromObject(model.root);
  const center = box.getCenter(new Vector3()), radius = Math.max(box.getSize(new Vector3()).length() / 2, 1e-6);
  const camera = new PerspectiveCamera(35, 1, radius / 100, radius * 100);
  const scene = stage(model, camera);
  // 格線鋪在模型底下（XY 平面），座標軸放在模型的角落
  const span = Math.max(stats.size[0], stats.size[1], radius) * 2, gap = step(span), cells = Math.ceil(span / gap);
  const grid = new GridHelper(cells * gap, cells, 0x2f8f6b, 0x9aa8a1);
  grid.rotation.x = Math.PI / 2;
  grid.position.set(Math.round(center.x / gap) * gap, Math.round(center.y / gap) * gap, box.min.z);
  const axes = new AxesHelper(Math.max(...stats.size) * .6 || radius);
  axes.position.copy(box.min);
  scene.add(grid, axes);

  camera.up.set(0, 0, 1);
  const home = () => {
    camera.position.copy(center).addScaledVector(new Vector3(...VIEWS.iso.dir).normalize(), radius / Math.sin(Math.PI * 35 / 360) * 1.15);
    controls.target.copy(center); controls.update();
  };
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = radius * .2; controls.maxDistance = radius * 30;
  home();

  let queued = false;
  const angle = new Spherical();
  const draw = () => { queued = false; r.render(scene, camera); };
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
  const ro = new ResizeObserver(fit); ro.observe(body); fit(); redraw(); draw();

  // 下方資訊列：尺寸、三角面、體積
  const vol = stats.volume == null ? '不是封閉模型，無法計算'
    : stats.volume >= 1000 ? `${num(stats.volume / 1000)} cm³（${num(stats.volume)} mm³）` : `${num(stats.volume)} mm³`;
  const row = (label, value) => el('div', { className: 'm3row' }, el('span', { className: 'm3k', textContent: label }), el('span', { className: 'm3v', textContent: value }));
  const reset = el('button', { type: 'button', className: 'small', textContent: '重設視角' });
  reset.onclick = home;
  const bar = el('div', { className: 'm3stats' },
    row('長 × 寬 × 高', dims(stats.size)), row('三角面', String(stats.triangles)), row('頂點', String(stats.vertices)), row('體積', vol),
    el('div', { className: 'm3row m3hint' }, el('span', { textContent: `格線每格 ${num(gap)} mm` }), el('span', { textContent: '座標軸：X 紅、Y 綠、Z 藍（朝上）' })), reset);
  body.after(bar);
  onLeave(() => {
    ro.disconnect(); controls.dispose(); scene.remove(model.root);
    for (const h of [grid, axes]) { h.geometry.dispose(); h.material.dispose(); }
    r.dispose(); r.forceContextLoss(); bar.remove();
  });
}

/* ---------- 執行 ---------- */

/** 3D 動作的執行函式，介面跟其他動作一樣：(list, out, notes)。 */
export function modelJobs({ stopped, say }) {
  const each = fn => async (list, out, notes) => {
    const used = new Set();
    const name = base => { let n = base; for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} (${k})`; used.add(n.toLowerCase()); return n; };
    for (const [i, it] of list.entries()) {
      if (stopped()) return;
      $('bar').value = i / list.length;
      say(`轉換中 ${i + 1} / ${list.length}`);
      await new Promise(r => setTimeout(r));
      try { await fn(it, { out, notes, name }); }
      catch (e) { if (!e.quiet) console.warn(e); notes.push(`${it.name} 轉換失敗：${e.message}`); }
    }
  };
  const write = async (it, out, base, opt) => {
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
      const views = [...document.querySelectorAll('input[name=m3view]:checked')].map(i => i.value);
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
        out.push([`${base}.pdf`, new Blob([await pdf.save()], { type: 'application/pdf' })]);
      } else for (const s of shots) out.push([`${base}_${VIEW_NAME[s.view]}.png`, s.blob]);
      if (views.length && $('m3bg').value === 'clear' && $('m3out').value === 'pdf') notes.push('PDF 的透明背景會以白色顯示');
    }),
  };
}

const hasTexture = root => { let t = false; root.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) if (m?.map) t = true; }); return t; };
