// 規劃驗證器：先修、衝堂、開課學期與每學期學分。
// 獨立於畢業檢核引擎；只有在課程主檔有資料時才有意義。
import type { PlanItemInput, RuleAdvanced } from './types'

export interface CatalogOffering {
  offeringId: string
  courseCode: string
  term: string
  section?: string | null
  credits?: number | null
  instructors?: readonly string[]
  meetingSlots?: ReadonlyArray<{ weekday?: number; periodCode?: string; room?: string | null }>
}

export interface CatalogPrerequisite {
  courseCode: string
  prerequisiteTextZh?: string | null
  prerequisiteCodes?: readonly string[]
}

export interface PlanValidationCheck {
  id: string
  kind: 'termCredits' | 'prerequisite' | 'conflict' | 'offering' | 'term'
  ok: boolean
  message: string
  itemIds?: string[]
}

export interface PlanValidationResult {
  available: boolean
  note?: string
  checks: PlanValidationCheck[]
}

export interface PlanValidatorInput {
  items: readonly PlanItemInput[]
  offerings?: readonly CatalogOffering[]
  prerequisites?: readonly CatalogPrerequisite[]
  termCredits?: RuleAdvanced['termCredits']
}

function norm(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKC').replace(/\s+/g, '').toUpperCase()
}

function periodRange(periodCode: string): number[] {
  const tokens = periodCode.split(/[^0-9A-Za-z]+/).filter(Boolean)
  const digits = tokens.filter((token) => /^\d+$/.test(token)).map(Number)
  if (digits.length === 0) return []
  if (digits.length === 1) return [digits[0]]
  const start = Math.min(...digits)
  const end = Math.max(...digits)
  const result: number[] = []
  for (let value = start; value <= end; value += 1) result.push(value)
  return result
}

export function validatePlan(input: PlanValidatorInput): PlanValidationResult {
  const offerings = input.offerings ?? []
  const prerequisites = input.prerequisites ?? []
  const checks: PlanValidationCheck[] = []
  const hasCatalog = offerings.length > 0 || prerequisites.length > 0

  // 每學期學分：不需要課程主檔也能檢查。
  const byTerm = new Map<string, { credits: number; items: PlanItemInput[] }>()
  for (const item of input.items) {
    const entry = byTerm.get(item.term) ?? { credits: 0, items: [] }
    entry.credits += Number.isFinite(item.credits) ? item.credits : 0
    entry.items.push(item)
    byTerm.set(item.term, entry)
  }
  for (const [term, entry] of byTerm) {
    const min = input.termCredits?.min
    const max = input.termCredits?.max
    const tooLow = min !== undefined && entry.credits < min
    const tooHigh = max !== undefined && entry.credits > max
    if (tooLow || tooHigh) {
      const range = [min !== undefined ? `至少 ${min}` : '', max !== undefined ? `至多 ${max}` : ''].filter(Boolean).join('、')
      checks.push({
        id: `termCredits:${term}`,
        kind: 'termCredits',
        ok: false,
        message: `學期 ${term} 規劃 ${entry.credits} 學分，需${range} 學分。`,
        itemIds: entry.items.map((item, index) => item.id ?? `item-${index}`),
      })
    }
  }

  if (!hasCatalog) {
    return {
      available: false,
      note:
        checks.length > 0
          ? '目前沒有課程主檔（開課、先修資料）；已檢查每學期學分並發現問題。'
          : '目前沒有課程主檔（開課、先修資料）；已檢查每學期學分，沒有發現問題。',
      checks,
    }
  }

  // 開課學期：有填課號且主檔有該課號開課資料時，檢查該學期是否開課。
  const offeringTerms = new Map<string, Set<string>>()
  for (const offering of offerings) {
    const code = norm(offering.courseCode)
    const terms = offeringTerms.get(code) ?? new Set<string>()
    terms.add(offering.term)
    offeringTerms.set(code, terms)
  }
  for (const item of input.items) {
    if (!item.code) continue
    const terms = offeringTerms.get(norm(item.code))
    if (terms && !terms.has(item.term)) {
      checks.push({
        id: `term:${item.id ?? item.code}:${item.term}`,
        kind: 'term',
        ok: false,
        message: `「${item.name}」在 ${item.term} 沒有開課資料（主檔開課學期：${[...terms].sort().join('、') || '無'}）。`,
        itemIds: [item.id ?? item.code],
      })
    }
  }

  // 先修：主檔有先修課號清單時，檢查已通過/修課中/規劃中的課程是否涵蓋。
  const prereqByCode = new Map<string, CatalogPrerequisite>()
  for (const prerequisite of prerequisites) prereqByCode.set(norm(prerequisite.courseCode), prerequisite)
  const knownCodes = new Set(input.items.map((item) => norm(item.code)).filter(Boolean))
  for (const item of input.items) {
    if (!item.code) continue
    const prereq = prereqByCode.get(norm(item.code))
    if (!prereq?.prerequisiteCodes?.length) continue
    const missing = prereq.prerequisiteCodes.filter((code) => !knownCodes.has(norm(code)))
    if (missing.length > 0) {
      checks.push({
        id: `prerequisite:${item.id ?? item.code}`,
        kind: 'prerequisite',
        ok: false,
        message: `「${item.name}」有未滿足的先修課號：${missing.join('、')}（規劃或已修清單中沒有）。`,
        itemIds: [item.id ?? item.code],
      })
    }
  }

  // 衝堂：同一天同一節有兩門以上課程。
  const slotMap = new Map<string, Array<{ item: PlanItemInput; label: string }>>()
  for (const item of input.items) {
    for (const slot of item.meetingSlots ?? []) {
      const weekday = typeof slot.weekday === 'number' ? slot.weekday : null
      if (weekday === null || typeof slot.periodCode !== 'string') continue
      for (const period of periodRange(slot.periodCode)) {
        const key = `${weekday}:${period}`
        const list = slotMap.get(key) ?? []
        list.push({ item, label: `週${weekday} 第 ${period} 節` })
        slotMap.set(key, list)
      }
    }
  }
  const checkedPairs = new Set<string>()
  for (const list of slotMap.values()) {
    const ids = [...new Set(list.map((entry) => entry.item.id ?? entry.item.code ?? entry.item.name))]
    if (ids.length < 2) continue
    const pairKey = ids.sort().join('|')
    if (checkedPairs.has(pairKey)) continue
    checkedPairs.add(pairKey)
    const names = [...new Set(list.map((entry) => `「${entry.item.name}」`))].join('、')
    checks.push({
      id: `conflict:${pairKey}`,
      kind: 'conflict',
      ok: false,
      message: `衝堂：${names} 在 ${list[0]?.label ?? '同一時段'} 重疊。`,
      itemIds: ids,
    })
  }

  return { available: true, checks }
}
