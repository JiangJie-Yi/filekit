// 用電腦上的 Chrome 直接開 file://，實際轉檔並檢查下載結果。
import { chromium } from 'playwright-core';
import { PDFDocument, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import * as D from 'docx';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import gifenc from 'gifenc';
const { GIFEncoder } = gifenc;
import { sampleDocx } from './fixtures/make-docx.mjs';
import { sampleDoc, sampleDocTable, sampleXls } from './fixtures/make-legacy.mjs';
import * as XLSX from 'xlsx';
import crypto from 'node:crypto';

const shots = process.env.OUT;
const browser = await chromium.launch({ channel: 'chrome' });
// 關掉過場動畫：版面還在滑動時按座標拖曳會抓偏
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1000, height: 800 }, reducedMotion: 'reduce' });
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
const bigJpg = await image('image/jpeg', 3000, 4000);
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
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 40000 }), page.click('#go')]);
  return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) };
};
const names = async z => Object.values((await JSZip.loadAsync(z)).files).filter(e => !e.dir).map(e => e.name);
// 直接觸發單選鈕：PDF 載入中版面會移動，按座標點容易點偏
const pick = sel => page.$eval(sel, i => { if (!i.checked) i.click(); return i.checked; }).then(ok => assert.ok(ok, sel));
// 切換後確認真的選到：偶爾第一次點擊後畫面仍停在原本的動作（原因待查），所以重試幾次
const act = async k => {
  for (let n = 0; ; n++) {
    await pick(`#actions input[value="${k}"]`);
    if (await page.$eval('#actions input:checked', i => i.value) === k) return;
    assert.ok(n < 5, `無法切換到 ${k}`);
    await page.waitForTimeout(100);
  }
};
const fmt = async k => { await act('image'); await pick(`input[name=format][value=${k}]`); };
const range = (name, v) => page.getByLabel(`${name} 要用的頁碼`).fill(v);
const pages = n => page.locator('#list').getByText(`${n} 頁`).first().waitFor();
const status = t => page.locator('#status').getByText(t).first().waitFor();
const shot = async n => shots && page.screenshot({ path: path.join(shots, n + '.png'), fullPage: true });
const pixels = (data, type, pts) => page.evaluate(async ([b, type, pts]) => {
  const i = new Image(); i.src = `data:${type};base64,${b}`; await i.decode();
  const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), x = c.getContext('2d');
  x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let dark = 0;
  for (let k = 0; k < d.length; k += 4) if (d[k] < 128 && d[k + 1] < 128 && d[k + 2] < 128) dark++;
  return { w: i.width, h: i.height, dark, at: pts.map(([u, v]) => [...x.getImageData(u * c.width | 0, v * c.height | 0, 1, 1).data]) };
}, [data.toString('base64'), type, pts ?? []]);
const test = async (name, fn) => { if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return; await clear(); await fn(); console.log('ok  ', name); };

await page.goto(pathToFileURL(path.resolve('FileKit.html')).href);
await shot('empty');

