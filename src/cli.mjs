import { parseArgs } from 'node:util';
import { fetchKev, KevFetchError } from './kev.mjs';
import { localToday, selectRecent } from './recent.mjs';
import { formatText } from './format-text.mjs';

const DEFAULT_DAYS = 7;
const MIN_DAYS = 1;
const MAX_DAYS = 3650;
const TIMEOUT_SECONDS = 30;
const USAGE = '用法：node bin/sec-digest.mjs [--days <天數>]';

const EXIT_OK = 0;
const EXIT_FETCH_ERROR = 1;
const EXIT_USAGE = 2;

class UsageError extends Error {}

function invalidDays(raw) {
  return new UsageError(`錯誤：--days 必須是 ${MIN_DAYS} 到 ${MAX_DAYS} 的整數，收到 "${raw}"`);
}

function parseDays(raw) {
  if (raw === undefined) return DEFAULT_DAYS;
  const days = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(days) || days < MIN_DAYS || days > MAX_DAYS) throw invalidDays(raw);
  return days;
}

function parseCli(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: { days: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    }));
  } catch (err) {
    switch (err.code) {
      case 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE': {
        // 沒給值，或值以 - 開頭（例如 `--days -1`）：回報使用者實際打的那個值。
        const at = argv.lastIndexOf('--days');
        throw invalidDays(at >= 0 ? (argv[at + 1] ?? '') : '');
      }
      case 'ERR_PARSE_ARGS_UNKNOWN_OPTION':
      case 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL': {
        const token = /'([^']*)'/.exec(err.message)?.[1] ?? '';
        // 完全相等或 `token=值`；只比前綴會誤選到前面的合法 --days。
        const original =
          argv.find((arg) => token !== '' && (arg === token || arg.startsWith(`${token}=`))) ?? token;
        throw new UsageError(`錯誤：不認識的參數 "${original}"`);
      }
      default:
        throw err;
    }
  }
  return { days: parseDays(values.days) };
}

export function fetchErrorMessage(err) {
  switch (err.code) {
    case 'NETWORK':
      return `錯誤：無法連線到 CISA KEV（${err.message}）`;
    case 'TIMEOUT':
      return `錯誤：連線 CISA KEV 逾時（${TIMEOUT_SECONDS} 秒）`;
    case 'HTTP':
      return `錯誤：CISA KEV 回應 HTTP ${err.status}`;
    case 'PARSE':
      return '錯誤：CISA KEV 回應不是有效的 JSON';
    case 'FORMAT':
      return '錯誤：CISA KEV 資料格式不符：缺少 vulnerabilities 陣列';
    default:
      return `錯誤：CISA KEV 抓取失敗（${err.message}）`;
  }
}

/**
 * @param {string[]} argv
 * @param {{ fetch: typeof globalThis.fetch, now: () => Date, stdout: { write(s: string): unknown }, stderr: { write(s: string): unknown } }} deps
 * @returns {Promise<number>} 結束碼
 */
export async function main(argv, { fetch, now, stdout, stderr }) {
  let days;
  try {
    ({ days } = parseCli(argv));
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    stderr.write(`${err.message}\n${USAGE}\n`);
    return EXIT_USAGE;
  }

  let kev;
  try {
    kev = await fetchKev({ fetch });
  } catch (err) {
    if (!(err instanceof KevFetchError)) throw err;
    stderr.write(`${fetchErrorMessage(err)}\n`);
    return EXIT_FETCH_ERROR;
  }

  const { from, to, items } = selectRecent(kev.vulnerabilities, {
    days,
    today: localToday(now()),
  });
  stdout.write(`${formatText({ days, from, to, catalogVersion: kev.catalogVersion, items })}\n`);
  return EXIT_OK;
}
