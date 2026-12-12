// 3D 模型核心：讀入、量尺寸、轉格式、渲染成圖片。介面在 model3d-ui.js。
// 內部一律用「Z 軸朝上、單位 mm」（3D 列印的習慣）：glTF（Y 朝上、公尺）、OBJ、FBX（Y 朝上）讀入時轉過來，輸出時再轉回去。
import {
  Group, Mesh, MeshStandardMaterial, Color, Box3, Vector3, Matrix4, BufferGeometry, BufferAttribute, Float32BufferAttribute,
  LoadingManager, Scene, WebGLRenderer, OrthographicCamera, HemisphereLight, DirectionalLight, SRGBColorSpace, DoubleSide, PMREMGenerator,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { PLYExporter } from 'three/examples/jsm/exporters/PLYExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { unzipSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
import JSZip from 'jszip';
import { ext } from '../../shared/dom';

export const MODEL_EXT = /\.(stl|obj|glb|gltf|ply|3mf|fbx)$/i;
export const OUT_FORMATS = { stl: 'STL', obj: 'OBJ', glb: 'GLB', gltf: 'glTF', ply: 'PLY', '3mf': '3MF' };
const Y_UP = /^(gltf|glb|obj|fbx)$/; // 這些格式慣用 Y 軸朝上
const MM_PER = { micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }; // 3MF 的單位
const BASE = 0x7fbf9f; // 沒有材質時的顏色：介面的淺綠

const base = (name: string) => decodeURI(name).split(/[\\/]/).pop().toLowerCase();
const fail = (text: string) => Object.assign(new Error(text), { quiet: true });

/** 等外部貼圖都讀完（或失敗）；沒有要讀的就馬上好。 */
function watch(manager) {
  let busy = 0, wake = null;
  const start = manager.itemStart.bind(manager), end = manager.itemEnd.bind(manager), error = manager.itemError.bind(manager);
  manager.itemStart = u => { busy++; start(u); };
  manager.itemEnd = u => { end(u); if (--busy <= 0) wake?.(); };
  manager.itemError = u => { error(u); };
  return () => new Promise<void>(ok => {
    if (busy <= 0) return ok();
    wake = ok; setTimeout(ok, 15000); // 再久就不等了
  });
}

/**
 * 讀入一個 3D 檔。find(name)：用檔名找一起放進來的附屬檔（MTL、貼圖、.bin），找不到回傳 null。
 * 回傳 { root, format, missing }：root 是 Z 朝上、mm 單位的 Group；missing 是找不到的附屬檔名。
 */
/** 讀好的模型；three 沒有裝型別，root（three 的 Group）只能當 any */
interface Model { root: any; format: string; missing: string[]; open?: boolean }

export async function loadModel(file: File, find: (name: string) => Blob | null = () => null): Promise<Model> {
  const format = ext(file.name), urls: string[] = [], missing = new Set<string>();
  const manager = new LoadingManager();
  // 只讀本機檔案：附屬檔換成 blob 網址，找不到的一律不連網
  manager.setURLModifier(url => {
    if (/^(blob|data):/.test(url)) return url;
    const f = find(base(url));
    if (!f) { missing.add(base(url)); return 'data:,'; }
    const u = URL.createObjectURL(f); urls.push(u); return u;
  });
  const settle = watch(manager);
  const buf = await file.arrayBuffer();
  let obj, unit = 1;
  try {
    if (format === 'stl') obj = new Mesh(new STLLoader().parse(buf));
    else if (format === 'ply') obj = new Mesh(new PLYLoader().parse(buf));
    else if (format === 'obj') {
      const text = new TextDecoder().decode(buf), loader = new OBJLoader(manager);
      const libs = [...text.matchAll(/^\s*mtllib\s+(.+?)\s*$/gm)].map(m => m[1]);
      for (const lib of libs) {
        const f = find(base(lib));
        if (!f) { missing.add(base(lib)); continue; }
        const mats = new MTLLoader(manager).parse(await f.text(), '');
        mats.preload();
        loader.setMaterials(mats);
      }
      obj = loader.parse(text);
    } else if (format === 'gltf' || format === 'glb') {
      const gltf = await new Promise<any>((ok, no) => new GLTFLoader(manager).parse(buf, '', ok, no)); // three 沒有型別
      obj = gltf.scene; unit = 1000;
    } else if (format === '3mf') {
      obj = new ThreeMFLoader(manager).parse(buf);
      try { // three 的 3MF 讀入沒管單位：自己看 <model unit="…">
        const files = unzipSync(new Uint8Array(buf), { filter: f => /\.model$/i.test(f.name) });
        const name = Object.keys(files).find(n => /^3D\//i.test(n)) ?? Object.keys(files)[0];
        unit = MM_PER[strFromU8(files[name]).match(/<model[^>]*\bunit="(\w+)"/)?.[1]] ?? 1;
      } catch { /* 讀不到就當 mm */ }
    } else if (format === 'fbx') {
      obj = new FBXLoader(manager).parse(buf, '');
      // FBX 的 UnitScaleFactor 是「一單位幾公分」，沒寫就是公分（FBX 預設）；Z 朝上的檔案 three 已先轉成 Y 朝上
      const cm = +obj.userData.unitScaleFactor;
      unit = (cm > 0 ? cm : 1) * 10;
    }
    else throw fail('不支援這種 3D 格式');
  } catch (e: any) {
    for (const u of urls) URL.revokeObjectURL(u);
    if (e.quiet) throw e;
    console.warn(e);
    throw fail('無法讀取，檔案可能損壞或格式不支援');
  }
  await settle();
  for (const u of urls) URL.revokeObjectURL(u);
  const root = new Group();
  root.add(obj);
  if (Y_UP.test(format)) obj.rotation.x = Math.PI / 2; // Y 朝上 → Z 朝上
  obj.scale.multiplyScalar(unit);
  let meshes = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    if (o.geometry.attributes.position?.count >= 3) meshes++;
    const g = o.geometry;
    if (!g.attributes.normal || format === 'stl') g.computeVertexNormals(); // STL 常把法線寫成 0，自己算
    if (!o.material || format === 'stl' || format === 'ply') {
      o.material = new MeshStandardMaterial({ color: BASE, roughness: .65, metalness: .05, vertexColors: !!g.attributes.color });
    }
  });
  if (!meshes) throw fail('這個檔案裡沒有可以顯示的模型');
  root.updateMatrixWorld(true);
  return { root, format, missing: [...missing] };
}

