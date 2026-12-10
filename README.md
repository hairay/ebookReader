# 有聲電子書閱讀器

一個輕量、免建置、完全在瀏覽器端運作的 EPUB 有聲書閱讀器。使用 `JSZip` 在本地解壓 `.epub` 檔案，搭配內建簡易 Node.js 靜態伺服器即可測試或部署，書籍檔案不會上傳至任何伺服器。

> 💡 **最快的使用方式**：直接開啟線上版 <https://github.com/hairay/ebookReader> 即可使用，無須安裝任何東西。

## 目錄結構

```text
.
├── serve.js             # 簡易靜態檔案伺服器（只公開 reader/，支援 Range、ETag/304 與安全防護）
├── package.json         # npm scripts（start / test）
├── test/
│   ├── serve.test.js    # 伺服器行為測試（node --test）
│   └── sanitize.test.js # reader CSS 消毒測試（node --test）
└── reader/
    ├── index.html       # 閱讀器主程式（單一 HTML 檔）
    ├── sanitize.js      # CSS/URL 消毒共用函式（瀏覽器與 node:test 共用）
    └── jszip.min.js     # JSZip v3.10.1
```

## 快速開始

### 方式零：線上版（免安裝、免建置）

無須下載任何程式碼，直接用瀏覽器開啟 **<https://github.com/hairay/ebookReader>** 即可使用（線上閱讀器頁面：<https://hairay.github.io/ebookReader/>）。開啟後選擇 `.epub` 檔案或直接拖曳進視窗就能開始閱讀。

### 方式一：使用內建靜態伺服器（本機部署建議）

需安裝 Node.js：

```bash
node serve.js
# 或
npm start
```

預設會在 `http://127.0.0.1:8642` 啟動服務，開啟後會自動導向 `http://127.0.0.1:8642/reader/`。伺服器只公開 `reader/` 目錄，`serve.js`、`test/`、`.git` 等檔案不會被提供。

- **指定連接埠**：
  ```bash
  node serve.js 3000
  ```
- **開放區域網路存取**（透過 `HOST` 環境變數）：
  ```bash
  HOST=0.0.0.0 node serve.js 8642
  ```
  > Windows PowerShell 可用：`$env:HOST="0.0.0.0"; node serve.js 8642`

### 方式二：直接開啟 HTML

亦可直接以瀏覽器開啟 `reader/index.html`（但若要使用 `?src=` 自動載入線上檔案，仍需透過 HTTP 伺服器存取）。

## 開啟書籍的方式

1. **選檔開啟**：點擊畫面中央的「📖 開啟 EPUB 檔案」按鈕選擇 `.epub` 檔。
2. **拖曳開啟**：直接將 `.epub` 檔案拖曳到瀏覽器視窗中。
3. **網址參數自動載入**：透過 `?src=<檔案網址>` 直接載入（外部網域需支援 CORS）：
   ```text
   http://127.0.0.1:8642/reader/?src=/reader/books/sample.epub
   ```
   本機檔案請放在 `reader/` 目錄下（例如 `reader/books/sample.epub`），因為內建伺服器只公開該目錄。

## 操作說明

### 上方工具列

| 按鈕 | 功能 |
| --- | --- |
| `☰ 目錄` | 顯示 / 隱藏章節目錄側欄（視窗寬度 ≤ 720px 時以抽屜層顯示） |
| `A−` / `A+` | 縮小 / 放大內文字體（範圍 `0.7x` ～ `1.8x`，會記憶設定） |
| `✕ 關閉` | 關閉目前書籍並釋放暫存資源，返回開書畫面 |

### 下方播放列與快捷鍵

- **⏮ / ▶(⏸) / ⏭**：切換上一課、播放或暫停、切換下一課。
- **課文內播放按鈕**：章節內的 `<audio>` 標籤會自動轉為「▶ 播放本課朗讀」按鈕，點擊即可控制主播放器。
- **進度條**：拖曳可跳轉至任意播放時間。
- **倍速選單**：支援 `0.75x`、`1x`、`1.25x`、`1.5x`、`2x`（會記憶設定）。
- **自動下一課**：勾選後，當前章節音檔播畢會自動切換並播放下一章（會記憶設定）。
- **鍵盤快捷鍵**（閱讀器畫面與課文區內皆可使用）：
  - `Space`（空白鍵）：播放 / 暫停
  - `←`（左方向鍵）：倒退 10 秒
  - `→`（右方向鍵）：快轉 10 秒

