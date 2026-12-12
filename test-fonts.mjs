// 開源字型：用本機伺服器模擬線上版，確認電腦沒有的字型會按需下載，並用在預覽、Word 轉 PDF、TXT 轉 PDF。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import JSZip from 'jszip';
import fs from 'node:fs';
import assert from 'node:assert/strict';

// 埠號預設 5199；被別的程式佔用時可指定，例如 TEST_FONTS_PORT=5299 npm test
const PORT = +process.env.TEST_FONTS_PORT || 5199;
const server = spawn(process.execPath, ['serve.mjs'], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, no) => {
  server.stdout.once('data', ok);
  server.once('exit', code => no(new Error(`本機伺服器沒有啟動（結束碼 ${code}）；埠 ${PORT} 可能被佔用，可用 TEST_FONTS_PORT 換一個`)));
});
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
const fontRequests = [], outside = [], errors = [];
page.on('request', r => {
  const u = new URL(r.url());
  if (u.pathname.startsWith('/fonts/')) fontRequests.push(u.pathname);
  if (/^https?:/.test(u.protocol) && u.host !== `127.0.0.1:${PORT}`) outside.push(r.url());
});
page.on('pageerror', e => errors.push(e.message));
const test = async (name, fn) => { if (await page.isVisible('#clear')) await page.click('#clear'); await fn(); console.log('ok  ', name); };

async function docx(font, text) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const run = `<w:r><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}"/><w:sz w:val="48"/></w:rPr><w:t>${text}</w:t></w:r>`;
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>${run}</w:p><w:p>${run}</w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'nodebuffer' });
}
const add = (name, buffer) => page.setInputFiles('#file', [{ name, mimeType: '', buffer }]);
const convert = async () => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#go')]);
  return fs.readFileSync(await d.path());
};

await page.goto(`http://127.0.0.1:${PORT}/`);
assert.deepEqual(fontRequests, [], '一開始不應下載任何字型');

await test('預覽 Word：電腦沒有的霞鶩文楷會按需下載', async () => {
  await add('楷書.docx', await docx('霞鶩文楷', '永字八法 Kai'));
  await page.locator('#preview').getByText('永字八法').first().waitFor();
  await page.waitForFunction(() => [...document.fonts].some(f => f.family.includes('霞鶩文楷') && f.status === 'loaded'), null, { timeout: 20000 });
  assert.ok(fontRequests.includes('/fonts/faces.json'));
  assert.ok(fontRequests.some(p => /lxgw-wenkai-tc-.*\.woff2$/.test(p)), fontRequests.join());
  const n = fontRequests.filter(p => p.endsWith('.woff2')).length;
  assert.ok(n < 20, `只應下載用得到的分塊，實際 ${n} 個`);
});
await test('Word 轉 PDF：字型嵌進頁面，跟找不到字型時畫出來的不同', async () => {
  await add('楷書.docx', await docx('霞鶩文楷', '永字八法 Kai'));
  const kai = await convert();
  await page.click('#clear'); await add('沒有.docx', await docx('NoSuchFontXYZ', '永字八法 Kai'));
  const none = await convert();
  assert.ok(kai.length > 1000 && none.length > 1000);
  assert.notDeepEqual(kai, none, '用霞鶩文楷畫出的頁面應與預設字型不同');
});
await test('TXT 轉 PDF：先等字型下載好再畫', async () => {
  await add('a.txt', Buffer.from('中文內容 English'));
  const r = await convert(); assert.ok(r.length > 1000);
});
await test('電腦已有的字型（新細明體、Times New Roman）優先用電腦的', async () => {
  const before = fontRequests.length;
  await add('細明.docx', await docx('Times New Roman', 'Local first 本機優先'));
  await page.locator('#preview').getByText('Local first').first().waitFor();
  await page.waitForTimeout(1500);
  await convert(); // 轉 PDF 也不必嵌入
  const got = fontRequests.slice(before).filter(p => /tinos|noto-serif|noto-sans/.test(p));
  assert.deepEqual(got, [], 'Times New Roman、新細明體、正黑體本機就有，不應下載開源版');
});

assert.deepEqual(outside, [], '除了本機伺服器，不應連到其他網站');
assert.deepEqual(errors, []);
console.log('字型下載：', fontRequests.filter(p => p.endsWith('.woff2')).length, '個分塊');
await browser.close();
server.kill();
