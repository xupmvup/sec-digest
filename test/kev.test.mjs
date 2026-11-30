import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchKev, KevFetchError, KEV_URL } from '../src/kev.mjs';
import { selectRecent } from '../src/recent.mjs';

const FIXTURE_TEXT = readFileSync(new URL('./fixtures/kev-fixture.json', import.meta.url), 'utf8');
const FIXTURE = JSON.parse(FIXTURE_TEXT);
const fakeFetch = async () => new Response(FIXTURE_TEXT, { status: 200 });

test('TC-17 抓取與篩選模組不依賴顯示層、不碰 console / process', () => {
  for (const name of ['kev.mjs', 'recent.mjs']) {
    const source = readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
    const specifiers = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of specifiers) {
      assert.ok(/^\.{1,2}\//.test(spec) || spec.startsWith('node:'), `${name}: 不允許的 import ${spec}`);
      assert.ok(!/format-text|cli/.test(spec), `${name}: 不應引用 ${spec}`);
    }
    assert.ok(!/require\s*\(/.test(source), `${name}: 不應使用 require`);
    assert.ok(!source.includes('console.'), `${name}: 不應使用 console.`);
    assert.ok(!source.includes('process.'), `${name}: 不應使用 process.`);
  }
});

test('TC-18 抓取與篩選保留完整 shortDescription', async () => {
  const original = FIXTURE.vulnerabilities.find((x) => x.cveID === 'CVE-2026-0003');
  assert.equal(original.shortDescription.length, 300);
  assert.ok(original.shortDescription.includes('\n'));

  const kev = await fetchKev({ fetch: fakeFetch });
  const { items } = selectRecent(kev.vulnerabilities, { days: 7, today: '2026-11-30' });
  const picked = items.find((x) => x.cveID === 'CVE-2026-0003');
  assert.equal(picked.shortDescription, original.shortDescription);
  assert.equal(picked.shortDescription.length, 300);
  assert.deepEqual(picked, original);
});

test('kev: 回傳頂層欄位並使用注入的 URL 與 signal', async () => {
  let seen;
  const kev = await fetchKev({
    url: 'https://example.test/feed.json',
    fetch: async (url, init) => {
      seen = { url, signal: init.signal };
      return new Response(FIXTURE_TEXT, { status: 200 });
    },
  });
  assert.equal(seen.url, 'https://example.test/feed.json');
  assert.ok(seen.signal instanceof AbortSignal);
  assert.equal(kev.catalogVersion, FIXTURE.catalogVersion);
  assert.equal(kev.dateReleased, FIXTURE.dateReleased);
  assert.equal(kev.vulnerabilities.length, FIXTURE.count);
});

test('kev: 預設 URL 是 CISA 官方 feed', async () => {
  let seenUrl;
  await fetchKev({
    fetch: async (url) => {
      seenUrl = url;
      return new Response(FIXTURE_TEXT, { status: 200 });
    },
  });
  assert.equal(seenUrl, KEV_URL);
});

test('kev: 讀取內容階段逾時也分類為 TIMEOUT', async () => {
  const response = {
    ok: true,
    status: 200,
    text: async () => {
      throw new DOMException('timeout', 'TimeoutError');
    },
  };
  await assert.rejects(fetchKev({ fetch: async () => response }), (err) => {
    assert.ok(err instanceof KevFetchError);
    assert.equal(err.code, 'TIMEOUT');
    return true;
  });
});

test('kev: 真的逾時時 fetch 收到的 signal 會中止', async () => {
  const fetch = (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    });
  // AbortSignal.timeout 的計時器不會讓事件迴圈保持運作，測試要自己撐住。
  const keepAlive = setTimeout(() => {}, 5000);
  try {
    await assert.rejects(fetchKev({ fetch, timeoutMs: 20 }), (err) => err.code === 'TIMEOUT');
  } finally {
    clearTimeout(keepAlive);
  }
});

test('kev: 連線錯誤沒有 cause.message 時退回 cause.code', async () => {
  const fetch = async () => {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error(''), { code: 'ECONNREFUSED' }) });
  };
  await assert.rejects(fetchKev({ fetch }), (err) => err.code === 'NETWORK' && err.message === 'ECONNREFUSED');
});

test('kev: JSON 為 null 或 vulnerabilities 不是陣列時回報 FORMAT', async () => {
  for (const body of ['null', '[]', '{"vulnerabilities":{}}']) {
    await assert.rejects(
      fetchKev({ fetch: async () => new Response(body, { status: 200 }) }),
      (err) => err.code === 'FORMAT',
      body,
    );
  }
});