## EPUB 規格與相容性說明

- **目錄支援**：優先解析 EPUB 3 的 `nav.xhtml`（`toc` 區塊），若無則自動回退解析 EPUB 2 的 `toc.ncx`，再無則顯示章節檔名。
- **音檔對應規則**（依優先順序）：
  1. 章節內容中的 `<audio src="...">` 或 `<audio><source src="..."></audio>`（多個 `<source>` 會依序嘗試）：全章只對應到一個音檔時採用該檔；找不到該檔時會以 `audio/<兩位數字>*` 檔名前綴容錯比對（`audio/01` 不會誤中 `audio/010`）。
  2. 全章對應到多個不同音檔時（例如內文夾帶單字發音），改採 OPF `manifest` 中對應章節編號的 `id="audio<數字>"` 項目（`audio1` 與 `audio01` 兩種編號皆可），沒有才用章節內第一個音檔。
  3. 章節內容沒有可用音檔時，同樣退回上述 manifest 項目。
- **支援格式**：
  - 音訊：`.mp3`、`.m4a`、`.ogg`、`.wav`
  - 圖片 / 向量 / 字型：`.png`、`.jpg`、`.jpeg`、`.gif`、`.webp`、`.svg`、`.ttf`、`.otf`、`.woff`、`.woff2`
  - 超連結：支援章節間跳轉與 `#錨點` 捲動；外部 `http(s)://` 或 `//host/...` 連結會以新分頁開啟。
- **進度記憶**：自動透過瀏覽器 `localStorage` 依檔名與檔案大小記錄閱讀章節與播放秒數。

## 安全性設計

- 課文內容渲染於 `<iframe sandbox="allow-same-origin">` 中（不授予 `allow-scripts`，完全禁止電子書內文執行 JavaScript）。
- 渲染前會先對 HTML 與 CSS 進行消毒，移除 `<script>`、`<iframe>`、`<object>`、`<embed>`、`<base>`、`<meta>`、`<link>`、`<applet>` 等元素、`on*` 事件屬性與危險 URI（如 `javascript:`、`vbscript:`、`data:text/html`）；inline `style` 屬性亦會消毒並改寫其中的本地 URL。
- 遠端（`http(s)`）、協議相對（`//host/...`）、`srcset` 與無法對應到 zip 內檔案的資源一律移除；CSS 中的 `@import` 僅接受書籍 zip 內部的樣式表，`url()` 也只保留本地、`data:` 與 `blob:`，書籍內文不會向外部發送任何請求。
- 頁面同時透過 HTTP 標頭與 `<meta http-equiv="Content-Security-Policy">` 套用 CSP；即使部署到 GitHub Pages 等無法自訂標頭的環境，仍有第二層資源載入限制。章節頁（iframe srcdoc）另有更嚴格的 CSP，只允許 `blob:` / `data:` 資源。
- 內建伺服器只公開 `reader/` 目錄，限制僅允許 `GET` / `HEAD` 請求，具備路徑遍歷、隱藏檔與 symlink 逃逸檢查，並附帶 `X-Content-Type-Options: nosniff`、`Content-Security-Policy` 與 `Referrer-Policy: no-referrer` 作為縱深防禦。
- 伺服器支援 `ETag` / `If-None-Match`（304）條件式請求，減少重複傳輸。
- 章節資源（圖片、字型）以整本書為單位快取為 blob URL，上限 50MB，超出時由舊到新釋放；音檔不進此快取，只保留目前章節一份，換章時釋放；關閉書籍時全部釋放。
- 解壓單一檔案設有上限（文字 32MB、二進位 512MB）：先依 zip 標頭宣告的大小快速拒絕，解壓時再以實際位元組數把關、一超出即中止，防止壓縮炸彈（含偽造標頭大小）耗盡記憶體。
- 載入書籍期間會阻擋再次選檔 / 拖曳；關書會取消進行中的載入，避免舊的解析結果覆寫目前畫面。

## 測試

```bash
npm test
```

涵蓋路徑遍歷 / 隱藏檔防護、Range 請求、條件式請求（304）、安全標頭、方法限制、CSS 外部 URL 與 `@import` 消毒等行為。
