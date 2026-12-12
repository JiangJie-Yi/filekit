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

/* ---------- 資料轉換與小工具 ---------- */
for (const [zh, e] of Object.entries({
  '表格資料互轉': 'Convert tables', 'CSV、Excel、JSON 互相轉換': 'Between CSV, Excel and JSON',
  'Markdown 轉換': 'Convert Markdown', '轉成 PDF、Word 或 HTML': 'To PDF, Word or HTML',
  '字型格式轉換': 'Convert fonts', 'TTF、OTF、WOFF、WOFF2 互轉': 'Between TTF, OTF, WOFF and WOFF2', '字型': 'Font',
  'CSV 會自動判斷編碼（UTF-8、Big5）與分隔符號；JSON 以第一列當欄名，輸出物件陣列。': 'CSV encoding (UTF-8, Big5) and delimiter are detected automatically; JSON uses the first row as keys and outputs an array of objects.',
  '圖片請跟 .md 一起放進來（用檔名對應）；網路上的圖片不會下載，Word、PDF 裡改成連結。': 'Add images together with the .md file (matched by file name); web images aren’t downloaded and become links in Word and PDF.',
  'TTF 與 OTF 的字形外框不同，無法互換；轉回桌面字型時會依內容存成 .ttf 或 .otf。': 'TTF and OTF use different outlines and can’t be swapped; desktop fonts are saved as .ttf or .otf to match their contents.',
  'CSV 編碼': 'CSV encoding', 'UTF-8 加 BOM（Excel 開中文不亂碼）': 'UTF-8 with BOM (Excel shows Chinese correctly)', 'UTF-8 不加 BOM': 'UTF-8 without BOM',
  '轉換中…': 'Converting…', 'JSON 格式不對': 'Invalid JSON', 'JSON 要是物件陣列，例如 [{"姓名":"王小明"}]': 'JSON must be an array of objects, e.g. [{"name":"Ming"}]',
  '字型檔不完整或已損壞': 'The font file is incomplete or damaged', '字型集合（.ttc）無法轉換，請先拆成單一字型': 'Font collections (.ttc) can’t be converted; split them into single fonts first',
  '這不是 TTF、OTF、WOFF 或 WOFF2 字型': 'This is not a TTF, OTF, WOFF or WOFF2 font', '這個字型無法壓成 WOFF2': 'This font can’t be compressed to WOFF2', '不支援的格式': 'Unsupported format',
  '小工具': 'Tools', '校驗碼': 'Checksum', '算出檔案的 MD5、SHA 並比對': 'MD5 and SHA of a file, and compare',
  'QR Code 產生': 'Make QR code', '文字或網址做成 QR Code': 'Turn text or a link into a QR code', 'QR Code 讀取': 'Read QR code', '從圖片讀出 QR Code': 'Read a QR code from an image',
  '關閉': 'Close', '選擇圖片': 'Choose image', '或把檔案拖到這裡': 'or drop a file here', '已停止': 'Stopped',
  '貼上預期的校驗碼比對': 'Paste the expected checksum to compare', '複製': 'Copy', '已複製': 'Copied', '不符': 'No match',
  '輸入文字或網址': 'Text or link', '大小': 'Size', '容錯等級': 'Error correction', '請輸入文字或網址': 'Enter text or a link',
  '文字太長，放不進 QR Code；請縮短或降低容錯等級': 'Too long for a QR code; shorten it or lower the error correction',
  '沒有找到 QR Code': 'No QR code found', '找到 QR Code': 'QR code found', '也可以按 Ctrl+V 貼上截圖。': 'You can also paste a screenshot with Ctrl+V.',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0, // 放在最後那條「名稱：訊息」之前
  [/^計算中 (\d+)%$/, m => `Calculating ${m[1]}%`],
  [/^相符（(.+)）$/, m => `Match (${m[1]})`],
  [/^(.+) 已經是 (.+)$/, m => `${m[1]} is already ${m[2]}`],
  [/^(.+) 沒有資料$/, m => `${m[1]} has no data`],
  [/^(.+)：(UTF-8|UTF-16|Big5) 編碼、(.+)分隔$/, m => `${m[1]}: ${m[2]} encoding, ${{ 逗號: 'comma', Tab: 'tab', 分號: 'semicolon', 直線: 'pipe' }[m[3]] ?? m[3]}-separated`],
  [/^(.+)：有 (\d+) 張圖片沒有放進來，改成文字連結$/, m => `${m[1]}: ${m[2]} ${m[2] === '1' ? 'image wasn’t' : 'images weren’t'} added; used text links instead`],
);
