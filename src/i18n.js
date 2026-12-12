// 中英並列：介面文字一律在這裡對照。程式照舊寫中文，這裡在畫面上補一段英文（小字、淡色），
// 標題提示（title）與輸入框提示（placeholder）也補上英文。檔案內容、預覽、編輯區不動。
// 日後要改成可切換語言，只要改 decorate() 的做法，對照表不用動。

/** 固定字串：中文 → 英文 */
const EN = new Map(Object.entries({
  // 頂部、拖放區
  '選擇檔案': 'Choose files', '選擇資料夾': 'Choose folder', '全部清除': 'Clear all',
  '或把任何檔案、資料夾拖到這裡': 'or drop any files or folders here', '也可以把檔案拖進來': 'or drop files here',
  // 動作
  '要做什麼': 'What to do', '轉成 PDF': 'To PDF', 'PDF 轉成其他格式': 'PDF to other formats', '壓縮': 'Compress',
  '轉成新版 Word／Excel': 'Upgrade Word / Excel', '解壓縮': 'Extract',
  '圖片、Word、TXT、PDF 合併或轉成 PDF，也能拆頁、旋轉': 'Merge or convert images, Word, TXT and PDF into PDF; split pages, rotate',
  '轉成 JPG、PNG、WebP、Word 或 TXT': 'To JPG, PNG, WebP, Word or TXT',
  '打包成 ZIP 或 7z，可加密碼': 'Pack as ZIP or 7z, with optional password',
  '把舊版 .doc、.xls 存成 .docx、.xlsx': 'Save old .doc / .xls as .docx / .xlsx',
  '解開 ZIP、RAR、7z、Mac 的 DMG 等壓縮檔': 'Open ZIP, RAR, 7z, Mac DMG and other archives',
  '開始': 'Start', '開始轉換': 'Convert', '開始壓縮': 'Compress', '開始解壓縮': 'Extract', '停止': 'Stop', '處理中…': 'Working…',
  // 設定
  '轉成': 'Format', '解析度': 'Resolution', '畫質': 'Quality', '輸出': 'Output', '旋轉': 'Rotate', '頁面大小': 'Page size',
  '邊界': 'Margin', '壓縮成': 'Archive type', '壓縮檔名稱': 'Archive name', '壓縮程度': 'Compression', '密碼（可不填）': 'Password (optional)',
  '96 DPI（螢幕）': '96 DPI (screen)', '150 DPI（一般）': '150 DPI (normal)', '200 DPI（清晰）': '200 DPI (sharp)', '300 DPI（列印）': '300 DPI (print)',
  '較小檔案': 'Smaller file', '標準': 'Standard', '高畫質': 'High quality',
  '合併成一個 PDF': 'Merge into one PDF', '每個檔案各一個': 'One PDF per file', '每頁拆成一個檔案': 'One file per page',
  '不旋轉': 'No rotation', '向右轉 90°': 'Rotate right 90°', '轉 180°': 'Rotate 180°', '向左轉 90°': 'Rotate left 90°',
  '統一 A4（自動直橫）': 'All A4 (auto orientation)', '統一寬度（保留比例）': 'Same width (keep ratio)', '保持原尺寸': 'Keep original size',
  '無': 'None', '快速': 'Fast', '最小檔案': 'Smallest',
  // 提示
  '用 ↑↓ 或拖曳調整順序；每個 PDF 可以各自填要用的頁碼。': 'Reorder with ↑↓ or by dragging; each PDF can have its own page range.',
  '每個 PDF 可以各自填要轉的頁碼，不填就是全部。': 'Each PDF can have its own page range; leave blank for all pages.',
  'ZIP 加密使用 AES-256。Windows 內建的解壓縮打不開加密 ZIP，對方需要 7-Zip 或 WinRAR。': 'ZIP encryption uses AES-256. Windows’ built-in extractor can’t open it; the recipient needs 7-Zip or WinRAR.',
  'RAR 是商業格式，只能解開不能製作；要更小的檔案請選 7z。': 'RAR is a commercial format: it can be extracted but not created. Choose 7z for smaller files.',
  '分割壓縮檔（例如 part1.rar、part2.rar）請一次全部放進來。': 'Add all parts of a split archive (e.g. part1.rar, part2.rar) at once.',
  // 清單
  '已修改': 'edited', '讀取中…': 'Loading…', '這個動作用不到': 'not used by this action', '解鎖': 'Unlock', '頁碼': 'Pages',
  '全部頁': 'All', '密碼不對，再試一次': 'Wrong password, try again', '需要密碼才能開啟': 'Password required',
  '上移': 'Move up', '下移': 'Move down', '移除': 'Remove',
  '無法開啟，檔案可能損壞或不是 PDF': 'Can’t open: the file may be damaged or not a PDF',
  'PowerPoint 檔目前只能壓縮': 'PowerPoint files can only be compressed for now',
  // 預覽
  '預覽': 'Preview', '點左邊清單中的檔案，就會在這裡預覽': 'Click a file in the list to preview it here',
  '把檔案拖進左邊，這裡就會顯示預覽': 'Drop files on the left to preview them here',
  '壓縮檔要先解壓縮，解開後點檔名就能預覽': 'Extract the archive first, then click a file name to preview it',
  '讀取舊版檔案中…': 'Reading old file…', '有密碼保護，請先在左邊解鎖': 'Password protected: unlock it on the left first',
  '開啟中…': 'Opening…', '這種檔案無法預覽': 'This kind of file can’t be previewed', '無法預覽這個檔案': 'Can’t preview this file',
  '…（只顯示前 2 MB）': '… (first 2 MB only)',
  // 執行與結果
  '壓縮中…': 'Compressing…', '打包中…': 'Packing…', '停止中…': 'Stopping…', '已停止，沒有存檔': 'Stopped, nothing saved',
  '沒有產生檔案': 'No files were produced', '完成，請在下方下載': 'Done, download below', '沒有解出任何檔案': 'Nothing was extracted',
  '全部下載（ZIP）': 'Download all (ZIP)', '放回清單繼續處理': 'Back to the list', '下載': 'Download',
  '把解出的檔案加入上面的清單，可以再轉檔或壓縮': 'Add the extracted files to the list above to convert or compress them',
  '清單只列出前 500 個，請用「全部下載」取得全部': 'Only the first 500 are listed; use “Download all” to get everything',
  '舊版 Word 只保留文字、段落與表格，字型、圖片等格式不會帶過去': 'Old Word files keep only text, paragraphs and tables; fonts, images and other formatting are dropped',
  // Word／Excel 編輯
  '儲存並下載': 'Save & download', '儲存中…': 'Saving…', '可直接修改': 'editable',
  '點文字直接修改；格式、圖片、表格會原樣保留': 'Click text to edit; formatting, images and tables are kept',
  '雙擊儲存格或直接打字修改，Enter 確認；公式以 = 開頭': 'Double-click a cell or just type, Enter to confirm; formulas start with =',
  '舊版 .doc 只讀出文字與表格': 'Old .doc: text and tables only', '舊版 .xls 部分格式可能遺失': 'Old .xls: some formatting may be lost',
  '選一格後在這裡輸入；公式以 = 開頭': 'Pick a cell, then type here; formulas start with =',
  '輸入儲存格內容': 'Cell content', '儲存格內容': 'Cell content',
  // Word 工具列提示
  '復原': 'Undo', '重做': 'Redo', '列印': 'Print', '儲存': 'Save', '放大字型': 'Grow font', '縮小字型': 'Shrink font',
  '粗體': 'Bold', '斜體': 'Italic', '底線': 'Underline', '刪除線': 'Strikethrough', '下標': 'Subscript', '上標': 'Superscript',
  '清除所有格式': 'Clear formatting', '項目符號': 'Bullets', '編號': 'Numbering', '減少縮排': 'Decrease indent', '增加縮排': 'Increase indent',
  '靠左對齊': 'Align left', '置中': 'Center', '靠右對齊': 'Align right', '左右對齊': 'Justify', '外框／無框線': 'Border / no border',
  '字型': 'Font', '字型大小': 'Font size', '樣式': 'Styles', '文字醒目提示色彩': 'Text highlight color', '字型色彩': 'Font color',
  '套用字型色彩': 'Apply font color', '字型色彩：自動': 'Font color: automatic', '行距': 'Line spacing', '段落網底': 'Paragraph shading',
  // 錯誤
  '檔案有密碼保護、已損壞，或不是 .docx': 'The file is password protected, damaged, or not a .docx',
  '檔案有密碼保護，請先在 Excel 取消密碼': 'The file is password protected: remove the password in Excel first',
  '檔案有密碼保護，請先在 Word 取消密碼': 'The file is password protected: remove the password in Word first',
  '無法開啟，檔案可能損壞': 'Can’t open: the file may be damaged',
  '無法開啟，檔案可能損壞或不是 Word 檔': 'Can’t open: the file may be damaged or not a Word file',
  '無法開啟，檔案可能損壞或不是 Excel 檔': 'Can’t open: the file may be damaged or not an Excel file',
  '無法開啟，檔案可能損壞或不是壓縮檔': 'Can’t open: the file may be damaged or not an archive',
  '只能編輯 .xlsx（舊版 .xls 請先另存成 .xlsx）': 'Only .xlsx can be edited (save old .xls as .xlsx first)',
  '這不是 Word 97–2003 文件（太舊的 Word 6／95 格式無法讀取）': 'Not a Word 97–2003 document (Word 6 / 95 files can’t be read)',
  '無法讀取這份 Word 的內容': 'Can’t read this Word document', '這份 Word 沒有可讀出的文字': 'This Word document has no readable text',
  '這不是 Word 文件': 'This is not a Word document', '有一頁無法繪製': 'A page could not be drawn', '文件沒有內容': 'The document is empty',
  '瀏覽器無法輸出這個格式或尺寸': 'The browser can’t output this format or size',
  '這張圖片無法讀取，可能損壞或瀏覽器不支援': 'Can’t read this image: it may be damaged or unsupported',
  '壓縮失敗': 'Compression failed', '壓縮引擎發生錯誤': 'The compression engine failed', '儲存失敗': 'Save failed',
}));

