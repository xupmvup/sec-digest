import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localToday, selectRecent } from '../src/recent.mjs';

const v = (cveID, dateAdded) => ({ cveID, dateAdded });

test('recent: 範圍含今天往前共 N 個日曆日，邊界日包含在內', () => {
  const { from, to, items } = selectRecent(
    [v('A', '2026-11-30'), v('B', '2026-11-24'), v('C', '2026-11-23'), v('D', '2026-12-01')],
    { days: 7, today: '2026-11-30' },
  );
  assert.equal(from, '2026-11-24');
  assert.equal(to, '2026-11-30');
  assert.deepEqual(items.map((i) => i.cveID), ['A', 'B']);
});

test('recent: 跨月跨年與閏日', () => {
  assert.equal(selectRecent([], { days: 7, today: '2027-01-03' }).from, '2026-12-28');
  assert.equal(selectRecent([], { days: 2, today: '2028-03-01' }).from, '2028-02-29');
  assert.equal(selectRecent([], { days: 1, today: '2026-11-30' }).from, '2026-11-30');
});

test('recent: 排序為日期新到舊，同日 cveID 升冪', () => {
  const { items } = selectRecent(
    [v('CVE-2', '2026-11-28'), v('CVE-1', '2026-11-28'), v('CVE-9', '2026-11-30')],
    { days: 7, today: '2026-11-30' },
  );
  assert.deepEqual(items.map((i) => i.cveID), ['CVE-9', 'CVE-1', 'CVE-2']);
});

test('recent: 略過 dateAdded 缺少、格式錯誤或項目本身不是物件', () => {
  const { items } = selectRecent(
    [v('A', '11/29/2026'), { cveID: 'B' }, v('C', 20261129), null, 'x', v('D', '2026-11-29T00:00:00Z'), v('E', '2026-11-29')],
    { days: 7, today: '2026-11-30' },
  );
  assert.deepEqual(items.map((i) => i.cveID), ['E']);
});

test('recent: 不修改輸入陣列', () => {
  const input = [v('B', '2026-11-29'), v('A', '2026-11-30')];
  selectRecent(input, { days: 7, today: '2026-11-30' });
  assert.deepEqual(input.map((i) => i.cveID), ['B', 'A']);
});

test('recent: localToday 以本機時區的日曆日為準並補零', () => {
  assert.equal(localToday(new Date(2026, 10, 30, 23, 59)), '2026-11-30');
  assert.equal(localToday(new Date(2026, 0, 5, 0, 1)), '2026-01-05');
});
