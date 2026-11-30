import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { main } from '../src/cli.mjs';
import { fetchKev, KevFetchError } from '../src/kev.mjs';

const FIXTURE_TEXT = readFileSync(new URL('./fixtures/kev-fixture.json', import.meta.url), 'utf8');
const FIXTURE = JSON.parse(FIXTURE_TEXT);
const USAGE = '用法：node bin/sec-digest.mjs [--days <天數>]';
const NOW = () => new Date(2026, 10, 30, 12);

function jsonFetch(body = FIXTURE_TEXT) {
  const fake = async () => {
    fake.calls += 1;
    return new Response(body, { status: 200 });
  };
  fake.calls = 0;
  return fake;
}

function failingFetch(makeError) {
  return async () => {
    throw makeError();
  };
}

function responseFetch(makeResponse) {
  return async () => makeResponse();
}

async function run(argv, fetch = jsonFetch()) {
  let out = '';
  let err = '';
  const code = await main(argv, {
    fetch,
    now: NOW,
    stdout: { write: (s) => { out += s; } },
    stderr: { write: (s) => { err += s; } },
  });
  return { code, out, err };
}

const itemBlock = (cveID, dateAdded, vendor, product) =>
  `${cveID}  ${dateAdded}\n  廠商／產品：${vendor} / ${product}`;

test('TC-01 預設列出最近 7 天', async () => {
  const { code, out, err } = await run([]);
  assert.equal(code, 0);
  assert.equal(err, '');
  assert.match(out, /最近 7 天/);
  assert.match(out, /2026-11-24 ~ 2026-11-30/);
  for (const id of ['CVE-2026-0003', 'CVE-2026-0002', 'CVE-2026-0001', 'CVE-2026-0004']) {
    assert.ok(out.includes(id), `應包含 ${id}`);
  }
  assert.ok(!out.includes('CVE-2026-0005'), '11-23 在範圍外');
  assert.ok(!out.includes('CVE-2026-0006'), '11-10 在範圍外');
});

test('TC-02 標題、排序與每筆三行格式', async () => {
  const { out } = await run([]);
  const blocks = out.trimEnd().split('\n\n');
  assert.equal(
    blocks[0],
    `CISA KEV 最近 7 天新增 4 筆（2026-11-24 ~ 2026-11-30，目錄版本 ${FIXTURE.catalogVersion}）`,
  );
  assert.equal(blocks.length, 5);
  const ids = blocks.slice(1).map((b) => b.split('  ')[0]);
  assert.deepEqual(ids, ['CVE-2026-0003', 'CVE-2026-0001', 'CVE-2026-0002', 'CVE-2026-0004']);
  assert.equal(
    blocks[2],
    [
      'CVE-2026-0001  2026-11-28',
      '  廠商／產品：ExampleVendor / ExampleProduct',
      '  說明：Example product contains a flaw tracked as CVE-2026-0001.',
    ].join('\n'),
  );
  for (const block of blocks.slice(1)) {
    const lines = block.split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^CVE-\d{4}-\d+ {2}\d{4}-\d{2}-\d{2}$/);
    assert.match(lines[1], /^ {2}廠商／產品：.+ \/ .+$/);
    assert.match(lines[2], /^ {2}說明：.+$/);
  }
  assert.ok(blocks[1].startsWith(itemBlock('CVE-2026-0003', '2026-11-30', 'LongCorp', 'LongProduct')));
  assert.ok(out.endsWith('\n'));
});

test('TC-05 --days 3', async () => {
  const { code, out } = await run(['--days', '3']);
  assert.equal(code, 0);
  assert.match(out, /最近 3 天新增 3 筆（2026-11-28 ~ 2026-11-30，/);
  const ids = [...out.matchAll(/^(CVE-\d{4}-\d+)  /gm)].map((m) => m[1]);
  assert.deepEqual(ids, ['CVE-2026-0003', 'CVE-2026-0001', 'CVE-2026-0002']);
});

test('TC-06 --days=3', async () => {
  const withSpace = await run(['--days', '3']);
  const withEquals = await run(['--days=3']);
  assert.equal(withEquals.code, 0);
  assert.equal(withEquals.out, withSpace.out);
  assert.equal(withEquals.err, '');
});

test('TC-07 範圍內沒有項目', async () => {
  const body = JSON.stringify({
    catalogVersion: 'x',
    dateReleased: '2026-11-30T00:00:00.000Z',
    count: 1,
    vulnerabilities: [{ cveID: 'CVE-2020-0001', dateAdded: '2020-01-01' }],
  });
  const { code, out, err } = await run([], jsonFetch(body));
  assert.equal(code, 0);
  assert.equal(out, 'CISA KEV 最近 7 天沒有新增項目（2026-11-24 ~ 2026-11-30）。\n');
  assert.equal(err, '');
});