await test('丟一張圖，可以選轉 PDF 或壓縮，不用再丟一次', async () => {
  await add([f('證書.jpg', jpg)]);
  assert.deepEqual(await page.$$eval('#actions .a-title', n => n.map(x => x.firstChild.textContent)), ['轉成 PDF', '縮小圖片', '裁切／旋轉', '圖片轉格式', '去除照片資料', '加浮水印', '壓縮']);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'pdf');
  assert.equal((await convert()).name, '證書.pdf');
  await act('zip'); assert.equal(await page.$eval('#go', b => b.firstChild.textContent), '開始壓縮');
  assert.equal((await convert()).name, '證書.zip');
  assert.equal(await page.locator('#list li').count(), 1);
});
await test('PDF → JPG / PNG / WebP，每頁一張並打包', async () => {
  await add([f('報告.pdf', doc3)]); await pages(3);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'image', '只有 PDF 時預設轉成其他格式');
  await shot('pdf');
  for (const [k, type] of [['jpg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]) {
    await fmt(k);
    const z = await convert();
    assert.deepEqual(await names(z.data), [1, 2, 3].map(i => `報告_${i}.${k}`));
    const p = await pixels(await (await JSZip.loadAsync(z.data)).file(`報告_2.${k}`).async('nodebuffer'), type);
    assert.ok(Math.abs(p.w - 1240) < 3 && Math.abs(p.h - 1754) < 3, `${p.w}x${p.h}`);
    assert.ok(p.dark > 500);
  }
});
await test('頁碼範圍', async () => {
  await add([f('報告.pdf', doc3)]); await pages(3); await fmt('png');
  await range('報告.pdf', '２'); assert.equal((await convert()).name, '報告_2.png');
  await range('報告.pdf', '2-,1'); assert.equal((await names((await convert()).data)).length, 3);
  await range('報告.pdf', 'abc'); await page.click('#go'); await status('頁碼格式不對');
  await range('報告.pdf', '9'); await page.click('#go'); await status('只有 3 頁');
});
await test('PDF → TXT', async () => {
  await add([f('報告.pdf', doc3)]); await pages(3); await fmt('txt');
  const t = (await convert()).data.toString();
  for (const i of [1, 2, 3]) assert.match(t, new RegExp(`第${i}頁 中文 Page`));
});
await test('未內嵌字型的中文 PDF', async () => {
  await add([f('cjk.pdf', fs.readFileSync('fixtures/cjk-noembed.pdf'))]); await pages(1); await fmt('txt');
  assert.match((await convert()).data.toString(), /中文測試/);
  await fmt('png');
  const r = await convert(); if (shots) fs.writeFileSync(path.join(shots, 'cjk.png'), r.data);
  assert.ok((await pixels(r.data, 'image/png')).dark > 1000);
});
await test('加密 PDF、損壞 PDF、掃描檔', async () => {
  await add([f('locked.pdf', fs.readFileSync('fixtures/locked.pdf')), f('壞檔.pdf', Buffer.from('nope'))]);
  await page.getByText('無法開啟').waitFor();
  await page.fill('#list input[type=password]', 'wrong'); await page.click('#list form button');
  await page.getByPlaceholder('密碼不對').fill('test123'); await shot('locked'); await page.click('#list form button');
  await pages(2); await fmt('png');
  assert.equal((await names((await convert()).data)).length, 2);
  await fmt('txt'); await page.click('#go'); await status('可能是掃描檔');
});
await test('多個同名 PDF 分資料夾', async () => {
  await add([f('a.pdf', doc3)]); await add([f('a.pdf', rich)]); await fmt('jpg');
  await page.waitForFunction(() => document.querySelectorAll('.thumb canvas').length === 2);
  const n = await names((await convert()).data);
  assert.equal(n.length, 5); assert.ok(n.includes('a (2)/a (2)_2.jpg'), n.join());
});
await test('圖片、SVG、TXT → PDF 合併；直拍照片自動轉正', async () => {
  await add([f('1.jpg', jpg), f('2.png', png), f('3.webp', webp, 'image/webp'), f('直拍.jpg', rotated),
    f('5.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="90"><rect width="50" height="90" fill="red"/></svg>'), 'image/svg+xml'),
    f('6.txt', Buffer.from('中文內容，測試換行。English words '.repeat(400)))]);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'pdf');
  await page.waitForTimeout(300); await shot('images');
  const r = await convert(); assert.equal(r.name, '1_合併.pdf');
  if (shots) fs.writeFileSync(path.join(shots, 'merged.pdf'), r.data);
  const s = (await PDFDocument.load(r.data)).getPages().map(p => p.getWidth() > p.getHeight() ? '橫' : '直');
  assert.equal(s.slice(0, 5).join(''), '橫橫橫直直'); assert.ok(s.length > 6);
  assert.ok(r.data.includes(jpg.subarray(200, 600)), 'JPG 應原檔放入');
  await clear(); await add([f('m.pdf', r.data)]); await pages(s.length); await fmt('png');
  await range('m.pdf', '4');
  const p = await pixels((await convert()).data, 'image/png', [[.5, .2], [.5, .8]]);
  assert.ok(p.at[0][0] > 200 && p.at[1][2] > 200, JSON.stringify(p.at));
  await range('m.pdf', '6'); const t = await convert(); if (shots) fs.writeFileSync(path.join(shots, 'text.png'), t.data);
});
await test('合併大小不一的圖片與 PDF：統一 A4、統一寬度，旋轉過的頁面也轉正', async () => {
  // 小張的橫式 PDF（左半紅、右半藍），頁面又設了旋轉 90°；外加一張很大的圖片
  const small = await PDFDocument.create(), pg = small.addPage([300, 200]);
  pg.drawRectangle({ x: 0, y: 0, width: 150, height: 200, color: rgb(1, 0, 0) });
  pg.drawRectangle({ x: 150, y: 0, width: 150, height: 200, color: rgb(0, 0, 1) });
  pg.setRotation(degrees(90));
  await add([f('小.pdf', Buffer.from(await small.save())), f('大.jpg', bigJpg), f('寬.png', png)]);
  await page.locator('#list').getByText('1 頁').first().waitFor(); await act('pdf');
  const sizes = async () => (await PDFDocument.load((await convert()).data)).getPages().map(p => [Math.round(p.getWidth()), Math.round(p.getHeight()), p.getRotation().angle]);
  await page.selectOption('#size', 'a4');
  assert.deepEqual(await sizes(), [[595, 842, 0], [595, 842, 0], [842, 595, 0]], '統一 A4：每頁都是 A4，方向跟著內容');
  await page.selectOption('#size', 'width');
  const w = await sizes();
  assert.ok(w.every(([x]) => x === 595), JSON.stringify(w));
  assert.deepEqual(w.map(([, h]) => h), [893, 775, 326], '統一寬度：高度照比例');
  await page.selectOption('#size', 'orig');
  const o = await sizes(); assert.ok(o[1][0] > 2000, '保持原尺寸：大圖頁面仍然很大');
  // 旋轉的頁面轉正後：上半紅、下半藍（原本的 /Rotate 90 是順時針）
  await page.selectOption('#size', 'a4'); await page.selectOption('#margin', '10');
  const m = await convert(); await clear(); await add([f('m.pdf', m.data)]); await pages(3); await fmt('png'); await range('m.pdf', '1');
  const px = await pixels((await convert()).data, 'image/png', [[0.5, 0.4], [0.5, 0.6]]);
  assert.ok(px.at[0][0] > 200 && px.at[0][2] < 80 && px.at[1][2] > 200 && px.at[1][0] < 80, JSON.stringify(px.at));
});
await test('調整順序、各自輸出、跟圖片一樣大', async () => {
  await add([f('1.jpg', jpg), f('2.png', png)]);
  await page.getByLabel('上移：2.png').click();
  await page.selectOption('#split', 'each'); await page.selectOption('#size', 'orig'); await page.selectOption('#margin', '0');
  const z = await convert(); const n = await names(z.data);
  assert.deepEqual(n, ['2.pdf', '1.pdf']);
  const pg = (await PDFDocument.load(await (await JSZip.loadAsync(z.data)).file('2.pdf').async('nodebuffer'))).getPage(0);
  assert.deepEqual([pg.getWidth(), pg.getHeight()], [300, 150]);
  await page.selectOption('#split', 'merge'); await page.selectOption('#size', 'a4'); await page.selectOption('#margin', '10');
});
await test('Big5 文字檔；壞圖片標為用不到', async () => {
  await add([f('big5.txt', Buffer.from([0xa4, 0xa4, 0xa4, 0xe5])), f('壞.png', Buffer.from('x'))]);
  await page.locator('#list li', { hasText: '壞.png' }).getByText('這個動作用不到').waitFor();
  assert.equal((await convert()).name, 'big5.pdf');
});
await test('Word → PDF：分頁、頁碼、清單、橫式頁、可選取文字', async () => {
  await add([f('報告.docx', docx)]);
  const r = await convert(); assert.equal(r.name, '報告.pdf');
  if (shots) fs.writeFileSync(path.join(shots, 'word.pdf'), r.data);
  const sizes = (await PDFDocument.load(r.data)).getPages().map(p => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
  const N = sizes.length; assert.ok(N >= 5 && N <= 7, `${N} 頁`);
  assert.deepEqual(sizes[0], [595, 842]); assert.deepEqual(sizes.at(-1), [842, 595]);
  await clear(); await add([f('w.pdf', r.data)]); await pages(N); await fmt('txt');
  const t = (await convert()).data.toString();
  if (shots) fs.writeFileSync(path.join(shots, 'word.txt'), t);
  assert.equal(t.match(/封面頁首/g).length, 1); assert.equal(t.match(/內頁頁首/g).length, N - 1);
  for (let i = 2; i <= N; i++) assert.ok(t.replace(/\s/g, '').includes(`第${i}頁，共${N}頁`), `頁碼 ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(t.match(new RegExp(`項目${i}(?!\\d)`, 'g')).length, i <= 3 ? 2 : 1, `項目${i}`);
  assert.equal(t.replace(/\s/g, '').match(/確認排版正確/g).length, 36);
});
await test('PDF → Word：段落、表格、圖片、兩欄；掃描檔；轉回 PDF', async () => {
  await add([f('rich.pdf', rich)]); await pages(2); await fmt('docx');
  const r = await convert(); assert.equal(r.name, 'rich.docx');
  if (shots) fs.writeFileSync(path.join(shots, 'rich.docx'), r.data);
  const z = await JSZip.loadAsync(r.data), xml = await z.file('word/document.xml').async('string');
  const paras = xml.match(/<w:p>.*?<\/w:p>/gs).map(p => [...p.matchAll(/<w:t[ >][^<]*/g)].map(m => m[0].replace(/^[^>]*>/, '')).join(''));
  assert.ok(paras.includes('測試標題'));
  assert.ok(paras.some(p => p.trim() === '這是第一段的內容，長度會超過一行，轉成文件後應該還是同一段。'.repeat(5)), '中文段落沒有接成一段');
  assert.ok(paras.some(p => p.trim() === 'This is the second paragraph and it should wrap as one. '.repeat(5).trim()), '英文段落沒有接成一段');
  assert.equal(xml.match(/<w:tbl>/g)?.length, 1); assert.match(xml, /w:gridSpan w:val="2"/); assert.match(xml, /w:vMerge/);
  assert.equal(Object.keys(z.files).filter(n => /media\/./.test(n)).length, 1);
  assert.deepEqual(paras.map(p => /^P(\d) /.exec(p.trim())?.[1]).filter(Boolean).join(''), '123456');
  await clear(); await add([f('s.png', png)]); await page.selectOption('#size', 'orig'); await page.selectOption('#margin', '0');
  const scan = await convert(); await page.selectOption('#size', 'a4'); await page.selectOption('#margin', '10');
  await clear(); await add([f('scan.pdf', scan.data)]); await pages(1); await fmt('docx');
  await convert(); await status('掃描圖');
  await clear(); await add([f('rich.docx', r.data)]); const back = await convert();
  assert.equal((await PDFDocument.load(back.data)).getPageCount(), 2);
});
await test('壞 Word、壞的舊版 .doc', async () => {
  await add([f('壞.docx', Buffer.from('x'))]); await page.click('#go'); await status('不是 .docx');
  await clear(); await add([f('old.doc', Buffer.from('x'))]); await page.locator('#list .bad').getByText('不是 Word 檔').waitFor();
  assert.deepEqual(await page.$$eval('#actions .a-title', n => n.map(x => x.firstChild.textContent)), ['壓縮']);
});
await test('舊版 .doc 表格：照原本欄寬、跨欄、直向合併；空白格與格內換段不讓表格錯位', async () => {
  await add([f('表格.doc', sampleDocTable())]);
  await page.locator('#preview').getByText('台北').waitFor();
  await act('upgrade');
  const x = await (await JSZip.loadAsync((await convert()).data)).file('word/document.xml').async('string');
  assert.equal(x.match(/<w:tbl>/g)?.length, 1, '格內換段不應把表格切斷');
  assert.match(x, /<w:tblGrid><w:gridCol w:w="2000"\/><w:gridCol w:w="2000"\/><w:gridCol w:w="5000"\/><\/w:tblGrid>/);
  const rows = [...x.matchAll(/<w:tr>.*?<\/w:tr>/gs)].map(m => m[0]);
  assert.equal(rows.length, 2, '空白格不應被當成列結尾');
  const cells = rows.map(r => [...r.matchAll(/<w:tc>.*?<\/w:tc>/gs)].map(m => m[0]));
  assert.deepEqual(cells.map(r => r.length), [3, 2]);
  assert.match(cells[0][0], /<w:vMerge w:val="restart"\/>.*姓名/s); assert.match(cells[1][0], /<w:vMerge w:val="continue"\/>/);
  assert.match(cells[0][2], /甲<\/w:t>.*<\/w:p><w:p>.*乙<\/w:t>/s, '甲、乙 在同一格的兩段');
  assert.match(cells[1][1], /<w:gridSpan w:val="2"\/>.*台北/s);
  assert.match(rows[0], /<w:trHeight w:val="600"/);
});
await test('舊版 .doc：預覽、轉 PDF、轉 .docx、壓縮保留原檔', async () => {
  await add([f('舊文件.doc', sampleDoc())]);
  await page.locator('#preview').getByText('江同學').waitFor();
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'pdf');
  const pdf = await convert(); assert.equal(pdf.name, '舊文件.pdf');
  await act('upgrade');
  const d = await convert(); assert.equal(d.name, '舊文件.docx'); await status('只保留文字');
  const x = await (await JSZip.loadAsync(d.data)).file('word/document.xml').async('string');
  assert.match(x, /<w:tbl>/); assert.match(x, /頁碼 1 結束/); assert.match(x, /Hello Word 97/);
  await act('zip'); assert.deepEqual(await names((await convert()).data), ['舊文件.doc']);
  await clear(); await add([f('p.pdf', pdf.data)]); await pages(1); await fmt('txt');
  assert.match((await convert()).data.toString(), /中文段落：舊版文件/);
});
await test('舊版 .xls：預設轉成 .xlsx、可直接編輯', async () => {
  await add([f('舊表.xls', sampleXls())]);
  await page.locator('#preview td[data-ref=D2]').getByText('120').waitFor();
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'upgrade');
  const up = await convert(); assert.equal(up.name, '舊表.xlsx'); assert.ok((await JSZip.loadAsync(up.data)).file('xl/workbook.xml'));
  await page.click('#preview td[data-ref=C2]'); await page.keyboard.type('5'); await page.keyboard.press('Enter');
  const [e] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  assert.equal(e.suggestedFilename(), '舊表_已編輯.xlsx');
  const sx = await (await JSZip.loadAsync(fs.readFileSync(await e.path()))).file('xl/worksheets/sheet1.xml').async('string');
  assert.match(sx, /<c r="C2"[^>]*>(?:<f>[^<]*<\/f>)?<v>5<\/v>/);
});
await test('合併兩個 PDF：順序、各自頁碼、旋轉、拆分、加密檔、混圖片', async () => {
  await add([f('甲.pdf', doc3), f('乙.pdf', rich)]);
  await page.waitForFunction(() => document.querySelectorAll('.range').length === 2);
  await act('pdf');
  await page.getByLabel('上移：乙.pdf').click();
  await range('乙.pdf', '2'); await range('甲.pdf', '3,1');
  const m = await convert(); assert.equal(m.name, '乙_合併.pdf');
  assert.equal((await PDFDocument.load(m.data)).getPageCount(), 3);
  await page.selectOption('#rotate', '90');
  const r = await PDFDocument.load((await convert()).data); assert.deepEqual(r.getPages().map(p => p.getRotation().angle), [90, 90, 90]);
  await page.selectOption('#rotate', '0'); await page.selectOption('#split', 'page');
  assert.deepEqual((await names((await convert()).data)).sort(), ['乙/乙_2.pdf', '甲/甲_1.pdf', '甲/甲_3.pdf']);
  await page.selectOption('#split', 'each');
  assert.deepEqual((await names((await convert()).data)).sort(), ['乙_整理.pdf', '甲_整理.pdf']);
  await page.selectOption('#split', 'merge');
  await clear(); await add([f('locked.pdf', fs.readFileSync('fixtures/locked.pdf')), f('甲.pdf', doc3)]);
  await page.fill('#list input[type=password]', 'test123'); await page.click('#list form button');
  await page.waitForFunction(() => document.querySelectorAll('.range').length === 2); await act('pdf');
  const e = await convert(); await status('有加密');
  assert.equal((await PDFDocument.load(e.data)).getPageCount(), 5);
  await clear(); await add([f('e.pdf', e.data)]); await pages(5); await fmt('txt'); await range('e.pdf', '3');
  assert.match((await convert()).data.toString(), /第1頁 中文 Page/);
  await clear(); await add([f('封面.png', png), f('甲.pdf', doc3)]); await page.waitForFunction(() => document.querySelectorAll('.range').length === 1);
  await range('甲.pdf', '2-3');
  assert.equal((await PDFDocument.load((await convert()).data)).getPageCount(), 3);
});
await test('拖曳排序、記住設定', async () => {
  await add([f('一.pdf', doc3), f('二.pdf', doc3), f('三.pdf', doc3)]);
  await page.waitForFunction(() => document.querySelectorAll('.range').length === 3); await act('pdf');
  // 從縮圖拖（從頁碼輸入框拖會變成選字）
  await page.locator('#list li .thumb').nth(2).dragTo(page.locator('#list li').nth(0));
  assert.deepEqual(await page.$$eval('#list .name', n => n.map(x => x.textContent)), ['三.pdf', '一.pdf', '二.pdf']);
  assert.equal((await convert()).name, '三_合併.pdf');
  await page.selectOption('#split', 'each'); await fmt('webp'); await page.reload();
  await add([f('一.pdf', doc3)]); await pages(3);
  assert.ok(await page.isChecked('input[name=format][value=webp]'));
  await act('pdf'); assert.equal(await page.inputValue('#split'), 'each');
  await page.selectOption('#split', 'merge'); await fmt('jpg');
});
await test('壓縮：ZIP 含資料夾與中文檔名、7z 加密、AES ZIP，再解回來', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), root = path.join(dir, '我的資料夾');
  fs.mkdirSync(path.join(root, '子目錄'), { recursive: true });
  fs.writeFileSync(path.join(root, '說明.txt'), '中文內容'.repeat(500)); fs.writeFileSync(path.join(root, '子目錄', 'a.bin'), Buffer.alloc(3000, 1));
  await page.setInputFiles('#dir', root); await add([f('另外.txt', Buffer.from('hi'))]);
  await page.getByText('2 個檔案').first().waitFor();
  assert.equal(await page.inputValue('#zname'), '我的資料夾');
  await act('zip');
  const d = await convert(); assert.equal(d.name, '我的資料夾.zip');
  const zip = await JSZip.loadAsync(d.data);
  assert.deepEqual(Object.values(zip.files).filter(e => !e.dir).map(e => e.name).sort(), ['另外.txt', '我的資料夾/子目錄/a.bin', '我的資料夾/說明.txt']);
  assert.equal(await zip.file('我的資料夾/說明.txt').async('string'), '中文內容'.repeat(500));
  await page.check('input[name=zformat][value="7z"]', { force: true }); await page.fill('#zpass', 'abc'); await page.fill('#zname', '密');
  const seven = await convert(); assert.equal(seven.name, '密.7z');
  await page.check('input[name=zformat][value=zip]', { force: true }); await page.getByText('AES-256').waitFor();
  const aes = (await convert()).data;
  await page.fill('#zpass', ''); await clear();
  await add([f('密.7z', seven.data), f('加密.zip', aes)]);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'unzip');
  await page.click('#go'); await status('有加密，請在「密碼」欄');
  await page.fill('#zpass', 'nope'); await page.click('#go'); await status('密碼不對');
  await page.fill('#zpass', 'abc'); await page.click('#go'); await page.getByText('解出 6 個檔案').waitFor();
  const [all] = await Promise.all([page.waitForEvent('download'), page.getByText('全部下載').click()]);
  const back = await JSZip.loadAsync(fs.readFileSync(await all.path()));
  assert.equal(await back.file('密/我的資料夾/說明.txt').async('string'), '中文內容'.repeat(500));
  assert.ok(back.file('加密/另外.txt'));
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByLabel('下載 密/另外.txt').click()]);
  assert.equal(one.suggestedFilename(), '另外.txt');
  await page.fill('#zpass', '');
  await page.getByText('放回清單繼續處理').click(); await page.locator('#list .name', { hasText: '說明.txt' }).first().waitFor();
  fs.rmSync(dir, { recursive: true });
});
await test('解壓縮 RAR4、RAR5、壞檔', async () => {
  await add([f('sample.rar', fs.readFileSync('fixtures/sample.rar')), f('sample-rar5.rar', fs.readFileSync('fixtures/sample-rar5.rar')), f('壞.zip', Buffer.from('nope'))]);
  await page.click('#go'); await page.getByText('解出 7 個檔案').waitFor(); await status('壞.zip');
  assert.ok(await page.isVisible('text=sample/testdir/test.txt'));
});
await test('解壓縮 Mac 的 DMG 與 iOS 的 IPA，再轉成 ZIP', async () => {
  // IPA 就是 ZIP：裡面是 Payload/App.app
  const ipa = new JSZip(); ipa.file('Payload/Demo.app/Info.plist', '<plist><dict><key>CFBundleName</key><string>Demo</string></dict></plist>');
  await clear(); await add([f('Demo.ipa', await ipa.generateAsync({ type: 'nodebuffer' }))]);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'unzip');
  await page.click('#go'); await page.getByText('解出 1 個檔案').waitFor();
  // DMG：用公開的開源軟體 Rectangle 的官方 DMG（不放進版控，見 .gitignore；沒有就略過）
  const dmg = 'fixtures/dmg/Rectangle2.0.5.dmg';
  if (!fs.existsSync(dmg)) return console.log('  （略過 DMG：沒有 fixtures/dmg/Rectangle2.0.5.dmg）');
  await clear(); await add([f('Rectangle2.0.5.dmg', fs.readFileSync(dmg))]);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'unzip');
  await page.click('#go'); await page.getByText(/解出 \d+ 個檔案/).waitFor({ timeout: 60000 });
  const [all] = await Promise.all([page.waitForEvent('download'), page.getByText('全部下載').click()]);
  const back = await JSZip.loadAsync(fs.readFileSync(await all.path()));
  const plist = Object.keys(back.files).find(p => p.endsWith('Rectangle.app/Contents/Info.plist'));
  assert.ok(plist, Object.keys(back.files).slice(0, 10).join(', '));
  assert.match(await back.file(plist).async('string'), /CFBundleName/);
  assert.ok(Object.keys(back.files).some(p => p.endsWith('Contents/MacOS/Rectangle')));
});
await test('右半邊預覽：PDF 逐頁、圖片、Word、TXT、解壓縮的檔案', async () => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await add([f('預覽.pdf', doc3)]); await pages(3);
  await page.waitForFunction(() => document.querySelectorAll('#preview .pv-page').length === 3);
  await page.waitForFunction(() => { const c = document.querySelector('#preview canvas'); return c && c.width > 300; });
  const ink = await page.evaluate(() => { const c = document.querySelector('#preview canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100) n++; return n; });
  assert.ok(ink > 200, '預覽的 PDF 頁面是空白的');
  assert.ok((await page.locator('#preview').boundingBox()).x > 700, '預覽應在右半邊');
  await shot('preview-pdf');
  await clear(); await add([f('照片.jpg', jpg), f('筆記.txt', Buffer.from('第一行\n第二行'))]);
  await page.locator('#preview img.pv-img').waitFor();
  await page.click('#list li:nth-child(2) .name'); await page.locator('#preview pre').getByText('第二行').waitFor();
  await clear(); await page.locator('#preview').waitFor({ state: 'hidden' }); // 沒有檔案時預覽區收起來
  await add([f('sample.rar', fs.readFileSync('fixtures/sample.rar'))]);
  await page.click('#go'); await page.getByText('解出 3 個檔案').waitFor();
  await page.getByTitle('預覽 test.txt').click(); await page.locator('#preview pre').getByText('test text document').waitFor();
});
await test('編輯 Word：改字後存檔，其他格式不變', async () => {
  await add([f('報告.docx', docx)]);
  const title = page.locator('#preview .ed-run', { hasText: '年度報告' });
  await title.waitFor(); await title.click(); await page.keyboard.press('End'); await page.keyboard.type('（修訂）');
  const right = page.locator('#preview .ed-run', { hasText: /^右邊$/ });
  await right.evaluate(n => getSelection().selectAllChildren(n)); await page.keyboard.type('Right');
  await page.getByText('已修改 2 處').first().waitFor();
  await page.locator('#list').getByText('已修改').waitFor();
  await shot('edit-word');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  assert.equal(d.suggestedFilename(), '報告_已編輯.docx');
  const saved = fs.readFileSync(await d.path());
  const out = await JSZip.loadAsync(saved), before = await JSZip.loadAsync(docx);
  const x = await out.file('word/document.xml').async('string'), y = await before.file('word/document.xml').async('string');
  assert.match(x, />年度報告（修訂）</); assert.match(x, />Right</); assert.doesNotMatch(x, /[\ue000-\ue019]/);
  const strip = t => t.slice(t.indexOf('<w:body')).replace(/<w:t[^>]*>[^<]*<\/w:t>/g, ''); // 根元素的命名空間宣告順序會變，意思相同
  assert.equal(strip(x), strip(y), '除了文字之外的 XML 不應改變');
  assert.equal(await out.file('word/styles.xml').async('string'), await before.file('word/styles.xml').async('string'));
  await clear(); await add([f('改.docx', saved)]); const pdf = await convert();
  await clear(); await add([f('改.pdf', pdf.data)]); await page.locator('#list').getByText(/\d+ 頁/).first().waitFor(); await fmt('txt');
  assert.match((await convert()).data.toString(), /年度報告（修訂）/);
});
await test('編輯 Word：一行一行往下打、Enter 換段、Backspace 接段、空段打字、輸入法', async () => {
  const doc = new D.Document({ sections: [{ children: [
    new D.Paragraph({ alignment: 'center', children: [new D.TextRun({ text: '第一段', bold: true }), new D.TextRun('文字')] }),
    new D.Paragraph({ indent: { left: 720 }, children: [new D.TextRun('第二段')] }),
    new D.Paragraph({ children: [] }),
    new D.Paragraph({ indent: { left: 360 }, children: [new D.TextRun({ text: '第四段', italics: true })] }),
    new D.Paragraph({ children: [new D.TextRun('末段')] }),
  ] }] });
  await add([f('連續.docx', await D.Packer.toBuffer(doc))]);
  const run = t => page.locator('#preview .ed-run', { hasText: new RegExp(`^${t}$`) });
  await run('文字').waitFor();
  // 方向鍵往下移到第二段尾巴打字，再往下到空段打字
  await run('文字').click(); await page.keyboard.press('End'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('End');
  await page.keyboard.type('A');
  await run('第二段A').waitFor();
  await page.keyboard.press('ArrowDown'); await page.keyboard.type('空段打字');
  await run('空段打字').waitFor();
  // Enter 在「第四段」中間拆段
  await run('第四段').click(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter'); await page.keyboard.type('新');
  await run('新段').waitFor(); await run('第四').waitFor();
  // 在第二段段首按 Backspace 接回第一段
  await run('第二段A').click(); await page.keyboard.press('Home'); await page.keyboard.press('Backspace');
  assert.equal(await page.evaluate(() => document.querySelector('#preview .ed-run[data-key]')?.closest('p').textContent.replace(/​/g, '')), '第一段文字第二段A');
  // 選取跨兩段刪掉：從「第四」的「四」到「新段」的「新」
  await page.evaluate(() => {
    const runs = [...document.querySelectorAll('#preview .ed-run')];
    const a = runs.find(n => n.textContent === '第四'), b = runs.find(n => n.textContent === '新段');
    getSelection().setBaseAndExtent(a.firstChild, 1, b.firstChild, 1);
  });
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => [...document.querySelectorAll('#preview p')].some(p => p.textContent.replace(/\u200b/g, '') === '第段'));
  // 輸入法：在「末段」前面用注音打「最」
  await run('末段').click(); await page.keyboard.press('Home');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: 'ㄗㄨㄟˋ', selectionStart: 4, selectionEnd: 4 });
  await cdp.send('Input.insertText', { text: '最' });
  await run('最末段').waitFor();
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  const x = await (await JSZip.loadAsync(fs.readFileSync(await d.path()))).file('word/document.xml').async('string');
  assert.doesNotMatch(x, /[-​]/);
  const paras = [...x.matchAll(/<w:p\b[^>]*?(?:\/>|>.*?<\/w:p>)/gs)].map(m => m[0]);
  const text = p => [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
  assert.deepEqual(paras.map(text), ['第一段文字第二段A', '空段打字', '第段', '最末段']);
  assert.match(paras[0], /<w:jc w:val="center"\/>/); assert.match(paras[0], /<w:b\/>.*?第一段/s, '粗體要保留');
  assert.match(paras[2], /<w:ind w:left="360"\/>/); assert.match(paras[2], /<w:i\/>/, '斜體要保留');
  assert.doesNotMatch(paras[0], /<w:ind w:left="720"/, '接段後用前一段的段落格式');
  assert.equal(paras.filter(p => /<w:t[ >]<\/w:t>|<w:t\/>/.test(p)).length, 0, '不應留下空的文字區塊');
});
await test('Word 工具列：選字變粗體與改色、置中、標題 1、項目符號、復原，存檔寫進 XML', async () => {
  const doc = new D.Document({ sections: [{ children: [
    new D.Paragraph({ children: [new D.TextRun('甲乙丙丁戊')] }),
    new D.Paragraph({ children: [new D.TextRun('第二段')] }),
    new D.Paragraph({ children: [new D.TextRun('第三段')] }),
    new D.Paragraph({ children: [new D.TextRun('不要動')] }),
  ] }] });
  const buf = await D.Packer.toBuffer(doc);
  await add([f('工具列.docx', buf)]);
  const run = t => page.locator('#preview .ed-run', { hasText: new RegExp(`^${t}$`) });
  const tb = name => page.locator(`#preview .tb [aria-label="${name}"]`);
  await run('甲乙丙丁戊').waitFor(); await tb('粗體').waitFor();
  assert.equal(await tb('復原').isDisabled(), true);
  // 選「乙丙」→ 粗體（Ctrl+B）→ 改紅色
  await page.evaluate(() => { const n = [...document.querySelectorAll('#preview .ed-run')].find(x => x.textContent === '甲乙丙丁戊'); n.closest('.ed-body').focus(); getSelection().setBaseAndExtent(n.firstChild, 1, n.firstChild, 3); });
  await page.keyboard.press('Control+b');
  await run('乙丙').waitFor();
  assert.equal(await tb('粗體').getAttribute('aria-pressed'), 'true');
  assert.equal(await run('乙丙').evaluate(n => getComputedStyle(n).fontWeight), '700');
  assert.equal(await run('甲').evaluate(n => getComputedStyle(n).fontWeight), '400', '只改選到的字');
  await page.locator('#preview .tb-color').evaluate(i => { i.value = '#ff0000'; i.dispatchEvent(new Event('change')); });
  assert.equal(await run('乙丙').evaluate(n => getComputedStyle(n).color), 'rgb(255, 0, 0)');
  await page.locator('#preview .tb-font').selectOption('標楷體');
  assert.match(await run('乙丙').evaluate(n => getComputedStyle(n).fontFamily), /^"?標楷體/, '文字區塊要真的換字型');
  // 第二段置中（Ctrl+E）
  await run('第二段').click(); await page.keyboard.press('Control+e');
  assert.equal(await run('第二段').evaluate(n => getComputedStyle(n.closest('p')).textAlign), 'center');
  assert.equal(await tb('置中').getAttribute('aria-pressed'), 'true');
  // 第三段套「標題 1」，再加項目符號
  await run('第三段').click();
  await page.locator('#preview .tb-style').selectOption('h1');
  await page.waitForFunction(() => { const n = [...document.querySelectorAll('#preview .ed-run')].find(x => x.textContent === '第三段'); return n && parseFloat(getComputedStyle(n).fontSize) > 18; });
  assert.equal(await page.locator('#preview .tb-style').inputValue(), 'h1');
  await tb('項目符號').click();
  await page.waitForFunction(() => document.querySelector('#preview .tb [aria-label="項目符號"]')?.getAttribute('aria-pressed') === 'true');
  // 打字後復原：字不見、項目符號還在；再復原一次項目符號也拿掉
  await page.keyboard.press('End'); await page.keyboard.type('X');
  await run('第三段X').waitFor();
  await page.keyboard.press('Control+z'); await run('第三段').waitFor();
  assert.equal(await tb('項目符號').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('#preview .tb [aria-label="項目符號"]')?.getAttribute('aria-pressed') === 'false');
  await page.keyboard.press('Control+y');
  await page.waitForFunction(() => document.querySelector('#preview .tb [aria-label="項目符號"]')?.getAttribute('aria-pressed') === 'true');
  await run('第三段').waitFor();
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  const z = await JSZip.loadAsync(fs.readFileSync(await d.path()));
  const x = await z.file('word/document.xml').async('string');
  const paras = [...x.matchAll(/<w:p\b[^>]*?(?:\/>|>.*?<\/w:p>)/gs)].map(m => m[0]);
  const text = p => [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
  assert.deepEqual(paras.map(text), ['甲乙丙丁戊', '第二段', '第三段', '不要動']);
  const bold = paras[0].match(/<w:r>(?:(?!<\/w:r>).)*乙丙<\/w:t><\/w:r>/s)?.[0];
  assert.ok(bold, '乙丙 要拆成自己的 run'); assert.match(bold, /<w:b\/>/); assert.match(bold, /<w:color w:val="FF0000"\/>/); assert.match(bold, /<w:rFonts w:ascii="標楷體"/);
  assert.doesNotMatch(paras[0].replace(bold, ''), /<w:b\/>|<w:color/, '其他字不變');
  assert.match(paras[1], /<w:jc w:val="center"\/>/);
  const style = paras[2].match(/<w:pStyle w:val="([^"]+)"\/>/)?.[1];
  assert.ok(style, '要有 w:pStyle'); assert.match(paras[2], /<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="\d+"\/><\/w:numPr>/);
  const styles = await z.file('word/styles.xml').async('string');
  assert.match(styles, new RegExp(`w:styleId="${style}"[^>]*>\\s*<w:name w:val="heading 1"`, 'i'));
  const numbering = await z.file('word/numbering.xml')?.async('string');
  assert.match(numbering ?? '', /<w:numFmt w:val="bullet"\/>/, 'numbering.xml 要有項目符號定義');
  const orig = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  const last = s => [...s.matchAll(/<w:p\b[^>]*?(?:\/>|>.*?<\/w:p>)/gs)].map(m => m[0])[3];
  assert.equal(last(x), last(orig), '沒動到的段落 XML 原樣');
});
await test('Word 表格橫書不被當成直書，頁面等比縮放、縮放後仍可編輯', async () => {
  const z = await JSZip.loadAsync(docx);
  z.file('word/document.xml', (await z.file('word/document.xml').async('string')).replace(/<w:tcPr>/g, '<w:tcPr><w:textDirection w:val="lrTb"/>'));
  await add([f('表格.docx', await z.generateAsync({ type: 'nodebuffer' }))]);
  const cell = page.locator('#preview td .ed-run', { hasText: '項目2' }).first();
  await cell.waitFor();
  const look = () => page.evaluate(() => {
    const sec = document.querySelector('#preview section'), body = sec.closest('.pv-body');
    return { mode: getComputedStyle(document.querySelector('#preview td')).writingMode, ratio: sec.getBoundingClientRect().width / sec.offsetWidth, room: body.clientWidth, w: sec.getBoundingClientRect().width, over: body.scrollWidth > body.clientWidth + 1 };
  });
  for (const width of [1400, 375]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(200);
    const v = await look();
    assert.equal(v.mode, 'horizontal-tb', 'lrTb 是橫書');
    assert.ok(v.w <= v.room && !v.over, `頁面不應超出預覽寬：${JSON.stringify(v)}`);
    if (width === 1400) assert.ok(v.ratio > 0.999, `Word 編輯時加寬，大螢幕應以原尺寸顯示：${JSON.stringify(v)}`);
    else assert.ok(v.ratio < 1 && v.w > v.room * 0.8, `窄螢幕頁面應整體縮到預覽寬，不是被擠窄：${JSON.stringify(v)}`);
  }
  // 轉成 PDF 也是橫書：「項目2」要在同一行，不能拆成一字一行
  await page.setViewportSize({ width: 1000, height: 800 }); await act('pdf');
  const lr = await convert(); await clear(); await add([f('lr.pdf', lr.data)]); await page.locator('#list').getByText(/\d+ 頁/).first().waitFor(); await fmt('txt');
  const t = (await convert()).data.toString();
  assert.match(t, /項目2 說明文字 200/, 'Word 轉 PDF 的表格不應變成直書');
  await clear(); await add([f('表格.docx', await z.generateAsync({ type: 'nodebuffer' }))]); await cell.waitFor();
  await page.setViewportSize({ width: 375, height: 900 });
  await cell.scrollIntoViewIfNeeded(); await cell.click(); await page.keyboard.press('End'); await page.keyboard.type('乙');
  assert.equal(await cell.textContent(), '項目2乙');
  await page.setViewportSize({ width: 1000, height: 800 });
  page.once('dialog', d => d.accept());
});
await test('編輯 Excel：改數字、文字、公式，樣式保留', async () => {
  await add([f('銷售.xlsx', fs.readFileSync('fixtures/sample.xlsx'))]);
  await page.locator('#preview td[data-ref=A1]').getByText('品項').waitFor();
  assert.equal(await page.textContent('#preview td[data-ref=D2]'), '=B2*C2');
  await page.click('#preview td[data-ref=C2]'); await page.keyboard.type('6'); await page.keyboard.press('Enter');
  await page.dblclick('#preview td[data-ref=A3]'); await page.keyboard.press('Control+A'); await page.keyboard.type('芭樂'); await page.keyboard.press('Enter');
  await page.click('#preview td[data-ref=D6]'); await page.fill('.ed-formula', '=D5*1.05'); await page.press('.ed-formula', 'Enter');
  await page.click('#preview td[data-ref=E1]'); await page.keyboard.insertText('備註'); await page.keyboard.press('Tab');
  await page.click('#preview td[data-ref=B4]'); await page.keyboard.press('Delete');
  await page.getByRole('tab', { name: '備註' }).click(); await page.locator('#preview td[data-ref=A1]').getByText('第二張表').waitFor();
  await page.getByRole('tab', { name: '銷售' }).click(); await page.locator('#preview td.ed-changed').first().waitFor();
  assert.equal(await page.locator('#preview td.ed-changed').count(), 5);
  await shot('edit-excel');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  assert.equal(d.suggestedFilename(), '銷售_已編輯.xlsx');
  fs.copyFileSync(await d.path(), path.join(shots ?? os.tmpdir(), 'edited.xlsx'));
  const sx = await (await JSZip.loadAsync(fs.readFileSync(await d.path()))).file('xl/worksheets/sheet1.xml').async('string');
  const cell = ref => sx.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>.*?</c>)`))?.[0] ?? '';
  assert.match(cell('C2'), /<v>6<\/v>/); assert.match(cell('A3'), /芭樂/); assert.match(cell('E1'), /備註/);
  assert.match(cell('D6'), /<f>D5\*1.05<\/f>/); assert.equal(cell('D7'), '', '公式列按 Enter 不應寫到下一格');
  assert.match(cell('B2'), /s="2"/); assert.doesNotMatch(cell('B4'), /<v>/);
  await page.setViewportSize({ width: 1000, height: 800 });
});
await test('編輯 Excel：有計算順序表（calcChain）的檔案也能存檔，存檔後拿掉 calcChain', async () => {
  const z = await JSZip.loadAsync(fs.readFileSync('fixtures/sample.xlsx'));
  z.file('xl/calcChain.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><c r="D2" i="1"/></calcChain>');
  const rels = await z.file('xl/_rels/workbook.xml.rels').async('string');
  z.file('xl/_rels/workbook.xml.rels', rels.replace('</Relationships>', '<Relationship Id="rIdCalc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/calcChain" Target="calcChain.xml"/></Relationships>'));
  const types = await z.file('[Content_Types].xml').async('string');
  z.file('[Content_Types].xml', types.replace('</Types>', '<Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/></Types>'));
  await add([f('計算.xlsx', await z.generateAsync({ type: 'nodebuffer' }))]);
  await page.locator('#preview td[data-ref=A1]').getByText('品項').waitFor();
  await page.click('#preview td[data-ref=C2]'); await page.keyboard.type('9'); await page.keyboard.press('Enter');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  assert.equal(d.suggestedFilename(), '計算_已編輯.xlsx');
  const out = await JSZip.loadAsync(fs.readFileSync(await d.path()));
  assert.equal(out.file('xl/calcChain.xml'), null);
  assert.doesNotMatch(await out.file('xl/_rels/workbook.xml.rels').async('string'), /calcChain/);
  assert.doesNotMatch(await out.file('[Content_Types].xml').async('string'), /calcChain/);
  assert.match(await out.file('xl/workbook.xml').async('string'), /fullCalcOnLoad="1"/);
  assert.match((await out.file('xl/worksheets/sheet1.xml').async('string')).match(/<c r="C2"[^>]*?(?:\/>|>.*?<\/c>)/)[0], /<v>9<\/v>/);
});
await test('停止', async () => {
  await add([f('x.pdf', doc3)]); await pages(3); await fmt('png'); await page.selectOption('#dpi', '300');
  await page.waitForFunction(() => !go.disabled); await page.evaluate(() => { go.click(); go.click(); });
  await status('已停止');
  await page.selectOption('#dpi', '150');
});
await test('深色／淺色切換：記住選擇，沒選過就跟系統', async () => {
  const look = () => page.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('input[name=theme]:checked')?.value]);
  const DARK = 'rgb(20, 25, 23)', LIGHT = 'rgb(238, 241, 240)';
  await page.emulateMedia({ colorScheme: 'light' }); await page.evaluate(() => localStorage.removeItem('theme')); await page.reload();
  assert.deepEqual(await look(), [LIGHT, 'light']);
  await page.getByLabel('深色', { exact: true }).check({ force: true }); assert.deepEqual(await look(), [DARK, 'dark']);
  await page.reload(); assert.deepEqual(await look(), [DARK, 'dark'], '重新整理後要記得深色');
  await page.emulateMedia({ colorScheme: 'dark' }); await page.getByLabel('淺色', { exact: true }).check({ force: true });
  await page.reload(); assert.deepEqual(await look(), [LIGHT, 'light'], '系統深色時仍可選淺色');
  await page.evaluate(() => localStorage.removeItem('theme')); await page.reload();
  assert.deepEqual(await look(), [DARK, 'dark'], '沒選過就跟系統');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.querySelector('input[name=theme]:checked')?.value === 'light', null, { timeout: 3000 });
  assert.deepEqual(await look(), [LIGHT, 'light'], '系統切換時跟著變');
});
await test('頂部列捲動時固定在上方，預覽區不被蓋住', async () => {
  await page.setViewportSize({ width: 1400, height: 700 });
  await add([...Array.from({ length: 12 }, (_, i) => f(`n${i}.txt`, Buffer.from('x'.repeat(i + 1)))), f('銷售.xlsx', fs.readFileSync('fixtures/sample.xlsx'))]);
  await page.click('#list .name >> text=銷售.xlsx'); await page.locator('#preview .ed-grid').waitFor();
  for (const y of [300, 99999]) {
    await page.evaluate(y => scrollTo(0, y), y); await page.waitForTimeout(100);
    const v = await page.evaluate(() => { const t = document.querySelector('.top').getBoundingClientRect(), p = document.querySelector('#preview').getBoundingClientRect(); return { y: scrollY, top: t.top, bottom: t.bottom, pv: p.top, pvEnd: p.bottom, h: innerHeight, hit: !!document.elementFromPoint(innerWidth / 2, 20)?.closest('.top') }; });
    assert.ok(v.y > 0 && v.top === 0 && v.hit, `頂部列應固定：${JSON.stringify(v)}`);
    assert.ok(v.pv >= v.bottom && v.pvEnd <= v.h, `預覽區不應被蓋住：${JSON.stringify(v)}`);
  }
  await page.evaluate(() => scrollTo(0, 0)); await page.setViewportSize({ width: 1000, height: 800 });
});
await test('手機寬度不橫向溢出、深色模式', async () => {
  await add([f('x.pdf', doc3), f('1.jpg', jpg)]); await pages(3);
  await page.setViewportSize({ width: 375, height: 800 }); await shot('mobile');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ colorScheme: 'dark' }); await page.setViewportSize({ width: 1400, height: 900 }); await shot('dark');
});
await test('中英並列：介面補英文，文件內容不受影響', async () => {
  await page.setViewportSize({ width: 1400, height: 900 });
  // 英文要在幾 MB 的內嵌資料之前就補上，否則開啟時會先只有中文、再擠出英文
  const html = fs.readFileSync('FileKit.html', 'utf8'), boot = html.indexOf('Choose files');
  assert.ok(boot > 0 && boot < html.indexOf('id="wasm7z"') && boot < html.indexOf('id="assets"'), '英文對照要放在大塊資料前面');
  await clear();
  assert.equal(await page.textContent('#add .i18n'), 'Choose files');
  // 文件裡剛好寫著介面上的字，也不能被補上英文
  const doc = new D.Document({ sections: [{ children: [new D.Paragraph({ children: [new D.TextRun('開始轉換')] }), new D.Paragraph({ children: [new D.TextRun('全部清除')] })] }] });
  await add([f('雙語.docx', await D.Packer.toBuffer(doc)), f('雙語.txt', Buffer.from('選擇檔案'))]);
  await page.locator('#preview .ed-run', { hasText: '開始轉換' }).first().waitFor();
  assert.equal(await page.locator('#preview .ed-scroll .i18n').count(), 0, '文件內容不加英文');
  assert.match(await page.getAttribute('#preview .tb-btn[aria-label=粗體]', 'title'), /粗體（Ctrl\+B）\nBold \(Ctrl\+B\)/);
  assert.equal(await page.textContent('#go .i18n'), 'Convert');
  assert.equal(await page.textContent('#todo h2 .i18n'), 'What to do');
  await page.locator('#list .name', { hasText: '雙語.txt' }).click(); await page.locator('#preview pre').getByText('選擇檔案').waitFor();
  assert.equal(await page.locator('#preview pre .i18n').count(), 0, '文字檔預覽不加英文');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
/* ---------- 影音轉換 ---------- */
// 素材用程式產生：canvas 畫每秒換色的畫面加雜訊，WebCodecs 編成 H.264＋AAC 的 MP4；另做一個 WAV。
// 檢查都在另一個 file:// 分頁做：用 Mediabunny 讀格式、編碼、長度，再用 <video>／<audio> 實際播放。
const lab = await ctx.newPage();
await lab.goto(pathToFileURL(path.resolve('LICENSE')).href); // file:// 才能用 WebCodecs
const { build: esbuild } = await import('esbuild');
await lab.addScriptTag({ content: (await esbuild({ stdin: { contents: "export * from 'mediabunny'", resolveDir: '.' }, bundle: true, format: 'iife', globalName: 'MB', write: false, minify: true, logLevel: 'error' })).outputFiles[0].text });
const COLORS = [[224, 0, 0], [0, 192, 0], [0, 0, 224], [224, 224, 0]]; // 第 0、1、2、3 秒的底色
const sampleMp4 = Buffer.from(await lab.evaluate(async colors => {
  const W = 640, H = 480, FPS = 30, SEC = 4;
  const c = new OffscreenCanvas(W, H), x = c.getContext('2d');
  const out = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget() });
  const video = new MB.CanvasSource(c, { codec: 'avc', bitrate: 6e6 }), audio = new MB.AudioBufferSource({ codec: 'aac', bitrate: 128e3 });
  out.addVideoTrack(video, { frameRate: FPS }); out.addAudioTrack(audio);
  await out.start();
  let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < FPS * SEC; i++) {
    x.fillStyle = `rgb(${colors[Math.floor(i / FPS)]})`; x.fillRect(0, 0, W, H);
    for (let k = 0; k < 400; k++) { x.fillStyle = `hsl(${rnd() * 360} 80% 50%)`; x.fillRect(rnd() * W, H / 2 + rnd() * H / 2, 12, 12); } // 下半部雜訊：讓壓縮有東西可省
    x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); // 左上角白色方塊：檢查旋轉、翻轉、裁切
    await video.add(i / FPS, 1 / FPS);
  }
  const buf = new AudioBuffer({ numberOfChannels: 2, length: 48000 * SEC, sampleRate: 48000 });
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let k = 0; k < d.length; k++) d[k] = .3 * Math.sin(2 * Math.PI * 440 * k / 48000); }
  await audio.add(buf);
  await out.finalize();
  return [...new Uint8Array(out.target.buffer)];
}, COLORS));
const wav = (sec, rate = 44100) => { // 16 位元立體聲正弦波
  const n = sec * rate, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let k = 0; k < n; k++) { const v = Math.round(9000 * Math.sin(2 * Math.PI * 330 * k / rate)); b.writeInt16LE(v, 44 + k * 4); b.writeInt16LE(v, 46 + k * 4); }
  return b;
};
const sampleWav = wav(3);
/** 讀出格式、編碼、長度，並實際播放一小段；at：順便取這個時間點畫面上方的顏色 */
const inspect = (data, at, extra = {}) => lab.evaluate(async ([bytes, at, extra]) => {
  const blob = new Blob([new Uint8Array(bytes)]);
  const input = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS });
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
  const info = { format: (await input.getFormat()).name, duration: await input.computeDuration(), video: v && { codec: v.codec, w: v.displayWidth, h: v.displayHeight }, audio: a && { codec: a.codec } };
  if (v && at != null) {
    const shot = await new MB.CanvasSink(v).getCanvas(Math.max(at, await v.getFirstTimestamp()));
    const c = shot.canvas, x = c.getContext('2d');
    info.color = [...x.getImageData(c.width / 2, 8, 1, 1).data].slice(0, 3);
    info.at = (extra.pts ?? []).map(([u, v]) => [...x.getImageData(u * c.width | 0, v * c.height | 0, 1, 1).data].slice(0, 3));
    if (extra.white) { // 這個範圍裡有幾個白點（找文字）
      const [u0, v0, u1, v1] = extra.white, d = x.getImageData(u0 * c.width | 0, v0 * c.height | 0, (u1 - u0) * c.width | 0, (v1 - v0) * c.height | 0).data;
      info.white = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 230 && d[k + 1] > 230 && d[k + 2] > 230) info.white++;
    }
  }
  const player = document.createElement(v ? 'video' : 'audio');
  player.muted = true; player.src = URL.createObjectURL(blob);
  await new Promise((ok, no) => { player.onloadedmetadata = ok; player.onerror = () => no(new Error(`無法播放：${player.error?.message}`)); });
  info.played = await player.play().then(() => new Promise(r => setTimeout(r, 300))).then(() => player.currentTime > 0);
  info.playerDuration = player.duration; if (v) info.playerSize = [player.videoWidth, player.videoHeight];
  player.pause(); URL.revokeObjectURL(player.src);
  return info;
}, [[...data], at, extra]);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}：${a} 應接近 ${b}`);
const sameColor = (got, want, what) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 60), `${what}：顏色 ${got} 應接近 ${want}`);
const playable = (info, sec, tol = .15) => {
  assert.ok(info.played, '要能播放'); near(info.duration, sec, tol, '長度'); near(info.playerDuration, sec, tol + .1, '播放器讀到的長度');
};
const mediaReady = name => page.locator('#list li', { hasText: name }).locator('.meta', { hasText: /\d:\d\d\.\d/ }).first().waitFor();
const vformat = k => pick(`input[name=vformat][value=${k}]`), aformat = k => pick(`input[name=aformat][value=${k}]`);

await test('影片轉格式與壓縮：MP4 → WebM 縮小、→ MOV；WebM 再轉回 MP4', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4');
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'vconv', '只有影片時預設轉檔');
  assert.equal(await page.locator('#list li .meta').first().textContent().then(t => /0:04\.0，640×480/.test(t)), true);
  await page.locator('#preview video.pv-media').waitFor();
  assert.equal(await page.textContent('#actions label:has(input[value=vconv]) .a-title .i18n'), 'Convert video');
  await vformat('webm'); await page.selectOption('#vres', '360'); await page.selectOption('#vqual', 'low');
  const webm = await convert();
  assert.equal(webm.name, '素材.webm'); assert.ok(webm.data.length < sampleMp4.length, `壓縮後 ${webm.data.length} 應小於原本 ${sampleMp4.length}`);
  let i = await inspect(webm.data, 2.5);
  assert.equal(i.format, 'WebM'); assert.match(i.video.codec, /vp9|vp8|av1/); assert.equal(i.audio.codec, 'opus');
  assert.deepEqual([i.video.w, i.video.h], [480, 360]); assert.deepEqual(i.playerSize, [480, 360]); playable(i, 4); sameColor(i.color, COLORS[2], '2.5 秒');
  await vformat('mov'); await page.selectOption('#vres', '0'); await page.selectOption('#vqual', 'medium');
  const mov = await convert();
  assert.equal(mov.name, '素材.mov');
  i = await inspect(mov.data, 0.5);
  assert.equal(i.format, 'QuickTime File Format'); assert.equal(i.video.codec, 'avc'); assert.equal(i.audio.codec, 'aac');
  assert.deepEqual([i.video.w, i.video.h], [640, 480]); playable(i, 4); sameColor(i.color, COLORS[0], '0.5 秒');
  await clear(); await add([f('縮小.webm', webm.data)]); await mediaReady('縮小.webm');
  await vformat('mp4'); await page.selectOption('#vres', '720');
  const mp4 = await convert();
  assert.equal(mp4.name, '縮小.mp4');
  i = await inspect(mp4.data, 3.5);
  assert.equal(i.format, 'MP4'); assert.equal(i.video.codec, 'avc'); assert.deepEqual([i.video.w, i.video.h], [480, 360], '不會放大'); playable(i, 4); sameColor(i.color, COLORS[3], '3.5 秒');
  await vformat('mp4'); await page.selectOption('#vres', '0');
});
await test('影片轉音檔：MP3、WAV、M4A', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4');
  await act('aconv');
  for (const [k, format, codec] of [['mp3', 'MP3', 'mp3'], ['wav', 'WAVE', 'pcm-s16'], ['m4a', 'MP4', 'aac']]) {
    await aformat(k);
    assert.equal(await page.isVisible('#abit'), k !== 'wav', 'WAV 不用選音質');
    const r = await convert();
    assert.equal(r.name, `素材.${k}`);
    const i = await inspect(r.data);
    assert.equal(i.format, format); assert.equal(i.audio.codec, codec); assert.equal(i.video, null, '不應有影像'); playable(i, 4, .2);
  }
});
await test('音檔互轉：WAV → MP3、M4A、OGG、FLAC；MP3 → WAV', async () => {
  await add([f('鈴聲.wav', sampleWav)]); await mediaReady('鈴聲.wav');
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'aconv', '只有音檔時預設轉成音檔');
  assert.deepEqual(await page.$$eval('#actions input', n => n.map(i => i.value)), ['aconv', 'clip', 'edit', 'zip'], '音檔沒有影片才有的動作');
  await page.locator('#preview audio.pv-media').waitFor();
  let mp3;
  for (const [k, format, codec] of [['mp3', 'MP3', 'mp3'], ['m4a', 'MP4', 'aac'], ['ogg', 'Ogg', 'opus'], ['flac', 'FLAC', 'flac']]) {
    await aformat(k);
    const r = await convert();
    assert.equal(r.name, `鈴聲.${k}`);
    const i = await inspect(r.data);
    assert.equal(i.format, format); assert.equal(i.audio.codec, codec); playable(i, 3, .2);
    if (k === 'mp3') mp3 = r.data;
  }
  await clear(); await add([f('鈴聲.mp3', mp3)]); await mediaReady('鈴聲.mp3');
  await aformat('wav');
  const r = await convert();
  assert.equal(r.name, '鈴聲.wav');
  const i = await inspect(r.data);
  assert.equal(i.format, 'WAVE'); playable(i, 3, .2);
  await aformat('mp3');
});
await test('剪一段：影片與音檔只留起點到終點，格式不變；時間打錯會提醒', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4');
  await page.locator('#preview video.pv-media').waitFor();
  await act('clip');
  await page.getByLabel('素材.mp4 的起點').fill('abc'); await page.click('#go'); await status('時間格式不對');
  await page.getByLabel('素材.mp4 的起點').fill('3'); await page.getByLabel('素材.mp4 的終點').fill('0:01'); await page.click('#go'); await status('終點要在起點之後');
  await page.getByLabel('素材.mp4 的起點').fill('1'); await page.getByLabel('素材.mp4 的終點').fill('0:03');
  const r = await convert();
  assert.equal(r.name, '素材_剪輯.mp4');
  const i = await inspect(r.data, 0);
  assert.equal(i.format, 'MP4'); assert.equal(i.video.codec, 'avc'); assert.equal(i.audio.codec, 'aac'); playable(i, 2, .15);
  sameColor(i.color, COLORS[1], '剪出來的第一個畫面是第 1 秒的綠色');
  await clear(); await add([f('鈴聲.wav', sampleWav)]); await mediaReady('鈴聲.wav'); await act('clip');
  await page.getByLabel('鈴聲.wav 的起點').fill('0.5'); await page.getByLabel('鈴聲.wav 的終點').fill('2');
  const a = await convert();
  assert.equal(a.name, '鈴聲_剪輯.wav');
  const j = await inspect(a.data);
  assert.equal(j.format, 'WAVE'); playable(j, 1.5, .05);
});
await test('轉 GIF、擷取畫面', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4');
  const player = page.locator('#preview video.pv-media'); await player.waitFor();
  await act('gif'); await page.selectOption('#gwidth', '320'); await page.selectOption('#gfps', '10');
  await page.getByLabel('素材.mp4 的起點').fill('0.5'); await page.getByLabel('素材.mp4 的終點').fill('1.5');
  const g = await convert();
  assert.equal(g.name, '素材.gif');
  const gif = await lab.evaluate(async bytes => {
    const d = new ImageDecoder({ data: new Uint8Array(bytes), type: 'image/gif' });
    await d.tracks.ready; await d.completed;
    const { image } = await d.decode({ frameIndex: 0 });
    const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), x = c.getContext('2d'); x.drawImage(image, 0, 0);
    return { frames: d.tracks.selectedTrack.frameCount, w: image.displayWidth, h: image.displayHeight, color: [...x.getImageData(c.width / 2, 4, 1, 1).data].slice(0, 3) };
  }, [...g.data]);
  assert.deepEqual([gif.frames, gif.w, gif.h], [10, 320, 240]); sameColor(gif.color, COLORS[0], 'GIF 第一張');
  // 把預覽停在 2.5 秒，擷取的畫面要是第 2 秒的藍色
  await page.getByLabel('素材.mp4 的起點').fill(''); await page.getByLabel('素材.mp4 的終點').fill('');
  await act('frame');
  await player.evaluate(v => { v.currentTime = 2.5; });
  await page.locator('#preview .mnow', { hasText: '0:02.5' }).waitFor();
  const shot = await convert();
  assert.equal(shot.name, '素材_0-02.5.png');
  const p = await pixels(shot.data, 'image/png', [[.5, .02]]);
  assert.deepEqual([p.w, p.h], [640, 480]); sameColor(p.at[0].slice(0, 3), COLORS[2], '擷取的畫面');
});
await test('影音：進度條與停止', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4');
  // 完整跑一次，記下途中的進度
  await page.evaluate(() => { window.seen = []; new MutationObserver(() => seen.push([bar.hidden, bar.value, document.getElementById('status').firstChild?.textContent])).observe(document.getElementById('status'), { childList: true, subtree: true, characterData: true }); });
  await act('vconv'); await vformat('mov');
  await convert();
  const seen = await page.evaluate(() => seen);
  assert.ok(seen.some(([hidden, v, t]) => !hidden && v > 0 && v < 1 && /^轉換中 [1-9]\d?%$/.test(t)), `途中要顯示進度：${JSON.stringify(seen.slice(0, 8))}`);
  // 開始後馬上停止
  await vformat('webm'); await page.selectOption('#vqual', 'high');
  await page.waitForFunction(() => !go.disabled);
  await page.evaluate(() => go.click());
  await page.waitForFunction(() => !bar.hidden && /轉換中 \d+%/.test(document.getElementById('status').textContent));
  await page.evaluate(() => go.click());
  await status('已停止');
  assert.equal(await page.isHidden('#bar'), true);
  await vformat('mp4'); await page.selectOption('#vqual', 'medium');
});
await test('解壓縮出來的影片、音檔可以直接預覽播放', async () => {
  const z = new JSZip(); z.file('影音/素材.mp4', sampleMp4); z.file('影音/鈴聲.wav', sampleWav); z.file('影音/壞掉.mp4', Buffer.from('not a video'));
  await add([f('影音.zip', await z.generateAsync({ type: 'nodebuffer' }))]);
  await page.click('#go'); await page.getByText('解出 3 個檔案').waitFor();
  const ready = sel => page.waitForFunction(sel => { const m = document.querySelector(sel); return m && m.readyState >= 1 && m.duration > 0; }, sel);
  await page.getByTitle('預覽 影音/素材.mp4').click(); await ready('#preview video.pv-media');
  const v = await page.$eval('#preview video.pv-media', m => [m.duration, m.videoWidth, m.videoHeight]);
  near(v[0], 4, .15, '影片長度'); assert.deepEqual(v.slice(1), [640, 480]);
  assert.ok(await page.$eval('#preview video.pv-media', m => { m.muted = true; return m.play().then(() => new Promise(r => setTimeout(r, 300))).then(() => m.currentTime > 0); }), '影片要能播放');
  await page.getByTitle('預覽 影音/鈴聲.wav').click(); await ready('#preview audio.pv-media');
  near(await page.$eval('#preview audio.pv-media', m => m.duration), 3, .05, '音檔長度');
  assert.equal(await page.locator('#preview video').count(), 0, '換檔後舊的播放器要拿掉');
  await page.getByTitle('預覽 影音/壞掉.mp4').click(); await page.locator('#preview .pv-empty', { hasText: '瀏覽器無法播放這個檔案' }).waitFor();
});
/* ---------- 影音編輯 ---------- */
/** 聲音分析：每個時間窗的最大值、RMS、頻率（用過零點估） */
const listen = (data, wins) => lab.evaluate(async ([bytes, wins]) => {
  const input = new MB.Input({ source: new MB.BlobSource(new Blob([new Uint8Array(bytes)])), formats: MB.ALL_FORMATS });
  const a = await input.getPrimaryAudioTrack();
  if (!a) return null;
  const rate = a.sampleRate, all = new Float32Array(Math.ceil(await input.computeDuration() * rate) + rate);
  for await (const s of new MB.AudioSampleSink(a).samples()) {
    const p = new Float32Array(s.numberOfFrames); s.copyTo(p, { planeIndex: 0, format: 'f32-planar' });
    all.set(p.subarray(0, Math.max(0, all.length - Math.round(s.timestamp * rate))), Math.max(0, Math.round(s.timestamp * rate))); s.close();
  }
  return wins.map(([t0, t1]) => {
    const p = all.subarray(Math.round(t0 * rate), Math.round(t1 * rate));
    let peak = 0, sum = 0, cross = 0;
    for (let k = 0; k < p.length; k++) { peak = Math.max(peak, Math.abs(p[k])); sum += p[k] * p[k]; if (k && (p[k - 1] < 0) !== (p[k] < 0)) cross++; }
    return { peak, rms: Math.sqrt(sum / p.length), hz: cross / 2 / (t1 - t0) };
  });
}, [[...data], wins]);
const slide = (id, v) => page.$eval(`#${id}`, (i, v) => { i.value = v; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); }, String(v));
const WHITE = [255, 255, 255];
const editDefaults = () => page.evaluate(() => { // 有些設定這時看不到，直接改值
  const set = (id, v) => { const n = document.getElementById(id); if (n.type === 'checkbox') n.checked = v; else n.value = v; n.dispatchEvent(new Event('input')); n.dispatchEvent(new Event('change')); };
  for (const [id, v] of [['erotate', '0'], ['eflip', 'none'], ['ecrop', 'none'], ['etextpos', 'bc'], ['etextsize', 'm'], ['evol', '1'], ['efadein', '0'], ['efadeout', '0'], ['erange', 'whole'], ['espeed', '1'], ['ejoin', 'join'], ['ebright', '100'], ['econtrast', '100'], ['esat', '100'], ['etext', ''], ['emusic', ''], ['enorm', false]]) set(id, v);
});

