// 課名／文字正規化：前端、後端與引擎共用的純函式，不碰檔案系統。
/**
 * NFKC（全形英數／標點與相容字元轉標準形）後移除所有空白。
 * AIS 與檢核表的「微積分（上）」與「微積分(上)」必須視為同一門課。
 */
export function normalizeCourseName(raw: string): string {
  return raw.normalize('NFKC').replace(/[\s\u3000]/g, '').trim()
}

/** 字元層編輯距離；課名相似度與領域容錯共用。 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]
}