/** 帶變數的字串：整句比對 */
const PATTERNS = [
  [/^(\d+) 頁$/, m => `${m[1]} ${m[1] === '1' ? 'page' : 'pages'}`],
  [/^(\d+) 個檔案$/, m => `${m[1]} ${m[1] === '1' ? 'file' : 'files'}`],
  [/^(.+)（(\d+) 個檔案適用）$/, m => { const e = en(m[1]); return e && `${e} (applies to ${m[2]} ${m[2] === '1' ? 'file' : 'files'})`; }],
  [/^舊版 (\.doc|\.xls)$/, m => `old ${m[1]}`],
  [/^已修改 (\d+) 處$/, m => `${m[1]} ${m[1] === '1' ? 'edit' : 'edits'}`],
  [/^已修改 (\d+) 處，記得按「儲存並下載」$/, m => `${m[1]} ${m[1] === '1' ? 'edit' : 'edits'}, remember to click “Save & download”`],
  [/^存檔會存成 (\.\w+)$/, m => `saves as ${m[1]}`],
  [/^已下載 (.+)$/, m => `Downloaded ${m[1]}`],
  [/^解出 (\d+) 個檔案$/, m => `Extracted ${m[1]} ${m[1] === '1' ? 'file' : 'files'}`],
  [/^(轉換中|解壓縮中) (\d+) \/ (\d+)$/, m => `${m[1] === '轉換中' ? 'Converting' : 'Extracting'} ${m[2]} / ${m[3]}`],
  [/^資料夾「(.+)」$/, m => `Folder “${m[1]}”`],
  [/^可以壓縮$/, () => 'can be compressed'],
  [/^原本 (.+)$/, m => `Originally ${m[1]}`],
  [/^完成，已下載 (.+)（(.+)）$/, m => `Done, downloaded ${m[1]} (${m[2].replace(/(\d+) 個檔案，/, (_, n) => `${n} files, `)})`],
  [/^檔案合計 (.+)，超過瀏覽器能壓縮的 1\.5 GB$/, m => `Files total ${m[1]}, over the 1.5 GB the browser can compress`],
  [/^(.+) 的頁碼格式不對，請寫成 1-3, 5 這樣$/, m => `${m[1]}: invalid page range, write it like 1-3, 5`],
  [/^(.+) 只有 (\d+) 頁，沒有符合的頁碼$/, m => `${m[1]} has only ${m[2]} pages; no matching pages`],
  [/^(.+) 第 (.+) 頁轉換失敗$/, m => `${m[1]}: page ${m[2].replace(/、/g, ', ')} failed to convert`],
  [/^(.+) 有 (\d+) 頁尺寸太大，已自動降低解析度$/, m => `${m[1]}: ${m[2]} pages were too large; resolution was lowered`],
  [/^(.+) 有 (\d+) 頁是掃描圖，以圖片放入，文字不能編輯$/, m => `${m[1]}: ${m[2]} scanned pages were added as images; their text isn’t editable`],
  [/^(.+) 沒有文字可取出，可能是掃描檔$/, m => `${m[1]} has no text to extract; it may be a scan`],
  [/^(.+) 有加密，頁面改以圖像放入（文字仍可搜尋）$/, m => `${m[1]} is encrypted; pages were added as images (text is still searchable)`],
  [/^(.+) 密碼不對，請修改密碼欄後再按一次$/, m => `${m[1]}: wrong password; fix it in the Password box and try again`],
  [/^(.+) 有加密，請在「密碼」欄填入後再按一次$/, m => `${m[1]} is encrypted; enter it in the Password box and try again`],
  [/^(.+) 有部分檔案損壞，只解出能讀的部分$/, m => `${m[1]} is partly damaged; only the readable files were extracted`],
  [/^缺少內建資料：(.+)$/, m => `Missing built-in data: ${m[1]}`],
  [/^預覽 (.+)$/, m => `Preview ${m[1]}`],
  [/^下載 (.+)$/, m => `Download ${m[1]}`],
  [/^表格很大，只顯示前 (\d+) 列、(\d+) 欄；其餘內容存檔時會原樣保留。$/, m => `Large sheet: showing the first ${m[1]} rows and ${m[2]} columns; the rest is kept when saving.`],
  [/^(.+)（(Ctrl[^（）]*)）$/, m => { const e = en(m[1]); return e && `${e} (${m[2]})`; }],
  [/^(.+) 轉換失敗：(.+)$/, m => `${m[1]} failed to convert: ${en(m[2]) ?? m[2]}`],
  // 「名稱：訊息」或「訊息：細節」：認得的部分翻譯，名稱原樣保留
  [/^(.+?)：(.+)$/, m => { const a = en(m[1]), b = en(m[2]); return (a || b) && (b || !CJK.test(m[2])) && `${a ?? m[1]}: ${b ?? m[2]}`; }],
];

