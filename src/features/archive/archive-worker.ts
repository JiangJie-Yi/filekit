// 在背景執行 7-Zip，壓縮或解壓縮時畫面不會卡住。
import SevenZip from '7z-wasm/7zz.es6.js';

let wasmBinary: ArrayBuffer;
const NO_PASSWORD = '-p\u0001'; // 沒給密碼時也要帶 -p，否則 7-Zip 會停下來等鍵盤輸入

interface InFile { path: string; data: ArrayBuffer | Uint8Array }

async function run(args: string[], files: InFile[], cwd = '/') {
  const out: string[] = [];
  const z = await SevenZip({ wasmBinary, print: t => out.push(t), printErr: t => out.push(t), locateFile: f => f });
  const FS = z.FS;
  const mkdirs = path => {
    const parts = path.split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) { const d = '/' + parts.slice(0, i).join('/'); if (!FS.analyzePath(d).exists) FS.mkdir(d); }
  };
  for (const d of ['/in', '/out']) mkdirs(d);
  for (const f of files) { mkdirs(f.path.replace(/\/[^/]*$/, '')); FS.writeFile(f.path, new Uint8Array(f.data)); }
  FS.chdir(cwd);
  let code = 0;
  try { code = z.callMain(args) ?? 0; }
  catch (e) { const x = e as { status?: unknown; message?: string }; code = typeof x?.status === 'number' ? x.status : 2; if (!out.length) out.push(String(x?.message ?? e)); }
  return { FS, code, log: out.join('\n') };
}

function collect(FS, dir) {
  const files: { path: string; data: Uint8Array }[] = [];
  const walk = d => {
    for (const name of FS.readdir(d)) {
      if (name === '.' || name === '..') continue;
      const p = `${d}/${name}`, st = FS.stat(p);
      if (FS.isDir(st.mode)) walk(p);
      else files.push({ path: p.slice(dir.length + 1), data: FS.readFile(p) });
    }
  };
  walk(dir);
  return files;
}

const locked = log => /Wrong password|Can not open encrypted archive|Data Error in encrypted file/i.test(log);
const clean = log => log.split('\n').filter(l => /ERROR|Error|error/.test(l)).slice(0, 3).join('\n') || log.split('\n').slice(-3).join('\n');

const jobs = {
  async pack({ files, format, level, password, name }) {
    const file = `/out/${name}.${format}`;
    const args = ['a', `-t${format}`, `-mx=${level}`, '-y', '-bso0', '-bsp0'];
    if (format === 'zip') args.push('-mcu=on');
    if (password) args.push(`-p${password}`, format === 'zip' ? '-mem=AES256' : '-mhe=on');
    args.push(file, '*');
    const { FS, code, log } = await run(args, files.map(f => ({ path: `/in/${f.path}`, data: f.data })), '/in');
    if (code > 1 || !FS.analyzePath(file).exists) throw new Error(clean(log) || '壓縮失敗');
    return { file: FS.readFile(file) };
  },
  async unpack({ files, main, password }) {
    const args = ['x', `/in/${main}`, '-o/out', '-y', '-bso0', '-bsp0', password ? `-p${password}` : NO_PASSWORD];
    const { FS, code, log } = await run(args, files.map(f => ({ path: `/in/${f.path}`, data: f.data })));
    if (locked(log)) return { locked: true, wrong: !!password };
    const out = collect(FS, '/out');
    if (code > 1 && !out.length) throw new Error(/Can not open the file as archive|Cannot open the file as archive/i.test(log) ? '無法開啟，檔案可能損壞或不是壓縮檔' : clean(log));
    return { files: out, partial: code > 1 };
  },
};

// tsconfig 的 lib 是 DOM，self 被當成 Window；這裡其實是 Worker 的全域
const host = self as unknown as Worker;

self.onmessage = async ({ data: { id, type, wasm, ...job } }) => {
  wasmBinary ??= wasm;
  try {
    const result = await jobs[type](job);
    const transfer = [result.file?.buffer, ...(result.files ?? []).map(f => f.data.buffer)].filter(Boolean);
    host.postMessage({ id, result }, transfer as Transferable[]);
  } catch (e) { host.postMessage({ id, error: (e as Error).message }); }
};
