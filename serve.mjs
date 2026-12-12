// 本地測試用：只開放本機連線，每次都讀最新建置的檔案；fonts/ 的字型、ocr/ 的文字辨識資料、codecs/ 的編解碼器也一起提供，跟線上版一樣。
import http from 'node:http';
import fs from 'node:fs';
const root = new URL('./', import.meta.url), port = +process.env.PORT || 5188;
const TYPES = { html: 'text/html; charset=utf-8', json: 'application/json', woff2: 'font/woff2', js: 'text/javascript; charset=utf-8', gz: 'application/gzip', wasm: 'application/wasm' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/' || p === '/index.html') p = '/FileKit.html';
  if (!(p === '/FileKit.html' || /^\/fonts\/[\w.-]+\.(woff2|json)$/.test(p) || /^\/ocr\/(lang\/)?[\w.-]+\.(js|gz)$/.test(p) || /^\/codecs\/[\w.-]+\.(js|wasm)$/.test(p))) return res.writeHead(404).end();
  const file = new URL('.' + p, root);
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()], 'Cache-Control': /^\/(fonts|ocr|codecs)\//.test(p) ? 'max-age=3600' : 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
