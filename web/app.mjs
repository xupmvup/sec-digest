// 讀取 ./alerts.json 並畫出清單。所有外部資料都用 textContent 放進畫面。
import { filterItems, isValidPayload } from './filter.mjs';

const DATA_URL = './alerts.json';
const SOURCE_URL = 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog';
const MESSAGES = {
  empty: '最近 30 天沒有新增的漏洞。',
  loadFailed: '無法讀取漏洞資料，請確認已執行產生指令，並透過本機伺服器開啟。',
  noMatch: (query) => `找不到符合「${query}」的漏洞。`,
};

const el = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

function formatLocal(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function text(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value;
  return node;
}

function renderItem(item) {
  const li = document.createElement('li');
  li.className = 'item';
  const details = document.createElement('details');
  details.append(text('summary', '', '說明'), text('p', 'description', String(item.shortDescription ?? '')));
  li.append(
    text('h2', 'cve', String(item.cveID ?? '')),
    text('p', 'product', `${item.vendorProject ?? ''} / ${item.product ?? ''}`),
    text('p', 'date', String(item.dateAdded ?? '')),
    details,
  );
  return li;
}

function showFailure() {
  el('meta').hidden = true;
  el('tools').hidden = true;
  el('list').replaceChildren();
  el('notice').textContent = MESSAGES.loadFailed;
  el('notice').hidden = false;
}

function setup(payload) {
  const { items } = payload;
  el('generated-at').textContent = `資料產生時間：${formatLocal(payload.generatedAt)}`;
  el('source-link').href = SOURCE_URL;
  el('meta').hidden = false;

  if (items.length === 0) {
    el('notice').textContent = MESSAGES.empty;
    el('notice').hidden = false;
    return;
  }

  const render = () => {
    const query = el('search').value.trim();
    const shown = filterItems(items, query);
    el('count').textContent = `顯示 ${shown.length} / 共 ${items.length} 筆`;
    el('list').replaceChildren(...shown.map(renderItem));
    el('notice').textContent = shown.length === 0 ? MESSAGES.noMatch(query) : '';
    el('notice').hidden = shown.length !== 0;
  };

  el('tools').hidden = false;
  el('search').addEventListener('input', render);
  render();
}

async function load() {
  try {
    const response = await fetch(DATA_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!isValidPayload(payload)) throw new Error('invalid payload');
    setup(payload);
  } catch {
    showFailure();
  }
}

load();
