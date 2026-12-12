// 3D 測試素材：用程式產生立方體（20 mm）與四面體（30×20×10 mm），面都朝外、逆時針。
const corner = i => [i & 1, i >> 1 & 1, i >> 2 & 1].map(v => v * 20);
const QUADS = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
export const CUBE = { points: Array.from({ length: 8 }, (_, i) => corner(i)), tris: QUADS.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]) };
export const TETRA = { points: [[0, 0, 0], [30, 0, 0], [0, 20, 0], [0, 0, 10]], tris: [[0, 2, 1], [0, 3, 2], [0, 1, 3], [1, 2, 3]] };
/** 少了上面兩個三角形：不封閉 */
export const OPEN = { points: CUBE.points, tris: CUBE.tris.filter((_, i) => i !== 2 && i !== 3) };

export function asciiStl({ points, tris }, name = 'model') {
  const v = i => `      vertex ${points[i].join(' ')}`;
  return Buffer.from(`solid ${name}\n${tris.map(t => `  facet normal 0 0 0\n    outer loop\n${t.map(v).join('\n')}\n    endloop\n  endfacet`).join('\n')}\nendsolid ${name}\n`);
}

export function binaryStl({ points, tris }) {
  const b = Buffer.alloc(84 + tris.length * 50);
  b.write('FileKit test', 0); b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, k) => t.forEach((i, j) => points[i].forEach((c, a) => b.writeFloatLE(c, 84 + k * 50 + 12 + j * 12 + a * 4))));
  return b;
}

/** 10×10×10 的 OBJ 方塊，每面貼同一張圖；附 MTL。 */
export function texturedObj() {
  const pts = Array.from({ length: 8 }, (_, i) => [i & 1, i >> 1 & 1, i >> 2 & 1].map(v => v * 10));
  const obj = ['mtllib box.mtl', ...pts.map(p => `v ${p.join(' ')}`), 'vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1', 'usemtl wood',
    ...QUADS.map(q => `f ${q.map((v, k) => `${v + 1}/${k + 1}`).join(' ')}`)].join('\n');
  return { obj: Buffer.from(obj + '\n'), mtl: Buffer.from('newmtl wood\nKd 1 1 1\nmap_Kd textures/wood.png\n') };
}

/** 最小的 ASCII FBX：邊長 20 單位的方塊（四邊形面）。unit：UnitScaleFactor（一單位幾公分），不給就不寫。 */
export function cubeFbx(unit) {
  const verts = CUBE.points.flat().join(',');
  const idx = QUADS.flatMap(q => [q[0], q[1], q[2], ~q[3]]).join(',');
  return Buffer.from(`; FBX 7.3.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7300
}
GlobalSettings:  {
	Version: 1000${unit == null ? '' : `
	Properties70:  {
		P: "UnitScaleFactor", "double", "Number", "",${unit}
	}`}
}
Objects:  {
	Geometry: 1000, "Geometry::cube", "Mesh" {
		Vertices: *24 {
			a: ${verts}
		}
		PolygonVertexIndex: *24 {
			a: ${idx}
		}
		GeometryVersion: 124
	}
	Model: 2000, "Model::cube", "Mesh" {
		Version: 232
		Properties70:  {
		}
	}
}
Connections:  {
	C: "OO",1000,2000
	C: "OO",2000,0
}
`);
}

/** 經緯球：rows × cols 格，每格兩個三角形（兩極的三角形退化成線，量封閉時會略過）。r：半徑。 */
export function sphere(rows, cols, r = 50) {
  const points = [], tris = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const a = Math.PI * i / rows, b = 2 * Math.PI * j / cols;
    points.push([r * Math.sin(a) * Math.cos(b), r * Math.sin(a) * Math.sin(b), r * Math.cos(a)]);
  }
  const at = (i, j) => i * (cols + 1) + j;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) tris.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
  return { points, tris };
}

/** 最小的 GLB：一個網格、一個材質（預設是黑色金屬，深色背景上最難看清楚）。點的單位是 mm，寫進檔案換成公尺。 */
export function glb({ points, tris }, { color = [.02, .02, .02, 1], metallic = 1, roughness = .35 } = {}) {
  const pos = Buffer.alloc(points.length * 12), idx = Buffer.alloc(tris.length * 12);
  points.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v / 1000, i * 12 + k * 4)));
  tris.flat().forEach((v, i) => idx.writeUInt32LE(v, i * 4));
  const axis = k => points.map(p => p[k] / 1000);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: color, metallicFactor: metallic, roughnessFactor: roughness } }],
    buffers: [{ byteLength: pos.length + idx.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: points.length, type: 'VEC3', min: [0, 1, 2].map(k => Math.min(...axis(k))), max: [0, 1, 2].map(k => Math.max(...axis(k))) },
      { bufferView: 1, componentType: 5125, count: tris.length * 3, type: 'SCALAR' },
    ],
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
  const bin = Buffer.concat([pos, idx]);
  const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (b, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.write(type, 4); return Buffer.concat([h, b]); };
  return Buffer.concat([head, chunk(text, 'JSON'), chunk(bin, 'BIN\0')]);
}
