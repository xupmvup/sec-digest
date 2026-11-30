# AGENTS.md

CISA KEV 漏洞摘要的 Node CLI。用法、結束碼和 Node 版本見 `README.md` § 使用方式。

## 模組邊界

適用 `src/**`。目的：之後的網頁會直接 import 資料層，所以資料層不能依賴終端機輸出。

- `src/kev.mjs`（抓取與結構檢查）、`src/recent.mjs`（篩選與排序）只回傳純資料。
  - 不引用 `format-text.mjs`、`cli.mjs`；import 只用相對路徑或 `node:` 內建模組。
  - 不使用 `console`、`process`（註解也不要寫出 `console.`、`process.`，`test/kev.test.mjs` 的 TC-17 以原始碼字串比對）。
  - 錯誤只丟 `KevFetchError`，用 `code`（`NETWORK`、`TIMEOUT`、`HTTP`、`PARSE`、`FORMAT`）分類；轉成使用者看的中文訊息在 `cli.mjs`。
  - 「今天」、`fetch` 實作由呼叫端注入，函式內不自行取得，測試才能固定。
- 回傳的項目保留 feed 原有的所有欄位和完整原文。截斷、壓空白、缺值顯示 `—` 只在 `format-text.mjs` 做。
- `cli.mjs` 負責參數解析、串接流程和結束碼；`bin/sec-digest.mjs` 只呼叫 `main`。
