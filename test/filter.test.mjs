import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterItems, isValidPayload } from '../web/filter.mjs';

const items = [
  { cveID: 'CVE-2026-0001', vendorProject: 'Microsoft', product: 'Windows' },
  { cveID: 'CVE-2026-0002', vendorProject: 'Apple', product: 'iOS' },
];

test('TC-09 搜尋：去空白、不分大小寫、三個欄位、空字串顯示全部', () => {
  assert.deepEqual(filterItems(items, '  microsoft '), [items[0]]);
  assert.deepEqual(filterItems(items, 'cve-2026-0002'), [items[1]]);
  assert.deepEqual(filterItems(items, 'ios'), [items[1]]);
  assert.deepEqual(filterItems(items, ''), items);
});

test('TC-10 搜尋不符合或欄位缺少時回傳空陣列，不丟錯', () => {
  assert.deepEqual(filterItems(items, 'linux'), []);
  assert.deepEqual(filterItems([{ cveID: 'CVE-1' }], 'x'), []);
  assert.deepEqual(filterItems([{ cveID: 'CVE-1' }], 'cve'), [{ cveID: 'CVE-1' }]);
});

test('TC-11 isValidPayload 只接受 items 為陣列的物件', () => {
  assert.equal(isValidPayload(null), false);
  assert.equal(isValidPayload([]), false);
  assert.equal(isValidPayload({}), false);
  assert.equal(isValidPayload({ items: 'x' }), false);
  assert.equal(isValidPayload({ items: [] }), true);
});
