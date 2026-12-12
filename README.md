# 百寶箱 FileKit

單一 HTML 檔，雙擊就能在瀏覽器使用，不需安裝、可離線。

檔案丟進來一次，再選要做什麼：

- **轉成 PDF**：圖片、Word（.docx）、TXT、PDF 合併成一個，或各自輸出、每頁拆開；可旋轉、選頁碼、調整順序
- **PDF 轉成其他格式**：JPG、PNG、WebP、Word（.docx）、TXT
- **壓縮**：檔案或整個資料夾打包成 ZIP 或 7z，可加密碼（RAR 是商業格式，只能解開）
- **解壓縮**：ZIP、RAR、7z、tar、gz、Mac 的 DMG、iOS 的 IPA 等，有密碼也可以（DMG 只能解開，不能製作）；解出的檔案能直接預覽或放回清單繼續處理
- **影片轉檔、壓縮**：MP4、WebM、MOV 互轉，可調解析度與畫質讓檔案變小
- **轉成音檔**：取出影片的聲音，或 MP3、WAV、M4A、OGG、FLAC 互轉
- **剪一段、轉 GIF、擷取畫面**：在預覽上設定起點與終點，只保留那一段或做成 GIF；把播放中的畫面存成圖片
- **影音編輯**：裁切（比例或在預覽上框選）、旋轉、翻轉、亮度對比飽和度、加文字；音量、自動音量平衡、淡入淡出、換配樂；刪掉中間一段、多段接成一個、0.5～2 倍速；音檔可在波形上拖曳選範圍
- **3D 模型**：STL、OBJ（含 MTL 與貼圖）、GLB／glTF、PLY、3MF 互轉，FBX 可讀入再轉出；右邊預覽可拖曳旋轉、滾輪縮放，顯示長寬高、三角面數、體積；渲染成正面、側面、上方、等角的 PNG 或 PDF；整體等比縮放、mm↔inch 換算，方便 3D 列印
- **圖片工具**：縮小尺寸或壓到指定檔案大小、裁切旋轉翻轉、JPG／PNG／WebP／AVIF／BMP／GIF／ICO 互轉（可讀 iPhone 的 HEIC 與 TIFF）、無損去除 EXIF（GPS、相機、時間）、文字或圖片浮水印。HEIC 讀入與 AVIF 輸出需要線上版
- **圖片編輯器**：在預覽區按「編輯」：亮度、對比、色溫等調整與色階，黑白、懷舊、模糊等濾鏡，筆刷、圖形、文字，馬賽克或模糊遮住隱私，圖層（可貼上第二張圖），裁切旋轉、改尺寸，最多復原 50 步；存成 PNG、JPG、WebP 或放回清單
- **右邊預覽**：PDF、圖片、Word、TXT、影片、音檔
- **編輯 Word、Excel**：點 .docx 直接改字，點 .xlsx 改儲存格數字、文字或公式；格式、圖片、表格原樣保留，存成新檔下載
- **舊版 .doc、.xls**：可預覽、編輯、轉 PDF，或轉成新版 .docx、.xlsx（.doc 只讀出文字與表格）
- **進階 PDF**：壓縮 PDF（圖片重新取樣，文字仍可選取）、加上或移除密碼（AES-256）、浮水印、頁碼、手寫簽名（外觀簽名，不是數位憑證）、取出圖片、填寫表單、文字辨識（OCR，中英文，只有線上版能用）
- **表格資料互轉**：CSV、Excel、JSON 互轉；CSV 自動判斷編碼（UTF-8、Big5）與分隔符號，輸出可加 BOM 讓 Excel 正確顯示中文
- **Markdown 轉換**：轉成 PDF、Word、HTML，含標題、清單、表格、程式碼區塊與圖片
- **字型格式轉換**：TTF／OTF、WOFF、WOFF2 互轉（TTF 與 OTF 的外框格式不同，彼此無法互換）
- **小工具**（拖放區下方，不用先加入檔案）：檔案校驗碼（MD5、SHA-1、SHA-256、SHA-512，可貼上比對）、QR Code 產生（PNG、SVG）與讀取

線上使用：https://jiangjie-yi.github.io/filekit/

線上版另外提供文字辨識（OCR）：辨識程式與中英文語言資料放在網站的 `ocr/` 資料夾，第一次用到才下載；離線單檔版沒有這些資料，不能辨識。

線上版附開源字型（思源黑體、思源宋體、霞鶩文楷，以及跟 Times New Roman、Arial、Calibri 等字寬相同的 Tinos、Arimo、Carlito…）。文件用到的字型電腦上沒有時，會自動下載對應的開源字型，只下載用得到的字；電腦上有就直接用電腦的。

離線使用：下載 `FileKit.html`，雙擊開啟。

開發：

```
npm install
npm run build   # 產生 FileKit.html
npm run check   # TypeScript 型別檢查
npm test        # 用本機 Chrome 實際操作並檢查結果
npm start       # http://localhost:5188
```

測試會開幾個本機伺服器；埠被別的程式佔用時，可以用環境變數換：字型測試 `TEST_FONTS_PORT`（預設 5199）、文字辨識 `OCR_TEST_PORT`（5207）、圖片編解碼器 `IMAGE_TEST_PORT`（5197）。例如 PowerShell：`$env:TEST_FONTS_PORT=5299; npm test`。

程式架構（React＋TypeScript）：

```
src/
  main.tsx            進入點：接手建置時預先畫好的頁面
  prerender.tsx       建置時把主頁畫成 HTML（由 prerender.mjs 呼叫）
  index.html          頁面樣板（樣式、內嵌資料、程式放進來的位置）
  app/                主頁：App.tsx（版面）、store.ts（清單與執行）、features.ts（功能清單）、types.ts（Feature 介面）
  features/           每個功能一個資料夾，各自匯出一個 Feature（動作、設定欄位 Options.tsx、讀檔、預覽、工作）與英文對照 en.ts
    convert/ pdf/ image/ media/ model3d/ data/ archive/ office/
  i18n/               中英並列：共用字串、<T> 元件、各功能字串的登記順序
  shared/             共用：dom.ts（小工具）、preview.ts（預覽區）、fonts.ts、textlayer.ts
  styles/             樣式與插畫（插畫由 art/make-art.mjs 產生）
```

新增功能：在 `src/features/` 開一個資料夾，匯出一個 `Feature`，再登記到 `src/app/features.ts`。src 底下的模組載入時不能碰瀏覽器（`document`、`window`），要用到時才碰，因為建置時會在 Node 裡先畫一次主頁。

授權：本專案以 [MIT 授權](LICENSE) 開源，歡迎自由使用、修改與散布。內含的第三方套件與字型依各自授權（7-Zip 與 MP3 編碼器 LAME 為 LGPL，RAR 解壓縮另有 unRAR 限制）。線上版另有兩個用到才下載、不在單檔內的編解碼器：HEIC 解碼器 libheif-js（LGPL-3.0）與 AVIF 編碼器 @jsquash/avif（Apache-2.0），見 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 參與貢獻

歡迎開 Issue 回報處理不好的檔案，或送 Pull Request。修改後請跑 `npm run build` 與 `npm test`，確認全部通過，並一併提交重新建置的 `FileKit.html`。
