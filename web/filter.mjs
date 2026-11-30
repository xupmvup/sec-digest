// 清單的搜尋與資料檢查。純函式，瀏覽器和 Node 測試共用，不碰畫面。

const SEARCH_FIELDS = ['cveID', 'vendorProject', 'product'];

/** 關鍵字去掉前後空白、不分大小寫；cveID、vendorProject、product 任一欄包含整串文字就算符合。 */
export function filterItems(items, query) {
  const needle = String(query ?? '').trim().toLowerCase();
  if (needle === '') return [...items];
  return items.filter((item) =>
    SEARCH_FIELDS.some((field) => {
      const value = item?.[field];
      return typeof value === 'string' && value.toLowerCase().includes(needle);
    }),
  );
}

/** alerts.json 的內容要是物件，而且 items 是陣列。 */
export function isValidPayload(data) {
  return data !== null && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.items);
}
