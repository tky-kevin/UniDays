// 匯入預覽：比對現有 records，標出新增／更新／重複／無效；缺學分一律要求補填。
import type { ImportItem, ImportPayload } from './schema'

export interface ExistingRecord {
  recordKey?: string | null
  courseCode: string | null
  courseName: string
  credits: number | null
  score?: number | null
  grade?: string | null
  outcome?: string | null
  term: string | null
  status?: string | null
}

export type PreviewAction = 'add' | 'update' | 'duplicate' | 'invalid'

export interface PreviewEntry {
  index: number
  action: PreviewAction
  reason: string | null
  item: ImportItem
  existingKey?: string | null
}

export interface ImportPreview {
  entries: PreviewEntry[]
  counts: Record<PreviewAction, number>
}

function keyFor(record: {
  courseCode: string | null
  courseName: string
  credits: number | null
  term: string | null
}): string {
  const code = record.courseCode?.trim().toUpperCase()
  const term = record.term ?? ''
  return code ? `${code}|${term}` : `${record.courseName.trim().toLowerCase()}|${record.credits ?? ''}|${term}`
}

export function recordKey(record: {
  courseCode: string | null
  courseName: string
  credits: number | null
  term: string | null
}): string {
  return keyFor(record)
}

export function buildImportPreview(payload: ImportPayload, existing: readonly ExistingRecord[]): ImportPreview {
  const existingByKey = new Map(existing.map((record) => [recordKey(record), record]))
  const seen = new Set<string>()
  const entries: PreviewEntry[] = payload.items.map((item, index) => {
    if (!item.courseName) return { index, action: 'invalid', reason: '缺少課名', item }
    if (item.credits === null || !Number.isFinite(item.credits)) {
      return { index, action: 'invalid', reason: '缺少學分，請補填', item }
    }
    const key = recordKey({ ...item, term: item.term ?? payload.term })
    if (seen.has(key)) return { index, action: 'duplicate', reason: '同一批次重複', item }
    seen.add(key)
    const match = existingByKey.get(key)
    if (!match) return { index, action: 'add', reason: null, item, existingKey: null }
    const changes: string[] = []
    if (match.courseName !== item.courseName) changes.push(`課名 ${match.courseName} → ${item.courseName}`)
    if (match.credits !== item.credits) changes.push(`學分 ${match.credits ?? '?'} → ${item.credits}`)
    if (match.score !== undefined && match.score !== item.score) changes.push(`成績 ${match.score ?? '?'} → ${item.score ?? '?'}`)
    if (match.status && match.status !== item.status) changes.push(`狀態 ${match.status} → ${item.status}`)
    if (match.grade !== undefined && match.grade !== item.grade) changes.push(`等第 ${match.grade ?? '?'} → ${item.grade ?? '?'}`)
    if (match.outcome !== undefined && match.outcome !== item.outcome) changes.push(`結果 ${match.outcome ?? '?'} → ${item.outcome ?? '?'}`)
    if (changes.length === 0) {
      return { index, action: 'duplicate', reason: '已存在相同紀錄', item, existingKey: match.recordKey ?? null }
    }
    return {
      index,
      action: 'update',
      reason: changes.join('、'),
      item,
      existingKey: match.recordKey ?? null,
    }
  })
  const counts: Record<PreviewAction, number> = { add: 0, update: 0, duplicate: 0, invalid: 0 }
  for (const entry of entries) counts[entry.action] += 1
  return { entries, counts }
}
