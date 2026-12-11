# PDF 轉換工具

單一 HTML 檔，雙擊就能在瀏覽器使用，不需安裝、可離線，檔案不會上傳。

- PDF → JPG、PNG、WebP、Word（.docx）、TXT
- 圖片、Word、TXT、PDF → PDF（可合併）
- PDF 整理：合併多個 PDF、每頁拆成單檔、擷取指定頁、旋轉；有密碼的 PDF 也能處理

線上使用：https://jiangjie-yi.github.io/PdfConverter/ （檔案仍只在你的電腦上處理）

離線使用：下載 `PDF轉換工具.html`，雙擊開啟。

開發：

```
npm install
npm run build   # 產生 PDF轉換工具.html
npm test        # 用本機 Chrome 實際轉檔測試
npm start       # http://localhost:5188
```

授權：本專案以 [MIT 授權](LICENSE) 開源，歡迎自由使用、修改與散布。內含的第三方套件與字型依各自授權，見 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 參與貢獻

歡迎開 Issue 回報轉不好的檔案，或送 Pull Request。修改後請跑 `npm run build` 與 `npm test`，確認全部通過，並一併提交重新建置的 `PDF轉換工具.html`。