await test('影音編輯：旋轉、翻轉、裁切（比例與框選）、調亮度、加文字', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4'); await page.locator('#preview video.pv-media').waitFor();
  await act('edit'); await editDefaults();
  assert.equal(await page.$eval('#go', b => b.firstChild.textContent), '開始編輯');
  assert.equal(await page.textContent('#actions label:has(input[value=edit]) .a-title .i18n'), 'Edit video / audio');
  await page.selectOption('#erotate', '90');
  let r = await convert(); assert.equal(r.name, '素材_編輯.mp4');
  let i = await inspect(r.data, 0.5, { pts: [[1 - 20 / 480, 20 / 640]] });
  assert.deepEqual([i.video.w, i.video.h], [480, 640], '轉 90° 後變直式'); assert.equal(i.audio.codec, 'aac'); playable(i, 4);
  sameColor(i.at[0], WHITE, '左上的白方塊轉到右上');
  await page.selectOption('#erotate', '0'); await page.selectOption('#eflip', 'h');
  i = await inspect((await convert()).data, 0.5, { pts: [[1 - 20 / 640, 20 / 480], [20 / 640, 20 / 480]] });
  assert.deepEqual([i.video.w, i.video.h], [640, 480]); sameColor(i.at[0], WHITE, '左右翻轉後白方塊在右上'); sameColor(i.at[1], COLORS[0], '左上變成底色');
  await page.selectOption('#eflip', 'none'); await page.selectOption('#ecrop', '1:1');
  i = await inspect((await convert()).data, 0.5, { pts: [[20 / 480, 20 / 480]] });
  assert.deepEqual([i.video.w, i.video.h], [480, 480], '正方形裁切'); sameColor(i.at[0], COLORS[0], '左右各裁掉 80，白方塊不見');
  // 在預覽上框選中間一半
  await page.getByRole('button', { name: '框選裁切範圍' }).click();
  const box = await page.locator('#preview .mdrag').boundingBox();
  await page.mouse.move(box.x + box.width * .25, box.y + box.height * .25); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .6, box.y + box.height * .6, { steps: 4 }); await page.mouse.move(box.x + box.width * .75, box.y + box.height * .75, { steps: 4 }); await page.mouse.up();
  assert.equal(await page.$eval('#ecrop', s => s.value), 'custom');
  assert.ok(await page.isVisible('#preview .mcropbox'), '預覽上標出裁切範圍');
  i = await inspect((await convert()).data, 0.5);
  assert.ok(Math.abs(i.video.w - 320) <= 6 && Math.abs(i.video.h - 240) <= 6, `框選裁切：${i.video.w}×${i.video.h}`);
  await page.selectOption('#ecrop', 'none'); await slide('ebright', 50);
  assert.match(await page.$eval('#preview video.pv-media', v => v.style.filter), /brightness\(50%\)/, '預覽也跟著變暗');
  i = await inspect((await convert()).data, 0.5);
  sameColor(i.color, [112, 0, 0], '亮度 50%');
  await slide('ebright', 100); await page.fill('#etext', '測試字幕 Hello'); await page.selectOption('#etextpos', 'tc'); await page.selectOption('#etextsize', 'l');
  i = await inspect((await convert()).data, 0.5, { white: [.2, 0, .8, .2] });
  assert.ok(i.white > 300, `上方中間要有白色文字：${i.white}`);
  await editDefaults();
});
await test('影音編輯：音量、自動平衡、淡入淡出、靜音、換配樂', async () => {
  await add([f('鈴聲.wav', sampleWav)]); await mediaReady('鈴聲.wav'); await act('edit'); await editDefaults();
  assert.equal(await page.isVisible('#erotate'), false, '音檔沒有畫面設定');
  await page.selectOption('#evol', '2');
  let r = await convert(); assert.equal(r.name, '鈴聲_編輯.wav');
  let [w] = await listen(r.data, [[0.5, 2.5]]); near(w.peak, 2 * 9000 / 32768, .03, '音量 200%');
  await page.setChecked('#enorm', true); assert.equal(await page.isVisible('#evol'), false, '自動平衡時不用選音量');
  [w] = await listen((await convert()).data, [[0.5, 2.5]]); near(w.peak, .891, .03, '自動音量平衡到 -1 dBFS');
  await page.setChecked('#enorm', false); await page.selectOption('#evol', '1'); await page.selectOption('#efadein', '1'); await page.selectOption('#efadeout', '1');
  r = await convert(); playable(await inspect(r.data), 3, .05);
  const [a, b, c] = await listen(r.data, [[0, .1], [1.4, 1.6], [2.92, 3]]);
  assert.ok(a.rms < b.rms * .15 && c.rms < b.rms * .15, `淡入淡出：${a.rms} ${b.rms} ${c.rms}`);
  await clear(); await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4'); await act('edit'); await editDefaults();
  await page.selectOption('#evol', '0');
  let i = await inspect((await convert()).data);
  assert.equal(i.audio, null, '靜音就不留聲音'); playable(i, 4);
  await page.selectOption('#evol', '1');
  await add([f('鈴聲.wav', sampleWav)]); await mediaReady('鈴聲.wav'); await act('edit');
  await page.selectOption('#emusic', { label: '鈴聲.wav' });
  r = await convert(); assert.equal(r.name, '素材_編輯.mp4', '配樂不算一個要輸出的檔案');
  i = await inspect(r.data); playable(i, 4); assert.equal(i.audio.codec, 'aac');
  const [m, end] = await listen(r.data, [[.5, 1.5], [3.3, 3.9]]);
  near(m.hz, 330, 15, '原本 440 Hz 換成配樂 330 Hz'); assert.ok(end.peak < .01, '配樂比影片短，後面是靜音');
  await page.selectOption('#emusic', ''); await editDefaults();
});
await test('影音編輯：刪中間一段、只留一段、變速、多段接起來、波形拖曳', async () => {
  await add([f('素材.mp4', sampleMp4)]); await mediaReady('素材.mp4'); await page.locator('#preview video.pv-media').waitFor();
  await act('edit'); await editDefaults();
  await page.selectOption('#erange', 'cut'); await page.click('#go'); await status('還沒設定起點與終點');
  await page.getByLabel('素材.mp4 的起點').fill('1'); await page.getByLabel('素材.mp4 的終點').fill('3');
  let i = await inspect((await convert()).data, 1.5, { pts: [[.5, .02]] });
  playable(i, 2); sameColor(i.color, COLORS[3], '刪掉 1～3 秒，1.5 秒處接上第 3 秒的黃色');
  await page.selectOption('#erange', 'keep'); await page.selectOption('#espeed', '2');
  let r = await convert(); i = await inspect(r.data, 0.75);
  playable(i, 1); sameColor(i.color, COLORS[2], '2 倍速，0.75 秒是原本 2.5 秒');
  let [w] = await listen(r.data, [[.2, .8]]); near(w.hz, 880, 30, '2 倍速聲音變高');
  await page.selectOption('#erange', 'whole'); await page.selectOption('#espeed', '0.5');
  r = await convert(); i = await inspect(r.data, 5); playable(i, 8, .2); sameColor(i.color, COLORS[2], '0.5 倍速，5 秒是原本 2.5 秒');
  [w] = await listen(r.data, [[1, 3]]); near(w.hz, 220, 15, '0.5 倍速聲音變低');
  await page.selectOption('#espeed', '1');
  await add([f('第二段.mp4', sampleMp4)]); await mediaReady('第二段.mp4'); await act('edit');
  assert.ok(await page.isVisible('#ejoin')); assert.equal(await page.locator('#list li button[aria-label^="下移"]').count(), 2, '可以排順序');
  r = await convert(); assert.equal(r.name, '素材_合併.mp4');
  i = await inspect(r.data, 4.5); playable(i, 8, .2); sameColor(i.color, COLORS[0], '第二段從紅色開始');
  await page.selectOption('#ejoin', 'each');
  assert.deepEqual((await names((await convert()).data)).sort(), ['第二段_編輯.mp4', '素材_編輯.mp4']);
  await page.selectOption('#ejoin', 'join');
  await clear(); await add([f('鈴聲.wav', sampleWav), f('鈴聲二.wav', sampleWav)]); await mediaReady('鈴聲二.wav'); await act('edit');
  r = await convert(); assert.equal(r.name, '鈴聲_合併.wav'); playable(await inspect(r.data), 6, .05);
  // 波形：畫出來，拖曳設定起點終點
  await page.locator('#list li', { hasText: '鈴聲.wav' }).locator('.name').click();
  const wave = page.locator('#preview canvas.mwave'); await wave.waitFor();
  await page.waitForFunction(() => { const c = document.querySelector('#preview canvas.mwave'), d = c.getContext('2d').getImageData(0, c.height / 2 - 2, c.width, 4).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k]) n++; return n > c.width; });
  const box = await wave.boundingBox();
  await page.mouse.move(box.x + box.width * .25, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .5, box.y + box.height / 2, { steps: 4 }); await page.mouse.move(box.x + box.width * .75, box.y + box.height / 2, { steps: 4 }); await page.mouse.up();
  const t = async k => parseFloat((await page.getByLabel(`鈴聲.wav 的${k}`).inputValue()).split(':')[1]);
  near(await t('起點'), .75, .1, '波形拖曳的起點'); near(await t('終點'), 2.25, .1, '波形拖曳的終點');
  await clear(); await add([f('素材.mp4', sampleMp4), f('鈴聲.wav', sampleWav)]); await mediaReady('鈴聲.wav'); await act('edit');
  await page.click('#go'); await status('影片和音檔不能接在一起');
  await editDefaults();
});

