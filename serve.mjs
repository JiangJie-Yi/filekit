// 本地測試用：只開放本機連線，每次都讀最新建置的檔案。
import http from 'node:http';
import fs from 'node:fs';
const file = new URL('FileKit.html', import.meta.url), port = +process.env.PORT || 5188;
http.createServer((req, res) => {
  if (!['/', '/FileKit.html'].includes(req.url.split('?')[0])) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
