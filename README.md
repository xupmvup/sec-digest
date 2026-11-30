# sec-digest

從 CISA KEV（Known Exploited Vulnerabilities）公開 feed 抓資料，在終端機列出最近新增的漏洞。

## 使用方式

```
node bin/sec-digest.mjs [--days <天數>]
```

- `--days`：1 到 3650 的整數，預設 7。`--days 3` 和 `--days=3` 皆可。
- 範圍是「含今天在內的 N 個日曆日」，今天以本機時區的日期為準，和 feed 的 `dateAdded`（`YYYY-MM-DD`）直接比較。`dateAdded` 缺少或格式不符的項目不列入。
- 需要 Node ≥ 18.3（內建 `fetch`、`node:util` 的 `parseArgs`、`node:test`）。`package.json` 沒有 `engines`，版本不會被自動檢查。
- 不需要安裝任何套件。

### 結束碼

| 結束碼 | 意義 |
| --- | --- |
| 0 | 成功，包含範圍內沒有項目 |
| 1 | 抓取或資料錯誤（連線失敗、逾時 30 秒、HTTP 非 2xx、不是合法 JSON、缺少 `vulnerabilities` 陣列） |
| 2 | 參數錯誤（`--days` 不合法、未知參數）；此時不會發出網路請求 |

錯誤訊息只寫到 stderr，stdout 保持空白。

## 測試

```
node --test
```

測試用注入的假 `fetch` 和固定的「今天」，不需要網路。