/* ---------- 進階 PDF：壓縮、密碼、浮水印、頁碼、簽名、取出圖片、表單、OCR ---------- */
const pdfText = async (name, data, n) => { // 把輸出的 PDF 放回清單轉成 TXT，確認文字抽得出來
  await clear(); await add([f(name, data)]); await pages(n); await fmt('txt');
  const t = (await convert()).data.toString(); await clear(); return t;
};
const noisePng = async (w, h) => Buffer.from(await page.evaluate(([w, h]) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'), d = x.createImageData(w, h);
  for (let i = 0; i < d.data.length; i += 4) { const p = i / 4, u = p % w, v = p / w | 0; d.data[i] = u * 255 / w + Math.random() * 40; d.data[i + 1] = v * 255 / h + Math.random() * 40; d.data[i + 2] = 128 + Math.random() * 60; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0); return c.toDataURL('image/png').split(',')[1];
}, [w, h]), 'base64');
const sameImage = (a, b) => page.evaluate(async ([a, b]) => {
  const load = async s => { const i = new Image(); i.src = s; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }); const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [i.width, i.height, x.getImageData(0, 0, i.width, i.height).data]; };
  const [p, q] = [await load(a), await load(b)];
  if (p[0] !== q[0] || p[1] !== q[1]) return `尺寸不同 ${p[0]}x${p[1]} / ${q[0]}x${q[1]}`;
  for (let i = 0; i < p[2].length; i++) if (p[2][i] !== q[2][i]) return `第 ${i} 個值不同`;
  return 'same';
}, [a, b]);
const dataUrl = (buf, type) => `data:${type};base64,${buf.toString('base64')}`;

await test('壓縮 PDF：檔案變小，文字仍可抽取', async () => {
  const src = await PDFDocument.load(doc3), big = await src.embedPng(await noisePng(1800, 1200));
  src.getPage(0).drawImage(big, { x: 50, y: 300, width: 300, height: 200 });
  const before = Buffer.from(await src.save());
  await add([f('大檔.pdf', before)]); await pages(3); await act('compress');
  assert.equal(await page.$eval('#go', b => b.firstChild.textContent), '開始壓縮');
  const r = await convert();
  assert.equal(r.name, '大檔_壓縮.pdf');
  assert.ok(r.data.length < before.length * 0.6, `${before.length} → ${r.data.length}`);
  await status('小了');
  const t = await pdfText('小檔.pdf', r.data, 3);
  for (const i of [1, 2, 3]) assert.match(t, new RegExp(`第${i}頁 中文 Page`));
});
await test('加密碼：沒有密碼打不開、有密碼打得開；移除密碼', async () => {
  await add([f('報告.pdf', doc3)]); await pages(3); await act('protect');
  await page.click('#go'); await status('請輸入開啟密碼');
  await page.fill('#ppass', '開門 pw123'); await page.fill('#powner', 'owner-456'); await page.uncheck('#pcopy');
  const r = await convert(); assert.equal(r.name, '報告_加密.pdf');
  assert.match(r.data.toString('latin1'), /\/AESV3/);
  await assert.rejects(PDFDocument.load(r.data), /encrypted/i);
  await page.fill('#ppass', ''); await page.fill('#powner', ''); await page.check('#pcopy');
  // 放回清單：要密碼、密碼錯打不開、密碼對才看得到內容
  await clear(); await add([f('鎖.pdf', r.data)]);
  await page.locator('#list input[type=password]').waitFor();
  await page.fill('#list input[type=password]', 'wrong'); await page.click('#list form button');
  await page.getByPlaceholder('密碼不對').fill('開門 pw123'); await page.click('#list form button');
  await pages(3); await fmt('txt');
  assert.match((await convert()).data.toString(), /第2頁 中文 Page/);
  // 只有開啟密碼時，照檔案的權限：不允許複製就不能取出圖片
  await act('images'); await page.click('#go'); await status('權限不允許取出內容');
  // 權限密碼也能移除密碼；移除後的檔案不用密碼
  await act('unprotect'); await page.fill('#upass', 'nope'); await page.click('#go'); await status('密碼不對');
  await page.fill('#upass', 'owner-456');
  const u = await convert(); assert.equal(u.name, '鎖_解密.pdf');
  assert.equal((await PDFDocument.load(u.data)).getPageCount(), 3);
  await page.fill('#upass', '');
  assert.match(await pdfText('解開.pdf', u.data, 3), /第3頁 中文 Page/);
});
await test('移除其他工具加密的 PDF（AES-128、RC4、AES-256，含物件資料流）的密碼', async () => {
  await add([f('locked.pdf', fs.readFileSync('fixtures/locked.pdf'))]);
  await page.fill('#list input[type=password]', 'test123'); await page.click('#list form button');
  await pages(2); await act('unprotect');
  assert.equal((await PDFDocument.load((await convert()).data)).getPageCount(), 2);
  // qpdf 產生的檔案：開啟密碼、權限密碼都能解開
  for (const [file, user, owner] of [['locked-aes128.pdf', 'user-128', 'own-128'], ['locked-rc4.pdf', 'user-rc4', 'own-rc4'], ['locked-aes256.pdf', '使用者256', 'own-256'],
    // AES-256 雜湊輪數的邊界：舊版少算一輪時，a 會說密碼不對、b 會用錯的金鑰解出亂碼
    ['locked-aes256-r6a.pdf', '使用者 r6', 'own-r6'], ['locked-aes256-r6b.pdf', '使用者 r6', 'own-r6']]) {
    for (const pw of [user, owner]) {
      await clear(); await add([f(file, fs.readFileSync(`fixtures/${file}`))]);
      await page.fill('#list input[type=password]', user); await page.click('#list form button');
      await pages(1); await act('unprotect'); await page.fill('#upass', pw === owner ? owner : '');
      const u = await convert();
      const doc = await PDFDocument.load(u.data);
      assert.equal(doc.getTitle(), '加密測試 Title', `${file} 的標題要解密`);
      assert.match(await pdfText('解開.pdf', u.data, 1), /中文測試/, `${file} 用 ${pw}`);
    }
  }
});
await test('浮水印與頁碼：文字抽得出來', async () => {
  await add([f('報告.pdf', doc3)]); await pages(3); await act('watermark');
  await page.fill('#wmtext', '機密文件 SECRET'); await page.selectOption('#wmpos', 'center'); await page.selectOption('#wmangle', '45');
  const w = await convert(); assert.equal(w.name, '報告_浮水印.pdf');
  await clear(); await add([f('w.pdf', w.data)]); await pages(3); await act('pagenum');
  await page.selectOption('#pnfmt', 'zh'); await page.fill('#pnstart', '5');
  const n = await convert(); await page.fill('#pnstart', '1');
  const t = await pdfText('n.pdf', n.data, 3);
  assert.equal(t.match(/機密文件 ?SECRET/g)?.length, 3, t);
  for (const k of [5, 6, 7]) assert.match(t, new RegExp(`第 ?${k} ?頁／共 ?7 ?頁`));
  assert.match(t, /第2頁 中文 Page/);
  // 浮水印真的畫在頁面中央（灰色）
  await add([f('n.pdf', n.data)]); await pages(3); await fmt('png'); await range('n.pdf', '2');
  // 45° 斜放的灰字：沿著對角線取樣，要有一些點是灰色
  const diag = Array.from({ length: 40 }, (_, i) => [0.3 + i * 0.01, 0.5 + (0.5 - (0.3 + i * 0.01)) * 0.707]);
  const px = await pixels((await convert()).data, 'image/png', diag);
  assert.ok(px.at.filter(p => p[0] < 240 && Math.abs(p[0] - p[2]) < 12).length > 4, `中央要有灰色浮水印 ${JSON.stringify(px.at)}`);
});
await test('簽名：上傳簽名圖、拖到指定位置，像素出現在對的地方', async () => {
  await add([f('合約.pdf', doc3)]); await pages(3); await act('sign');
  await page.locator('#preview .sg-note', { hasText: '不是數位憑證' }).waitFor();
  await page.click('#go'); await status('還沒有放簽名');
  // 手寫一筆再清掉，改用上傳的紅色簽名圖
  const pad = await page.locator('.sg-pad').boundingBox();
  await page.mouse.move(pad.x + 20, pad.y + 20); await page.mouse.down(); await page.mouse.move(pad.x + 120, pad.y + 60, { steps: 5 }); await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector('.sg-row button.strong').disabled);
  const red = Buffer.from(await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 200, height: 100 }), x = c.getContext('2d'); x.fillStyle = '#e00000'; x.fillRect(0, 0, 200, 100); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  await page.setInputFiles('#preview input[type=file]', [f('簽名.png', red, 'image/png')]);
  await page.getByLabel('下一頁').click(); await page.locator('.sg-where', { hasText: '第 2 / 3 頁' }).waitFor();
  await page.getByRole('button', { name: '放到這一頁' }).click();
  const box = page.locator('.sg-box'); await box.waitFor();
  await page.evaluate(() => scrollTo(0, 0)); // 整頁都在畫面內，滑鼠才拖得到
  await page.locator('.sg-page').evaluate(n => n.scrollIntoView({ block: 'center' }));
  const fig = await page.locator('.sg-page').boundingBox(), b = await box.boundingBox();
  // 拖到左上角附近，再把右下角往外拉大
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(fig.x + fig.width * 0.25, fig.y + fig.height * 0.2, { steps: 8 }); await page.mouse.up();
  await box.evaluate(n => n.scrollIntoView({ block: 'center' }));
  const g = await page.locator('.sg-grip').boundingBox();
  assert.ok(g.y > 0 && g.y + g.height < 800, `右下角要在畫面內 ${JSON.stringify(g)}`);
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + 40, g.y + 40, { steps: 4 }); await page.mouse.up();
  const at = await box.evaluate(n => ['left', 'top', 'width', 'height'].map(k => parseFloat(n.style[k]) / 100));
  assert.ok(at[2] > 0.3, `拉大後寬度 ${at[2]}`);
  const r = await convert(); assert.equal(r.name, '合約_簽名.pdf');
  await clear(); await add([f('s.pdf', r.data)]); await pages(3); await fmt('png'); await range('s.pdf', '2');
  const [cx, cy] = [at[0] + at[2] / 2, at[1] + at[3] / 2];
  const px = await pixels((await convert()).data, 'image/png', [[cx, cy], [at[0] + 0.01, at[1] + 0.01], [at[0] + at[2] - 0.01, at[1] + at[3] - 0.01], [cx, Math.min(0.98, at[1] + at[3] + 0.03)], [Math.max(0.01, at[0] - 0.03), cy]]);
  for (const p of px.at.slice(0, 3)) assert.ok(p[0] > 200 && p[1] < 60 && p[2] < 60, `簽名範圍內要是紅色 ${p}`);
  for (const p of px.at.slice(3)) assert.ok(!(p[0] > 200 && p[1] < 60), `簽名範圍外不是紅色 ${p}`);
  await range('s.pdf', '1');
  assert.ok(!(await pixels((await convert()).data, 'image/png', [[cx, cy]])).at[0].every((v, i) => i === 3 || (i ? v < 60 : v > 200)), '第 1 頁不應有簽名');
});
await test('取出圖片：和原圖一致', async () => {
  const doc = await PDFDocument.create(), pg = doc.addPage([400, 400]);
  pg.drawImage(await doc.embedJpg(Uint8Array.from(jpg)), { x: 0, y: 200, width: 200, height: 100 });
  pg.drawImage(await doc.embedPng(Uint8Array.from(png)), { x: 0, y: 0, width: 200, height: 100 });
  const p2 = doc.addPage([400, 400]); p2.drawImage(await doc.embedPng(await noisePng(64, 48)), { x: 10, y: 10, width: 64, height: 48 });
  await add([f('相簿.pdf', Buffer.from(await doc.save()))]); await pages(2); await act('images');
  const z = await convert(); assert.equal(z.name, '相簿_圖片.zip');
  const zip = await JSZip.loadAsync(z.data);
  assert.deepEqual(Object.keys(zip.files).sort(), ['第1頁_1.jpg', '第1頁_2.png', '第2頁_1.png']);
  assert.ok((await zip.file('第1頁_1.jpg').async('nodebuffer')).equals(jpg), 'JPEG 要和原檔一模一樣');
  assert.equal(await sameImage(dataUrl(await zip.file('第1頁_2.png').async('nodebuffer'), 'image/png'), dataUrl(png, 'image/png')), 'same');
});
await test('填寫表單：文字、勾選、下拉，可攤平', async () => {
  const doc = await PDFDocument.create(), pg = doc.addPage([500, 400]), form = doc.getForm();
  form.createTextField('姓名').addToPage(pg, { x: 50, y: 300, width: 300, height: 30 });
  form.createCheckBox('同意').addToPage(pg, { x: 50, y: 250, width: 20, height: 20 });
  const city = form.createDropdown('城市'); city.addOptions(['Taipei', 'Tokyo', 'Paris']); city.addToPage(pg, { x: 50, y: 200, width: 200, height: 30 });
  const src = Buffer.from(await doc.save());
  await add([f('申請表.pdf', src)]); await pages(1); await act('form');
  await page.getByLabel('姓名').fill('王小明 Wang'); await page.getByLabel('同意').check(); await page.getByLabel('城市').selectOption('Tokyo');
  const r = await convert(); assert.equal(r.name, '申請表_表單.pdf');
  const got = (await PDFDocument.load(r.data)).getForm();
  assert.equal(got.getTextField('姓名').getText(), '王小明 Wang');
  assert.equal(got.getCheckBox('同意').isChecked(), true);
  assert.deepEqual(got.getDropdown('城市').getSelected(), ['Tokyo']);
  await page.check('#fflat');
  const flat = await convert();
  assert.equal((await PDFDocument.load(flat.data)).getForm().getFields().length, 0, '攤平後沒有欄位');
  await page.uncheck('#fflat');
  await clear(); await add([f('flat.pdf', flat.data)]); await pages(1); await fmt('png');
  const px = await pixels((await convert()).data, 'image/png', [[(50 + 30) / 500, 1 - 315 / 400]]);
  assert.ok(px.dark > 50, '攤平後姓名欄的字還在');
});
await test('文字辨識：離線單檔版會清楚提示不能用', async () => {
  await add([f('掃描.pdf', doc3)]); await pages(3); await act('ocr');
  assert.match(await page.textContent('#tip'), /離線單檔版無法使用文字辨識/);
  await page.click('#go'); await status('離線單檔版無法使用文字辨識');
});
await test('文字辨識：透過本機伺服器取得語言資料，辨識出中英文字', async () => {
  const PORT = +process.env.OCR_TEST_PORT || 5207, server = spawn(process.execPath, ['serve.mjs'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise(ok => server.stdout.once('data', ok));
    const web = await ctx.newPage(), outside = [];
    web.on('request', r => { const u = new URL(r.url()); if (/^(https?|wss?):$/.test(u.protocol) && u.host !== `127.0.0.1:${PORT}`) outside.push(r.url()); });
    web.on('pageerror', e => errors.push(e.message));
    const scan = Buffer.from(await web.evaluate(() => {
      // 一般文件的字級：16 點字、以 288 DPI 掃描
      const c = Object.assign(document.createElement('canvas'), { width: 2400, height: 600 }), x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, 2400, 600); x.fillStyle = '#000';
      x.font = '64px "Microsoft JhengHei"'; x.fillText('今天天氣很好，文字辨識', 120, 220);
      x.font = '64px Arial'; x.fillText('Hello OCR World', 120, 420);
      return c.toDataURL('image/png').split(',')[1];
    }), 'base64');
    const doc = await PDFDocument.create(), img = await doc.embedPng(scan);
    doc.addPage([600, 150]).drawImage(img, { x: 0, y: 0, width: 600, height: 150 });
    await web.goto(`http://127.0.0.1:${PORT}/`);
    await web.setInputFiles('#file', [f('掃描.pdf', Buffer.from(await doc.save()))]);
    await web.locator('#list').getByText('1 頁').waitFor();
    await web.$eval('#actions input[value="ocr"]', i => i.click());
    const [d] = await Promise.all([web.waitForEvent('download', { timeout: 120000 }), web.click('#go')]);
    const zip = await JSZip.loadAsync(fs.readFileSync(await d.path()));
    assert.deepEqual(Object.keys(zip.files).sort(), ['掃描_OCR.pdf', '掃描_OCR.txt']);
    const txt = await zip.file('掃描_OCR.txt').async('string');
    assert.match(txt, /今天天氣很好/); assert.match(txt, /文字辨識/); assert.match(txt, /Hello OCR World/);
    await web.close();
    assert.deepEqual(outside, [], '不應連到本機伺服器以外的地方');
    const t = await pdfText('辨識.pdf', await zip.file('掃描_OCR.pdf').async('nodebuffer'), 1);
    assert.match(t, /Hello/); assert.match(t.replace(/\s+/g, ''), /天氣很好/);
  } finally { server.kill(); }
});
/* ---------- 資料轉換與小工具 ---------- */
// Big5 位元組：用 Node 的 Big5 解碼表反查（Node 沒有 Big5 編碼器）
const big5 = (() => {
  const d = new TextDecoder('big5'), m = new Map();
  for (let a = 0x81; a <= 0xfe; a++) for (let b = 0x40; b <= 0xfe; b++) { const s = d.decode(Uint8Array.of(a, b)); if (s.length === 1 && !m.has(s)) m.set(s, [a, b]); }
  return text => Buffer.from([...text].flatMap(c => (c.charCodeAt(0) < 128 ? [c.charCodeAt(0)] : m.get(c) ?? assert.fail(`Big5 沒有 ${c}`))));
})();
const tformat = k => pick(`input[name=tformat][value=${k}]`);
const sheetRows = buf => { const wb = XLSX.read(buf); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }); };
const EXPECT = [
  ['姓名', '編號', '金額', '備註'],
  ['王小明', '007', 12.5, '台北市, 中正區'],
  ['陳大文', '010', 300, '第一行\n第二行'],
  ['林"小"美', 123, -4, ''],
];

