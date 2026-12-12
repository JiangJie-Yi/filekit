// 壓縮與解壓縮：在背景的 7-Zip 執行，畫面不會卡住。
let worker: Worker, seq = 0;
const waiting = new Map<number, { ok: (r: Result) => void; no: (e: Error) => void }>();

/** 背景回傳的結果：pack 有 file，unpack 有 files 或 locked */
interface Result { file?: Uint8Array<ArrayBuffer>; files?: { path: string; data: Uint8Array }[]; locked?: boolean; wrong?: boolean; partial?: boolean }
interface Entry { file: File; path: string }

function call(job: Record<string, unknown>, transfer: Transferable[] = []): Promise<Result> {
  if (!worker) {
    const assets = JSON.parse(document.getElementById('assets').textContent);
    worker = new Worker(URL.createObjectURL(new Blob([assets.archive], { type: 'text/javascript' })));
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w.no(new Error(data.error)) : w.ok(data.result); };
    worker.onerror = e => { for (const w of waiting.values()) w.no(new Error(e.message || '壓縮引擎發生錯誤')); waiting.clear(); worker = null; };
    job.wasm = Uint8Array.from(atob(document.getElementById('wasm7z').textContent.trim()), c => c.charCodeAt(0)).buffer;
    transfer = [...transfer, job.wasm];
  }
  return new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); worker.postMessage({ ...job, id }, transfer); });
}

export const ARCHIVE = /\.(zip|rar|7z|tar|gz|tgz|bz2|tbz2?|xz|txz|zst|cab|iso|dmg|ipa|arj|lzh|lha|wim|z\d\d|r\d\d|\d{3})$/i;
export const ARCHIVE_LIMIT = 1.5e9;

/** entries：[{ file, path }] → Blob */
export async function pack(entries: Entry[], { format, level, password, name }: { format: string; level: number | string; password?: string; name: string }) {
  const files = await Promise.all(entries.map(async f => ({ path: f.path, data: await f.file.arrayBuffer() })));
  const r = await call({ type: 'pack', files, format, level, password, name }, files.map(f => f.data));
  return new Blob([r.file], { type: format === 'zip' ? 'application/zip' : 'application/x-7z-compressed' });
}

/** 解開多個壓縮檔；分割壓縮檔只從第一卷開始。回傳每個壓縮檔的結果。 */
export async function unpack(entries: Entry[], password?: string, progress?: (i: number, n: number) => void) {
  const firsts = entries.filter(f => !/\.(part(?!0*1\.)\d+\.rar|r\d\d|z\d\d|(?!001)\d{3})$/i.test(f.path));
  const files = await Promise.all(entries.map(async f => ({ path: f.path.split('/').pop(), data: await f.file.arrayBuffer() })));
  const outputs: { name: string; locked?: boolean; wrong?: boolean; files?: Result['files']; partial?: boolean; error?: string }[] = [];
  for (const [i, f] of firsts.entries()) {
    progress?.(i, firsts.length);
    const name = f.path.split('/').pop();
    try {
      const r = await call({ type: 'unpack', files: files.map(x => ({ path: x.path, data: x.data.slice(0) })), main: name, password });
      outputs.push(r.locked ? { name, locked: true, wrong: r.wrong } : { name, files: r.files, partial: r.partial });
    } catch (e) { outputs.push({ name, error: (e as Error).message }); }
  }
  return outputs;
}
