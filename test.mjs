// 用電腦上的 Chrome 直接開 file://，實際轉檔並檢查下載結果。
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { sampleDocx } from './fixtures/make-docx.mjs';

const shots = process.env.OUT;
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1000, height: 800 } });
const page = await ctx.newPage();
const errors = [], requests = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => /error|warning/.test(m.type()) && errors.push(m.text()));
page.on('request', r => /^(https?|wss?):/.test(r.url()) && requests.push(r.url()));

// 測試素材
const maker = await ctx.newPage();
await maker.setContent(`<body style="font:30px 'Microsoft JhengHei'">${[1, 2, 3].map(i => `<p style="break-after:${i < 3 ? 'page' : 'auto'}">第${i}頁 中文 Page</p>`).join('')}`);
const doc3 = await maker.pdf({ format: 'A4' });
const image = async (type, w = 400, h = 200) => Buffer.from((await maker.evaluate(([type, w, h]) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d');
  x.fillStyle = 'red'; x.fillRect(0, 0, w / 2, h); x.fillStyle = 'blue'; x.fillRect(w / 2, 0, w / 2, h);
  return c.toDataURL(type).split(',')[1];
}, [type, w, h])), 'base64');
const jpg = await image('image/jpeg'), png = await image('image/png'), webp = await image('image/webp');
const exif = Buffer.from('ffe1002245786966000049492a00080000000100120103000100000006000000' + '00000000', 'hex');
const rotated = Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]);
await maker.setContent(`<style>@page{size:A4;margin:20mm} body{font:12pt/1.6 'Microsoft JhengHei';margin:0} h1{text-align:center;font-size:24pt} td,th{border:1px solid #000;padding:4px} table{border-collapse:collapse;width:100%} p{text-indent:2em}</style>
<h1>測試標題</h1><p>${'這是第一段的內容，長度會超過一行，轉成文件後應該還是同一段。'.repeat(5)}</p><p>${'This is the second paragraph and it should wrap as one. '.repeat(5)}</p>
<p>含有<b>粗體字</b>的段落</p><ul><li>項目甲</li><li>項目乙</li></ul><table><tr><th colspan=2>合併欄</th><th>金額</th></tr><tr><td rowspan=2>甲</td><td>說明一</td><td>100</td></tr><tr><td>說明二</td><td>200</td></tr></table>
<p style="text-align:center;text-indent:0"><img width=300 src="data:image/png;base64,${png.toString('base64')}"></p>
<div style="break-before:page"><h1>Two Columns</h1><div style="columns:2;column-gap:10mm">${Array.from({ length: 6 }, (_, i) => `<p>P${i + 1} ${'lorem ipsum dolor sit amet consectetur '.repeat(8)}</p>`).join('')}</div></div>`);
const rich = await maker.pdf({ preferCSSPageSize: true });
if (shots) fs.writeFileSync(path.join(shots, 'rich.pdf'), rich);
await maker.close();
const docx = await sampleDocx(png);

const f = (name, buffer, mimeType = '') => ({ name, buffer, mimeType });
const add = files => page.setInputFiles('#file', files);
const clear = async () => { if (await page.isVisible('#clear')) await page.click('#clear'); };
const convert = async () => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#go')]);
  return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) };
};
const names = async z => Object.values((await JSZip.loadAsync(z)).files).filter(e => !e.dir).map(e => e.name);
const choose = v => page.check(`input[value=${v}]`, { force: true });
const shot = async n => shots && page.screenshot({ path: path.join(shots, n + '.png'), fullPage: true });
const pixels = (data, type, pts) => page.evaluate(async ([b, type, pts]) => {
  const i = new Image(); i.src = `data:${type};base64,${b}`; await i.decode();
  const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), x = c.getContext('2d');
  x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let dark = 0;
  for (let k = 0; k < d.length; k += 4) if (d[k] < 128 && d[k + 1] < 128 && d[k + 2] < 128) dark++;
  return { w: i.width, h: i.height, dark, at: pts.map(([u, v]) => [...x.getImageData(u * c.width | 0, v * c.height | 0, 1, 1).data]) };
}, [data.toString('base64'), type, pts ?? []]);
const test = async (name, fn) => { await fn(); console.log('ok  ', name); };

await page.goto(pathToFileURL(path.resolve('PDF轉換工具.html')).href);
await shot('empty');

