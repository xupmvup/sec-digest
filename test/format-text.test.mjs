import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatText } from '../src/format-text.mjs';

const base = { days: 7, from: '2026-11-24', to: '2026-11-30', catalogVersion: '2026.11.30' };

const item = (overrides = {}) => ({
  cveID: 'CVE-2026-0001',
  vendorProject: 'Vendor',
  product: 'Product',
  dateAdded: '2026-11-30',
  shortDescription: 'desc',
  ...overrides,
});

const descriptionLine = (text) => text.split('\n').find((l) => l.startsWith('  說明：'));

test('TC-03 說明壓空白並截成 160 字元', () => {
  const messy = `${'a b\n\n  '.repeat(60)}`.slice(0, 300);
  assert.equal(messy.length, 300);
  const text = formatText({ ...base, items: [item({ shortDescription: messy })] });
  const content = descriptionLine(text).slice('  說明：'.length);
  assert.equal(Array.from(content).length, 160);
  assert.ok(content.endsWith('…'));
  assert.ok(!/[\r\n]/.test(content));
  assert.ok(!/\s{2,}/.test(content));
});

test('TC-04 缺少欄位或空字串顯示 —', () => {
  const broken = item({ shortDescription: '' });
  delete broken.product;
  const text = formatText({ ...base, items: [broken] });
  assert.ok(text.includes('  廠商／產品：Vendor / —'));
  assert.ok(text.includes('  說明：—'));
});

test('format-text: 剛好 160 字元不截斷', () => {
  const exact = 'x'.repeat(160);
  const text = formatText({ ...base, items: [item({ shortDescription: exact })] });
  assert.equal(descriptionLine(text), `  說明：${exact}`);
});

test('format-text: 沒有項目時只輸出無結果訊息', () => {
  assert.equal(
    formatText({ ...base, items: [] }),
    'CISA KEV 最近 7 天沒有新增項目（2026-11-24 ~ 2026-11-30）。',
  );
});