const CJK = /[㐀-鿿]/;

/** 中文 → 英文；不認得就回傳 null。也能處理用「，」「・」「；」「換行」串起來的句子。 */
export function en(text) {
  const s = text.trim();
  if (!s || !CJK.test(s)) return null;
  if (EN.has(s)) return EN.get(s);
  for (const [re, fn] of PATTERNS) { const m = s.match(re); if (m) { const r = fn(m); if (r) return r; } }
  for (const [sep, join] of [['\n', '\n'], ['　・', ' · '], ['，', ', '], ['；', '; ']]) {
    if (!s.includes(sep)) continue;
    const parts = s.split(sep).map(p => p.trim()).filter(Boolean);
    const out = parts.map(p => (CJK.test(p) ? en(p) : p));
    if (sep === '\n') { const got = out.filter((p, i) => p && CJK.test(parts[i])); return got.length ? out.filter(Boolean).join(join) : null; }
    // 數字、檔案大小這類不用翻的片段，中文已經看得到，英文只翻有中文的部分
    if (out.every(Boolean)) return out.filter((p, i) => CJK.test(parts[i])).join(join);
  }
  return null;
}

/* ---------- 畫面上補英文 ---------- */

// 使用者的檔案內容（檔名、預覽、編輯中的文件、工作表）一律不碰
const KEEP_OUT = '.name, .pv-body, .ed-scroll, .ed-body, .ed-sheets, .ed-grid, [contenteditable], pre, table, svg, canvas, select, option, textarea, script, style, title, h1, .theme, .tb, .i18n';
const TIP = new WeakMap(); // 元素 → 已補過英文的 title／placeholder