/* ---------- 量尺寸 ---------- */

/** 每個網格烘焙好位置（Z 朝上、mm）的頂點與三角形；weld：同位置的頂點合併。 */
function triangles(root) {
  root.updateMatrixWorld(true);
  const out = [], v = new Vector3();
  root.traverse(o => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const keys = new Map(), points = [], map = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const k = `${Math.round(v.x * 1e4) || 0},${Math.round(v.y * 1e4) || 0},${Math.round(v.z * 1e4) || 0}`; // || 0：-0 跟 0 算同一點
      let n = keys.get(k);
      if (n === undefined) { n = points.length / 3; keys.set(k, n); points.push(v.x, v.y, v.z); }
      map[i] = n;
    }
    const count = idx ? idx.count : pos.count, tris = new Uint32Array(count - count % 3);
    for (let i = 0; i < tris.length; i++) tris[i] = map[idx ? idx.getX(i) : i];
    out.push({ points: new Float64Array(points), tris, flip: o.matrixWorld.determinant() < 0 });
  });
  return out;
}

/**
 * 長寬高（mm）、三角面數、頂點數（同位置算一個），封閉模型才算體積（mm³）。
 * 「封閉」：每條邊剛好被兩個面共用，而且方向相反。
 */
export function measure(root) {
  const box = new Box3().setFromObject(root), size = box.getSize(new Vector3());
  let tris = 0, verts = 0, volume = 0, closed = true;
  for (const m of triangles(root)) {
    const n = m.tris.length / 3;
    tris += n; verts += m.points.length / 3;
    const edges = new Map();
    let vol = 0;
    const p = m.points;
    for (let t = 0; t < n; t++) {
      const a = m.tris[t * 3], b = m.tris[t * 3 + 1], c = m.tris[t * 3 + 2];
      if (a === b || b === c || a === c) continue; // 退化的三角形不影響封閉
      for (const [i, j] of [[a, b], [b, c], [c, a]]) { const k = i * 4294967296 + j; edges.set(k, (edges.get(k) ?? 0) + 1); }
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2], p[c * 3], p[c * 3 + 1], p[c * 3 + 2]];
      vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    }
    if (!n) continue;
    for (const [k, cnt] of edges) {
      const i = Math.floor(k / 4294967296), j = k % 4294967296;
      if (cnt !== 1 || edges.get(j * 4294967296 + i) !== 1) { closed = false; break; }
    }
    volume += (m.flip ? -vol : vol) / 6;
  }
  return { size: [size.x, size.y, size.z], min: box.min.toArray(), triangles: tris, vertices: verts, closed: closed && tris > 0, volume: closed && tris > 0 ? Math.round(Math.abs(volume) * 1000) / 1000 : null }; // 取到 0.001 mm³：去掉 float32 來回轉的誤差
}

