// 產生 dist/alerts.json 並複製 web/ 的網頁檔。依賴（fetch、現在時間、目錄、輸出串流）都由呼叫端注入。
import { cp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchErrorMessage } from './cli.mjs';
import { fetchKev, KevFetchError, KEV_URL } from './kev.mjs';
import { localToday, selectRecent } from './recent.mjs';

const DAYS = 30;
const SOURCE = 'CISA KEV';
const OUTPUT_NAME = 'alerts.json';
// 暫存檔放在同一個目錄，rename 才不會跨磁碟區；失敗時會清掉。
const TEMP_NAME = '.alerts.json.tmp';
const USAGE = '用法：node bin/build-site.mjs';

const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_USAGE = 2;

async function writeOutput({ outDir, webDir, payload }) {
  await mkdir(outDir, { recursive: true });
  await cp(webDir, outDir, { recursive: true });
  const tempPath = join(outDir, TEMP_NAME);
  try {
    await writeFile(tempPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    await rename(tempPath, join(outDir, OUTPUT_NAME));
  } catch (err) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw err;
  }
}

/**
 * @param {string[]} argv
 * @param {{ fetch: typeof globalThis.fetch, now: () => Date, outDir: string, webDir: string, stdout: { write(s: string): unknown }, stderr: { write(s: string): unknown } }} deps
 * @returns {Promise<number>} 結束碼
 */
export async function main(argv, { fetch, now, outDir, webDir, stdout, stderr }) {
  // 這個指令不收任何參數，第一個就是不認識的。
  if (argv.length > 0) {
    stderr.write(`錯誤：不認識的參數 "${argv[0]}"\n${USAGE}\n`);
    return EXIT_USAGE;
  }

  let kev;
  try {
    kev = await fetchKev({ fetch });
  } catch (err) {
    if (!(err instanceof KevFetchError)) throw err;
    stderr.write(`${fetchErrorMessage(err)}\n`);
    return EXIT_ERROR;
  }

  const generatedAt = now();
  const { from, to, items } = selectRecent(kev.vulnerabilities, {
    days: DAYS,
    today: localToday(generatedAt),
  });
  const payload = {
    source: SOURCE,
    sourceUrl: KEV_URL,
    catalogVersion: kev.catalogVersion ?? null,
    dateReleased: kev.dateReleased ?? null,
    generatedAt: generatedAt.toISOString(),
    days: DAYS,
    from,
    to,
    items,
  };

  try {
    await writeOutput({ outDir, webDir, payload });
  } catch (err) {
    stderr.write(`錯誤：無法寫入 dist/：${err?.message ?? String(err)}\n`);
    return EXIT_ERROR;
  }

  stdout.write(`已產生 dist/${OUTPUT_NAME}（${items.length} 筆，${from} 到 ${to}）\n`);
  return EXIT_OK;
}
