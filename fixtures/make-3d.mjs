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