/* ---------- 輸出 ---------- */

const yUp = new Matrix4().makeRotationX(-Math.PI / 2); // Z 朝上 → Y 朝上

/** 把每個網格的位置烘進頂點，再乘上 extra（縮放、換軸）。回傳新的 Group，材質沿用。 */
function baked(root, extra) {
  root.updateMatrixWorld(true);
  const group = new Group();
  root.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
    for (const k of ['skinIndex', 'skinWeight']) g.deleteAttribute(k);
    g.applyMatrix4(new Matrix4().multiplyMatrices(extra, o.matrixWorld));
    if (extra.determinant() * o.matrixWorld.determinant() < 0) flipWinding(g);
    const m = new Mesh(g, o.material); m.name = o.name;
    group.add(m);
  });
  group.updateMatrixWorld(true);
  return group;
}

function flipWinding(g) {
  if (g.index) { const a = g.index.array; for (let i = 0; i + 2 < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]]; return; }
  for (const attr of Object.values(g.attributes) as any[]) { // three 沒有型別
    const s = attr.itemSize, a = attr.array;
    for (let i = 0; i + 2 < attr.count; i += 3) for (let k = 0; k < s; k++) [a[(i + 1) * s + k], a[(i + 2) * s + k]] = [a[(i + 2) * s + k], a[(i + 1) * s + k]];
  }
}

const fixed = (n: number) => String(+n.toFixed(6));

/** 最基本的 3MF：每個網格一個物件，頂點合併，單位寫在 <model unit>。 */
async function write3mf(root, factor, unit) {
  const objs = triangles(root).filter(m => m.tris.length);
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>',
    `<model unit="${unit}" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">`,
    '<metadata name="Application">FileKit</metadata>', '<resources>'];
  objs.forEach((m, i) => {
    xml.push(`<object id="${i + 1}" type="model"><mesh><vertices>`);
    const p = m.points;
    for (let k = 0; k < p.length; k += 3) xml.push(`<vertex x="${fixed(p[k] * factor)}" y="${fixed(p[k + 1] * factor)}" z="${fixed(p[k + 2] * factor)}"/>`);
    xml.push('</vertices><triangles>');
    for (let k = 0; k < m.tris.length; k += 3) {
      const [a, b, c] = m.flip ? [m.tris[k], m.tris[k + 2], m.tris[k + 1]] : [m.tris[k], m.tris[k + 1], m.tris[k + 2]];
      if (a !== b && b !== c && a !== c) xml.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
    xml.push('</triangles></mesh></object>');
  });
  xml.push('</resources><build>', ...objs.map((_, i) => `<item objectid="${i + 1}"/>`), '</build></model>');
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
  z.file('3D/3dmodel.model', xml.join('\n'));
  return z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'model/3mf' });
}

/** 貼圖存成 PNG。 */
async function texturePng(tex) {
  const img = tex?.image;
  if (!img?.width) return null;
  const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
  c.getContext('2d').drawImage(img, 0, 0);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}

