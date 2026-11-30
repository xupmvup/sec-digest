// 依 dateAdded 篩選最近 N 個日曆日並排序。純函式，「今天」由呼叫端注入。

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n, width) => String(n).padStart(width, '0');

/** 本機時區的 YYYY-MM-DD。 */
export function localToday(date = new Date()) {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

// 用 UTC 做日期加減，避免本機時區的夏令時間讓日曆日位移。
function shiftDays(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function byNewestThenCve(a, b) {
  if (a.dateAdded !== b.dateAdded) return a.dateAdded < b.dateAdded ? 1 : -1;
  const ca = String(a.cveID ?? '');
  const cb = String(b.cveID ?? '');
  if (ca === cb) return 0;
  return ca < cb ? -1 : 1;
}

/**
 * @param {object[]} vulnerabilities
 * @param {{ days: number, today: string }} options today 為 YYYY-MM-DD
 * @returns {{ from: string, to: string, items: object[] }}
 */
export function selectRecent(vulnerabilities, { days, today }) {
  const from = shiftDays(today, -(days - 1));
  const items = vulnerabilities
    .filter(
      (v) =>
        v !== null &&
        typeof v === 'object' &&
        typeof v.dateAdded === 'string' &&
        DATE_PATTERN.test(v.dateAdded) &&
        v.dateAdded >= from &&
        v.dateAdded <= today,
    )
    .sort(byNewestThenCve);
  return { from, to: today, items };
}
