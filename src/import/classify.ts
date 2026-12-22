// AI 分類結果（unidays.classify/v1）驗證：只接受現有分類 id，不確定必須是 null。
import type { RuleDefinition } from '../rules/types'

export const CLASSIFY_SCHEMA = 'unidays.classify/v1'

export interface ClassifiedItem {
  key: string
  categoryId: string | null
  tags: string[]
}

export interface ClassifyProblem {
  item: number | null
  message: string
}

export type ClassifyParseResult =
  | { ok: true; items: ClassifiedItem[]; unknownKeys: string[] }
  | { ok: false; problems: ClassifyProblem[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function extractJsonBlock(text: string): string {
  const fenced = [...text.matchAll(/```(?:json)?\s*\n?([\s\S]*?)```/gi)]
  const last = fenced.length > 0 ? fenced[fenced.length - 1] : null
  return (last?.[1] ?? text).trim()
}

export function parseClassificationResult(
  textOrValue: unknown,
  rule: Pick<RuleDefinition, 'categories'>,
  knownKeys?: readonly string[],
): ClassifyParseResult {
  let value: unknown = textOrValue
  if (typeof textOrValue === 'string') {
    try {
      value = JSON.parse(extractJsonBlock(textOrValue)) as unknown
    } catch {
      return { ok: false, problems: [{ item: null, message: '不是合法的 JSON（請貼上 AI 輸出的 JSON code block）' }] }
    }
  }
  if (!isRecord(value)) return { ok: false, problems: [{ item: null, message: '最外層必須是 JSON 物件' }] }
  if (value.schema !== CLASSIFY_SCHEMA) {
    return { ok: false, problems: [{ item: null, message: `schema 必須是 ${CLASSIFY_SCHEMA}` }] }
  }
  if (!Array.isArray(value.items)) {
    return { ok: false, problems: [{ item: null, message: 'items 必須是陣列' }] }
  }
  const categoryIds = new Set(rule.categories.map((category) => category.id))
  const allowedKeys = knownKeys ? new Set(knownKeys) : null
  const problems: ClassifyProblem[] = []
  const items: ClassifiedItem[] = []
  const seen = new Set<string>()
  const unknownKeys: string[] = []
  value.items.forEach((raw, index) => {
    if (!isRecord(raw)) {
      problems.push({ item: index + 1, message: '必須是物件' })
      return
    }
    const key = typeof raw.key === 'string' ? raw.key.trim() : ''
    if (!key) {
      problems.push({ item: index + 1, message: '缺少 key' })
      return
    }
    if (seen.has(key)) {
      problems.push({ item: index + 1, message: `重複的 key：${key}` })
      return
    }
    if (allowedKeys && !allowedKeys.has(key)) {
      unknownKeys.push(key)
      return
    }
    let categoryId: string | null = null
    if (raw.categoryId !== undefined && raw.categoryId !== null && raw.categoryId !== '') {
      if (typeof raw.categoryId !== 'string' || !categoryIds.has(raw.categoryId)) {
        problems.push({ item: index + 1, message: `分類 ${String(raw.categoryId)} 不存在於目前規則` })
        return
      }
      categoryId = raw.categoryId
    }
    const tags: string[] = []
    if (raw.tags !== undefined) {
      if (!Array.isArray(raw.tags) || !raw.tags.every((tag) => typeof tag === 'string')) {
        problems.push({ item: index + 1, message: 'tags 必須是字串陣列' })
        return
      }
      for (const tag of raw.tags as string[]) {
        const trimmed = tag.trim()
        if (trimmed && !tags.includes(trimmed)) tags.push(trimmed.slice(0, 60))
      }
    }
    seen.add(key)
    items.push({ key, categoryId, tags })
  })
  if (problems.length > 0) return { ok: false, problems }
  return { ok: true, items, unknownKeys }
}