/** OBJ ＋ MTL（顏色、貼圖）。回傳 [[檔名, Blob]…]。 */
async function writeObj(group, name) {
  const lib = name.replace(/\s+/g, '_'); // mtllib、map_Kd 遇到空白，很多軟體會讀錯
  const lines = [`# FileKit`, `mtllib ${lib}.mtl`], mtl = ['# FileKit'], files = [];
  const mats = new Map(); let vOff = 1, tOff = 1, nOff = 1;
  const matName = async m => {
    if (mats.has(m)) return mats.get(m);
    const id = `mat${mats.size + 1}`; mats.set(m, id);
    const c = (m.color ?? new Color(BASE)).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    mtl.push('', `newmtl ${id}`, `Kd ${fixed(c.r)} ${fixed(c.g)} ${fixed(c.b)}`, 'Ka 0 0 0', 'Ks 0.1 0.1 0.1', `d ${fixed(m.opacity ?? 1)}`, 'illum 2');
    const png = await texturePng(m.map);
    if (png) { const f = `${lib}_${id}.png`; files.push([f, png]); mtl.push(`map_Kd ${f}`); }
    return id;
  };
  for (const [i, mesh] of group.children.entries()) {
    const g = mesh.geometry, pos = g.attributes.position, uv = g.attributes.uv, nor = g.attributes.normal;
    lines.push(`o ${(mesh.name || `part${i + 1}`).replace(/\s+/g, '_')}`);
    for (let k = 0; k < pos.count; k++) lines.push(`v ${fixed(pos.getX(k))} ${fixed(pos.getY(k))} ${fixed(pos.getZ(k))}`);
    if (uv) for (let k = 0; k < uv.count; k++) lines.push(`vt ${fixed(uv.getX(k))} ${fixed(uv.getY(k))}`);
    if (nor) for (let k = 0; k < nor.count; k++) lines.push(`vn ${fixed(nor.getX(k))} ${fixed(nor.getY(k))} ${fixed(nor.getZ(k))}`);
    const at = k => g.index ? g.index.getX(k) : k;
    const ref = k => { const v = at(k); return `${v + vOff}${uv || nor ? `/${uv ? v + tOff : ''}` : ''}${nor ? `/${v + nOff}` : ''}`; };
    const total = g.index ? g.index.count : pos.count;
    const groups = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const gr of groups) {
      const m = Array.isArray(mesh.material) ? mesh.material[gr.materialIndex] : mesh.material;
      lines.push(`usemtl ${await matName(m)}`);
      const end = Math.min(total, gr.start + gr.count);
      for (let k = gr.start; k + 2 < end; k += 3) lines.push(`f ${ref(k)} ${ref(k + 1)} ${ref(k + 2)}`);
    }
    vOff += pos.count; if (uv) tOff += uv.count; if (nor) nOff += nor.count;
  }
  return [[`${name}.obj`, new Blob([lines.join('\n') + '\n'], { type: 'text/plain' })], [`${lib}.mtl`, new Blob([mtl.join('\n') + '\n'], { type: 'text/plain' })], ...files];
}

/**
 * 轉成指定格式。opt：{ scale（倍數，預設 1）、unit（輸出數字的單位 'mm'｜'inch'，3MF 會寫進檔案）、ascii（STL 用文字格式） }。
 * 回傳 [[檔名, Blob]…]，OBJ 會附 MTL 與貼圖。
 */
export async function exportModel(model: Model, format: string, name: string, { scale = 1, unit = 'mm', ascii = false }: { scale?: number; unit?: string; ascii?: boolean } = {}) {
  const mmPerUnit = unit === 'inch' ? 25.4 : 1; // 輸出數字代表的 mm
  if (format === '3mf') return [[`${name}.3mf`, await write3mf(model.root, scale, unit === 'inch' ? 'inch' : 'millimeter')]];
  const glb = format === 'glb' || format === 'gltf';
  const k = glb ? scale * mmPerUnit / 1000 : scale; // glTF 一律是公尺
  const s = new Matrix4().makeScale(k, k, k);
  const extra = Y_UP.test(format) ? new Matrix4().multiplyMatrices(yUp, s) : s;
  const group = baked(model.root, extra);
  if (format === 'stl') {
    const data = new STLExporter().parse(group, { binary: !ascii });
    return [[`${name}.stl`, new Blob([data], { type: 'model/stl' })]];
  }
  if (format === 'ply') {
    const data = await new Promise<ArrayBuffer>(ok => new PLYExporter().parse(group, ok, { binary: true, littleEndian: true }));
    return [[`${name}.ply`, new Blob([data], { type: 'application/octet-stream' })]];
  }
  if (format === 'obj') return writeObj(group, name);
  if (glb) {
    const data = await new GLTFExporter().parseAsync(group, { binary: format === 'glb', onlyVisible: false });
    return [[`${name}.${format}`, format === 'glb' ? new Blob([data], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(data)], { type: 'model/gltf+json' })]];
  }
  throw fail('不支援輸出這種格式');
}

/* ---------- 畫面：場景、渲染成圖片 ---------- */

