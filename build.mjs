// 把程式、pdf.js worker、中日韓字元對照表與標準字型全部塞進一個 HTML，file:// 直接開就能用。
// 主頁是 React（src/app/App.tsx）：建置時先在 Node 裡畫成 HTML 放進頁面，瀏覽器載入程式後再接手（hydrate）。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const lib = 'node_modules/pdfjs-dist';
// wawoff2（WOFF2 的 wasm）只在 Node 裡 export，瀏覽器裡補上，否則拿到的是空物件
const wasmGlue = { name: 'wasm-glue', setup: b => b.onLoad({ filter: /wawoff2[\\/]build[\\/]\w+_binding\.js$/ }, a => ({
  contents: fs.readFileSync(a.path, 'utf8') + '\n;if (typeof module !== "undefined" && module.exports !== Module) module.exports = Module;\n', loader: 'js' })) };
const bundle = async (entry, extra = {}) =>
  (await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', write: false,
    charset: 'utf8', target: 'chrome110', external: ['canvas', 'fs', 'path', 'http', 'https', 'url', 'module', 'path2d'],
    loader: { '.svg': 'text' }, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [wasmGlue], logLevel: 'error', ...extra })).outputFiles[0].text;
const folder = (dir, re) => Object.fromEntries(fs.readdirSync(dir).filter(f => re.test(f))
  .map(f => [f.replace(/\.bcmap$/, ''), fs.readFileSync(path.join(dir, f)).toString('base64')]));

const assets = {
  worker: await bundle(`${lib}/legacy/build/pdf.worker.mjs`),
  archive: await bundle('src/features/archive/archive-worker.ts', { define: { 'import.meta.url': '"file:///7zz.js"', 'process.env.NODE_ENV': '"production"' } }),
  cmaps: folder(`${lib}/cmaps`, /\.bcmap$/),
  fonts: folder(`${lib}/standard_fonts`, /\.(pfb|ttf)$/),
};
import { prerender } from './prerender.mjs';
const prerendered = await prerender();
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync('src/index.html', 'utf8')
  .replace('/*STYLE*/', () => fs.readFileSync('src/styles/style.css', 'utf8') + fs.readFileSync('src/styles/art.css', 'utf8'))
  .replace('<!--APP-->', () => prerendered)
  .replace('/*FAVICON*/', () => fs.readFileSync('src/styles/favicon.txt', 'utf8'))
  .replace('/*WASM*/', () => fs.readFileSync('node_modules/7z-wasm/7zz.wasm').toString('base64'))
  .replace('/*ASSETS*/', () => JSON.stringify(assets).replace(/</g, '\\u003c'));
const app = safe(await bundle('src/main.tsx'));
const out = html.replace('/*CODE*/', () => app);
fs.writeFileSync('FileKit.html', out);
fs.writeFileSync('index.html', out); // 網站首頁直接就是 App，不用轉址（內容相同，git 只存一份）
console.log('FileKit.html', (fs.statSync('FileKit.html').size / 1e6).toFixed(1), 'MB');
// 大型編解碼器（HEIC 解碼、AVIF 編碼）：線上版放在 codecs/，用到才下載；離線單檔版沒有
fs.mkdirSync('codecs', { recursive: true });
for (const name of ['heic', 'avif']) {
  await build({ entryPoints: [`src/features/image/codecs/${name}.ts`], bundle: true, minify: true, format: 'esm', outfile: `codecs/${name}.js`,
    target: 'chrome110', charset: 'utf8', logLevel: 'error', external: ['fs', 'path', 'module', 'url', 'worker_threads', 'crypto'] });
}
fs.copyFileSync('node_modules/@jsquash/avif/codec/enc/avif_enc.wasm', 'codecs/avif_enc.wasm');
console.log('codecs/', fs.readdirSync('codecs').map(f => `${f} ${(fs.statSync(`codecs/${f}`).size / 1e6).toFixed(1)} MB`).join('，'));
const { buildFonts } = await import('./fonts.mjs');
const fonts = buildFonts();
console.log('fonts/', fonts.files, '個字型檔', (fonts.size / 1e6).toFixed(1), 'MB');
const { buildOcr } = await import('./ocr.mjs');
const ocr = buildOcr();
console.log('ocr/', ocr.files, '個檔案', (ocr.size / 1e6).toFixed(1), 'MB');
