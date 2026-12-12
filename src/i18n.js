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

/* ---------- 影音編輯 ---------- */
for (const [zh, e] of Object.entries({
  '影音編輯': 'Edit video / audio', '開始編輯': 'Edit',
  '裁切、旋轉、調色、加字幕；音量、淡入淡出、配樂；刪一段、接起來、變速': 'Crop, rotate, color, captions; volume, fades, music; cut, join, speed',
  '起點與終點在預覽區設定，也可以在波形上拖曳；多個檔案用 ↑↓ 排好順序就能接成一個。': 'Set start and end in the preview, or drag on the waveform; order several files with ↑↓ to join them into one.',
  '畫面': 'Picture', '聲音': 'Sound', '時間': 'Time',
  '翻轉': 'Flip', '不翻轉': 'No flip', '左右翻轉': 'Flip horizontally', '上下翻轉': 'Flip vertically',
  '裁切': 'Crop', '不裁切': 'No crop', '自訂（在預覽上框選）': 'Custom (draw on the preview)', '正方形 1:1': 'Square 1:1', '橫式 16:9': 'Landscape 16:9', '直式 9:16': 'Portrait 9:16',
  '亮度': 'Brightness', '對比': 'Contrast', '飽和度': 'Saturation',
  '文字': 'Text', '可不填': 'optional', '文字位置': 'Text position', '文字大小': 'Text size',
  '下方中間': 'Bottom center', '上方中間': 'Top center', '正中間': 'Center', '左上': 'Top left', '右上': 'Top right', '左下': 'Bottom left', '右下': 'Bottom right',
  '小': 'Small', '中': 'Medium', '大': 'Large',
  '音量': 'Volume', '靜音（去掉聲音）': 'Mute (remove sound)', '100%（原本）': '100% (original)', '自動音量平衡': 'Auto level',
  '淡入': 'Fade in', '淡出': 'Fade out', '換配樂': 'Replace music', '不換': 'Keep original',
  '範圍': 'Range', '整段': 'Whole file', '只留起點到終點': 'Keep start to end', '刪掉起點到終點': 'Delete start to end',
  '速度': 'Speed', '1×（原速）': '1× (normal)', '多個檔案': 'Several files', '依清單順序接成一個': 'Join in list order', '每個檔案各自輸出': 'One output per file',
  '框選裁切範圍': 'Draw crop area',
  '還沒在預覽上框選裁切範圍，畫面不裁切': 'No crop area drawn on the preview yet; the picture is not cropped',
  '影片和音檔不能接在一起：要接的檔案請都用影片，或都用音檔（音檔可以選成配樂）': 'Videos and audio files can’t be joined: use only videos or only audio files (audio can be used as music)',
  '除了配樂，還要有影片或音檔': 'Add a video or audio file besides the music',
  '沒有可以輸出的片段': 'Nothing left to output', '沒有畫面也沒有聲音可以輸出': 'No picture or sound to output', '配樂檔沒有聲音': 'The music file has no sound',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0,
  [/^(\d+(?:\.\d+)?) 秒$/, m => `${m[1]} s`],
  [/^(.+) 還沒設定起點與終點$/, m => `${m[1]}: start and end aren’t set yet`],
  [/^(.+) 刪掉這段之後就沒有內容了$/, m => `${m[1]}: nothing is left after deleting this part`],
);

/* ---------- 3D 模型 ---------- */
for (const [zh, e] of Object.entries({
  '3D 格式互轉': 'Convert 3D', 'STL、OBJ、GLB／glTF、PLY、3MF 互轉；FBX 可讀入再轉出': 'STL, OBJ, GLB / glTF, PLY, 3MF; FBX can be read and converted',
  '3D 轉圖片': '3D to images', '正面、側面、上方、等角，存成 PNG 或放進 PDF': 'Front, side, top, isometric; save as PNG or PDF',
  '3D 縮放與單位換算': 'Scale 3D / units', '整體等比縮放，或 mm↔inch 換算，方便 3D 列印': 'Scale evenly or convert mm↔inch for 3D printing',
  'OBJ 的材質（MTL）與貼圖請跟模型一起放進來。FBX 只能讀入，不能輸出；尺寸照檔案記的單位換成 mm。': 'Add an OBJ’s materials (MTL) and textures together with the model. FBX can be read but not written; its sizes are converted to mm using the file’s units.',
  '尺寸以 mm 計算；STL、OBJ、PLY 本身沒有單位，換算只是把數字乘或除 25.4。': 'Sizes are in mm; STL, OBJ and PLY have no units, so converting just multiplies or divides by 25.4.',
  'STL 存成': 'STL type', '二進位（較小）': 'Binary (smaller)', '文字（ASCII）': 'Text (ASCII)',
  '縮放比例（%）': 'Scale (%)', '單位換算': 'Units', '不換算': 'No conversion',
  '角度': 'Views', '正面': 'Front', '側面': 'Side', '上方': 'Top', '等角': 'Isometric',
  '背景': 'Background', '白色': 'White', '透明': 'Transparent', '圖片大小': 'Image size',
  '檢視': 'View', '實體': 'Solid', '線框': 'Wireframe', '實體＋線框': 'Solid + wireframe', '淺色': 'Light', '深色': 'Dark',
  '背面標紅（檢查破面）': 'Back faces in red (find holes)',
  '模型的背面（內側或法線反了的面）畫成紅色，方便找破洞與翻面': 'Draw back faces (insides or flipped faces) in red to find holes and flipped faces',
  '線框照三角面畫：平面上的四邊形對角線已省略，曲面上的四邊形仍會多一條對角線。': 'The wireframe follows the triangles: diagonals of flat quads are hidden, but quads on curved surfaces still show one.',
  'PNG 圖片': 'PNG images', 'PDF（每個角度一頁）': 'PDF (one page per view)',
  '長 × 寬 × 高': 'L × W × H', '三角面': 'Triangles', '頂點': 'Vertices', '體積': 'Volume',
  '不是封閉模型，無法計算': 'Not a closed model; can’t compute', '重設視角': 'Reset view',
  '座標軸：X 紅、Y 綠、Z 藍（朝上）': 'Axes: X red, Y green, Z blue (up)',
  '不支援這種 3D 格式': 'Unsupported 3D format', '這個檔案裡沒有可以顯示的模型': 'No model to show in this file',
  '不支援輸出這種格式': 'Can’t write this format', '瀏覽器無法使用 3D 繪圖（WebGL）': 'The browser can’t draw 3D (WebGL)',
  '縮放比例要大於 0': 'The scale must be above 0', '請至少勾選一個角度': 'Pick at least one view',
  'PDF 的透明背景會以白色顯示': 'Transparent backgrounds show as white in PDF',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0, // 放在最後那條「名稱：訊息」之前
  [/^(\d+) 個三角面$/, m => `${m[1]} ${m[1] === '1' ? 'triangle' : 'triangles'}`],
  [/^缺少 (.+)$/, m => `missing ${m[1].replace(/、/g, ', ')}`],
  [/^格線每格 (.+) mm$/, m => `Grid: ${m[1]} mm per square`],
  [/^(\w+) 不存貼圖，只保留形狀$/, m => `${m[1]} has no textures; only the shape is kept`],
);

/* ---------- 進階 PDF ---------- */
for (const [zh, e] of Object.entries({
  // 動作
  '壓縮 PDF': 'Compress PDF', '縮小圖片、去掉重複與用不到的資料，文字仍可選取': 'Shrink images, drop duplicate and unused data; text stays selectable',
  '加上密碼': 'Add password', '設定開啟密碼與列印、複製等權限（AES-256）': 'Set an open password and print / copy permissions (AES-256)',
  '移除密碼': 'Remove password', '輸入正確密碼，存成不用密碼的 PDF': 'Enter the correct password to save a PDF without one',
  '浮水印': 'Watermark', '加上文字或圖片浮水印，可調位置、透明度、角度': 'Add a text or image watermark with position, opacity and angle',
  '加頁碼': 'Page numbers', '每頁加上頁碼，可選位置、格式與起始號碼': 'Number every page; choose position, format and first number',
  '簽名': 'Sign', '手寫或上傳簽名，拖到頁面上蓋上去': 'Draw or upload a signature and drag it onto the page',
  '取出圖片': 'Extract images', '把 PDF 裡的圖片照原樣取出，打包成 ZIP': 'Take the images out of the PDF as they are, in a ZIP',
  '填寫表單': 'Fill form', '填寫 PDF 表單欄位後存回，可選擇攤平': 'Fill in PDF form fields and save, optionally flattened',
  '文字辨識（OCR）': 'Text recognition (OCR)', '辨識掃描檔裡的中英文字，變成可搜尋的 PDF': 'Recognize Chinese and English in scans and make the PDF searchable',
  '開始加密': 'Encrypt', '加上浮水印': 'Add watermark', '加上頁碼': 'Add page numbers', '儲存簽名': 'Save signature',
  '儲存表單': 'Save form', '開始辨識': 'Recognize',
  // 提示
  '圖片會重新壓縮成 JPEG；文字與向量圖形不變，仍可選取。': 'Images are recompressed as JPEG; text and vector graphics stay as they are and remain selectable.',
  '使用 AES-256 加密。開啟密碼留白的話，誰都能開，但會套用下面的權限。權限密碼留白就無法解除權限。': 'Encrypted with AES-256. Without an open password anyone can open it, but the permissions below apply. Without a permissions password they can’t be lifted.',
  '只能解開你知道密碼的 PDF。不用密碼就能開、只鎖住權限的檔案，請輸入權限密碼。': 'Only PDFs whose password you know can be unlocked. For files that open freely but restrict permissions, enter the permissions password.',
  '浮水印的文字可以被搜尋；中文字型沿用網站的開源字型。': 'Watermark text is searchable; Chinese uses the site’s open-source fonts.',
  '頁碼的文字可以被搜尋。': 'Page numbers are searchable.',
  '在右邊預覽區手寫或上傳簽名，按「放到這一頁」，再拖曳調整位置、拉右下角調大小。這是外觀簽名，不是數位憑證簽章。': 'Draw or upload a signature in the preview, click “Place on this page”, then drag to move and pull the corner to resize. This is a visible signature, not a certificate-based digital signature.',
  '照片（JPEG）照原檔取出，其他圖片存成 PNG，畫素不變。': 'Photos (JPEG) come out as the original files; other images are saved as PNG with the same pixels.',
  '在右邊預覽區填寫欄位，再按「儲存表單」。': 'Fill in the fields in the preview, then click “Save form”.',
  '第一次使用會下載約 8 MB 的辨識程式與語言資料，之後會留在瀏覽器裡。': 'The first use downloads about 8 MB of recognition engine and language data, which then stays in the browser.',
  '離線單檔版無法使用文字辨識：辨識需要的語言資料很大，沒有包在檔案裡。請改用網站版 https://jiangjie-yi.github.io/filekit/': 'Text recognition isn’t available in the offline single-file version: its language data is too large to include. Use the website version https://jiangjie-yi.github.io/filekit/',
  // 設定
  '輕度（畫質優先）': 'Light (best quality)', '強力（檔案最小）': 'Strong (smallest file)',
  '開啟密碼': 'Open password', '權限密碼（可不填）': 'Permissions password (optional)', '允許': 'Allow',
  '複製文字': 'Copy text', '修改與註解': 'Edit and comment', '目前的密碼': 'Current password', '解鎖時輸入過就不用再填': 'Not needed if you unlocked it already',
  '文字': 'Text', '圖片': 'Image', '位置': 'Position', '大小': 'Size', '不透明度': 'Opacity', '角度': 'Angle', '顏色': 'Color',
  '正中央': 'Center', '滿版重複': 'Tiled', '左上': 'Top left', '右上': 'Top right', '左下': 'Bottom left', '右下': 'Bottom right',
  '下方置中': 'Bottom center', '上方置中': 'Top center', '小': 'Small', '中': 'Medium', '大': 'Large', '水平': 'Horizontal', '直立 90°': 'Vertical 90°',
  '灰': 'Gray', '紅': 'Red', '藍': 'Blue', '黑': 'Black', '格式': 'Format', '起始頁碼': 'First number', '字級': 'Font size', '第 1 頁／共 N 頁': 'Page 1 of N (Chinese)',
  '攤平表單（存檔後欄位變成一般內容，不能再修改）': 'Flatten form (fields become regular content and can’t be edited)',
  '語言': 'Language', '中文＋英文': 'Chinese + English', '中文': 'Chinese', '英文': 'English', '另存 TXT 文字檔': 'Also save a TXT file',
  // 預覽區
  '外觀簽名：把簽名圖蓋在頁面上，不是數位憑證簽章，無法證明文件之後沒被修改。': 'Visible signature: the signature image is stamped on the page. It is not a certificate-based digital signature and can’t prove the document wasn’t changed later.',
  '在框內用滑鼠或手指寫下簽名': 'Sign in the box with a mouse or finger',
  '清除': 'Clear', '上傳簽名圖片': 'Upload signature image', '放到這一頁': 'Place on this page', '這張圖片無法讀取': 'Can’t read this image',
  '讀取表單欄位中…': 'Reading form fields…', '（不選）': '(none)',
  // 執行
  '壓縮中': 'Compressing', '加密中': 'Encrypting', '解密中': 'Decrypting', '處理中': 'Working', '辨識中': 'Recognizing',
  '載入辨識程式': 'Loading recognition engine', '下載語言資料': 'Downloading language data', '準備辨識': 'Preparing recognition',
  '請輸入開啟密碼或權限密碼': 'Enter an open password or a permissions password',
  '密碼不對': 'Wrong password', '需要密碼': 'Password required', '請在「目前的密碼」欄輸入密碼': 'Enter the password in “Current password”',
  '這份 PDF 不用密碼就能開，但設有權限限制；要移除限制，請輸入權限密碼': 'This PDF opens without a password but has restrictions; enter the permissions password to remove them',
  '這份 PDF 使用憑證或其他特殊方式加密，無法用密碼解開': 'This PDF is encrypted with a certificate or another special method and can’t be unlocked with a password',
  '這個瀏覽器不支援加密運算': 'This browser doesn’t support the needed cryptography',
  '這份 PDF 的權限不允許修改；請先用「移除密碼」輸入權限密碼解開': 'This PDF’s permissions don’t allow changes; unlock it first with “Remove password” and the permissions password',
  '這份 PDF 的權限不允許取出內容；請先用「移除密碼」輸入權限密碼解開': 'This PDF’s permissions don’t allow copying content; unlock it first with “Remove password” and the permissions password',
  '請選擇浮水印圖片': 'Choose a watermark image', '浮水印圖片無法讀取': 'Can’t read the watermark image', '請輸入浮水印文字': 'Enter the watermark text',
  '起始頁碼要是 0 以上的整數': 'The first number must be a whole number, 0 or more',
  '還沒有放簽名：請點這個檔案，在預覽區簽名後按「放到這一頁」': 'No signature placed yet: click this file, sign in the preview, then click “Place on this page”',
  '離線單檔版無法使用文字辨識，請改用網站版': 'Text recognition isn’t available in the offline single-file version; use the website version',
  '無法載入文字辨識的語言資料，請確認網路連線': 'Couldn’t load the text-recognition language data; check your connection',
})) EN.set(zh, e);
PATTERNS.splice(PATTERNS.length - 1, 0, // 放在最後那條「名稱：訊息」之前
  [/^(載入辨識程式|下載語言資料|準備辨識|辨識中|壓縮中|加密中|解密中|處理中)(?: 第 (\d+) \/ (\d+) 頁)?(?: (\d+) \/ (\d+))?$/,
    m => `${EN.get(m[1])}${m[2] ? ` page ${m[2]} / ${m[3]}` : ''}${m[4] ? ` (${m[4]} / ${m[5]})` : ''}`],
  [/^第 (\d+) \/ (\d+) 頁$/, m => `Page ${m[1]} / ${m[2]}`],
  [/^共 (\d+) 個欄位，填好後按左邊的「儲存表單」。$/, m => `${m[1]} ${m[1] === '1' ? 'field' : 'fields'}; fill them in, then click “Save form” on the left.`],
  [/^(.+) 需要密碼，請先在清單中解鎖$/, m => `${m[1]} needs a password; unlock it in the list first`],
  [/^(.+) 有 (\d+) 張圖片的格式無法取出（(.+)）$/, m => `${m[1]}: ${m[2]} images are in a format that can’t be extracted (${m[3]})`],
  [/^(.+) 沒有可以取出的圖片$/, m => `${m[1]} has no images to extract`],
  [/^(.+) 取出 (\d+) 張圖片$/, m => `${m[1]}: extracted ${m[2]} ${m[2] === '1' ? 'image' : 'images'}`],
  [/^(.+) 已經很精簡，壓縮後沒有變小（(.+)）$/, m => `${m[1]} is already compact; compressing didn’t make it smaller (${m[2]})`],
  [/^(.+)：(.+) → (.+)（小了 (\d+)%）$/, m => `${m[1]}: ${m[2]} → ${m[3]} (${m[4]}% smaller)`],
  [/^(.+) 原本有密碼，壓縮後的檔案沒有密碼$/, m => `${m[1]} had a password; the compressed file has none`],
  [/^(.+) 第 (.+) 頁本來就有文字，沒有重新辨識$/, m => `${m[1]}: page ${m[2].replace(/、/g, ', ')} already had text and wasn’t recognized again`],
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