const envs = new WeakMap(); // 每個畫布各一份環境光（綁在 WebGL 上，不能共用）

/** 室內環境光：金屬、深色的 PBR 材質（常見於 GLB）沒有它會整個發黑。 */
function environment(renderer) {
  let tex = envs.get(renderer);
  if (!tex) {
    const pmrem = new PMREMGenerator(renderer), room = new RoomEnvironment();
    tex = pmrem.fromScene(room, .04).texture;
    room.dispose(); pmrem.dispose();
    envs.set(renderer, tex);
  }
  return tex;
}
export const releaseEnvironment = renderer => { envs.get(renderer)?.dispose(); envs.delete(renderer); };

/** 把模型放進有燈光的場景：環境光＋半球光，再加一盞跟著相機走的燈，任何角度都看得清楚。 */
export function stage(model: Model, camera, renderer?) {
  const scene = new Scene();
  scene.add(model.root, new HemisphereLight(0xffffff, 0x556b60, 1.1), camera);
  if (renderer) { scene.environment = environment(renderer); scene.environmentIntensity = .8; }
  const sun = new DirectionalLight(0xffffff, 1.9);
  sun.position.set(.5, 1, 1.5);
  camera.add(sun);
  model.root.traverse(o => { if (o.isMesh && model.open) for (const m of [o.material].flat()) m.side = DoubleSide; });
  return scene;
}

export const VIEWS = {
  front: { dir: [0, -1, 0], up: [0, 0, 1] },
  side: { dir: [1, 0, 0], up: [0, 0, 1] },
  top: { dir: [0, 0, 1], up: [0, 1, 0] },
  iso: { dir: [1, -1, 0.8], up: [0, 0, 1] },
};

/** 正交相機對準模型，畫面剛好塞滿（留一點邊）。 */
function aim(camera, root, view: string, aspect = 1) {
  const box = new Box3().setFromObject(root), c = box.getCenter(new Vector3()), r = Math.max(box.getSize(new Vector3()).length() / 2, 1e-6);
  const { dir, up } = VIEWS[view];
  camera.up.fromArray(up);
  camera.position.copy(c).addScaledVector(new Vector3().fromArray(dir).normalize(), r * 4);
  camera.lookAt(c); camera.updateMatrixWorld(true);
  const inv = camera.matrixWorldInverse, p = new Vector3();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  let w = (x1 - x0) * 1.08 || r, h = (y1 - y0) * 1.08 || r;
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  Object.assign(camera, { left: cx - w / 2, right: cx + w / 2, top: cy + h / 2, bottom: cy - h / 2, near: r * .5, far: r * 8 });
  camera.updateProjectionMatrix();
}

let shooter = null; // 出圖用的畫布：重複使用，不要一直開新的 WebGL
function renderer() {
  if (!shooter) {
    const canvas = document.createElement('canvas');
    try { shooter = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); }
    catch (e) { console.warn(e); throw fail('瀏覽器無法使用 3D 繪圖（WebGL）'); }
    canvas.addEventListener('webglcontextlost', () => { envs.delete(shooter); shooter = null; });
  }
  return shooter;
}

/**
 * 渲染成 PNG。opt：{ views: ['front'…]、size（像素）、transparent（透明背景） }。
 * 回傳 [{ view, blob, canvas }]，canvas 是畫好的複本（給縮圖、PDF 用）。
 */
export async function renderViews(model: Model, { views = ['iso'], size = 1024, transparent = false }: { views?: string[]; size?: number; transparent?: boolean } = {}) {
  const r = renderer(), camera = new OrthographicCamera(), home = model.root.parent; // 預覽也在用同一個模型，畫完放回去
  const scene = stage(model, camera, r);
  r.setPixelRatio(1); r.setSize(size, size, false);
  r.setClearColor(0xffffff, transparent ? 0 : 1);
  const out = [];
  for (const view of views) {
    aim(camera, model.root, view);
    r.render(scene, camera);
    const copy = Object.assign(document.createElement('canvas'), { width: size, height: size });
    copy.getContext('2d').drawImage(r.domElement, 0, 0);
    out.push({ view, canvas: copy, blob: await new Promise<Blob>(ok => copy.toBlob(ok, 'image/png')) });
  }
  scene.remove(model.root);
  home?.add(model.root);
  return out;
}

export { Box3, Vector3 };
