import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('TC-19 產生、伺服器與搜尋模組不碰 console / process，filter 不碰 DOM', () => {
  for (const path of ['src/build-site.mjs', 'src/serve.mjs', 'web/filter.mjs']) {
    const source = read(path);
    assert.ok(!source.includes('console.'), `${path}: 不應使用 console.`);
    assert.ok(!source.includes('process.'), `${path}: 不應使用 process.`);
  }
  const filter = read('web/filter.mjs');
  assert.ok(!filter.includes('document'), 'filter.mjs: 不應出現 document');
  assert.ok(!filter.includes('window'), 'filter.mjs: 不應出現 window');
});

test('TC-20 網頁檔用相對路徑，不用 HTML 插入', () => {
  const html = read('web/index.html');
  const app = read('web/app.mjs');
  assert.ok(html.includes('./style.css'));
  assert.ok(html.includes('./app.mjs'));
  assert.ok(app.includes('./alerts.json'));

  const absolute = [/(src|href)="\//, /from '\//, /from "\//, /fetch\('\//, /fetch\("\//];
  const forbidden = ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write'];
  for (const [name, source] of [
    ['index.html', html],
    ['app.mjs', app],
    ['filter.mjs', read('web/filter.mjs')],
  ]) {
    for (const pattern of absolute) assert.ok(!pattern.test(source), `${name}: 不應符合 ${pattern}`);
    for (const word of forbidden) assert.ok(!source.includes(word), `${name}: 不應出現 ${word}`);
  }
});

test('file:// 下 module script 被擋時，index.html 的 classic script 仍顯示讀取失敗提示', () => {
  const html = read('web/index.html');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, '需要一段不靠 module 的 classic script');
  const loadFailed = read('web/app.mjs').match(/loadFailed: '([^']+)'/)[1];

  const run = (protocol) => {
    const notice = { hidden: true, textContent: '' };
    const document = { getElementById: (id) => (id === 'notice' ? notice : null) };
    new Function('location', 'document', match[1])({ protocol }, document);
    return notice;
  };

  const blocked = run('file:');
  assert.equal(blocked.hidden, false);
  assert.equal(blocked.textContent, loadFailed);

  const served = run('http:');
  assert.equal(served.hidden, true);
  assert.equal(served.textContent, '');
});
