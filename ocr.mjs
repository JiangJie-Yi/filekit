// 文字辨識要用的檔案複製到 ocr/：tesseract.js 的 worker、辨識核心（wasm）與中英文語言資料。
// 網頁用到 OCR 時才從網站下載；離線單檔版沒有這個資料夾，OCR 不能用。
import fs from 'node:fs';
import path from 'node:path';

const FILES = {
  'worker.min.js': 'node_modules/tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'lang/eng.traineddata.gz': 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'lang/chi_tra.traineddata.gz': 'node_modules/@tesseract.js-data/chi_tra/4.0.0_best_int/chi_tra.traineddata.gz',
  'LICENSE-tesseract.js.txt': 'node_modules/tesseract.js/LICENSE.md',
  'LICENSE-tesseract.js-core.txt': 'node_modules/tesseract.js-core/LICENSE',
};

export function buildOcr(out = 'ocr') {
  let size = 0;
  for (const [to, from] of Object.entries(FILES)) {
    const target = path.join(out, to);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target) || fs.statSync(target).size !== fs.statSync(from).size) fs.copyFileSync(from, target);
    size += fs.statSync(target).size;
  }
  return { files: Object.keys(FILES).length, size };
}
