// 把程式、pdf.js worker、中日韓字元對照表與標準字型全部塞進一個 HTML，file:// 直接開就能用。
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
    plugins: [wasmGlue], logLevel: 'error', ...extra })).outputFiles[0].text;
const folder = (dir, re) => Object.fromEntries(fs.readdirSync(dir).filter(f => re.test(f))
  .map(f => [f.replace(/\.bcmap$/, ''), fs.readFileSync(path.join(dir, f)).toString('base64')]));

const assets = {
  worker: await bundle(`${lib}/legacy/build/pdf.worker.mjs`),
  archive: await bundle('src/archive-worker.js', { define: { 'import.meta.url': '"file:///7zz.js"' } }),
  cmaps: folder(`${lib}/cmaps`, /\.bcmap$/),
  fonts: folder(`${lib}/standard_fonts`, /\.(pfb|ttf)$/),
};
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync('src/index.html', 'utf8')
  .replace('/*STYLE*/', () => fs.readFileSync('src/style.css', 'utf8') + fs.readFileSync('src/art.css', 'utf8'))
  .replace(/<!--ART:(\w+)-->/g, (_, n) => fs.readFileSync(`src/art-${n}.svg`, 'utf8').trim())
  .replace('/*FAVICON*/', () => fs.readFileSync('src/favicon.txt', 'utf8'))
  .replace('/*WASM*/', () => fs.readFileSync('node_modules/7z-wasm/7zz.wasm').toString('base64'))
  .replace('/*ASSETS*/', () => JSON.stringify(assets).replace(/</g, '\\u003c'));
const app = safe(await bundle('src/app.js'));
const i18n = safe(await bundle('src/i18n-boot.js'));
const out = html.replace('/*I18N*/', () => i18n).replace('/*CODE*/', () => app);
fs.writeFileSync('FileKit.html', out);
fs.writeFileSync('index.html', out); // 網站首頁直接就是 App，不用轉址（內容相同，git 只存一份）
console.log('FileKit.html', (fs.statSync('FileKit.html').size / 1e6).toFixed(1), 'MB');
// 大型編解碼器（HEIC 解碼、AVIF 編碼）：線上版放在 codecs/，用到才下載；離線單檔版沒有
fs.mkdirSync('codecs', { recursive: true });
for (const name of ['heic', 'avif']) {
  await build({ entryPoints: [`src/codecs/${name}.js`], bundle: true, minify: true, format: 'esm', outfile: `codecs/${name}.js`,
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