function textNode(t) {
  const host = t.parentElement;
  if (!host) return;
  const next = t.nextSibling?.classList?.contains('i18n') ? t.nextSibling : null;
  const blocked = host.closest(KEEP_OUT) && !host.closest('.pv-empty');
  const e = blocked ? null : en(t.data);
  if (!e) { next?.remove(); return; }
  if (next) { if (next.textContent !== e) next.textContent = e; return; }
  const span = document.createElement('span');
  span.className = 'i18n'; span.lang = 'en'; span.textContent = e;
  t.after(span);
}

function attrs(n) {
  if (n.closest('.pv-body, .ed-scroll, .ed-body, [contenteditable]')) return;
  const seen = TIP.get(n) ?? {};
  for (const a of ['title', 'placeholder']) {
    const v = n.getAttribute(a);
    if (!v || v === seen[a]) continue;
    const e = en(v);
    if (!e) continue;
    seen[a] = a === 'title' ? `${v}\n${e}` : `${v}  ${e}`;
    n.setAttribute(a, seen[a]);
  }
  // 下拉選單的選項放不下兩種語言：英文放在提示裡
  if (n.tagName === 'OPTION' && !n.title && !n.closest('.tb')) { const e = en(n.text); if (e) n.title = e; }
  TIP.set(n, seen);
}