await test('PDF → JPG / PNG / WebP，每頁一張並打包', async () => {
  await add([f('報告.pdf', doc3)]);
  await page.getByText('3 頁').waitFor();
  await shot('pdf');
  for (const [k, type] of [['jpg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]) {
    await choose(k);
    const z = await convert();
    assert.deepEqual(await names(z.data), [1, 2, 3].map(i => `報告_${i}.${k}`));
    const p = await pixels(await (await JSZip.loadAsync(z.data)).file(`報告_2.${k}`).async('nodebuffer'), type);
    assert.ok(Math.abs(p.w - 1240) < 3 && Math.abs(p.h - 1754) < 3, `${p.w}x${p.h}`);
    assert.ok(p.dark > 500);
  }
});
await test('頁碼範圍', async () => {
  await page.fill('#pages', '２'); await choose('png');
  assert.equal((await convert()).name, '報告_2.png');
  await page.fill('#pages', '2-,1');
  assert.equal((await names((await convert()).data)).length, 3);
  await page.fill('#pages', 'abc'); await page.click('#go');
  await page.getByText('頁碼格式不對').waitFor();
  await page.fill('#pages', '9'); await page.click('#go');
  await page.getByText('只有 3 頁').waitFor();
  await page.fill('#pages', '');
});
await test('PDF → TXT', async () => {
  await choose('txt');
  const t = (await convert()).data.toString();
  for (const i of [1, 2, 3]) assert.match(t, new RegExp(`第${i}頁 中文 Page`));
});
await test('未內嵌字型的中文 PDF', async () => {
  await clear(); await add(['fixtures/cjk-noembed.pdf']); await page.getByText('1 頁').waitFor();
  assert.match((await convert()).data.toString(), /中文測試/);
  await choose('png');
  const r = await convert(); if (shots) fs.writeFileSync(path.join(shots, 'cjk.png'), r.data);
  assert.ok((await pixels(r.data, 'image/png')).dark > 1000);
});
await test('加密 PDF、損壞 PDF、掃描檔', async () => {
  await clear(); await add([f('locked.pdf', fs.readFileSync('fixtures/locked.pdf')), f('壞檔.pdf', Buffer.from('nope'))]);
  await page.getByText('無法開啟').waitFor();
  await page.fill('#list input', 'wrong'); await page.click('#list form button');
  await page.getByPlaceholder('密碼不對').fill('test123'); await shot('locked'); await page.click('#list form button');
  await page.getByText('2 頁').waitFor();
  assert.equal((await names((await convert()).data)).length, 2);
  await choose('txt'); await page.click('#go'); await page.getByText('可能是掃描檔').waitFor();
  await clear();
});
await test('多個同名 PDF 分資料夾', async () => {
  await choose('jpg'); await add([f('a.pdf', doc3), f('a.pdf', doc3)]);
  await page.waitForFunction(() => document.querySelectorAll('.thumb canvas').length === 2);
  const n = await names((await convert()).data);
  assert.equal(n.length, 6); assert.ok(n.includes('a (2)/a (2)_3.jpg'), n.join());
  await clear();
});
await test('圖片、TXT → PDF 合併，並自動對調方向', async () => {
  await add([f('1.jpg', jpg), f('2.png', png), f('3.webp', webp, 'image/webp'), f('直拍.jpg', rotated),
    f('5.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="90"><rect width="50" height="90" fill="red"/></svg>'), 'image/svg+xml'),
    f('6.txt', Buffer.from('中文內容，測試換行。English words '.repeat(400)))]);
  assert.equal(await page.textContent('#to'), 'PDF');
  await page.waitForTimeout(300); await shot('images');
  const r = await convert(); assert.equal(r.name, '1_合併.pdf');
  if (shots) fs.writeFileSync(path.join(shots, 'merged.pdf'), r.data);
  const s = (await PDFDocument.load(r.data)).getPages().map(p => p.getWidth() > p.getHeight() ? '橫' : '直');
  assert.equal(s.slice(0, 5).join(''), '橫橫橫直直'); assert.ok(s.length > 6);
  // 原檔 JPG 沒有重新壓縮
  assert.ok(r.data.includes(jpg.subarray(200, 600)));
  // 轉回圖片驗證內容與方向
  await page.click('#swap'); await add([f('m.pdf', r.data)]); await page.getByText(`${s.length} 頁`).waitFor();
  await choose('png'); await page.fill('#pages', '4');
  const p = await pixels((await convert()).data, 'image/png', [[.5, .2], [.5, .8]]);
  assert.ok(p.at[0][0] > 200 && p.at[1][2] > 200, JSON.stringify(p.at));
  await page.fill('#pages', '6');
  const t = await convert(); if (shots) fs.writeFileSync(path.join(shots, 'text.png'), t.data);
  await page.fill('#pages', ''); await clear(); await page.click('#swap');
});
await test('調整順序、各自輸出、跟圖片一樣大', async () => {
  await page.getByLabel('上移：2.png').click();
  await page.selectOption('#merge', ''); await page.selectOption('#size', 'fit'); await page.selectOption('#margin', '0');
  const z = await convert(); const n = await names(z.data);
  assert.equal(n[0], '2.pdf'); assert.equal(n.length, 6);
  const pg = (await PDFDocument.load(await (await JSZip.loadAsync(z.data)).file('2.pdf').async('nodebuffer'))).getPage(0);
  assert.deepEqual([pg.getWidth(), pg.getHeight()], [300, 150]);
});
await test('Big5 文字檔、壞圖片', async () => {
  await clear(); await add([f('big5.txt', Buffer.from([0xa4, 0xa4, 0xa4, 0xe5])), f('壞.png', Buffer.from('x'))]);
  await page.getByText('這張圖片無法讀取').waitFor();
  assert.equal((await convert()).name, 'big5.pdf');
});
await test('Word → PDF：分頁、頁碼、清單、橫式頁、可選取文字', async () => {
  await clear(); await page.selectOption('#merge', '1');
  await add([f('報告.docx', docx)]);
  const r = await convert(); assert.equal(r.name, '報告.pdf');
  if (shots) fs.writeFileSync(path.join(shots, 'word.pdf'), r.data);
  const sizes = (await PDFDocument.load(r.data)).getPages().map(p => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
  const N = sizes.length; assert.ok(N >= 5 && N <= 7, `${N} 頁`);
  assert.deepEqual(sizes[0], [595, 842]); assert.deepEqual(sizes.at(-1), [842, 595]);
  await page.click('#swap'); await clear(); await add([f('w.pdf', r.data)]); await page.getByText(`${N} 頁`).waitFor();
  if (shots) { await choose('png'); await page.selectOption('#dpi', '96'); const z = await JSZip.loadAsync((await convert()).data); for (const n in z.files) fs.writeFileSync(path.join(shots, n), await z.file(n).async('nodebuffer')); }
  await choose('txt'); const t = (await convert()).data.toString();
  if (shots) fs.writeFileSync(path.join(shots, 'word.txt'), t);
  assert.equal(t.match(/封面頁首/g).length, 1); assert.equal(t.match(/內頁頁首/g).length, N - 1);
  for (let i = 2; i <= N; i++) assert.ok(t.replace(/\s/g, '').includes(`第${i}頁，共${N}頁`), `頁碼 ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(t.match(new RegExp(`項目${i}(?!\\d)`, 'g')).length, i <= 3 ? 2 : 1, `項目${i}`);
  assert.equal(t.replace(/\s/g, '').match(/確認排版正確/g).length, 36);
  assert.match(t, /English words/);
});
await test('PDF → Word：段落、表格、圖片、兩欄', async () => {
  await clear(); await choose('docx'); await add([f('rich.pdf', rich)]); await page.getByText('2 頁').waitFor();
  const r = await convert(); assert.equal(r.name, 'rich.docx');
  if (shots) fs.writeFileSync(path.join(shots, 'rich.docx'), r.data);
  const z = await JSZip.loadAsync(r.data), xml = await z.file('word/document.xml').async('string');
  const paras = xml.match(/<w:p>.*?<\/w:p>/gs).map(p => [...p.matchAll(/<w:t[ >][^<]*/g)].map(m => m[0].replace(/^[^>]*>/, '')).join(''));
  if (shots) fs.writeFileSync(path.join(shots, 'rich.txt'), paras.join('\n'));
  assert.ok(paras.includes('測試標題'));
  assert.ok(paras.some(p => p.trim() === '這是第一段的內容，長度會超過一行，轉成文件後應該還是同一段。'.repeat(5)), '中文段落沒有接成一段');
  assert.ok(paras.some(p => p.trim() === 'This is the second paragraph and it should wrap as one. '.repeat(5).trim()), '英文段落沒有接成一段');
  assert.equal(xml.match(/<w:tbl>/g)?.length, 1); assert.match(xml, /w:gridSpan w:val="2"/); assert.match(xml, /w:vMerge/);
  assert.equal(Object.keys(z.files).filter(n => /media\/./.test(n)).length, 1);
  assert.deepEqual(paras.map(p => /^P(\d) /.exec(p.trim())?.[1]).filter(Boolean).join(''), '123456');
  // 掃描檔
  await clear(); await page.click('#swap'); await clear(); await page.selectOption('#size', 'fit'); await page.selectOption('#margin', '0'); await add([f('s.png', png)]);
  const scan = await convert(); await page.click('#swap'); await add([f('scan.pdf', scan.data)]); await page.getByText('1 頁').waitFor();
  await convert(); await page.getByText('掃描圖').waitFor();
  await clear(); await page.click('#swap'); await clear();
  // 轉出的 Word 再轉回 PDF
  await add([f('rich.docx', r.data)]); const back = await convert();
  if (shots) fs.writeFileSync(path.join(shots, 'back.pdf'), back.data);
  assert.equal((await PDFDocument.load(back.data)).getPageCount(), 2);
  await page.click('#swap'); await add([f('back.pdf', back.data)]); await page.getByText('2 頁').waitFor();
  if (shots) { await choose('png'); const b = await JSZip.loadAsync((await convert()).data); for (const n in b.files) fs.writeFileSync(path.join(shots, n), await b.file(n).async('nodebuffer')); }
  await clear(); await page.click('#swap');
});
await test('壞 Word、舊版 .doc', async () => {
  await clear(); await add([f('壞.docx', Buffer.from('x'))]); await page.click('#go'); await page.getByText('不是 .docx').waitFor();
  await add([f('old.doc', Buffer.from('x'))]); await page.getByText('另存成 .docx').waitFor(); await clear();
});
await test('合併兩個 PDF：順序、各自頁碼、旋轉、拆分、加密檔', async () => {
  await clear(); await page.click('#swap'); await clear(); await choose('pdf');
  assert.ok(await page.isVisible('#tip')); assert.ok(!(await page.isVisible('#pages')));
  await add([f('甲.pdf', doc3), f('乙.pdf', rich)]);
  await page.waitForFunction(() => document.querySelectorAll('.range').length === 2);
  await page.getByLabel('上移：乙.pdf').click();
  await page.getByLabel('乙.pdf 要用的頁碼').fill('2'); await page.getByLabel('甲.pdf 要用的頁碼').fill('3,1');
  const m = await convert(); assert.equal(m.name, '乙_合併.pdf');
  const merged = await PDFDocument.load(m.data); assert.equal(merged.getPageCount(), 3);
  await page.click('#swap'); await page.click('#swap'); // 切換方向後清單與頁碼都還在
  assert.equal(await page.getByLabel('甲.pdf 要用的頁碼').inputValue(), '3,1');
  await page.selectOption('#rotate', '90');
  const r = await PDFDocument.load((await convert()).data); assert.deepEqual(r.getPages().map(p => p.getRotation().angle), [90, 90, 90]);
  await page.selectOption('#rotate', '0'); await page.selectOption('#split', 'page');
  assert.deepEqual((await names((await convert()).data)).sort(), ['乙/乙_2.pdf', '甲/甲_1.pdf', '甲/甲_3.pdf']);
  await page.selectOption('#split', 'each');
  assert.deepEqual((await names((await convert()).data)).sort(), ['乙_整理.pdf', '甲_整理.pdf']);
  await page.getByLabel('甲.pdf 要用的頁碼').fill('9'); await page.click('#go'); await page.getByText('甲.pdf 只有 3 頁').waitFor();
  await page.getByLabel('甲.pdf 要用的頁碼').fill(''); await page.getByLabel('乙.pdf 要用的頁碼').fill('');
  // 加密檔：解鎖後合併，內容與文字都要在
  await clear(); await page.selectOption('#split', 'merge');
  await add([f('locked.pdf', fs.readFileSync('fixtures/locked.pdf')), f('甲.pdf', doc3)]);
  await page.fill('#list input[type=password]', 'test123'); await page.click('#list form button');
  await page.waitForFunction(() => document.querySelectorAll('.range').length === 2);
  const e = await convert(); await page.getByText('有加密').waitFor();
  assert.equal((await PDFDocument.load(e.data)).getPageCount(), 5);
  await clear(); await add([f('e.pdf', e.data)]); await page.getByText('5 頁').waitFor(); await choose('txt'); await page.fill('#pages', '3');
  assert.match((await convert()).data.toString(), /第1頁 中文 Page/); await page.fill('#pages', '');
  // 圖片＋PDF 一起合併
  await clear(); await page.click('#swap'); await clear(); await page.selectOption('#merge', '1');
  await add([f('封面.png', png), f('甲.pdf', doc3)]); await page.waitForFunction(() => document.querySelectorAll('.range').length === 1);
  await page.getByLabel('甲.pdf 要用的頁碼').fill('2-3');
  const mix = await PDFDocument.load((await convert()).data); assert.equal(mix.getPageCount(), 3);
  await clear();
});
await test('停止', async () => {
  await page.click('#swap'); await choose('png'); await page.selectOption('#dpi', '300');
  await add([f('x.pdf', doc3)]); await page.getByText('3 頁').waitFor();
  await page.evaluate(() => { go.click(); go.click(); });
  await page.getByText('已停止').waitFor();
});
await test('手機寬度不橫向溢出', async () => {
  await page.setViewportSize({ width: 375, height: 800 }); await shot('mobile');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ colorScheme: 'dark' }); await page.setViewportSize({ width: 1000, height: 800 }); await shot('dark');
});
assert.deepEqual(requests, [], '不應有任何網路連線');
console.log('網路連線 0；主控台訊息：', errors);
await browser.close();
