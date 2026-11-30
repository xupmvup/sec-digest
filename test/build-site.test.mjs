import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../src/build-site.mjs';
import { fetchErrorMessage } from '../src/cli.mjs';
import { KevFetchError, KEV_URL } from '../src/kev.mjs';
import { selectRecent } from '../src/recent.mjs';

const FIXTURE_TEXT = readFileSync(new URL('./fixtures/kev-fixture.json', import.meta.url), 'utf8');
const FEED = JSON.parse(FIXTURE_TEXT);
const NOW = new Date(2026, 10, 30, 11, 40);
const WEB_FILES = { 'index.html': '<!doctype html><title>t</title>\n', 'app.mjs': 'export {};\n' };

function sink() {
  return {
    text: '',
    write(s) {
      this.text += s;
    },
  };
}

async function setup(t, { fetch = async () => new Response(FIXTURE_TEXT) } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'sec-digest-build-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const webDir = join(root, 'web');
  await mkdir(webDir);
  for (const [name, content] of Object.entries(WEB_FILES)) await writeFile(join(webDir, name), content);
  const outDir = join(root, 'out', 'dist');
  const stdout = sink();
  const stderr = sink();
  return { root, webDir, outDir, stdout, stderr, deps: { fetch, now: () => NOW, outDir, webDir, stdout, stderr } };
}

async function seedOld(outDir) {
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'alerts.json'), 'OLD');
}

async function assertUntouched(outDir) {
  assert.deepEqual(await readdir(outDir), ['alerts.json']);
  assert.equal(await readFile(join(outDir, 'alerts.json'), 'utf8'), 'OLD');
}

test('TC-01 產生成功：alerts.json 結構、items、複製網頁檔與 stdout', async (t) => {
  const { outDir, webDir, stdout, stderr, deps } = await setup(t);
  assert.equal(await main([], deps), 0);
  assert.equal(stderr.text, '');

  const payload = JSON.parse(await readFile(join(outDir, 'alerts.json'), 'utf8'));
  const expected = selectRecent(FEED.vulnerabilities, { days: 30, today: '2026-11-30' });
  assert.equal(payload.source, 'CISA KEV');
  assert.equal(payload.sourceUrl, KEV_URL);
  assert.equal(payload.days, 30);
  assert.equal(payload.from, '2026-11-01');
  assert.equal(payload.to, '2026-11-30');
  assert.equal(payload.generatedAt, NOW.toISOString());
  assert.equal(payload.catalogVersion, FEED.catalogVersion);
  assert.equal(payload.dateReleased, FEED.dateReleased);
  assert.deepEqual(payload.items, expected.items);
  assert.ok(payload.items.length > 0);

  for (const name of await readdir(webDir)) {
    assert.equal(await readFile(join(outDir, name), 'utf8'), await readFile(join(webDir, name), 'utf8'));
  }
  assert.equal(stdout.text, `已產生 dist/alerts.json（${payload.items.length} 筆，2026-11-01 到 2026-11-30）\n`);
});

test('TC-02 0 筆也是成功：items 為空陣列', async (t) => {
  const feed = { ...FEED, vulnerabilities: FEED.vulnerabilities.map((v) => ({ ...v, dateAdded: '2025-01-01' })) };
  const { outDir, stdout, deps } = await setup(t, { fetch: async () => new Response(JSON.stringify(feed)) });
  assert.equal(await main([], deps), 0);
  const payload = JSON.parse(await readFile(join(outDir, 'alerts.json'), 'utf8'));
  assert.deepEqual(payload.items, []);
  assert.equal(stdout.text, '已產生 dist/alerts.json（0 筆，2026-11-01 到 2026-11-30）\n');
});

test('TC-03 NETWORK 失敗：不覆蓋、不新增檔案', async (t) => {
  const { outDir, stderr, stdout, deps } = await setup(t, {
    fetch: async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    },
  });
  await seedOld(outDir);
  assert.equal(await main([], deps), 1);
  const expected = fetchErrorMessage(new KevFetchError('NETWORK', 'ECONNREFUSED'));
  assert.equal(stderr.text, `${expected}\n`);
  assert.equal(stdout.text, '');
  await assertUntouched(outDir);
});

test('TC-04 HTTP 500 失敗：不覆蓋', async (t) => {
  const { outDir, stderr, deps } = await setup(t, {
    fetch: async () => new Response('x', { status: 500 }),
  });
  await seedOld(outDir);
  assert.equal(await main([], deps), 1);
  const expected = fetchErrorMessage(new KevFetchError('HTTP', 'HTTP 500', { status: 500 }));
  assert.equal(stderr.text, `${expected}\n`);
  await assertUntouched(outDir);
});

test('TC-05 FORMAT 失敗：不覆蓋', async (t) => {
  const { outDir, stderr, deps } = await setup(t, {
    fetch: async () => new Response('{"foo":1}'),
  });
  await seedOld(outDir);
  assert.equal(await main([], deps), 1);
  const expected = fetchErrorMessage(new KevFetchError('FORMAT', 'missing vulnerabilities array'));
  assert.equal(stderr.text, `${expected}\n`);
  await assertUntouched(outDir);
});

test('TC-06 dist 不存在時自動建立，不留暫存檔', async (t) => {
  const { outDir, webDir, deps } = await setup(t);
  assert.equal(await main([], deps), 0);
  const names = (await readdir(outDir)).sort();
  assert.deepEqual(names, ['alerts.json', ...(await readdir(webDir))].sort());
});

test('TC-07 outDir 是檔案時寫檔失敗，檔案內容不變', async (t) => {
  const { root, stderr, stdout, deps } = await setup(t);
  const filePath = join(root, 'not-a-dir');
  await writeFile(filePath, 'KEEP');
  assert.equal(await main([], { ...deps, outDir: filePath }), 1);
  assert.ok(stderr.text.startsWith('錯誤：無法寫入 dist/：'), stderr.text);
  assert.equal(stdout.text, '');
  assert.equal(await readFile(filePath, 'utf8'), 'KEEP');
});

test('TC-08 不收參數：用法錯誤、不發請求、不建立 dist', async (t) => {
  let calls = 0;
  const { outDir, stderr, deps } = await setup(t, {
    fetch: async () => {
      calls += 1;
      return new Response(FIXTURE_TEXT);
    },
  });
  assert.equal(await main(['--days', '7'], deps), 2);
  assert.deepEqual(stderr.text.split('\n'), ['錯誤：不認識的參數 "--days"', '用法：node bin/build-site.mjs', '']);
  assert.equal(calls, 0);
  await assert.rejects(readdir(outDir), { code: 'ENOENT' });
});