await test('CSV（Big5、分號分隔）→ Excel → JSON → CSV（加 BOM），來回資料一致、中文不亂碼', async () => {
  const csv = '姓名;編號;金額;備註\r\n王小明;007;12.5;"台北市, 中正區"\r\n陳大文;010;300;"第一行\n第二行"\r\n"林""小""美";123;-4;\r\n';
  await add([f('名單.csv', big5(csv))]);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'table', '只有 CSV 時預設表格互轉');
  await tformat('xlsx');
  let r = await convert(); assert.equal(r.name, '名單.xlsx');
  assert.match(await page.textContent('#status'), /Big5 編碼、分號分隔/);
  const xrows = sheetRows(r.data);
  assert.deepEqual(xrows.map(row => row.map(String)), EXPECT.map(row => row.map(String)));
  assert.equal(typeof xrows[1][2], 'number', '數字要存成數字'); assert.equal(xrows[1][1], '007', '0 開頭的編號保持文字');

  await clear(); await add([f('名單.xlsx', r.data)]);
  await act('table'); await tformat('json');
  r = await convert(); assert.equal(r.name, '名單.json');
  const json = JSON.parse(r.data.toString('utf8'));
  assert.deepEqual(json, EXPECT.slice(1).map(row => Object.fromEntries(EXPECT[0].map((k, i) => [k, row[i]]))));

  await clear(); await add([f('名單.json', r.data)]);
  await tformat('csv'); await page.selectOption('#tbom', '1');
  r = await convert(); assert.equal(r.name, '名單.csv');
  assert.deepEqual([...r.data.subarray(0, 3)], [0xef, 0xbb, 0xbf], '要有 UTF-8 BOM');
  assert.equal(r.data.subarray(3).toString('utf8'), csv.replace(/;/g, ','));
  await page.selectOption('#tbom', '0');
  r = await convert(); assert.notEqual(r.data[0], 0xef, '不加 BOM');

  // Tab 分隔、UTF-8 的 CSV 也認得；CSV → CSV 存成 _轉換
  await clear(); await add([f('tab.csv', Buffer.from('a\tb\n1\t中文\n'))]);
  r = await convert(); assert.equal(r.name, 'tab_轉換.csv');
  assert.equal(r.data.toString('utf8'), 'a,b\r\n1,中文\r\n');
  await clear(); await add([f('壞.json', Buffer.from('{"a":1}'))]); await page.click('#go'); await status('JSON 要是物件陣列');
  await page.selectOption('#tbom', '1'); await tformat('xlsx');
});

await test('Markdown → HTML、Word、PDF：標題、清單、表格、程式碼、圖片', async () => {
  const md = ['# 季度報告', '', '這是**粗體**與`程式碼`，還有[連結](https://example.com)。', '', '## 清單', '', '- 第一項', '- 第二項', '  1. 子項目', '', '1. 甲', '2. 乙', '',
    '## 表格', '', '| 品項 | 數量 | 金額 |', '| :-- | --: | --: |', '| 蘋果 | 3 | 90 |', '| 香蕉 | 12 | 240 |', '',
    '```js', 'const 總計 = 90 + 240;', 'console.log(總計);', '```', '', '![示意圖](images/chart.png)', '', '![網路圖](https://example.com/x.png)', '', '> 引言文字'].join('\n');
  await add([f('報告.md', Buffer.from(md)), f('chart.png', png)]);
  await act('md');
  await pick('input[name=mformat][value=html]');
  let r = await convert(); assert.equal(r.name, '報告.html');
  const html = r.data.toString('utf8');
  assert.match(html, /<title>季度報告<\/title>/); assert.match(html, /<h1[^>]*>季度報告<\/h1>/); assert.match(html, /<h2[^>]*>表格<\/h2>/);
  assert.match(html, /<table>[\s\S]*<th[^>]*>品項<\/th>[\s\S]*<td[^>]*>香蕉<\/td>/); assert.match(html, /<pre><code class="language-js">/);
  assert.match(html, /<img src="data:image\/png;base64,/, '本機圖片內嵌'); assert.match(html, /<img src="https:\/\/example.com\/x.png"/, '網路圖片保留網址');

  await pick('input[name=mformat][value=docx]');
  r = await convert(); assert.equal(r.name, '報告.docx');
  assert.match(await page.textContent('#status'), /有 1 張圖片沒有放進來/);
  const z = await JSZip.loadAsync(r.data), xml = await z.file('word/document.xml').async('string');
  assert.match(xml, /<w:pStyle w:val="Heading1"\/>[\s\S]*?季度報告/); assert.match(xml, /<w:pStyle w:val="Heading2"\/>/);
  assert.equal((xml.match(/<w:tbl>/g) ?? []).length, 1); assert.equal((xml.match(/<w:tr>/g) ?? []).length, 3);
  assert.match(xml, /<w:t[^>]*>香蕉<\/w:t>/); assert.match(xml, /const 總計 = 90 \+ 240;/); assert.match(xml, /<w:numPr>/);
  assert.ok(Object.keys(z.files).some(n => /^word\/media\/.+\.png$/.test(n)), 'Word 裡要有圖片');

  await pick('input[name=mformat][value=pdf]');
  r = await convert(); assert.equal(r.name, '報告.pdf');
  const pdf = await PDFDocument.load(r.data); assert.ok(pdf.getPageCount() >= 1);
  // 轉出的 PDF 再丟回來轉成 TXT，看得到標題與表格內容
  await clear(); await add([f('報告.pdf', r.data)]); await pages(pdf.getPageCount()); await fmt('txt');
  const t = (await convert()).data.toString();
  for (const s of ['季度報告', '表格', '品項', '香蕉', '240', '第一項', 'const']) assert.ok(t.includes(s), `PDF 裡要有「${s}」：${t.slice(0, 300)}`);
  assert.match(t, /香蕉\s+12\s+240/, '表格同一列的格子在同一行');
});

await test('字型 TTF → WOFF → WOFF2 → TTF，每一步都能用 FontFace 載入，字寬不變', async () => {
  const ttf = fs.readFileSync('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf');
  const width = buf => page.evaluate(async b64 => {
    const face = new FontFace('t' + Math.random().toString(36).slice(2), Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    await face.load(); document.fonts.add(face);
    const c = document.createElement('canvas').getContext('2d'); c.font = `40px "${face.family}"`;
    const w = c.measureText('Hello FileKit 123').width; document.fonts.delete(face); return w;
  }, buf.toString('base64'));
  const base = await width(ttf);
  await add([f('Liberation.ttf', ttf)]);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'font');
  await page.locator('#preview .pv-font').waitFor();
  const steps = [['woff', 'Liberation.woff', 'wOFF'], ['woff2', 'Liberation.woff2', 'wOF2']];
  let cur = ttf;
  for (const [k, name, magic] of steps) {
    await pick(`input[name=ffmt][value=${k}]`);
    const r = await convert(); assert.equal(r.name, name); assert.equal(r.data.subarray(0, 4).toString('latin1'), magic);
    assert.ok(r.data.length < cur.length, `${k} 要比較小`);
    assert.equal(await width(r.data), base, `${k} 字寬`);
    cur = r.data; await clear(); await add([f(name, cur)]);
  }
  await pick('input[name=ffmt][value=sfnt]');
  const back = await convert(); assert.equal(back.name, 'Liberation.ttf');
  assert.equal(back.data.readUInt32BE(0), 0x10000); assert.equal(await width(back.data), base, 'WOFF2 → TTF 字寬');
  // 線上版的 WOFF2 開源字型（Arimo）也能轉成 WOFF
  await clear(); await add([f('arimo.woff2', fs.readFileSync('fonts/arimo-latin-400-normal.woff2'))]);
  await pick('input[name=ffmt][value=woff]');
  const w = await convert(); assert.equal(w.name, 'arimo.woff'); assert.ok(await width(w.data) > 0);
  await pick('input[name=ffmt][value=woff2]');
  await page.click('#go'); await status('已經是 WOFF2');
  await clear(); await add([f('壞.ttf', Buffer.from('not a font at all'))]); await page.click('#go'); await status('這不是 TTF、OTF、WOFF 或 WOFF2 字型');
});

await test('小工具：檔案校驗碼分段讀取，與 Node crypto 相同；貼上比對顯示相符或不符', async () => {
  const big = crypto.randomBytes(9 * 1024 * 1024 + 123);
  const sums = Object.fromEntries([['MD5', 'md5'], ['SHA-1', 'sha1'], ['SHA-256', 'sha256'], ['SHA-512', 'sha512']].map(([k, n]) => [k, crypto.createHash(n).update(big).digest('hex')]));
  await page.evaluate(() => {
    window.readSizes = []; window.origArrayBuffer = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () { window.readSizes.push(this.size); return window.origArrayBuffer.call(this); };
  });
  await page.click('.toolbtn[data-tool=hash]');
  await page.setInputFiles('#toolpane input[type=file]', [f('大檔.bin', big)]);
  await page.locator('#toolpane .hcard').waitFor({ timeout: 60000 });
  const got = await page.$$eval('#toolpane .hrow', rows => Object.fromEntries(rows.map(r => [r.querySelector('.halgo').textContent, r.querySelector('.hhex').textContent])));
  assert.deepEqual(got, sums);
  const sizes = await page.evaluate(() => window.readSizes);
  assert.ok(sizes.length >= 3 && Math.max(...sizes) <= 4 * 1024 * 1024, `要分段讀：${sizes}`);
  const verdict = () => page.$eval('#toolpane .hv', n => n.firstChild?.textContent ?? '');
  await page.fill('#toolpane .hexpect', `SHA256: ${sums['SHA-256'].toUpperCase()}`); assert.equal(await verdict(), '相符（SHA-256）');
  await page.fill('#toolpane .hexpect', sums.MD5); assert.equal(await verdict(), '相符（MD5）');
  await page.fill('#toolpane .hexpect', sums.MD5.replace(/^./, c => (c === '0' ? '1' : '0'))); assert.equal(await verdict(), '不符');
  // 空檔案
  await page.setInputFiles('#toolpane input[type=file]', [f('空.txt', Buffer.alloc(0))]);
  await page.locator('#toolpane .hname', { hasText: '空.txt' }).waitFor();
  assert.equal(await page.$eval('#toolpane .hcard', c => [...c.querySelectorAll('.hrow')].find(r => r.firstChild.textContent === 'SHA-256').querySelector('.hhex').textContent), crypto.createHash('sha256').digest('hex'));
  await page.evaluate(() => { Blob.prototype.arrayBuffer = window.origArrayBuffer; });
  await page.click('.toolbtn[data-tool=hash]'); assert.equal(await page.isHidden('#toolpane'), true, '再按一次收起來');
});

await test('小工具：產生 QR Code（PNG、SVG、大小、容錯），再讀回原文', async () => {
  const text = 'https://jiangjie-yi.github.io/filekit/?q=百寶箱 測試 ✓';
  await page.click('.toolbtn[data-tool=qrgen]');
  await page.fill('#toolpane .qrin', text);
  await page.selectOption('#qrsize', '1024'); await page.selectOption('#qrlevel', 'H');
  await page.locator('#toolpane .qrview svg').waitFor();
  const dl = async label => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`#toolpane button:has-text("${label}")`)]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  const pngOut = await dl('下載 PNG'), svgOut = await dl('下載 SVG');
  assert.match(pngOut.name, /_QR\.png$/); assert.match(svgOut.name, /_QR\.svg$/);
  const p = await pixels(pngOut.data, 'image/png'); assert.deepEqual([p.w, p.h], [1024, 1024]);
  assert.match(svgOut.data.toString(), /^<svg[^>]+width="1024"/);
  await page.fill('#toolpane .qrin', 'x'.repeat(3000)); await page.locator('#toolpane .status', { hasText: '文字太長' }).waitFor();
  assert.equal(await page.isDisabled('#toolpane button:has-text("下載 PNG")'), true);

  await page.click('.toolbtn[data-tool=qrscan]');
  for (const [name, data] of [['qr.png', pngOut.data], ['qr.svg', svgOut.data]]) {
    await page.setInputFiles('#toolpane input[type=file]', [f(name, data)]);
    await page.locator('#toolpane .qrlist li', { hasText: name }).locator('.qrtext').waitFor();
    assert.equal(await page.textContent('#toolpane .qrtext'), text, `${name} 讀回原文`);
  }
  // 縮小、放在照片裡的 QR Code 也讀得到；沒有 QR 的圖片顯示找不到
  const photo = Buffer.from((await page.evaluate(async b64 => {
    const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 }), x = c.getContext('2d');
    x.fillStyle = '#8a9'; x.fillRect(0, 0, 1600, 1200); x.drawImage(i, 500, 300, 420, 420);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  }, pngOut.data.toString('base64'))), 'base64');
  await page.setInputFiles('#toolpane input[type=file]', [f('photo.jpg', photo)]);
  await page.locator('#toolpane .qrlist li', { hasText: 'photo.jpg' }).locator('.qrtext').waitFor();
  assert.equal(await page.textContent('#toolpane .qrtext'), text);
  await page.setInputFiles('#toolpane input[type=file]', [f('red.jpg', jpg)]);
  await page.locator('#toolpane .qrlist li', { hasText: 'red.jpg' }).getByText('沒有找到 QR Code').waitFor();
  await page.click('#toolpane .tclose'); assert.equal(await page.isHidden('#toolpane'), true);
});

await test('編輯 Excel：Ctrl+Z／Ctrl+Y 與工具按鈕復原、重做（改格、公式列、清除各算一步，最多 100 步）', async () => {
  await add([f('銷售.xlsx', fs.readFileSync('fixtures/sample.xlsx'))]);
  await page.locator('#preview td[data-ref=A1]').getByText('品項').waitFor();
  const cell = ref => page.textContent(`#preview td[data-ref=${ref}]`);
  const undoB = '#preview button[aria-label="復原"]', redoB = '#preview button[aria-label="重做"]';
  assert.equal(await page.isDisabled(undoB), true); assert.equal(await page.isDisabled(redoB), true);
  const before = { C2: await cell('C2'), D6: await cell('D6'), B4: await cell('B4'), A3: await cell('A3') };
  await page.click('#preview td[data-ref=C2]'); await page.keyboard.type('6'); await page.keyboard.press('Enter'); // 改格
  await page.click('#preview td[data-ref=D6]'); await page.fill('.ed-formula', '=D5*2'); await page.press('.ed-formula', 'Enter'); // 公式列
  await page.click('#preview td[data-ref=B4]'); await page.keyboard.press('Delete'); // 清除
  await page.dblclick('#preview td[data-ref=A3]'); await page.keyboard.press('Control+A'); await page.keyboard.type('芭樂'); await page.keyboard.press('Enter');
  assert.deepEqual([await cell('C2'), await cell('D6'), await cell('B4'), await cell('A3')], ['6', '=D5*2', '', '芭樂']);
  assert.equal(await page.locator('#preview td.ed-changed').count(), 4);
  await page.keyboard.press('Control+Z'); assert.equal(await cell('A3'), before.A3);
  await page.keyboard.press('Control+Z'); assert.equal(await cell('B4'), before.B4);
  await page.click(undoB); assert.equal(await cell('D6'), before.D6);
  assert.equal(await page.locator('#preview td.ed-changed').count(), 1);
  await page.keyboard.press('Control+Y'); assert.equal(await cell('D6'), '=D5*2');
  await page.click(redoB); assert.equal(await cell('B4'), '');
  await page.keyboard.press('Control+Shift+Z'); assert.equal(await cell('A3'), '芭樂');
  assert.equal(await page.isDisabled(redoB), true);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+Z');
  assert.deepEqual([await cell('C2'), await cell('D6'), await cell('B4'), await cell('A3')], [before.C2, before.D6, before.B4, before.A3]);
  assert.equal(await page.locator('#preview td.ed-changed').count(), 0);
  assert.equal(await page.isDisabled('#esave'), true, '全部復原後不算已修改');
  // 新的修改會清掉重做；跨工作表的修改，復原時切回那張表
  await page.keyboard.press('Control+Y'); assert.equal(await cell('C2'), '6');
  await page.getByRole('tab', { name: '備註' }).click(); await page.locator('#preview td[data-ref=A1]').getByText('第二張表').waitFor();
  await page.click('#preview td[data-ref=B1]'); await page.keyboard.insertText('另一張'); await page.keyboard.press('Enter');
  assert.equal(await page.isDisabled(redoB), true);
  await page.getByRole('tab', { name: '銷售' }).click(); await page.locator('#preview td[data-ref=A1]').getByText('品項').waitFor();
  await page.keyboard.press('Control+Z');
  await page.locator('#preview [role=tab][aria-selected=true]', { hasText: '備註' }).waitFor();
  assert.equal(await cell('B1'), '');
  await page.keyboard.press('Control+Y'); assert.equal(await cell('B1'), '另一張');
  // 存檔內容：C2=6、B1=另一張；D6、B4 沒改
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#esave')]);
  const z = await JSZip.loadAsync(fs.readFileSync(await d.path()));
  const s1 = await z.file('xl/worksheets/sheet1.xml').async('string'), s2 = await z.file('xl/worksheets/sheet2.xml').async('string');
  const c = (sx, ref) => sx.match(new RegExp(`<c r="${ref}"[^>]*?(?:/>|>.*?</c>)`))?.[0] ?? '';
  assert.match(c(s1, 'C2'), /<v>6<\/v>/); assert.match(c(s2, 'B1'), /另一張/); assert.doesNotMatch(c(s1, 'D6'), /<f>/); assert.match(c(s1, 'B4'), /<v>80<\/v>/);
  // 最多 100 步
  await page.getByRole('tab', { name: '銷售' }).click(); await page.locator('#preview td[data-ref=A1]').getByText('品項').waitFor();
  await page.click('#preview td[data-ref=E2]');
  for (let i = 1; i <= 105; i++) { await page.keyboard.type(String(i)); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); }
  assert.equal(await cell('E2'), '105');
  let n = 0;
  while (!await page.isDisabled(undoB)) { await page.click(undoB); n++; assert.ok(n <= 101); }
  assert.equal(n, 100); assert.equal(await cell('E2'), '5', '最早的 5 步已經放掉');
  // 還有沒存的修改：清單清除時會問要不要放棄，這裡答「是」，免得檔案留給下一項測試
  page.once('dialog', d => d.accept()); await clear();
  assert.equal(await page.locator('#list .name').count(), 0);
});

