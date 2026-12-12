// 這個功能的介面文字：中文 → 英文（畫面上中英並列）
import type { Dictionary } from '../../i18n/i18n';

export const dictionary: Dictionary[] = [
  // 資料轉換與小工具
  {
    words: {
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
    },
    patterns: [
    [/^計算中 (\d+)%$/, m => `Calculating ${m[1]}%`],
    [/^相符（(.+)）$/, m => `Match (${m[1]})`],
    [/^(.+) 已經是 (.+)$/, m => `${m[1]} is already ${m[2]}`],
    [/^(.+) 沒有資料$/, m => `${m[1]} has no data`],
    [/^(.+)：(UTF-8|UTF-16|Big5) 編碼、(.+)分隔$/, m => `${m[1]}: ${m[2]} encoding, ${{ 逗號: 'comma', Tab: 'tab', 分號: 'semicolon', 直線: 'pipe' }[m[3]] ?? m[3]}-separated`],
    [/^(.+)：有 (\d+) 張圖片沒有放進來，改成文字連結$/, m => `${m[1]}: ${m[2]} ${m[2] === '1' ? 'image wasn’t' : 'images weren’t'} added; used text links instead`],
    ],
  },
];
