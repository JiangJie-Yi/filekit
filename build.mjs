// 把程式、pdf.js worker、中日韓字元對照表與標準字型全部塞進一個 HTML，file:// 直接開就能用。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const lib = 'node_modules/pdfjs-dist';
const bundle = async (entry, extra = {}) =>
  (await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', write: false,
    charset: 'utf8', target: 'chrome110', external: ['canvas', 'fs', 'http', 'https', 'url', 'module', 'path2d'],
    logLevel: 'error', ...extra })).outputFiles[0].text;
const folder = (dir, re) => Object.fromEntries(fs.readdirSync(dir).filter(f => re.test(f))
  .map(f => [f.replace(/\.bcmap$/, ''), fs.readFileSync(path.join(dir, f)).toString('base64')]));

const assets = {
  worker: await bundle(`${lib}/legacy/build/pdf.worker.mjs`),
  cmaps: folder(`${lib}/cmaps`, /\.bcmap$/),
  fonts: folder(`${lib}/standard_fonts`, /\.(pfb|ttf)$/),
};
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync('src/index.html', 'utf8')
  .replace('/*STYLE*/', () => fs.readFileSync('src/style.css', 'utf8'))
  .replace('/*ASSETS*/', () => JSON.stringify(assets).replace(/</g, '\\u003c'));
const app = safe(await bundle('src/app.js'));
fs.writeFileSync('PDF轉換工具.html', html.replace('/*CODE*/', () => app));
console.log('PDF轉換工具.html', (fs.statSync('PDF轉換工具.html').size / 1e6).toFixed(1), 'MB');