/* ---------- 圖片工具 ---------- */
// 素材在 Node 端直接組位元組：帶 GPS 的 EXIF、PNG 文字區塊、TIFF、兩張的 GIF；其他用 canvas 畫。
const IMG_ACTIONS = ['resize', 'crop', 'iconv', 'exif', 'wmark'];
const RED = [255, 0, 0], BLUE = [0, 0, 255];
const close = (got, want, what, tol = 40) => assert.ok(want.every((v, i) => Math.abs(got[i] - v) <= tol), `${what}：顏色 ${got} 應接近 ${want}`);
const canvasImage = (type, w, h, draw) => page.evaluate(async ([type, w, h, draw]) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d');
  new Function('x', 'w', 'h', draw)(x, w, h);
  return c.toDataURL(type, 0.95).split(',')[1];
}, [type, w, h, draw]).then(b => Buffer.from(b, 'base64'));
/** TIFF 結構：entries [[標籤, 型別, 值]]，型別 2 字串、3 short、4 long、5 rational（值為 [分子, 分母] 的陣列） */
function tiffIfd(entries, base, next = 0) {
  const SZ = { 2: 1, 3: 2, 4: 4, 5: 8 };
  entries.sort((a, b) => a[0] - b[0]);
  const head = Buffer.alloc(2 + entries.length * 12 + 4), extra = [];
  let dataAt = base + head.length;
  head.writeUInt16BE(entries.length, 0);
  entries.forEach(([tag, type, val], i) => {
    const e = 2 + i * 12, vals = type === 2 ? [...Buffer.from(val + '\0', 'latin1')] : val;
    const count = type === 5 ? vals.length : vals.length, size = SZ[type] * count;
    const buf = Buffer.alloc(Math.max(4, size));
    vals.forEach((v, k) => type === 2 ? buf.writeUInt8(v, k) : type === 3 ? buf.writeUInt16BE(v, k * 2) : type === 4 ? buf.writeUInt32BE(v, k * 4) : (buf.writeUInt32BE(v[0], k * 8), buf.writeUInt32BE(v[1], k * 8 + 4)));
    head.writeUInt16BE(tag, e); head.writeUInt16BE(type, e + 2); head.writeUInt32BE(count, e + 4);
    if (size <= 4) buf.copy(head, e + 8, 0, 4);
    else { head.writeUInt32BE(dataAt, e + 8); extra.push(buf); dataAt += buf.length; }
  });
  head.writeUInt32BE(next, head.length - 4);
  return Buffer.concat([head, ...extra]);
}
function exifBlock({ orientation = 1 } = {}) {
  // IFD0 在 8；Exif IFD、GPS IFD 依序接在後面（先算 IFD0 長度）
  const ifd0 = (exifAt, gpsAt) => tiffIfd([[0x010f, 2, 'Canon'], [0x0110, 2, 'EOS R5'], [0x0112, 3, [orientation]],
    [0x0132, 2, '2024:05:06 07:08:09'], [0x8769, 4, [exifAt]], [0x8825, 4, [gpsAt]]], 8);
  const len0 = ifd0(0, 0).length, exifIfd = at => tiffIfd([[0x9003, 2, '2024:05:06 07:08:09'], [0xa431, 2, 'SN12345']], at);
  const exifAt = 8 + len0, gpsAt = exifAt + exifIfd(exifAt).length;
  const gps = tiffIfd([[1, 2, 'N'], [2, 5, [[25, 1], [2, 1], [1188, 100]]], [3, 2, 'E'], [4, 5, [[121, 1], [33, 1], [3780, 100]]]], gpsAt);
  return Buffer.concat([Buffer.from('MM\0*\0\0\0\x08', 'latin1'), ifd0(exifAt, gpsAt), exifIfd(exifAt), gps]);
}
const app1 = body => { const b = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), body]); const h = Buffer.from([0xff, 0xe1, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
const sosAt = buf => { for (let p = 2; ;) { if (buf[p + 1] === 0xda) return p; p += 2 + buf.readUInt16BE(p + 2); } };
const pngChunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'latin1'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
/** w×h 左紅右藍的 TIFF；comp：1 不壓縮、8 Deflate、32773 PackBits */
function tiff(w, h, comp) {
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(x < w / 2 ? RED : BLUE, (y * w + x) * 3);
  let data = raw;
  if (comp === 8) data = zlib.deflateSync(raw);
  if (comp === 32773) { const parts = []; for (let i = 0; i < raw.length; i += 128) { const n = Math.min(128, raw.length - i); parts.push(Buffer.from([n - 1]), raw.subarray(i, i + n)); } data = Buffer.concat(parts); }
  const ifd = tiffIfd([[256, 3, [w]], [257, 3, [h]], [258, 3, [8, 8, 8]], [259, 3, [comp]], [262, 3, [2]], [273, 4, [8]], [277, 3, [3]], [278, 3, [h]], [279, 4, [data.length]]], 8 + data.length);
  const head = Buffer.from('MM\0*\0\0\0\0', 'latin1'); head.writeUInt32BE(8 + data.length, 4);
  return Buffer.concat([head, data, ifd]);
}
const imgPng = await canvasImage('image/png', 400, 200, "x.fillStyle='#f00';x.fillRect(0,0,w/2,h);x.fillStyle='#00f';x.fillRect(w/2,0,w/2,h)");
const imgJpg = await canvasImage('image/jpeg', 400, 200, "x.fillStyle='#f00';x.fillRect(0,0,w/2,h);x.fillStyle='#00f';x.fillRect(w/2,0,w/2,h)");
const imgAct = async (k, file) => { await add([file]); await page.locator('#list li .meta', { hasText: '×' }).first().waitFor(); await act(k); };
/** 在指定區域數符合條件的像素：kind 'white'、'black' */
const countIn = (data, type, kind, [x0, y0, x1, y1]) => page.evaluate(async ([b, type, kind, r]) => {
  const i = new Image(); i.src = `data:${type};base64,${b}`; await i.decode();
  const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let yy = r[1] * c.height | 0; yy < r[3] * c.height; yy++) for (let xx = r[0] * c.width | 0; xx < r[2] * c.width; xx++) {
    const k = (yy * c.width + xx) * 4, [R, G, B] = [d[k], d[k + 1], d[k + 2]];
    if (kind === 'white' ? R > 200 && G > 200 && B > 200 : R < 40 && G < 40 && B < 40) n++;
  }
  return n;
}, [data.toString('base64'), type, kind, [x0, y0, x1, y1]]);

await test('圖片工具：只丟圖片時，動作有縮小、裁切、轉格式、去除照片資料、浮水印', async () => {
  await add([f('圖.png', imgPng)]);
  assert.deepEqual(await page.$$eval('#actions input', n => n.map(i => i.value)), ['pdf', ...IMG_ACTIONS, 'zip']);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'pdf', '圖片預設仍是轉成 PDF');
  await page.locator('#list .meta', { hasText: '400×200' }).waitFor();
  await act('resize');
  assert.equal(await page.textContent('#actions label:has(input[value=resize]) .a-title .i18n'), 'Shrink images');
  assert.equal(await page.textContent('#go'), '開始處理Process');
});
await test('縮小圖片：指定寬度、長邊、百分比；批次；目標檔案大小', async () => {
  await add([f('大.jpg', bigJpg)]); await page.locator('#list .meta', { hasText: '3000×4000' }).waitFor(); await act('resize');
  for (const [mode, v, w, h] of [['width', '800', 800, 1067], ['long', '1000', 750, 1000], ['percent', '25', 750, 1000]]) {
    await page.selectOption('#rmode', mode);
    if (mode === 'percent') { assert.equal(await page.isHidden('#rpx'), true); await page.selectOption('#rpct', v); } else await page.fill('#rpx', v);
    const r = await convert();
    assert.equal(r.name, '大_縮小.jpg');
    const p = await pixels(r.data, 'image/jpeg', [[.25, .5], [.75, .5]]);
    assert.deepEqual([p.w, p.h], [w, h], mode); close(p.at[0], RED, '左半'); close(p.at[1], BLUE, '右半');
  }
  // 批次：兩張一起，打包成 ZIP；PNG 存成 WebP
  await page.selectOption('#rmode', 'width'); await page.fill('#rpx', '100'); await page.selectOption('#rformat', 'webp');
  await add([f('小.png', imgPng)]);
  const z = await convert();
  assert.equal(z.name, '大_縮小.zip');
  const zip = await JSZip.loadAsync(z.data);
  assert.deepEqual(Object.keys(zip.files).sort(), ['大_縮小.webp', '小_縮小.webp']);
  const s = await pixels(await zip.file('小_縮小.webp').async('nodebuffer'), 'image/webp');
  assert.deepEqual([s.w, s.h], [100, 50]);
  await page.selectOption('#rformat', 'same');
  // 目標大小：雜訊圖原本遠超過 100 KB
  await clear();
  const noisy = await canvasImage('image/jpeg', 1600, 1200, 'const d=x.createImageData(w,h);for(let i=0;i<d.data.length;i++)d.data[i]=i%4===3?255:Math.random()*255;x.putImageData(d,0,0)');
  assert.ok(noisy.length > 1e6, `素材 ${noisy.length}`);
  await imgAct('resize', f('雜訊.jpg', noisy));
  await page.selectOption('#rmode', 'none'); await page.fill('#rtarget', '100');
  const t = await convert();
  assert.ok(t.data.length <= 100 * 1024, `輸出 ${t.data.length} 應不超過 100 KB`);
  assert.equal(t.data.subarray(0, 2).toString('hex'), 'ffd8');
  await page.fill('#rtarget', ''); await page.selectOption('#rmode', 'width'); await page.fill('#rpx', '1920');
});
await test('裁切：比例按鈕、拖拉裁切框；旋轉 90° 加翻轉', async () => {
  await imgAct('crop', f('圖.png', imgPng));
  const box = page.locator('#preview .ic-box'); await box.waitFor();
  await page.getByLabel('裁切比例 1:1').click();
  await page.locator('.icrop .ic-size', { hasText: '200 × 200' }).waitFor();
  let r = await convert();
  assert.equal(r.name, '圖_裁切.png');
  let p = await pixels(r.data, 'image/png', [[.2, .5], [.8, .5]]);
  assert.deepEqual([p.w, p.h], [200, 200]); close(p.at[0], RED, '1:1 左邊'); close(p.at[1], BLUE, '1:1 右邊');
  // 拖右下角，往左拉到一半：只剩紅色的左半
  await page.getByRole('button', { name: /^不裁切/ }).click(); await page.getByLabel('裁切比例 自由').click();
  const stage = await page.locator('#preview .ic-stage').boundingBox(), h = await page.locator('#preview .ic-se').boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 - stage.width / 4, h.y + h.height / 2, { steps: 4 });
  await page.mouse.move(h.x + h.width / 2 - stage.width / 2, h.y + h.height / 2, { steps: 4 }); await page.mouse.up();
  r = await convert();
  p = await pixels(r.data, 'image/png', [[.1, .5], [.95, .5]]);
  assert.ok(Math.abs(p.w - 200) <= 3 && p.h === 200, `${p.w}×${p.h}`); close(p.at[0], RED, '拖拉後左邊'); close(p.at[1], RED, '拖拉後右邊');
  // 不裁切，向右轉 90° 再垂直翻轉：紅在下、藍在上
  await page.getByRole('button', { name: /^不裁切/ }).click();
  await page.selectOption('#crot', '90'); await page.selectOption('#cflip', 'v');
  p = await pixels((await convert()).data, 'image/png', [[.5, .2], [.5, .8]]);
  assert.deepEqual([p.w, p.h], [200, 400]); close(p.at[0], BLUE, '上面'); close(p.at[1], RED, '下面');
  await page.selectOption('#crot', '0'); await page.selectOption('#cflip', 'none');
  await page.getByRole('button', { name: /^不裁切/ }).click();
  await page.click('#go'); await status('沒有裁切、旋轉或翻轉');
  await act('pdf'); assert.equal(await page.locator('#preview .ic-box').count(), 0, '換別的動作時拿掉裁切框');
});
await test('圖片轉格式：JPG、WebP、BMP、GIF、ICO；SVG、GIF 第一張、TIFF 讀入', async () => {
  await imgAct('iconv', f('圖.png', imgPng));
  const fmt2 = k => pick(`input[name=iformat][value=${k}]`);
  for (const [k, type, magic] of [['jpg', 'image/jpeg', 'ffd8ff'], ['webp', 'image/webp', '52494646'], ['bmp', 'image/bmp', '424d'], ['gif', 'image/gif', '474946383961']]) {
    await fmt2(k);
    const r = await convert();
    assert.equal(r.name, `圖.${k}`); assert.equal(r.data.subarray(0, magic.length / 2).toString('hex'), magic, k);
    const p = await pixels(r.data, type, [[.25, .5], [.75, .5]]);
    assert.deepEqual([p.w, p.h], [400, 200], k); close(p.at[0], RED, `${k} 左`); close(p.at[1], BLUE, `${k} 右`);
  }
  await fmt2('ico');
  const ico = await convert();
  assert.equal(ico.name, '圖.ico');
  const n = ico.data.readUInt16LE(4);
  const sizes = Array.from({ length: n }, (_, i) => ico.data[6 + i * 16] || 256);
  assert.deepEqual([ico.data.readUInt16LE(2), sizes], [1, [16, 32, 48, 64, 128, 256]]);
  const e = 6 + 16, at = ico.data.readUInt32LE(e + 12), png32 = ico.data.subarray(at, at + ico.data.readUInt32LE(e + 8));
  const q = await pixels(png32, 'image/png', [[.25, .5], [.75, .5], [.5, .05]]);
  assert.deepEqual([q.w, q.h], [32, 32]); close(q.at[0], RED, 'ICO 32 左'); close(q.at[1], BLUE, 'ICO 32 右'); assert.equal(q.at[2][3], 0, 'ICO 上方留白是透明');
  // 讀入：SVG、兩張的 GIF、三種 TIFF
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#0a0"/></svg>');
  const g = GIFEncoder();
  for (const c of [RED, BLUE]) g.writeFrame(new Uint8Array(20 * 10).fill(0), 20, 10, { palette: [c], delay: 100 });
  g.finish();
  await clear();
  await add([f('向量.svg', svg), f('動畫.gif', Buffer.from(g.bytes())), f('平.tif', tiff(40, 20, 1)), f('壓.tiff', tiff(40, 20, 8)), f('包.tif', tiff(40, 20, 32773))]);
  await page.locator('#list .meta', { hasText: '40×20' }).nth(2).waitFor();
  await act('iconv'); await fmt2('png');
  const z = await JSZip.loadAsync((await convert()).data);
  assert.deepEqual(Object.keys(z.files).sort(), ['包.png', '動畫.png', '向量.png', '壓.png', '平.png'].sort());
  const look = async (name, pts) => pixels(await z.file(name).async('nodebuffer'), 'image/png', pts);
  let v = await look('向量.png', [[.5, .5]]); assert.deepEqual([v.w, v.h], [120, 60]); close(v.at[0], [0, 170, 0], 'SVG');
  v = await look('動畫.png', [[.5, .5]]); assert.deepEqual([v.w, v.h], [20, 10]); close(v.at[0], RED, 'GIF 第一張是紅的');
  for (const t of ['平.png', '壓.png', '包.png']) { v = await look(t, [[.2, .5], [.8, .5]]); assert.deepEqual([v.w, v.h], [40, 20], t); close(v.at[0], RED, `${t} 左`, 2); close(v.at[1], BLUE, `${t} 右`, 2); }
  await fmt2('jpg');
});
await test('去除照片資料：預覽列出 GPS、相機、時間；JPEG 無損移除、保留方向；PNG 拿掉文字區塊', async () => {
  const shot1 = Buffer.concat([imgJpg.subarray(0, 2), app1(exifBlock({ orientation: 6 })), imgJpg.subarray(2)]);
  await imgAct('exif', f('IMG_0001.jpg', shot1));
  const meta = page.locator('#preview .imeta'); await meta.getByText('GPS 位置').waitFor();
  const text = await meta.textContent();
  for (const s of ['25.03663', '121.56050', 'Canon EOS R5', '2024-05-06 07:08:09', 'SN12345']) assert.ok(text.includes(s), `預覽要列出 ${s}：${text}`);
  const r = await convert();
  assert.equal(r.name, 'IMG_0001_無EXIF.jpg');
  await status('已移除：GPS 位置、相機、拍攝時間');
  assert.ok(!r.data.includes('Canon') && !r.data.includes('SN12345') && !r.data.includes('2024:05:06'), '不應留下相機、序號、時間');
  assert.ok(r.data.subarray(sosAt(r.data)).equals(shot1.subarray(sosAt(shot1))), '影像資料要一模一樣（沒有重新壓縮）');
  const p = await pixels(r.data, 'image/jpeg', [[.5, .25], [.5, .75]]);
  assert.deepEqual([p.w, p.h], [200, 400], '方向標記保留，直拍照片仍是直的'); close(p.at[0], RED, '轉正後上面'); close(p.at[1], BLUE, '轉正後下面');
  // 再丟一次輸出：預覽顯示沒有個人資料
  await clear(); await add([f('乾淨.jpg', r.data)]); await act('exif');
  await page.locator('#preview .imeta', { hasText: '照片資料' }).waitFor();
  assert.ok(!(await page.textContent('#preview .imeta')).includes('GPS'));
  // PNG：tEXt、eXIf、tIME 拿掉，影像區塊不動
  const ihdrEnd = 8 + 25; // 簽名 8 位元組＋IHDR 25 位元組
  const tagged = Buffer.concat([imgPng.subarray(0, ihdrEnd), pngChunk('tEXt', Buffer.from('Author\0Jiang', 'latin1')), pngChunk('eXIf', exifBlock()), pngChunk('tIME', Buffer.from([7, 232, 5, 6, 7, 8, 9])), imgPng.subarray(ihdrEnd)]);
  await clear(); await imgAct('exif', f('截圖.png', tagged));
  await page.locator('#preview .imeta').getByText('文字').first().waitFor();
  const pr = await convert();
  assert.equal(pr.name, '截圖_無EXIF.png');
  assert.ok(pr.data.equals(imgPng), 'PNG 拿掉資料後要跟原本的圖完全一樣');
});
await test('浮水印：圖片放右下角、半透明、整面平鋪；文字', async () => {
  const mark = await canvasImage('image/png', 40, 40, "x.fillStyle='#000';x.fillRect(0,0,w,h)");
  await imgAct('wmark', f('圖.png', imgPng));
  await page.selectOption('#wtype', 'image');
  await page.click('#go'); await status('請先選擇浮水印圖片');
  await page.setInputFiles('#wimg', [f('印.png', mark)]); await page.locator('#wname', { hasText: '印.png' }).waitFor();
  await page.selectOption('#wpos', 'br'); await page.selectOption('#wopac', '1'); await page.selectOption('#wangle', '0'); await page.selectOption('#wsize', '0.07');
  // 寬 400 × 0.07 × 3.5 ＝ 98 px，邊界 200 × 3% ＝ 6 px：黑框在 x 296～394、y 96～194
  let r = await convert();
  assert.equal(r.name, '圖_浮水印.png');
  const at = (x, y) => [x / 400, y / 200];
  let p = await pixels(r.data, 'image/png', [at(298, 98), at(392, 192), at(345, 145), at(292, 145), at(345, 92), at(397, 197), at(100, 100)]);
  assert.deepEqual([p.w, p.h], [400, 200]);
  for (const k of [0, 1, 2]) close(p.at[k], [0, 0, 0], `浮水印內 ${k}`, 10);
  for (const k of [3, 4, 5]) close(p.at[k], BLUE, `浮水印外 ${k}`, 10);
  close(p.at[6], RED, '左半不受影響', 10);
  await page.selectOption('#wopac', '0.5');
  p = await pixels((await convert()).data, 'image/png', [at(345, 145)]);
  close(p.at[0], [0, 0, 128], '透明 50%', 6);
  await page.selectOption('#wpos', 'tile'); await page.selectOption('#wopac', '1');
  r = await convert();
  for (const q of [[0, 0, .5, .5], [.5, 0, 1, .5], [0, .5, .5, 1], [.5, .5, 1, 1]]) assert.ok(await countIn(r.data, 'image/png', 'black', q) > 300, `平鋪：每一區都要有浮水印 ${q}`);
  // 文字：白色字在右下，左上沒有
  await page.selectOption('#wtype', 'text'); await page.fill('#wtext', 'FileKit 百寶箱');
  await page.selectOption('#wpos', 'br'); await page.selectOption('#wcolor', '#ffffff'); await page.selectOption('#wangle', '-30');
  r = await convert();
  assert.ok(await countIn(r.data, 'image/png', 'white', [.5, .5, 1, 1]) > 100, '右下要有白字');
  assert.equal(await countIn(r.data, 'image/png', 'white', [0, 0, .5, .5]), 0, '左上不應有字');
  await page.selectOption('#wangle', '0'); await page.selectOption('#wopac', '0.5');
});
await test('HEIC：離線單檔版清楚提示不能用', async () => {
  await add([f('IMG_0002.HEIC', Buffer.from('not really heic'))]);
  await page.locator('#list .bad', { hasText: '離線單檔版' }).waitFor();
  assert.match(await page.textContent('#preview'), /HEIC 需要線上版才能使用/);
});
await test('線上版：HEIC 轉 JPG、轉成 AVIF，編解碼器用到才從 codecs/ 下載', async () => {
  // 用本機伺服器模擬線上版（跟 test-fonts.mjs 一樣），只准連到本機
  const PORT = +process.env.IMAGE_TEST_PORT || 5197; // 被別的程式佔用時可指定，例如 IMAGE_TEST_PORT=5497
  const server = spawn(process.execPath, ['serve.mjs'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(ok => server.stdout.once('data', ok));
  const web = await ctx.newPage(), got = [], outside = [];
  web.on('request', r => { const u = new URL(r.url()); if (!/^(https?|wss?):$/.test(u.protocol)) return; if (u.host !== `127.0.0.1:${PORT}`) outside.push(r.url()); else got.push(u.pathname); });
  web.on('pageerror', e => errors.push(e.message));
  try {
    await web.goto(`http://127.0.0.1:${PORT}/`);
    assert.ok(!got.some(p => p.startsWith('/codecs/')), '一開始不應下載編解碼器');
    const down = async () => { const [d] = await Promise.all([web.waitForEvent('download', { timeout: 60000 }), web.click('#go')]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
    const heic = fs.readFileSync('fixtures/colors-no-alpha.heic');
    await web.setInputFiles('#file', [f('IMG_0003.heic', heic)]);
    await web.locator('#list .meta', { hasText: '×' }).waitFor({ timeout: 30000 });
    assert.ok(got.includes('/codecs/heic.js'), '放進 HEIC 才下載解碼器');
    assert.equal(await web.$eval('#actions input:checked', i => i.value), 'iconv', '只有 HEIC 時預設轉格式');
    const [w, h] = (await web.textContent('#list .meta')).match(/(\d+)×(\d+)/).slice(1).map(Number);
    await web.$eval('input[name=iformat][value=jpg]', i => i.click());
    const jpgOut = await down();
    assert.equal(jpgOut.name, 'IMG_0003.jpg'); assert.equal(jpgOut.data.subarray(0, 3).toString('hex'), 'ffd8ff');
    const p = await pixels(jpgOut.data, 'image/jpeg');
    assert.deepEqual([p.w, p.h], [w, h]);
    // HEIC 原圖與輸出逐點比對：解碼結果要跟 libheif 一致（JPG 有損，容許小誤差）
    const heicPng = await web.evaluate(async () => { const c = document.querySelector('#list img'); await c.decode(); const k = document.createElement('canvas'); k.width = c.naturalWidth; k.height = c.naturalHeight; k.getContext('2d').drawImage(c, 0, 0); return k.toDataURL('image/png').split(',')[1]; });
    const colors = await pixels(Buffer.from(heicPng, 'base64'), 'image/png', [[.1, .1], [.9, .9]]);
    const jcol = await pixels(jpgOut.data, 'image/jpeg', [[.1, .1], [.9, .9]]);
    for (const k of [0, 1]) close(jcol.at[k], colors.at[k].slice(0, 3), `HEIC 第 ${k} 點`, 24);
    assert.ok(new Set(colors.at.map(c => c.join())).size > 1, 'HEIC 解出來不是單一顏色');
    // 轉成 AVIF：用到才下載編碼器
    assert.ok(!got.some(p => p.startsWith('/codecs/avif')), '還沒轉 AVIF 不下載編碼器');
    await web.setInputFiles('#file', [f('圖.png', imgPng)]);
    await web.$eval('#actions input[value=iconv]', i => i.click());
    await web.$eval('input[name=iformat][value=avif]', i => i.click());
    const z = await JSZip.loadAsync((await down()).data);
    const avif = await z.file('圖.avif').async('nodebuffer');
    assert.equal(avif.subarray(4, 12).toString('latin1'), 'ftypavif');
    assert.ok(got.includes('/codecs/avif.js') && got.includes('/codecs/avif_enc.wasm'));
    const a = await pixels(avif, 'image/avif', [[.25, .5], [.75, .5]]);
    assert.deepEqual([a.w, a.h], [400, 200]); close(a.at[0], RED, 'AVIF 左'); close(a.at[1], BLUE, 'AVIF 右');
    assert.deepEqual(outside, [], '只連到本機');
  } finally { await web.close(); server.kill(); }
});
/* ---------- 圖片編輯器 ---------- */
const peOpen = async (name, buf) => {
  await add([f(name, buf)]); await page.locator('#list .meta', { hasText: '×' }).first().waitFor();
  await page.locator('#preview').getByRole('button', { name: /^編輯/ }).click(); await page.locator('#preview .pe-canvas').waitFor();
};
const peTab = t => page.getByRole('tab', { name: new RegExp(`^${t}`) }).click();
const peBtn = t => page.locator('#preview').getByRole('button', { name: new RegExp(`^${t}`) }).first().click();
const peSave = async (fmtV = 'png') => {
  await page.selectOption('#preview .pe-acts select', fmtV);
  const [d] = await Promise.all([page.waitForEvent('download'), peBtn('儲存並下載')]);
  return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) };
};
/** 圖片座標 → 螢幕座標 */
const peAt = async (W, H, x, y) => { const b = await page.locator('#preview .pe-canvas').boundingBox(); return [b.x + x / W * b.width, b.y + y / H * b.height]; };
const peDrag = async (W, H, a, b) => {
  await page.mouse.move(...await peAt(W, H, ...a)); await page.mouse.down();
  await page.mouse.move(...await peAt(W, H, ...b), { steps: 8 }); await page.mouse.up();
};
const setInput = (sel, v) => page.locator(sel).first().evaluate((r, v) => { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const rgbaOf = (data, type) => page.evaluate(async ([b, type]) => {
  const i = new Image(); i.src = `data:${type};base64,${b}`; await i.decode();
  const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), x = c.getContext('2d'); x.drawImage(i, 0, 0);
  return [...x.getImageData(0, 0, c.width, c.height).data];
}, [data.toString('base64'), type]);
const meanOf = px => { let s = 0, n = 0; for (let i = 0; i < px.length; i += 4) { s += px[i] + px[i + 1] + px[i + 2]; n += 3; } return s / n; };
const gray = await canvasImage('image/png', 400, 200, "x.fillStyle='#808080';x.fillRect(0,0,w,h)");

await test('圖片編輯器：預覽區按「編輯」進入並加寬；亮度讓平均值變亮；復原後跟原圖相同', async () => {
  await peOpen('灰.png', gray);
  assert.equal(await page.$eval('main', m => getComputedStyle(m).maxWidth), 'none', '編輯時加寬');
  assert.deepEqual(await page.$$eval('#preview .pe-tab', n => n.map(x => x.firstChild.textContent)), ['調整', '濾鏡', '繪圖', '文字', '遮蔽', '圖層', '裁切']);
  const orig = await rgbaOf(gray, 'image/png');
  await setInput('#preview input[aria-label=亮度]', 20);
  let r = await peSave();
  assert.equal(r.name, '灰_編輯.png');
  const m = meanOf(await rgbaOf(r.data, 'image/png'));
  assert.ok(Math.abs(m - (128 + 51)) <= 2, `亮度 +20 後平均 ${m} 應約 179`);
  await page.keyboard.press('Control+z');
  r = await peSave();
  assert.deepEqual(await rgbaOf(r.data, 'image/png'), orig, '復原後要跟原圖一模一樣');
  await page.keyboard.press('Control+y');
  assert.ok(Math.abs(meanOf(await rgbaOf((await peSave()).data, 'image/png')) - 179) <= 2, '重做');
  // 自動色階：灰階 64～192 的漸層拉成 0～255
  await clear();
  const ramp = await canvasImage('image/png', 256, 10, "for(let i=0;i<w;i++){const v=64+Math.round(i/2);x.fillStyle=`rgb(${v},${v},${v})`;x.fillRect(i,0,1,h)}");
  await peOpen('漸層.png', ramp); await peBtn('自動色階');
  const px = await rgbaOf((await peSave()).data, 'image/png');
  assert.ok(px[0] <= 3 && px[255 * 4] >= 252, `自動色階後兩端 ${px[0]}、${px[255 * 4]}`);
});
await test('圖片編輯器：濾鏡反相、黑白', async () => {
  await peOpen('圖.png', imgPng); await peTab('濾鏡');
  await page.locator('#preview').getByRole('button', { name: '反相：反相' }).click();
  let p = await pixels((await peSave()).data, 'image/png', [[.25, .5], [.75, .5]]);
  close(p.at[0], [0, 255, 255], '反相後的紅變青', 2); close(p.at[1], [255, 255, 0], '反相後的藍變黃', 2);
  await page.locator('#preview').getByRole('button', { name: '黑白：標準' }).click();
  p = await pixels((await peSave()).data, 'image/png', [[.25, .5]]);
  assert.ok(p.at[0][0] === p.at[0][1] && p.at[0][1] === p.at[0][2], `黑白 ${p.at[0]}`);
});
await test('圖片編輯器：筆刷畫在正確位置、圖層可隱藏；馬賽克色塊均勻；文字圖層', async () => {
  await peOpen('圖.png', imgPng); await peTab('繪圖');
  await peBtn('筆刷'); await setInput('#preview input[aria-label=顏色]', '#000000'); await setInput('#preview input[aria-label=粗細]', 10);
  await peDrag(400, 200, [50, 100], [150, 100]);
  let p = await pixels((await peSave()).data, 'image/png', [[100 / 400, 100 / 200], [100 / 400, 112 / 200], [100 / 400, 50 / 200], [160 / 400, 100 / 200]]);
  close(p.at[0], [0, 0, 0], '筆畫中間', 10); close(p.at[1], RED, '筆畫下方 12 px', 10); close(p.at[2], RED, '筆畫上方', 10); close(p.at[3], RED, '筆畫終點之後', 10);
  await peTab('圖層');
  assert.deepEqual(await page.$$eval('#preview .pe-lname', n => n.map(x => x.firstChild.textContent)), ['文字 1', '繪圖 1', '底圖']);
  await page.getByLabel('顯示 繪圖 1').uncheck();
  p = await pixels((await peSave()).data, 'image/png', [[.25, .5]]); close(p.at[0], RED, '隱藏繪圖層後', 10);
  await page.getByLabel('顯示 繪圖 1').check();
  // 文字：白字放在 (300, 100)
  await peTab('文字');
  await page.getByLabel('文字內容').fill('HELLO'); await setInput('#preview input[aria-label=大小]', 48); await setInput('#preview input[aria-label=描邊粗細]', 0);
  await page.mouse.click(...await peAt(400, 200, 300, 100));
  await page.waitForFunction(() => document.querySelector('#preview .pe-head .meta').textContent.includes('已修改'));
  let r = await peSave();
  assert.ok(await countIn(r.data, 'image/png', 'white', [.6, .35, .9, .65]) > 100, '文字附近要有白字');
  assert.equal(await countIn(r.data, 'image/png', 'white', [0, 0, .5, 1]), 0, '左半不應有白字');
  // 復原文字與筆畫後跟原圖相同
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  r = await peSave();
  assert.deepEqual(await rgbaOf(r.data, 'image/png'), await rgbaOf(imgPng, 'image/png'), '全部復原後要跟原圖相同');
  // 馬賽克：雜訊圖框選一塊，每個色塊顏色一致、框外不變
  await page.getByRole('button', { name: /^結束編輯/ }).click();
  await clear();
  const noise = await canvasImage('image/png', 400, 200, 'const d=x.createImageData(w,h);for(let i=0;i<d.data.length;i++)d.data[i]=i%4===3?255:Math.random()*255;x.putImageData(d,0,0)');
  await peOpen('雜訊.png', noise); await peTab('遮蔽');
  await page.selectOption('#preview select[aria-label=強度]', '0.045'); // 色塊 200 × 0.045 ＝ 9 px
  await peDrag(400, 200, [40, 40], [130, 130]);
  await page.waitForFunction(() => document.querySelector('#preview .pe-head .meta').textContent.includes('已修改'));
  const after = await rgbaOf((await peSave()).data, 'image/png'), before = await rgbaOf(noise, 'image/png');
  let uneven = 0, blocks = 0;
  for (let by = 36; by + 9 <= 135; by += 9) for (let bx = 36; bx + 9 <= 135; bx += 9) {
    blocks++;
    const ref = (by * 400 + bx) * 4;
    for (let y = by; y < by + 9; y++) for (let x = bx; x < bx + 9; x++) { const i = (y * 400 + x) * 4; if (Math.abs(after[i] - after[ref]) + Math.abs(after[i + 1] - after[ref + 1]) + Math.abs(after[i + 2] - after[ref + 2]) > 3) { uneven++; y = 1e9; break; } }
  }
  assert.ok(blocks >= 100 && uneven === 0, `${blocks} 個色塊中有 ${uneven} 個不均勻`);
  const outside = [[10, 10], [300, 150], [140, 20]].every(([x, y]) => { const i = (y * 400 + x) * 4; return after[i] === before[i] && after[i + 1] === before[i + 1]; });
  assert.ok(outside, '框外不受影響');
  // 筆刷塗抹也能遮
  await page.selectOption('#preview select[aria-label=範圍]', 'brush');
  await peDrag(400, 200, [250, 100], [350, 100]);
  const brushed = await rgbaOf((await peSave()).data, 'image/png');
  const changed = [[260, 100], [300, 100], [340, 100]].every(([x, y]) => { const i = (y * 400 + x) * 4; return brushed[i] !== before[i] || brushed[i + 1] !== before[i + 1]; });
  assert.ok(changed, '塗抹的地方要被遮住');
  await page.getByRole('button', { name: /^結束編輯/ }).click();
});
await test('圖片編輯器：貼上圖片圖層、透明度、合併；旋轉、改尺寸；存成 JPG／WebP、放回清單、Ctrl+S', async () => {
  const mark = await canvasImage('image/png', 40, 40, "x.fillStyle='#000';x.fillRect(0,0,w,h)");
  await peOpen('圖.png', imgPng); await peTab('圖層');
  await page.setInputFiles('#preview .pe-panel input[type=file]', [f('印.png', mark)]);
  await page.locator('#preview .pe-lname', { hasText: '圖片 1' }).waitFor();
  // 40×40 的黑塊放在正中間：(180, 80)～(220, 120)
  let p = await pixels((await peSave()).data, 'image/png', [[190 / 400, .5], [175 / 400, .5]]);
  close(p.at[0], [0, 0, 0], '圖片圖層', 6); close(p.at[1], RED, '圖片圖層外', 6);
  await setInput('#preview input[aria-label="圖片 1 的不透明度"]', 50);
  p = await pixels((await peSave()).data, 'image/png', [[190 / 400, .5]]); close(p.at[0], [128, 0, 0], '透明度 50%', 6);
  await peBtn('合併所有圖層');
  assert.equal(await page.locator('#preview .pe-layer').count(), 1, '合併成一層');
  p = await pixels((await peSave()).data, 'image/png', [[190 / 400, .5]]); close(p.at[0], [128, 0, 0], '合併後不變', 6);
  // 旋轉、改尺寸
  await peTab('裁切'); await peBtn('向右轉 90°');
  await page.getByLabel('新的寬度').fill('100'); await page.getByLabel('新的寬度').dispatchEvent('input');
  assert.equal(await page.getByLabel('新的高度').inputValue(), '200', '維持比例');
  await peBtn('套用尺寸');
  let r = await peSave('jpg');
  assert.equal(r.name, '圖_編輯.jpg'); assert.equal(r.data.subarray(0, 3).toString('hex'), 'ffd8ff');
  p = await pixels(r.data, 'image/jpeg', [[.5, .2], [.5, .8]]);
  assert.deepEqual([p.w, p.h], [100, 200]); close(p.at[0], RED, '轉右後上面是紅'); close(p.at[1], BLUE, '轉右後下面是藍');
  // 裁切框：1:1
  await page.getByLabel('裁切比例 1:1').click(); await peBtn('套用裁切');
  r = await peSave('webp');
  assert.equal(r.name, '圖_編輯.webp'); assert.equal(r.data.subarray(8, 12).toString('latin1'), 'WEBP');
  p = await pixels(r.data, 'image/webp'); assert.deepEqual([p.w, p.h], [100, 100]);
  // Ctrl+S 存檔
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  assert.equal(d.suggestedFilename(), '圖_編輯.webp');
  await peBtn('放回清單');
  await page.locator('#list .name', { hasText: '圖_編輯.webp' }).waitFor();
  assert.equal(await page.locator('#list li').count(), 2);
  await page.selectOption('#preview .pe-acts select', 'png');
});
await lab.close();

/* ---------- 3D 模型 ---------- */
// 素材用程式產生：立方體 20 mm（ASCII STL）、四面體 30×20×10 mm（二進位 STL）、貼圖 OBJ＋MTL、ASCII FBX。
// 轉出的檔案先直接看檔案內容（三角形數、頂點、尺寸、單位），再放回清單讀一次，確認頂點數與尺寸不變。
const M3 = await import('./fixtures/make-3d.mjs');
const cubeStl = M3.asciiStl(M3.CUBE, 'cube'), tetraStl = M3.binaryStl(M3.TETRA), openStl = M3.binaryStl(M3.OPEN);
const model3 = async name => {
  const meta = page.locator('#list li', { hasText: name }).locator('.meta');
  await meta.filter({ hasText: /個三角面|無法|沒有/ }).first().waitFor();
  return meta.evaluate(m => m.firstChild.textContent);
};
/** 預覽區下方的尺寸資訊：{ 長 × 寬 × 高: '20 × 20 × 20 mm', 三角面: '12', 頂點: '8', 體積: … } */
const stats3 = async name => {
  if (name) await page.locator('#list li .name', { hasText: name }).first().click();
  await page.locator('#preview .m3stats').waitFor();
  if (name) await page.locator('#preview header .name', { hasText: name }).waitFor();
  return Object.fromEntries(await page.$$eval('#preview .m3row:not(.m3hint, .m3tool)', rows => rows.map(r => [r.querySelector('.m3k').firstChild.textContent, r.querySelector('.m3v').firstChild.textContent])));
};
const m3format = k => pick(`input[name=m3format][value="${k}"]`);
const unzip3 = async data => { const z = await JSZip.loadAsync(data), out = {}; for (const e of Object.values(z.files)) if (!e.dir) out[e.name] = await e.async('nodebuffer'); return out; };
const glbJson = b => { assert.equal(b.toString('latin1', 0, 4), 'glTF'); return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))); };
const span3 = acc => acc.max.map((v, i) => +(v - acc.min[i]).toFixed(6));
const CUBE_STATS = { '長 × 寬 × 高': '20 × 20 × 20 mm', 三角面: '12', 頂點: '8', 體積: '8 cm³（8000 mm³）' };
const TETRA_STATS = { '長 × 寬 × 高': '30 × 20 × 10 mm', 三角面: '4', 頂點: '4', 體積: '1 cm³（1000 mm³）' };

