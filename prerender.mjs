// 建置時先把主頁畫成 HTML（React 在 Node 裡跑一次），放進 FileKit.html：網頁一開就有完整畫面與中英並列。
// 規則：src 底下的模組「載入時」不能碰瀏覽器（document、window…），要用到時才碰；這裡會照實報錯。
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, isBuiltin } from 'node:module';
import { pathToFileURL } from 'node:url';

export async function prerender() {
  // 預先畫好主頁：用 Node 跑一次 React。只畫畫面，用不到各功能的函式庫（pdf.js、three.js…），
  // 所以 React 以外的套件一律換成空殼，免得它們在 Node 裡一載入就找瀏覽器的東西。
  const hollow = { name: 'hollow', setup: b => {
    b.onResolve({ filter: /^[^./]/ }, a => /^(react|react-dom|scheduler)(\/|$)/.test(a.path) || isBuiltin(a.path) ? null : { path: a.path.replace(/\.m?js$/, ''), namespace: 'hollow' }); // 去掉 .mjs，免得被當成 ES 模組
    b.onLoad({ filter: /.*/, namespace: 'hollow' }, () => ({ loader: 'js', contents:
      'const any = (t, k) => k === "__esModule" ? false : k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : h;' +
      'const proto = new Proxy({}, { get: (t, k) => k in Object.prototype ? Object.prototype[k] : any(t, k) });' + // 具名匯入從原型鏈找到這裡
      'const h = new Proxy(function () {}, { get: any, apply: () => h, construct: () => h, getPrototypeOf: () => proto }); module.exports = h;' }));
  } };
  const ssr = path.resolve('node_modules/.cache/filekit-prerender.cjs');
  fs.mkdirSync(path.dirname(ssr), { recursive: true });
  await build({ entryPoints: ['src/prerender.tsx'], bundle: true, format: 'cjs', platform: 'node', outfile: ssr, logLevel: 'error',
    loader: { '.svg': 'text' }, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [hollow] });
  delete createRequire(import.meta.url).cache[ssr];
  const html = createRequire(import.meta.url)(ssr).render();
  if (!html.includes('id="drop"')) throw new Error('預先畫好的主頁是空的');
  return html;
}

// 直接執行：印出畫好的 HTML 長度（檢查用）
if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log('prerendered', (await prerender()).length, 'chars');
