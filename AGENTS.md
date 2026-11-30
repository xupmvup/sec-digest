# AGENTS.md

CISA KEV 漏洞摘要的 Node CLI，以及由它產生資料的本機網頁。用法、結束碼和 Node 版本見 `README.md` § 使用方式（網頁指令在 › 網頁）。

## 模組邊界

適用 `src/**`。目的：資料層同時供終端機指令和網頁產生指令使用，所以不能依賴終端機輸出。

- `src/kev.mjs`（抓取與結構檢查）、`src/recent.mjs`（篩選與排序）只回傳純資料。
  - 不引用 `format-text.mjs`、`cli.mjs`；import 只用相對路徑或 `node:` 內建模組。
  - 不使用 `console`、`process`（註解也不要寫出 `console.`、`process.`，`test/kev.test.mjs` 的 TC-17 以原始碼字串比對）。
  - 錯誤只丟 `KevFetchError`，用 `code`（`NETWORK`、`TIMEOUT`、`HTTP`、`PARSE`、`FORMAT`）分類；轉成使用者看的中文訊息在 `cli.mjs`。
  - 「今天」、`fetch` 實作由呼叫端注入，函式內不自行取得，測試才能固定。
- 回傳的項目保留 feed 原有的所有欄位和完整原文。截斷、壓空白、缺值顯示 `—` 只在 `format-text.mjs` 做。
- 串接層：`cli.mjs`、`build-site.mjs`、`serve.mjs` 各自負責所屬指令的參數解析、串接流程和結束碼，`main` 回傳結束碼。
  - `build-site.mjs`、`serve.mjs` 和資料層一樣不使用 `console.`、`process.`（註解也不要寫出；`test/web-static.test.mjs` 的 TC-19 以原始碼字串比對）。fetch、現在時間、目錄、stdout／stderr 都由呼叫端注入。
  - `build-site.mjs` 為了共用錯誤訊息而 import `cli.mjs` 匯出的 `fetchErrorMessage`。這是串接層之間的引用；「資料層不引用 `cli.mjs`」只限 `kev.mjs`、`recent.mjs`。
- `bin/*.mjs` 三個入口只注入真實依賴並把 `main` 的回傳值設為 `process.exitCode`，不放其他邏輯。

## 網頁（`web/`）

適用 `web/**`。目的：頁面由 `dist/` 靜態提供，`filter.mjs` 要能同時給瀏覽器和 Node 測試載入。

- `app.mjs` 是瀏覽器層，可以碰 DOM；從 `alerts.json` 來的資料一律用 `textContent` 放進畫面，不用 `innerHTML`、`outerHTML`、`insertAdjacentHTML`、`document.write`。
- `filter.mjs` 只放純函式：不碰 DOM、不出現 `document`、`window`、`console.`、`process.`（TC-19 比對原始碼，註解也不能寫）。
- 檔案之間的路徑一律用相對路徑（`./style.css`、`./app.mjs`、`./alerts.json`），不用 `/` 開頭，頁面才能放在任何路徑下（TC-20）。
- `file://` 下 Chrome、Safari 會擋 module script，`app.mjs` 不會執行。所以 `index.html` 內有一段不依賴 `app.mjs` 的 classic script，在 `file:` 協定時先顯示讀取失敗的提示。這句提示在 `index.html` 和 `app.mjs` 的 `loadFailed` 各有一份，改文字要兩邊一起改，測試會比對兩者一致。
