// 本機預覽伺服器：只綁定 127.0.0.1，提供 dist/ 的靜態檔。依賴（目錄、輸出串流）都由呼叫端注入。
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

export const HOST = '127.0.0.1';
const DEFAULT_PORT = 8080;
const MIN_PORT = 1;
const MAX_PORT = 65535;
const USAGE = '用法：node bin/serve.mjs [--port <埠號>]';

const EXIT_ERROR = 1;
const EXIT_USAGE = 2;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};
const FALLBACK_CONTENT_TYPE = 'application/octet-stream';

class UsageError extends Error {}

function invalidPort(raw) {
  return new UsageError(
    `錯誤：--port 必須是 ${MIN_PORT} 到 ${MAX_PORT} 的整數，收到 "${raw}"`,
  );
}

function parsePort(raw, fallback) {
  if (raw === undefined) return fallback;
  const port = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) throw invalidPort(raw);
  return port;
}

function parseCli(argv, defaultPort) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: { port: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (err) {
    switch (err.code) {
      case 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE': {
        // 沒給值，或值以 - 開頭：回報使用者實際打的那個值。
        const at = argv.lastIndexOf('--port');
        throw invalidPort(at >= 0 ? (argv[at + 1] ?? '') : '');
      }
      case 'ERR_PARSE_ARGS_UNKNOWN_OPTION':
      case 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL': {
        const token = /'([^']*)'/.exec(err.message)?.[1] ?? '';
        const original =
          argv.find((arg) => token !== '' && (arg === token || arg.startsWith(`${token}=`))) ?? token;
        throw new UsageError(`錯誤：不認識的參數 "${original}"`);
      }
      default:
        throw err;
    }
  }
  return { port: parsePort(values.port, defaultPort) };
}

function send(res, status, headers, body) {
  res.writeHead(status, { 'cache-control': 'no-store', ...headers });
  res.end(body);
}

function sendText(res, status, text, headers = {}) {
  send(res, status, { 'content-type': 'text/plain; charset=utf-8', ...headers }, text);
}

// 先解碼再確認結果仍在 root 底下；解碼失敗或含空字元一律視為找不到。
function resolveFile(root, rawUrl) {
  const rawPath = rawUrl.split(/[?#]/, 1)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || !decoded.startsWith('/')) return null;
  const target = resolve(root, `.${decoded}`);
  if (target !== root && !target.startsWith(root + sep)) return null;
  return target;
}

function createHandler(root) {
  const rootPath = resolve(root);
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed', { allow: 'GET, HEAD' });
      return;
    }
    try {
      let file = resolveFile(rootPath, req.url ?? '/');
      if (file !== null && (await stat(file)).isDirectory()) file = resolve(file, 'index.html');
      if (file === null) {
        sendText(res, 404, 'Not Found');
        return;
      }
      const body = await readFile(file);
      const headers = {
        'content-type': CONTENT_TYPES[extname(file).toLowerCase()] ?? FALLBACK_CONTENT_TYPE,
        'content-length': body.length,
      };
      send(res, 200, headers, req.method === 'HEAD' ? undefined : body);
    } catch {
      sendText(res, 404, 'Not Found');
    }
  };
}

/**
 * 啟動伺服器，listen 成功後 resolve；listen 失敗（例如埠號被占用）時 reject。
 * @param {{ root: string, port?: number, host?: string }} options port 0 由系統挑一個空的埠
 * @returns {Promise<import('node:http').Server>}
 */
export function startServer({ root, port = DEFAULT_PORT, host = HOST }) {
  const server = createServer(createHandler(root));
  return new Promise((resolveStart, rejectStart) => {
    server.once('error', rejectStart);
    server.listen(port, host, () => {
      server.off('error', rejectStart);
      resolveStart(server);
    });
  });
}

/**
 * 啟動成功後，要等伺服器關閉才 resolve，程序因此持續執行；錯誤則立即 resolve 結束碼。
 * @param {string[]} argv
 * @param {{ root: string, stdout: { write(s: string): unknown }, stderr: { write(s: string): unknown }, defaultPort?: number, onListening?: (server: import('node:http').Server) => void }} deps
 *   defaultPort 與 onListening 給測試用：前者可設 0，後者拿到 server 才能關閉它。
 * @returns {Promise<number>} 結束碼
 */
export async function main(argv, { root, stdout, stderr, defaultPort = DEFAULT_PORT, onListening }) {
  let port;
  try {
    ({ port } = parseCli(argv, defaultPort));
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    stderr.write(`${err.message}\n${USAGE}\n`);
    return EXIT_USAGE;
  }

  const rootStat = await stat(root).catch(() => null);
  if (rootStat === null || !rootStat.isDirectory()) {
    stderr.write('錯誤：找不到 dist/，請先執行 node bin/build-site.mjs\n');
    return EXIT_ERROR;
  }

  let server;
  try {
    server = await startServer({ root, port });
  } catch (err) {
    if (err?.code === 'EADDRINUSE') {
      stderr.write(`錯誤：埠號 ${port} 已被使用\n`);
    } else {
      stderr.write(`錯誤：無法啟動預覽伺服器（${err?.message ?? String(err)}）\n`);
    }
    return EXIT_ERROR;
  }

  stdout.write(`本機預覽：http://${HOST}:${server.address().port}/\n`);
  const closed = new Promise((resolveClosed) => server.once('close', resolveClosed));
  onListening?.(server);
  await closed;
  return 0;
}
