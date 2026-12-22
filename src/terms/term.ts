// 學期代碼（I3 R7）：`115-1` 上學期、`115-2` 下學期、`115-3` 暑期、`115-4` 寒假。
export type TermSeason = '1' | '2' | '3' | '4'

const TERM_PATTERN = /^(\d{3})-([1-4])$/

export const TERM_LABELS: Record<TermSeason, string> = {
  '1': '上學期',
  '2': '下學期',
  '3': '暑期',
  '4': '寒假',
}

export function isValidTerm(value: unknown): value is string {
  return typeof value === 'string' && TERM_PATTERN.test(value)
}

export function termLabel(value: string): string | null {
  if (!isValidTerm(value)) return null
  return TERM_LABELS[value.slice(4) as TermSeason]
}

/** `115-1（上學期）`；非法代碼原樣回傳，不猜。 */
export function formatTerm(value: string): string {
  const label = termLabel(value)
  return label ? `${value}（${label}）` : value
}

/** 先比學年再比學期（1→4），暑修／寒假視為該學年較晚的學期。 */
export function compareTerms(left: string, right: string): number {
  const a = TERM_PATTERN.exec(left)
  const b = TERM_PATTERN.exec(right)
  if (a && b) {
    const yearDiff = Number(a[1]) - Number(b[1])
    return yearDiff !== 0 ? yearDiff : Number(a[2]) - Number(b[2])
  }
  return left.localeCompare(right)
}
