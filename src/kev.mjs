// 抓取 CISA KEV feed 並檢查最外層結構。只回傳純資料或丟出 KevFetchError，不碰輸出層。

export const KEV_URL =
  'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';

export const DEFAULT_TIMEOUT_MS = 30000;

export class KevFetchError extends Error {
  /**
   * @param {'NETWORK'|'TIMEOUT'|'HTTP'|'PARSE'|'FORMAT'} code
   * @param {string} message 原因（簡短描述，不含前綴）
   * @param {{ status?: number, cause?: unknown }} [options]
   */
  constructor(code, message, { status, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'KevFetchError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

function isTimeout(err) {
  return err?.name === 'TimeoutError' || err?.cause?.name === 'TimeoutError';
}

// Node 的 fetch 把真正原因放在 cause；連線被拒時 cause 可能沒有 message，只有 code。
function networkReason(err) {
  return err?.cause?.message || err?.cause?.code || err?.message || String(err);
}

function toTransportError(err) {
  if (isTimeout(err)) return new KevFetchError('TIMEOUT', 'timeout', { cause: err });
  return new KevFetchError('NETWORK', networkReason(err), { cause: err });
}

/**
 * @returns {Promise<{ catalogVersion: string|undefined, dateReleased: string|undefined, vulnerabilities: object[] }>}
 */
export async function fetchKev({
  url = KEV_URL,
  fetch = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const signal = AbortSignal.timeout(timeoutMs);

  let response;
  let text;
  try {
    response = await fetch(url, { signal, headers: { accept: 'application/json' } });
    if (!response.ok) {
      throw new KevFetchError('HTTP', `HTTP ${response.status}`, { status: response.status });
    }
    // 逾時計時器也涵蓋讀取內容的階段，所以讀取失敗要用同一套分類。
    text = await response.text();
  } catch (err) {
    if (err instanceof KevFetchError) throw err;
    throw toTransportError(err);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new KevFetchError('PARSE', 'invalid JSON', { cause: err });
  }

  if (data === null || typeof data !== 'object' || !Array.isArray(data.vulnerabilities)) {
    throw new KevFetchError('FORMAT', 'missing vulnerabilities array');
  }

  return {
    catalogVersion: data.catalogVersion,
    dateReleased: data.dateReleased,
    vulnerabilities: data.vulnerabilities,
  };
}
