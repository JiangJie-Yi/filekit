// 文字辨識（tesseract.js）。辨識程式與語言資料很大，跟字型一樣放在網站的 ocr/ 資料夾，用到才下載；
// 離線單檔版沒有 ocr/，這項功能不能用。
import { createWorker } from 'tesseract.js';
import { simd } from 'wasm-feature-detect';

export const ocrAvailable = () => /^https?:$/.test(location.protocol);
const base = () => new URL('ocr/', document.baseURI).href;

let current = null; // { langs, worker }
let onLog: (text: string, progress: number) => void = () => {};

/** 取得辨識程式（同樣的語言就重複使用）。progress(text, 0～1) 顯示下載與辨識進度。 */
export async function ocrWorker(langs, progress) {
  if (!ocrAvailable()) throw new Error('離線單檔版無法使用文字辨識，請改用網站版');
  onLog = progress ?? (() => {});
  if (current?.langs === langs) return current.worker;
  await current?.worker.terminate();
  current = null;
  const core = `${base()}tesseract-core-${(await simd()) ? 'simd-' : ''}lstm.wasm.js`;
  let worker;
  try {
    worker = await createWorker(langs.split('+'), 1, {
      workerPath: `${base()}worker.min.js`, corePath: core, langPath: `${base()}lang`, workerBlobURL: true,
      logger: m => onLog(m.status, m.progress ?? 0),
      errorHandler: e => console.warn(e),
    });
  } catch (e) {
    console.warn(e);
    throw new Error('無法載入文字辨識的語言資料，請確認網路連線');
  }
  current = { langs, worker };
  return worker;
}

/** 辨識一張圖（Blob）；回傳 [{ words: [{ text, x0, y0, x1, y1 }] }]。 */
export async function recognize(worker, blob) {
  const { data } = await worker.recognize(blob, {}, { text: true, blocks: true });
  const lines = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    lines.push({ words: l.words.map(w => ({ text: w.text, ...w.bbox })).filter(w => w.text.trim()) });
  }
  return lines.filter(l => l.words.length);
}

export async function stopOcr() { await current?.worker.terminate(); current = null; }