test('TC-08 略過 dateAdded 缺少或格式錯誤的項目', async () => {
  const { code, out, err } = await run(['--days', '3650']);
  assert.equal(code, 0);
  assert.equal(err, '');
  assert.ok(!out.includes('CVE-2026-0007'), '11/29/2026 格式錯誤');
  assert.ok(!out.includes('CVE-2026-0008'), '缺少 dateAdded');
  assert.match(out, /新增 6 筆/);
});

test('TC-09 --days 非法值回傳 2 且不發出請求', async () => {
  for (const value of ['0', '-1', 'abc', '1.5', '3651']) {
    const fetch = jsonFetch();
    const { code, out, err } = await run(['--days', value], fetch);
    assert.equal(code, 2, `--days ${value}`);
    assert.deepEqual(err.split('\n'), [
      `錯誤：--days 必須是 1 到 3650 的整數，收到 "${value}"`,
      USAGE,
      '',
    ]);
    assert.equal(out, '');
    assert.equal(fetch.calls, 0);
  }
});

test('TC-10 --days 沒有給值', async () => {
  const fetch = jsonFetch();
  const { code, out, err } = await run(['--days'], fetch);
  assert.equal(code, 2);
  assert.deepEqual(err.split('\n'), ['錯誤：--days 必須是 1 到 3650 的整數，收到 ""', USAGE, '']);
  assert.equal(out, '');
  assert.equal(fetch.calls, 0);
});

test('TC-11 未知參數', async () => {
  const fetch = jsonFetch();
  const { code, out, err } = await run(['--foo'], fetch);
  assert.equal(code, 2);
  assert.deepEqual(err.split('\n'), ['錯誤：不認識的參數 "--foo"', USAGE, '']);
  assert.equal(out, '');
  assert.equal(fetch.calls, 0);
});

async function assertFetchFailure({ fetch, message, code, status }) {
  const result = await run([], fetch);
  assert.equal(result.code, 1);
  assert.equal(result.err, `${message}\n`);
  assert.equal(result.out, '');

  await assert.rejects(fetchKev({ fetch }), (err) => {
    assert.ok(err instanceof KevFetchError);
    assert.equal(err.code, code);
    if (status !== undefined) assert.equal(err.status, status);
    return true;
  });
}

test('TC-12 連線錯誤', async () => {
  await assertFetchFailure({
    fetch: failingFetch(
      () => new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND www.cisa.gov') }),
    ),
    message: '錯誤：無法連線到 CISA KEV（getaddrinfo ENOTFOUND www.cisa.gov）',
    code: 'NETWORK',
  });
});

test('TC-13 逾時', async () => {
  await assertFetchFailure({
    fetch: failingFetch(() => new DOMException('The operation was aborted due to timeout', 'TimeoutError')),
    message: '錯誤：連線 CISA KEV 逾時（30 秒）',
    code: 'TIMEOUT',
  });
});

test('TC-14 HTTP 狀態不是 2xx', async () => {
  await assertFetchFailure({
    fetch: responseFetch(() => new Response('x', { status: 503 })),
    message: '錯誤：CISA KEV 回應 HTTP 503',
    code: 'HTTP',
    status: 503,
  });
});

test('TC-15 回應不是合法 JSON', async () => {
  await assertFetchFailure({
    fetch: responseFetch(() => new Response('<html>oops</html>', { status: 200 })),
    message: '錯誤：CISA KEV 回應不是有效的 JSON',
    code: 'PARSE',
  });
});

test('TC-16 缺少 vulnerabilities 陣列', async () => {
  await assertFetchFailure({
    fetch: responseFetch(() => new Response('{"catalogVersion":"x"}', { status: 200 })),
    message: '錯誤：CISA KEV 資料格式不符：缺少 vulnerabilities 陣列',
    code: 'FORMAT',
  });
});

test('cli: 不認識的參數保留原樣（含 =值 與位置參數）', async () => {
  assert.match((await run(['--foo=1'])).err, /^錯誤：不認識的參數 "--foo=1"\n/);
  assert.match((await run(['abc'])).err, /^錯誤：不認識的參數 "abc"\n/);
});

test('cli: 未知參數與合法 --days 前綴相同時，回報的是未知的那個', async () => {
  const cases = [
    [['--days', '7', '--day', '3'], '--day'],
    [['--days=7', '--day=3'], '--day=3'],
    [['--days', '7', '--d'], '--d'],
    [['--days', '30', '3'], '3'],
  ];
  for (const [argv, expected] of cases) {
    const { code, err } = await run(argv);
    assert.equal(code, 2, argv.join(' '));
    assert.equal(err.split('\n')[0], `錯誤：不認識的參數 "${expected}"`, argv.join(' '));
  }
});

test('cli: --days=-1 與 --days -1 都回報原值', async () => {
  assert.match((await run(['--days=-1'])).err, /收到 "-1"\n/);
  assert.match((await run(['--days', '-1'])).err, /收到 "-1"\n/);
});
