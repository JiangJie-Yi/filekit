# 測試素材

- `sample.rar`、`sample-rar5.rar`、`sample-locked.rar`：取自 [libarchive](https://github.com/libarchive/libarchive) 的測試資料（BSD 授權），用來測試 RAR 解壓縮。
- `locked.pdf`、`cjk-noembed.pdf`：本專案自行產生。
- `locked-aes128.pdf`、`locked-rc4.pdf`、`locked-aes256.pdf`：由 `cjk-noembed.pdf` 用 qpdf（pikepdf）加密產生，含物件資料流，用來測試移除密碼。開啟密碼依序是 `user-128`、`user-rc4`、`使用者256`；權限密碼是 `own-128`、`own-rc4`、`own-256`。
- `colors-no-alpha.heic`（499 位元組）：取自 [libheif](https://github.com/strukturag/libheif) 的 `fuzzing/data/corpus`（LGPL-3.0），用來測試 HEIC 轉 JPG。