await test('3D：STL 讀入，預覽可拖曳旋轉、滾輪縮放，顯示尺寸、面數、體積', async () => {
  await page.bringToFront(); // 前面開過別的分頁：切回來，畫面才會繼續更新
  await add([f('立方體.stl', cubeStl), f('四面體.stl', tetraStl), f('開口.stl', openStl)]);
  assert.match(await model3('立方體.stl'), /20 × 20 × 20 mm，12 個三角面/);
  assert.match(await model3('四面體.stl'), /30 × 20 × 10 mm，4 個三角面/);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'm3conv', '只有模型時預設轉格式');
  assert.deepEqual(await page.$$eval('#actions .a-title', n => n.map(x => x.firstChild.textContent)), ['3D 格式互轉', '3D 轉圖片', '3D 縮放與單位換算', '壓縮']);
  assert.equal(await page.textContent('#actions label:has(input[value=m3conv]) .a-title .i18n'), 'Convert 3D');
  assert.ok(await page.$eval('#list li:first-child .thumb canvas', c => c.width === 96), '清單有縮圖');
  assert.deepEqual(await stats3(), CUBE_STATS);
  assert.deepEqual(await stats3('四面體.stl'), TETRA_STATS);
  assert.equal((await stats3('開口.stl')).體積, '不是封閉模型，無法計算');
  await page.locator('#preview .m3hint', { hasText: '格線每格' }).waitFor();
  // 拖曳旋轉、滾輪縮放
  await stats3('立方體.stl');
  const canvas = page.locator('#preview canvas.m3canvas');
  const view = () => canvas.getAttribute('data-view').then(v => v?.split(',').map(Number));
  await page.waitForFunction(() => document.querySelector('#preview canvas.m3canvas')?.dataset.view);
  await canvas.scrollIntoViewIfNeeded();
  const [t0, p0, r0] = await view(), b = await canvas.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2 + 40, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(t => +document.querySelector('#preview canvas.m3canvas').dataset.view.split(',')[0] !== t, t0);
  const [t1, p1, r1] = await view();
  assert.ok(Math.abs(t1 - t0) > .2 && Math.abs(p1 - p0) > .02 && Math.abs(r1 - r0) < 1e-3 * r0, `拖曳要旋轉：${[t0, p0, r0]} → ${[t1, p1, r1]}`);
  // 滾輪拉遠：前面開過別的分頁後，Playwright 的 mouse.wheel 送不到畫布的滾輪處理，改在畫布上直接發出滾輪事件
  await canvas.dispatchEvent('wheel', { deltaY: 400, deltaMode: 0, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true, cancelable: true });
  assert.ok((await view())[2] > r1 * 1.05, '滾輪要能拉遠');
  await page.getByRole('button', { name: /重設視角/ }).click();
  await page.waitForFunction(r => Math.abs(+document.querySelector('#preview canvas.m3canvas').dataset.view.split(',')[2] - r) < r * 1e-3, r0);
  assert.equal(await page.locator('#preview canvas').count(), 1);
  await page.locator('#list li .name', { hasText: '四面體.stl' }).click(); await page.locator('#preview header .name', { hasText: '四面體.stl' }).waitFor();
  assert.equal(await page.locator('#preview canvas').count(), 1, '換檔後舊的畫布要拿掉');
});

