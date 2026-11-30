// 把篩選結果排成終端機文字。截斷與壓空白只在這一層做。

const MISSING = '—';
const MAX_DESCRIPTION_LENGTH = 160;

function valueOrDash(value) {
  if (value === undefined || value === null) return MISSING;
  const text = String(value);
  return text.trim() === '' ? MISSING : text;
}

function summarize(description) {
  if (description === undefined || description === null) return MISSING;
  const flat = String(description).replace(/\s+/g, ' ').trim();
  if (flat === '') return MISSING;
  // 以字元（code point）計長，避免把代理對截成半個字。
  const chars = Array.from(flat);
  if (chars.length <= MAX_DESCRIPTION_LENGTH) return flat;
  return `${chars.slice(0, MAX_DESCRIPTION_LENGTH - 1).join('')}…`;
}

function formatItem(item) {
  return [
    `${valueOrDash(item.cveID)}  ${valueOrDash(item.dateAdded)}`,
    `  廠商／產品：${valueOrDash(item.vendorProject)} / ${valueOrDash(item.product)}`,
    `  說明：${summarize(item.shortDescription)}`,
  ].join('\n');
}

export function formatText({ days, from, to, catalogVersion, items }) {
  if (items.length === 0) {
    return `CISA KEV 最近 ${days} 天沒有新增項目（${from} ~ ${to}）。`;
  }
  const title = `CISA KEV 最近 ${days} 天新增 ${items.length} 筆（${from} ~ ${to}，目錄版本 ${valueOrDash(catalogVersion)}）`;
  return [title, ...items.map(formatItem)].join('\n\n');
}
