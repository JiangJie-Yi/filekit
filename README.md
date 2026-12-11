# PDF 轉換工具

單一 HTML 檔，雙擊就能在瀏覽器使用，不需安裝、可離線，檔案不會上傳。

- PDF → JPG、PNG、WebP、Word（.docx）、TXT
- 圖片、Word、TXT、PDF → PDF（可合併）
- PDF 整理：合併多個 PDF、每頁拆成單檔、擷取指定頁、旋轉；有密碼的 PDF 也能處理

直接用：開啟 `PDF轉換工具.html`。

開發：

```
npm install
npm run build   # 產生 PDF轉換工具.html
npm test        # 用本機 Chrome 實際轉檔測試
npm start       # http://localhost:5188
```

授權：本專案程式碼以 MIT 授權釋出；內含的第三方套件與字型見 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