await test('3D 格式互轉：STL → STL（二進位、ASCII）、OBJ、GLB、glTF、PLY、3MF，讀回來頂點數與尺寸不變', async () => {
  const out = {};
  for (const [k, ascii] of [['stl', false], ['stl', true], ['obj'], ['glb'], ['gltf'], ['ply'], ['3mf']]) {
    await add([f('立方體.stl', cubeStl), f('四面體.stl', tetraStl)]); await model3('四面體.stl');
    await act('m3conv'); await m3format(k);
    if (k === 'stl') await page.selectOption('#m3stl', ascii ? 'ascii' : 'binary');
    const r = await convert();
    assert.equal(r.name, `立方體_${k === 'gltf' ? 'glTF' : k.toUpperCase()}.zip`);
    out[k + (ascii ? '-ascii' : '')] = await unzip3(r.data);
    if (ascii) await page.selectOption('#m3stl', 'binary');
    await clear();
  }
  const stl = out.stl, asc = out['stl-ascii'];
  assert.deepEqual(Object.keys(stl).sort(), ['四面體_轉檔.stl', '立方體_轉檔.stl']);
  assert.equal(stl['立方體_轉檔.stl'].readUInt32LE(80), 12); assert.equal(stl['四面體_轉檔.stl'].length, 84 + 4 * 50);
  assert.equal(asc['立方體_轉檔.stl'].toString().match(/facet normal/g).length, 12); assert.match(asc['立方體_轉檔.stl'].toString(), /^solid/);
  const obj = out.obj['立方體.obj'].toString();
  assert.deepEqual(Object.keys(out.obj).sort(), ['四面體.mtl', '四面體.obj', '立方體.mtl', '立方體.obj']);
  assert.match(obj, /^mtllib 立方體\.mtl$/m); assert.equal(obj.match(/^f /gm).length, 12);
  // glTF：Y 朝上、公尺
  for (const k of ['glb', 'gltf']) {
    const json = k === 'glb' ? glbJson(out.glb['四面體.glb']) : JSON.parse(out.gltf['四面體.gltf']);
    const pos = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
    assert.deepEqual(span3(pos), [.03, .01, .02], `${k} 的大小（公尺、Y 朝上）`);
  }
  assert.match(out.ply['立方體.ply'].toString('latin1', 0, 300), /format binary_little_endian[\s\S]*element face 12/);
  const model = (await unzip3(out['3mf']['四面體.3mf']))['3D/3dmodel.model'].toString();
  assert.match(model, /<model unit="millimeter"/);
  assert.equal(model.match(/<vertex /g).length, 4); assert.equal(model.match(/<triangle /g).length, 4);
  assert.deepEqual([...model.matchAll(/x="([\d.]+)"/g)].map(m => +m[1]).sort((a, b) => a - b), [0, 0, 0, 30]);
  // 每一種讀回來
  for (const [k, files] of Object.entries(out)) {
    for (const [want, base] of [[CUBE_STATS, '立方體'], [TETRA_STATS, '四面體']]) {
      const main = Object.keys(files).find(n => n.startsWith(base) && !/\.mtl$/.test(n));
      await add(Object.entries(files).filter(([n]) => n.startsWith(base)).map(([n, b]) => f(n, b)));
      await model3(main);
      const got = await stats3(main);
      assert.deepEqual(got, want, `${k} 的 ${main} 讀回來`);
      await clear();
    }
  }
});

await test('3D：OBJ 連同 MTL 與貼圖轉成 GLB、OBJ；FBX 可讀入（照單位換成 mm）轉出，但不能輸出', async () => {
  const { obj, mtl } = M3.texturedObj();
  await add([f('box.obj', obj), f('box.mtl', mtl), f('wood.png', png)]);
  assert.match(await model3('box.obj'), /10 × 10 × 10 mm，12 個三角面$/);
  assert.equal(await page.$eval('#actions input:checked', i => i.value), 'm3conv', '模型連同貼圖：預設轉格式');
  await m3format('glb');
  const glb = await convert(); assert.equal(glb.name, 'box.glb');
  const json = glbJson(glb.data);
  assert.equal(json.images?.length, 1, 'GLB 要帶著貼圖'); assert.ok(json.materials[0].pbrMetallicRoughness.baseColorTexture, '材質要用到貼圖');
  await m3format('obj');
  const back = await unzip3((await convert()).data);
  assert.deepEqual(Object.keys(back).sort(), ['box_轉檔.mtl', 'box_轉檔.obj', 'box_轉檔_mat1.png']);
  assert.match(back['box_轉檔.mtl'].toString(), /map_Kd box_轉檔_mat1\.png/);
  assert.equal(back['box_轉檔.obj'].toString().match(/^vt /gm).length > 0, true);
  const tex = await pixels(back['box_轉檔_mat1.png'], 'image/png', [[.25, .5], [.75, .5]]);
  assert.deepEqual([tex.w, tex.h], [400, 200]); sameColor(tex.at[0].slice(0, 3), [255, 0, 0], '貼圖左半'); sameColor(tex.at[1].slice(0, 3), [0, 0, 255], '貼圖右半');
  // 少了 MTL 也能讀，清單提醒缺什麼
  await clear(); await add([f('box.obj', obj)]);
  assert.match(await model3('box.obj'), /缺少 box\.mtl/);
  // FBX：讀入、量尺寸、轉成 STL；輸出格式沒有 FBX。單位看 UnitScaleFactor（一單位幾公分），沒寫就是公分
  await clear(); await add([f('公分.fbx', M3.cubeFbx(1)), f('英吋.fbx', M3.cubeFbx(2.54)), f('沒寫.fbx', M3.cubeFbx())]);
  assert.match(await model3('公分.fbx'), /200 × 200 × 200 mm，12 個三角面/);
  assert.match(await model3('英吋.fbx'), /508 × 508 × 508 mm，12 個三角面/);
  assert.match(await model3('沒寫.fbx'), /200 × 200 × 200 mm，12 個三角面/);
  await clear(); await add([f('方塊.fbx', M3.cubeFbx(0.1))]);
  assert.match(await model3('方塊.fbx'), /20 × 20 × 20 mm，12 個三角面/);
  assert.deepEqual(await stats3(), CUBE_STATS);
  assert.deepEqual(await page.$$eval('input[name=m3format]', n => n.map(i => i.value)), ['stl', 'obj', 'glb', 'gltf', 'ply', '3mf']);
  await m3format('stl'); const s = await convert();
  assert.equal(s.name, '方塊.stl'); assert.equal(s.data.readUInt32LE(80), 12);
  // 壞檔
  await clear(); await add([f('壞掉.stl', Buffer.from('solid x\nnot a model')), f('壞掉.glb', Buffer.from('nope'))]);
  for (const n of ['壞掉.stl', '壞掉.glb']) assert.match(await model3(n), /無法讀取|沒有可以顯示的模型/);
});

await test('3D 縮放與單位換算：等比放大、mm → inch、inch → mm，3MF 寫上單位', async () => {
  await add([f('立方體.stl', cubeStl), f('四面體.stl', tetraStl)]); await model3('四面體.stl');
  await act('m3size');
  assert.equal(await page.isVisible('#m3scale'), true); assert.equal(await page.isVisible('#m3views'), false);
  await page.fill('#m3scale', '250'); await page.selectOption('#m3unit', 'none'); await m3format('stl');
  const big = await unzip3((await convert()).data);
  assert.deepEqual(Object.keys(big).sort(), ['四面體_250%.stl', '立方體_250%.stl']);
  await status('立方體.stl：20 × 20 × 20 → 50 × 50 × 50 mm');
  await clear(); await add([f('x.stl', big['四面體_250%.stl'])]); await model3('x.stl');
  assert.equal((await stats3())['長 × 寬 × 高'], '75 × 50 × 25 mm');
  // mm → inch：STL 只換數字；3MF 標成 inch，讀回來仍是 20 mm
  await clear(); await add([f('立方體.stl', cubeStl)]); await model3('立方體.stl');
  await act('m3size'); await page.fill('#m3scale', '100'); await page.selectOption('#m3unit', 'mm2in');
  await m3format('3mf'); const inch3mf = await convert(); assert.equal(inch3mf.name, '立方體_inch.3mf');
  const model = (await unzip3(inch3mf.data))['3D/3dmodel.model'].toString();
  assert.match(model, /<model unit="inch"/); assert.ok(model.includes('x="0.787402"'), '20 mm = 0.787402 inch');
  await m3format('stl'); const inchStl = await convert();
  await clear(); await add([f('a.3mf', inch3mf.data), f('b.stl', inchStl.data)]);
  await model3('a.3mf'); await model3('b.stl');
  assert.equal((await stats3('a.3mf'))['長 × 寬 × 高'], '20 × 20 × 20 mm');
  assert.equal((await stats3('b.stl'))['長 × 寬 × 高'], '0.7874 × 0.7874 × 0.7874 mm');
  // inch → mm
  await clear(); await add([f('四面體.stl', tetraStl)]); await model3('四面體.stl');
  await act('m3size'); await page.selectOption('#m3unit', 'in2mm'); await m3format('ply');
  const mm = await convert(); assert.equal(mm.name, '四面體_mm.ply');
  await clear(); await add([f('mm.ply', mm.data)]); await model3('mm.ply');
  assert.deepEqual(await stats3(), { '長 × 寬 × 高': '762 × 508 × 254 mm', 三角面: '4', 頂點: '4', 體積: '16387.1 cm³（16387064 mm³）' });
  // 比例打錯
  await act('m3size'); await page.selectOption('#m3unit', 'none'); await page.fill('#m3scale', '0');
  await page.click('#go'); await status('縮放比例要大於 0');
  await page.fill('#m3scale', '100');
});

await test('3D 轉圖片：正面、側面、上方、等角 PNG 不是空白，可透明背景，也能放進 PDF', async () => {
  await add([f('四面體.stl', tetraStl)]); await model3('四面體.stl');
  await act('m3img');
  for (const v of ['front', 'side', 'top', 'iso']) await page.$eval(`input[name=m3view][value=${v}]`, i => { if (!i.checked) i.click(); });
  await page.selectOption('#m3bg', 'white'); await page.selectOption('#m3px', '512'); await page.selectOption('#m3out', 'png');
  const r = await convert(); assert.equal(r.name, '四面體_圖片.zip');
  const shots = await unzip3(r.data);
  assert.deepEqual(Object.keys(shots).sort(), ['四面體_上方.png', '四面體_側面.png', '四面體_正面.png', '四面體_等角.png'].sort());
  // 數出不是背景的像素：模型要佔畫面一大塊，但不能整張都是
  const look = (data, n = 512) => page.evaluate(async ([b, n]) => {
    const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), x = c.getContext('2d');
    x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, bg = [...d.slice(0, 4)];
    let ink = 0; for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - bg[0]) + Math.abs(d[k + 1] - bg[1]) + Math.abs(d[k + 2] - bg[2]) + Math.abs(d[k + 3] - bg[3]) > 30) ink++;
    return { w: i.width, h: i.height, bg, part: ink / (c.width * c.height) };
  }, [data.toString('base64'), n]);
  const seen = {};
  for (const [n, b] of Object.entries(shots)) {
    const p = seen[n] = await look(b);
    assert.deepEqual([p.w, p.h], [512, 512]); assert.deepEqual(p.bg, [255, 255, 255, 255], `${n} 白底`);
    assert.ok(p.part > .1 && p.part < .9, `${n} 不是空白：${p.part}`);
  }
  // 四面體從正面看是直角三角形（30×10），從上面看是 30×20：佔的面積不同
  assert.ok(Math.abs(seen['四面體_正面.png'].part - seen['四面體_上方.png'].part) > .02, '不同角度畫面不同');
  // 透明背景、只要一個角度
  for (const v of ['front', 'side', 'top']) await page.$eval(`input[name=m3view][value=${v}]`, i => { if (i.checked) i.click(); });
  await page.selectOption('#m3bg', 'clear');
  const one = await convert(); assert.equal(one.name, '四面體_等角.png');
  const t = await look(one.data); assert.equal(t.bg[3], 0, '透明背景'); assert.ok(t.part > .1);
  // 放進 PDF：每個角度一頁
  for (const v of ['front', 'side', 'top']) await page.$eval(`input[name=m3view][value=${v}]`, i => { if (!i.checked) i.click(); });
  await page.selectOption('#m3bg', 'white'); await page.selectOption('#m3out', 'pdf');
  const pdf = await convert(); assert.equal(pdf.name, '四面體.pdf');
  assert.equal((await PDFDocument.load(pdf.data)).getPageCount(), 4);
  // 沒勾角度
  for (const v of ['front', 'side', 'top', 'iso']) await page.$eval(`input[name=m3view][value=${v}]`, i => { if (i.checked) i.click(); });
  await page.click('#go'); await status('請至少勾選一個角度');
  for (const v of ['front', 'side', 'top', 'iso']) await page.$eval(`input[name=m3view][value=${v}]`, i => { if (!i.checked) i.click(); });
  await page.selectOption('#m3out', 'png');
});

await test('3D 預覽：實體／線框／實體＋線框、淺深背景、背面標紅', async () => {
  await add([f('立方體.stl', cubeStl), f('開口.stl', openStl)]); await model3('開口.stl');
  await stats3('立方體.stl');
  const pv = page.locator('#preview canvas.m3canvas');
  /** 按下工具列的按鈕，等畫面真的重畫過 */
  const press = async (label, sel = '.m3seg button') => {
    const n = +await pv.getAttribute('data-frames');
    await page.locator(`#preview ${sel}`, { hasText: new RegExp(`^${label}`) }).first().click();
    await page.waitForFunction(n => +document.querySelector('#preview canvas.m3canvas').dataset.frames > n, n);
  };
  /** 存下目前畫面，跟先前存的比：回傳不同的像素比例；也數線條色與紅色的像素 */
  const snap = (name, line) => page.evaluate(([name, line]) => {
    const c = document.querySelector('#preview canvas.m3canvas'), x = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }).getContext('2d', { willReadFrequently: true });
    x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, shots = window.m3shots ??= {};
    const near = (k, rgb) => Math.abs(d[k] - rgb[0]) + Math.abs(d[k + 1] - rgb[1]) + Math.abs(d[k + 2] - rgb[2]) < 60;
    let lines = 0, red = 0;
    for (let k = 0; k < d.length; k += 4) { if (line && near(k, line)) lines++; if (d[k] > 170 && d[k + 1] < 110 && d[k + 2] < 100) red++; }
    const diff = other => { const o = shots[other]; let n = 0; for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - o[k]) + Math.abs(d[k + 1] - o[k + 1]) + Math.abs(d[k + 2] - o[k + 2]) > 40) n++; return n / (d.length / 4); };
    shots[name] = d;
    return { lines, red, corner: [...d.slice(0, 3)], diff };
  }, [name, line]).then(r => r);
  const diff = (a, b) => page.evaluate(([a, b]) => { const s = window.m3shots, x = s[a], y = s[b]; let n = 0; for (let k = 0; k < x.length; k += 4) if (Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2]) > 40) n++; return n / (x.length / 4); }, [a, b]);
  await press('淺色'); await press('實體');
  const solid = await snap('solid');
  assert.ok(solid.corner.every(v => v > 225), `淺色背景：${solid.corner}`);
  // 線框：跟實體明顯不同，出現線條；立方體每面是平的，對角線省略，只剩 12 條邊
  await press('線框');
  const wire = await snap('wire', [31, 41, 37]);
  assert.ok(await diff('solid', 'wire') > .05, '線框要跟實體明顯不同');
  assert.ok(wire.lines > 300, `要看得到線條：${wire.lines}`);
  assert.equal(await pv.getAttribute('data-edges'), '12', '平面上的對角線要省略');
  await page.locator('#preview .m3wire', { hasText: '線框照三角面畫' }).waitFor();
  // 實體＋線框：模型上疊線
  await press('實體＋線框'); await snap('both');
  assert.ok(await diff('solid', 'both') > .002 && await diff('wire', 'both') > .05, '實體＋線框要跟兩者都不同');
  // 回到實體：恢復原樣
  await press('實體'); await snap('again');
  assert.ok(await diff('solid', 'again') < .002, '切回實體要跟原本一樣');
  assert.equal(await page.isHidden('#preview .m3wire'), true);
  // 深色背景
  await press('深色'); const dark = await snap('dark');
  assert.ok(dark.corner.every(v => v < 50), `深色背景：${dark.corner}`);
  await press('淺色');
  // 背面標紅：開口的立方體看得到內側（紅色），封閉的看不到
  await page.locator('#list li .name', { hasText: '開口.stl' }).click(); await page.locator('#preview header .name', { hasText: '開口.stl' }).waitFor();
  await page.waitForFunction(() => +document.querySelector('#preview canvas.m3canvas')?.dataset.frames > 0);
  const camera = async (x, y) => page.evaluate(([x, y]) => { const c = document.querySelector('#preview canvas.m3canvas'), r = c.getBoundingClientRect(); return [r.x + r.width * x, r.y + r.height * y]; }, [x, y]);
  // 從上往下看才看得到缺的那一面：往下拖
  const [cx, cy] = await camera(.5, .5);
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy + 150, { steps: 6 }); await page.mouse.up();
  const base = (await snap('open')).red; // X 軸本身是紅的
  await press('背面標紅', '.m3check');
  const open = await snap('open-red');
  assert.ok(open.red > base + 200, `看得到內側的紅色：${base} → ${open.red}`);
  await page.locator('#preview .m3check input').uncheck();
  await page.waitForTimeout(100); assert.ok((await snap('open-off')).red <= base + 5, '取消後紅色消失');
  await page.locator('#list li .name', { hasText: '立方體.stl' }).click(); await page.locator('#preview header .name', { hasText: '立方體.stl' }).waitFor();
  await page.waitForFunction(() => +document.querySelector('#preview canvas.m3canvas')?.dataset.frames > 0);
  const closedBase = (await snap('closed')).red;
  await page.locator('#preview .m3check input').check(); await page.waitForTimeout(100);
  assert.ok((await snap('closed-red')).red <= closedBase + 5, '封閉的模型從外面看不到背面');
  await page.locator('#preview .m3check input').uncheck();
  await page.evaluate(() => { localStorage.removeItem('m3mode'); localStorage.removeItem('m3stage'); delete window.m3shots; });
});

await test('3D 預覽：6 萬面的黑色金屬 GLB 看得清楚，開線框仍可拖曳旋轉', async () => {
  const ball = M3.glb(M3.sphere(175, 180)); // 63000 個三角面，半徑 50 mm
  await add([f('黑球.glb', ball)]);
  assert.match(await model3('黑球.glb'), /100 × 100 × 100 mm，63000 個三角面/);
  const s = await stats3();
  assert.equal(s.三角面, '63000'); assert.match(s.體積, /^523\.\d cm³/, '經緯球是封閉的');
  const pv = page.locator('#preview canvas.m3canvas');
  const frames = () => pv.getAttribute('data-frames').then(Number);
  const press = async label => { const n = await frames(); await page.locator('#preview .m3seg button', { hasText: new RegExp(`^${label}`) }).first().click(); await page.waitForFunction(n => +document.querySelector('#preview canvas.m3canvas').dataset.frames > n, n); };
  // 黑色模型：背景沒選過就自動用淺色，模型跟背景對比清楚；換到深色背景時，實體＋線框的淺色線把模型描出來
  const glow = () => page.evaluate(() => {
    const c = document.querySelector('#preview canvas.m3canvas'), x = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }).getContext('2d', { willReadFrequently: true });
    x.drawImage(c, 0, 0);
    const lum = (u, v, s = 40) => { const d = x.getImageData(c.width * u - s / 2, c.height * v - s / 2, s, s).data; let t = 0; for (let k = 0; k < d.length; k += 4) t += (d[k] + d[k + 1] + d[k + 2]) / 3; return t / (d.length / 4); };
    return { model: lum(.5, .5, 80), bg: lum(.03, .05, 20) };
  });
  await page.waitForFunction(() => +document.querySelector('#preview canvas.m3canvas')?.dataset.frames > 0);
  assert.equal(await page.getAttribute('#preview .m3seg button[data-value=light]', 'aria-pressed'), 'true', '黑色模型預設淺色背景');
  let g = await glow();
  assert.ok(g.bg - g.model > 100, `淺背景上看得清楚：模型 ${g.model.toFixed(0)}、背景 ${g.bg.toFixed(0)}`);
  await press('深色'); await press('實體＋線框');
  g = await glow();
  assert.ok(g.model - g.bg > 40, `深背景上用淺色線描出來：模型 ${g.model.toFixed(0)}、背景 ${g.bg.toFixed(0)}`);
  // 開線框：切換很快，拖曳後畫面持續更新
  let t = Date.now(); await press('線框'); const toggle = Date.now() - t;
  assert.ok(toggle < 5000, `切到線框 ${toggle} ms`);
  assert.ok(+await pv.getAttribute('data-edges') > 60000, '每條邊都畫');
  const b = await pv.boundingBox(), [t0] = (await pv.getAttribute('data-view')).split(',').map(Number), f0 = await frames();
  t = Date.now();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(b.x + b.width / 2 + k * 15, b.y + b.height / 2);
  await page.mouse.up();
  await page.waitForFunction(n => +document.querySelector('#preview canvas.m3canvas').dataset.frames >= n + 5, f0);
  const drag = Date.now() - t, [t1] = (await pv.getAttribute('data-view')).split(',').map(Number);
  assert.ok(Math.abs(t1 - t0) > .2, '拖曳要旋轉');
  assert.ok(drag < 5000, `拖曳時要持續重畫：${drag} ms`);
  console.log(`      6 萬面：切到線框 ${toggle} ms，拖曳 10 步並重畫 ${await frames() - f0} 次共 ${drag} ms`);
  await press('實體');
  await page.evaluate(() => { localStorage.removeItem('m3mode'); localStorage.removeItem('m3stage'); });
});

assert.deepEqual(requests, [], '不應有任何網路連線');
console.log('網路連線 0；主控台訊息：', errors.map(e => e.split('\n')[0]));
await browser.close();