function walk(root) {
  if (root.nodeType === 3) return textNode(root);
  if (root.nodeType !== 1 || root.classList.contains('i18n')) return;
  if (root.closest('.pv-body, .ed-scroll, .ed-body') && !root.closest('.pv-empty')) return; // 大份文件直接跳過，不用逐個看
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = root; n; n = w.nextNode()) {
    if (n.nodeType === 3) textNode(n);
    else if (n.classList.contains('i18n')) continue;
    else attrs(n);
  }
}

/** 開始在畫面上補英文，之後畫面改變也會自動補。 */
export function bilingual(root = document.body) {
  walk(root);
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') textNode(m.target);
      else if (m.type === 'attributes') { if (m.target.nodeType === 1) attrs(m.target); }
      else for (const n of m.addedNodes) if (n.isConnected) walk(n);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
}

/* ---------- 影音轉換 ---------- */
for (const [zh, e] of Object.entries({
  '影片轉檔／壓縮': 'Convert video', 'MP4、WebM、MOV 互轉，也能縮小檔案': 'MP4, WebM, MOV; make files smaller',
  '轉成音檔': 'To audio', '取出影片的聲音，或音檔互轉': 'Extract sound from video, or convert audio',
  '剪一段': 'Trim', '只保留起點到終點這一段，格式不變': 'Keep only the part between start and end, same format',
  '轉成 GIF': 'To GIF', '把影片的一段做成會動的 GIF': 'Turn part of a video into an animated GIF',
  '擷取畫面': 'Grab frame', '把目前播放的畫面存成圖片': 'Save the current frame as an image',
  '開始剪輯': 'Trim',
  '原尺寸': 'Original size', '音質': 'Audio quality', '寬度': 'Width', '每秒張數': 'Frames per second', '存成': 'Save as',
  '在預覽區設定起點與終點；沒設定就是從頭到尾。每個檔案可以各自設定。': 'Set start and end in the preview; without them the whole file is kept. Each file has its own.',
  '在預覽區設定起點與終點；沒設定就取前 10 秒，最長 30 秒。': 'Set start and end in the preview; without them the first 10 seconds are used, 30 at most.',
  '在預覽區把影片停在想要的畫面，再按「擷取畫面」。': 'Pause the video on the frame you want in the preview, then click “Grab frame”.',
  '起點': 'Start', '終點': 'End', '設為目前位置': 'Set to current', '清除起訖': 'Clear start / end',
  '無法讀取，檔案可能損壞或格式不支援': 'Can’t read: the file may be damaged or in an unsupported format',
  '瀏覽器無法編成這個格式': 'The browser can’t encode this format', '瀏覽器無法解開這個檔案的編碼': 'The browser can’t decode this file',
  '這個檔案無法轉成這個格式': 'This file can’t be converted to this format', '這個檔案沒有影像': 'This file has no video',
  '這個時間點沒有畫面': 'No frame at this time', '無法存成圖片': 'Can’t save as an image',
  '瀏覽器無法播放這個檔案': 'The browser can’t play this file',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0, // 放在最後那條「名稱：訊息」之前
  [/^轉換中 (\d+)%$/, m => `Converting ${m[1]}%`],
  [/^目前位置 (.+)$/, m => `Current position ${m[1]}`],
  [/^(.+) 的時間格式不對，請寫成 1:05\.5 或 65\.5 這樣$/, m => `${m[1]}: invalid time, write it like 1:05.5 or 65.5`],
  [/^(.+) 的起點超過影片長度 (.+)$/, m => `${m[1]}: the start is past the end (${m[2]})`],
  [/^(.+) 的終點要在起點之後$/, m => `${m[1]}: the end must be after the start`],
  [/^(.+) 沒設終點，只取 (\d+) 秒$/, m => `${m[1]}: no end set, using ${m[2]} seconds`],
  [/^(.+) 超過 (\d+) 秒，只取前 (\d+) 秒$/, m => `${m[1]} is longer than ${m[2]} seconds; only the first ${m[3]} are used`],
  [/^(.+) 沒有設定起點與終點，保留整段$/, m => `${m[1]}: no start or end set, kept the whole file`],
  [/^(.+) 的聲音無法轉成這個格式，輸出沒有聲音$/, m => `${m[1]}: the sound can’t be converted to this format; the output is silent`],
);

/* ---------- 圖片工具 ---------- */
for (const [zh, e] of Object.entries({
  '縮小圖片': 'Shrink images', '調整尺寸與畫質，或壓到指定檔案大小以下': 'Resize and set quality, or fit under a target file size',
  '裁切／旋轉': 'Crop / rotate', '拖拉裁切框，旋轉 90°、水平或垂直翻轉': 'Drag a crop box, rotate 90°, flip horizontally or vertically',
  '圖片轉格式': 'Convert images', 'JPG、PNG、WebP、AVIF、BMP、GIF、ICO，也能讀 iPhone 的 HEIC': 'JPG, PNG, WebP, AVIF, BMP, GIF, ICO; reads iPhone HEIC too',
  '去除照片資料': 'Remove photo data', '拿掉 GPS 位置、相機、拍攝時間等 EXIF 資料': 'Strip GPS location, camera, date and other EXIF data',
  '加浮水印': 'Watermark', '文字或圖片，可調位置、透明度、角度，或整面平鋪': 'Text or image, with position, opacity, angle, or tiled',
  '開始處理': 'Process',
  '只會縮小、不會放大。設定目標大小時，會自動降低畫質，還不夠才縮小尺寸。': 'Images are only made smaller, never larger. With a target size, quality is lowered first, then the size if still needed.',
  '在預覽區拖拉裁切框，或點比例按鈕；每張圖可以各自設定。旋轉、翻轉在裁切後套用。': 'Drag the crop box in the preview or pick a ratio; each image has its own. Rotation and flipping apply after cropping.',
  'ICO 會包含 16～256 px 多種尺寸，可直接當網站圖示。GIF 動畫只取第一張。': 'ICO files include sizes from 16 to 256 px, ready as a website icon. Only the first frame of an animated GIF is used.',
  'JPG、PNG、WebP 直接移除資料、不重新壓縮，畫質完全不變；照片方向會保留。點清單中的圖片可以在預覽區看到原本帶了哪些資料。': 'JPG, PNG and WebP are cleaned without recompressing, so quality is unchanged; photo orientation is kept. Click an image in the list to see its data in the preview.',
  '縮放方式': 'Resize by', '尺寸不變': 'Keep size', '指定寬度': 'Width', '指定長邊': 'Long edge', '百分比': 'Percentage', '像素（px）': 'Pixels (px)',
  '同原檔': 'Same as original', '目標大小（KB，可不填）': 'Target size (KB, optional)', '例如 500': 'e.g. 500',
  '翻轉': 'Flip', '不翻轉': 'No flip', '水平翻轉': 'Flip horizontally', '垂直翻轉': 'Flip vertically',
  '浮水印': 'Watermark', '文字': 'Text', '圖片': 'Image', '例如 © 我的名字': 'e.g. © My Name', '浮水印圖片': 'Watermark image',
  '選擇圖片': 'Choose image', '還沒選擇': 'None chosen', '位置': 'Position', '右下': 'Bottom right', '左下': 'Bottom left', '右上': 'Top right',
  '左上': 'Top left', '正中央': 'Center', '上方中間': 'Top center', '下方中間': 'Bottom center', '整面平鋪': 'Tiled',
  '透明度': 'Transparency', '不透明': 'Opaque', '角度': 'Angle', '大小': 'Size', '小': 'Small', '中': 'Medium', '大': 'Large',
  '顏色': 'Color', '白色': 'White', '黑色': 'Black', '灰色': 'Gray', '紅色': 'Red',
  '照片資料': 'Photo data', '沒有照片資料（EXIF）': 'No photo data (EXIF)', 'GPS 位置': 'GPS location', '相機': 'Camera', '鏡頭': 'Lens',
  '拍攝時間': 'Taken', '軟體': 'Software', '作者': 'Author', '版權': 'Copyright', '說明': 'Description', '相機主人': 'Camera owner',
  '相機序號': 'Camera serial', '拍攝設定': 'Exposure', 'XMP 資料': 'XMP data', 'IPTC 資料': 'IPTC data', '註解': 'Comment',
  '相機廠商資料': 'Maker data', '修改時間': 'Modified time', '有': 'yes',
  '比例': 'Ratio', '自由': 'Free', '原比例': 'Original', '不裁切': 'No crop',
  '請先選擇浮水印圖片': 'Choose a watermark image first', '請輸入浮水印文字': 'Enter the watermark text',
  '目標大小請填數字（KB）': 'Enter the target size as a number (KB)', '請填寬度或長邊要幾 px': 'Enter the width or long edge in px',
  '無法下載 HEIC 解碼器，請確認網路連線': 'Couldn’t download the HEIC decoder; check your connection',
  '無法下載 AVIF 解碼器，請確認網路連線': 'Couldn’t download the AVIF encoder; check your connection',
  '這種 TIFF 編碼目前不支援': 'This kind of TIFF isn’t supported yet', '不是 TIFF 檔': 'Not a TIFF file', 'TIFF 缺少尺寸': 'The TIFF has no size',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0, // 放在最後那條「名稱：訊息」之前
  [/^處理中 (\d+) \/ (\d+)$/, m => `Processing ${m[1]} / ${m[2]}`],
  [/^裁切比例 (.+)$/, m => `Crop ratio ${en(m[1]) ?? m[1]}`],
  [/^(.+) 的裁切框$/, m => `Crop box for ${m[1]}`],
  [/^裁切後 (\d+) × (\d+) px$/, m => `Cropped to ${m[1]} × ${m[2]} px`],
  [/^(HEIC|AVIF) 需要線上版才能使用，離線單檔版沒有這項功能：(.+)$/, m => `${m[1]} needs the online version; the offline single file can’t do it: ${m[2]}`],
  [/^(.+) 原本就比較小（(.+)），尺寸不變$/, m => `${m[1]} is already smaller (${m[2]}); size unchanged`],
  [/^(.+) 壓不到 (.+) 以下，目前 (.+)$/, m => `${m[1]} couldn’t get under ${m[2]}; now ${m[3]}`],
  [/^(.+) 為了符合檔案大小，縮小成 (.+)$/, m => `${m[1]} was resized to ${m[2]} to fit the file size`],
  [/^(.+) 沒有裁切、旋轉或翻轉$/, m => `${m[1]}: no crop, rotation or flip set`],
  [/^(.+) 只取第一張$/, m => `${m[1]}: first frame only`],
  [/^(.+) 的透明部分改成白色$/, m => `${m[1]}: transparent areas became white`],
  [/^(.+) 重新存成 (.+)$/, m => `${m[1]} was saved again as ${m[2]}`],
  [/^(.+) 已移除：(.+)$/, m => `${m[1]}: removed ${m[2].split('、').map(s => en(s) ?? s).join(', ')}`],
  [/^(.+) 原本就沒有照片資料$/, m => `${m[1]} had no photo data`],
);

/* ---------- 圖片編輯器 ---------- */
for (const [zh, e] of Object.entries({
  '編輯': 'Edit', '用圖片編輯器修改：調整、濾鏡、繪圖、文字、馬賽克、圖層': 'Open the image editor: adjust, filters, drawing, text, mosaic, layers',
  '存檔格式': 'File format', '放回清單': 'Back to the list', '把編輯結果加入左邊清單，可以再轉檔或壓縮': 'Add the result to the list on the left to convert or compress it',
  '結束編輯': 'Close editor', '編輯工具': 'Editing tools', '已放回清單': 'Added to the list',
  '調整': 'Adjust', '濾鏡': 'Filters', '繪圖': 'Draw', '遮蔽': 'Hide', '圖層': 'Layers', '裁切': 'Crop',
  '亮度': 'Brightness', '對比': 'Contrast', '飽和度': 'Saturation', '色相': 'Hue', '曝光': 'Exposure', '色溫': 'Temperature',
  '銳利度': 'Sharpness', '暈影': 'Vignette', '色階': 'Levels', '黑點': 'Black point', '白點': 'White point', '自動色階': 'Auto levels',
  '全部歸零': 'Reset all', '調整全部歸零': 'Reset all adjustments',
  '黑白': 'Black & white', '高反差': 'High contrast', '柔和': 'Soft', '懷舊': 'Vintage', '淡': 'Light', '濃': 'Strong', '老照片': 'Old photo',
  '模糊': 'Blur', '輕': 'Light', '強': 'Strong', '銳化': 'Sharpen', '反相': 'Invert',
  '濾鏡套用在底圖或目前選取的圖片圖層。': 'Filters apply to the base image or the selected image layer.',
  '工具': 'Tools', '筆刷': 'Brush', '橡皮擦': 'Eraser', '直線': 'Line', '矩形': 'Rectangle', '圓形': 'Ellipse', '箭頭': 'Arrow', '移動圖層': 'Move layer',
  '筆': 'Pen', '粗細': 'Weight', '不透明度': 'Opacity', '文字內容': 'Text', '輸入文字，再點圖片上要放的位置': 'Type the text, then click where it goes',
  '輸入後，點圖片上要放的位置（文字的中心）。': 'Then click the image where the center of the text should go.',
  '文字顏色': 'Text color', '描邊顏色': 'Outline color', '描邊粗細': 'Outline width', '一般': 'Regular',
  '系統字型': 'System font', '思源黑體': 'Noto Sans TC', '思源宋體': 'Noto Serif TC', '霞鶩文楷': 'LXGW WenKai TC',
  '遮蔽隱私': 'Hide private details', '方式': 'Method', '馬賽克': 'Mosaic', '範圍': 'Area', '框選': 'Box', '筆刷塗抹': 'Brush',
  '強度': 'Strength', '筆刷粗細': 'Brush size',
  '在圖片上塗抹要遮住的地方（臉、車牌、個資），放開就套用。': 'Paint over what to hide (faces, plates, personal info); it applies when you let go.',
  '在圖片上拖出方框，放開就把框內遮住（臉、車牌、個資）。': 'Drag a box over what to hide (faces, plates, personal info); it applies when you let go.',
  '圖層（上面的蓋住下面的）': 'Layers (upper ones cover lower ones)', '新增繪圖圖層': 'New drawing layer', '新增文字圖層': 'New text layer',
  '加入圖片': 'Add image', '加入圖片當作新圖層（也可以直接貼上 Ctrl+V）': 'Add an image as a new layer (or paste with Ctrl+V)',
  '合併所有圖層': 'Merge all layers', '合併所有圖層（隱藏的不保留）': 'Merge all layers (hidden ones are dropped)', '底圖': 'Base image',
  '套用裁切': 'Apply crop', '旋轉翻轉': 'Rotate & flip', '改尺寸': 'Resize', '寬': 'Width', '高': 'Height', '維持比例': 'Keep ratio',
  '套用尺寸': 'Apply size', '裁切框': 'Crop box', '新的寬度': 'New width', '新的高度': 'New height',
  '請先在上方輸入文字': 'Type the text above first', '尺寸請填 1～16384 的數字': 'Enter a size from 1 to 16384',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0, // 放在最後那條「名稱：訊息」之前
  [/^(\d+) 個圖層$/, m => `${m[1]} ${m[1] === '1' ? 'layer' : 'layers'}`],
  [/^(繪圖|文字|圖片) (\d+)$/, m => `${{ 繪圖: 'Drawing', 文字: 'Text', 圖片: 'Image' }[m[1]]} ${m[2]}`],
  [/^選取圖層 (.+)$/, m => `Select layer ${en(m[1]) ?? m[1]}`],
  [/^顯示 (.+)$/, m => `Show ${en(m[1]) ?? m[1]}`],
  [/^(.+) 的不透明度$/, m => `Opacity of ${en(m[1]) ?? m[1]}`],
  [/^(.+) 往(上|下)$/, m => `Move ${en(m[1]) ?? m[1]} ${m[2] === '上' ? 'up' : 'down'}`],
  [/^刪除 (.+)$/, m => `Delete ${en(m[1]) ?? m[1]}`],
);
