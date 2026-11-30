# sec-digest

從 CISA KEV（Known Exploited Vulnerabilities）公開 feed 抓資料，在終端機列出最近新增的漏洞。

## 使用方式

```
node bin/sec-digest.mjs [--days <天數>]
```

- `--days`：1 到 3650 的整數，預設 7。`--days 3` 和 `--days=3` 皆可。
- 範圍是「含今天在內的 N 個日曆日」，今天以本機時區的日期為準，和 feed 的 `dateAdded`（`YYYY-MM-DD`）直接比較。`dateAdded` 缺少或格式不符的項目不列入。
- 需要 Node ≥ 18.13（內建 `fetch`、`node:util` 的 `parseArgs`、`node:test`；測試用到 `TestContext#after`）。`package.json` 沒有 `engines`，版本不會被自動檢查。
- 不需要安裝任何套件。

### 結束碼

| 結束碼 | 意義 |
| --- | --- |
| 0 | 成功，包含範圍內沒有項目 |
| 1 | 抓取或資料錯誤（連線失敗、逾時 30 秒、HTTP 非 2xx、不是合法 JSON、缺少 `vulnerabilities` 陣列） |
| 2 | 參數錯誤（`--days` 不合法、未知參數）；此時不會發出網路請求 |

錯誤訊息只寫到 stderr，stdout 保持空白。

### 網頁

```
node bin/build-site.mjs
node bin/serve.mjs [--port <埠號>]
```

- `build-site.mjs`：不收參數。抓 CISA KEV，把最近 30 天（範圍規則同上）的項目寫成 `dist/alerts.json`，並把 `web/` 的網頁檔複製進 `dist/`。每次執行都會覆蓋 `dist/` 裡同名的檔案；`dist/` 不進版控。
- `serve.mjs`：提供 `dist/` 的本機預覽，只綁定 127.0.0.1，只回應 GET 和 HEAD。`--port` 為 1 到 65535 的整數，預設 8080。需先執行 `build-site.mjs`；啟動後持續執行，直到程序被中止。
- 網頁要透過 `serve.mjs` 開啟：用 `file://` 直接開 `dist/index.html` 讀不到 `alerts.json`，頁面會顯示讀取失敗的提示。
- 網頁的搜尋比對 `cveID`、`vendorProject`、`product`，不分大小寫。

| 指令 | 結束碼 | 意義 |
| --- | --- | --- |
| `build-site.mjs` | 0 | 成功，包含範圍內沒有項目 |
| `build-site.mjs` | 1 | 抓取或資料錯誤（同上表），或無法寫入 `dist/` |
| `build-site.mjs` | 2 | 給了任何參數 |
| `serve.mjs` | 1 | `dist/` 不存在、埠號被占用或其他啟動失敗 |
| `serve.mjs` | 2 | 參數錯誤（`--port` 不合法、未知參數） |

錯誤訊息只寫到 stderr。

## 測試

```
node --test
```

測試用注入的假 `fetch` 和固定的「今天」，不需要網路。
