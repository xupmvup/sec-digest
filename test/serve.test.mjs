import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, startServer } from '../src/serve.mjs';

const FILES = {
  'index.html': '<!doctype html><title>t</title>\n',
  'style.css': 'body { margin: 0; }\n',
  'app.mjs': 'export const a = 1;\n',
  'alerts.json': '{"items":[]}\n',
};
const SECRET = 'TOP-SECRET-CONTENT';

function sink() {
  return {
    text: '',
    write(s) {
      this.text += s;
    },
  };
}

async function setupRoot(t) {
  const parent = await mkdtemp(join(tmpdir(), 'sec-digest-serve-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, 'dist');
  await mkdir(root);
  for (const [name, content] of Object.entries(FILES)) await writeFile(join(root, name), content);
  await writeFile(join(parent, 'secret.txt'), SECRET);
  return { parent, root };
}

async function startOn(t, root) {
  const server = await startServer({ root, port: 0 });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

// fetch 會先正規化 /../，要測原始路徑所以直接用 node:http 送。
function rawRequest(base, method, rawPath) {
  const url = new URL(base);
  return new Promise((resolve, reject) => {
    const req = request({ host: url.hostname, port: url.port, method, path: rawPath }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('TC-12 伺服器回應 200、Content-Type 與內容，HEAD 沒有 body', async (t) => {
  const { root } = await setupRoot(t);
  const { base } = await startOn(t, root);
  const cases = [
    ['/', 'index.html', 'text/html; charset=utf-8'],
    ['/style.css', 'style.css', 'text/css; charset=utf-8'],
    ['/app.mjs', 'app.mjs', 'text/javascript; charset=utf-8'],
    ['/alerts.json', 'alerts.json', 'application/json; charset=utf-8'],
  ];
  for (const [path, file, type] of cases) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('content-type'), type, path);
    assert.equal(await res.text(), FILES[file], path);
  }
  const head = await fetch(`${base}/`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await head.text(), '');
});

test('TC-13 不存在與路徑穿越都回 404，且不洩漏檔案內容', async (t) => {
  const { root } = await setupRoot(t);
  const { base } = await startOn(t, root);
  for (const path of ['/missing.html', '/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt']) {
    const res = await rawRequest(base, 'GET', path);
    assert.equal(res.status, 404, path);
    assert.ok(!res.body.includes(SECRET), path);
  }
});

test('TC-14 POST、PUT 回 405', async (t) => {
  const { root } = await setupRoot(t);
  const { base } = await startOn(t, root);
  assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/alerts.json`, { method: 'PUT', body: 'x' })).status, 405);
});

test('TC-15 參數錯誤：--port 不合法與未知參數', async () => {
  const usage = '用法：node bin/serve.mjs [--port <埠號>]';
  for (const raw of ['abc', '0', '70000']) {
    const stderr = sink();
    const code = await main(['--port', raw], { root: '.', stdout: sink(), stderr });
    assert.equal(code, 2, raw);
    assert.deepEqual(
      stderr.text.split('\n'),
      [`錯誤：--port 必須是 1 到 65535 的整數，收到 "${raw}"`, usage, ''],
      raw,
    );
  }
  const stderr = sink();
  assert.equal(await main(['--host', 'x'], { root: '.', stdout: sink(), stderr }), 2);
  assert.deepEqual(stderr.text.split('\n'), ['錯誤：不認識的參數 "--host"', usage, '']);
});

test('TC-16 dist 不存在時回報並結束碼 1', async (t) => {
  const { parent } = await setupRoot(t);
  const stderr = sink();
  const code = await main([], { root: join(parent, 'nope'), stdout: sink(), stderr });
  assert.equal(code, 1);
  assert.equal(stderr.text, '錯誤：找不到 dist/，請先執行 node bin/build-site.mjs\n');
});

test('TC-17 埠號被占用時回報並結束碼 1', async (t) => {
  const { root } = await setupRoot(t);
  const blocker = createServer();
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => blocker.close(resolve)));
  const { port } = blocker.address();
  const stderr = sink();
  const code = await main(['--port', String(port)], { root, stdout: sink(), stderr });
  assert.equal(code, 1);
  assert.equal(stderr.text, `錯誤：埠號 ${port} 已被使用\n`);
});

test('TC-18 只綁 127.0.0.1，成功時印出預覽網址', async (t) => {
  const { root } = await setupRoot(t);
  const direct = await startOn(t, root);
  assert.equal(direct.server.address().address, '127.0.0.1');

  const stdout = sink();
  const stderr = sink();
  let onListening;
  const listening = new Promise((resolve) => {
    onListening = resolve;
  });
  const done = main([], { root, stdout, stderr, defaultPort: 0, onListening });
  const server = await listening;
  assert.equal(server.address().address, '127.0.0.1');
  assert.equal(stdout.text, `本機預覽：http://127.0.0.1:${server.address().port}/\n`);
  assert.equal(stderr.text, '');
  server.close();
  assert.equal(await done, 0);
});
