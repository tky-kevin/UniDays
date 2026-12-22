// unidays.import/v1：AI 助理整理後貼回的結構化匯入資料。
// 只驗證、不猜：缺欄位保留 null，錯誤一律帶筆數與欄位。
import { isValidTerm } from '../terms/term'
export const IMPORT_SCHEMA = 'unidays.import/v1'
export const MAX_IMPORT_ITEMS = 500

export type ImportKind = 'records' | 'plan'
export type ImportStatus = 'passed' | 'failed' | 'inProgress' | 'planned' | 'transfer' | 'waived' | 'unknown'

const KINDS: readonly ImportKind[] = ['records', 'plan']
const STATUSES: readonly ImportStatus[] = [
  'passed',
  'failed',
  'inProgress',
  'planned',
  'transfer',
  'waived',
  'unknown',
]

export interface ImportSlot {
  weekday: number
  periodCode: string
  room: string | null
}

export interface ImportItem {
  courseCode: string | null
  courseName: string
  /** 學分必填；缺少時保留 null，匯入前由使用者補填。 */
  credits: number | null
  score: number | null
  grade: string | null
  outcome: string | null
  type: string | null
  /** 選填；未提供時使用 payload.term。 */
  term?: string | null
  /** 舊格式欄位；新引擎不使用欄位分類，保留解析相容。 */
  category: string | null
  sectionId: string | null
  instructors: string[]
  slots: ImportSlot[]
  status: ImportStatus
}

export interface ImportPayload {
  schema: typeof IMPORT_SCHEMA
  kind: ImportKind
  school: string | null
  term: string | null
  items: ImportItem[]
  warnings: string[]
}

export interface ImportProblem {
  item: number | null
  field: string | null
  message: string
}

export type ImportParseResult =
  | { ok: true; data: ImportPayload }
  | { ok: false; problems: ImportProblem[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** 從 AI 回覆中取最後一個 JSON code block；沒有 fence 時取整段文字。 */
export function extractJsonText(text: string): string {
  const fenced = [...text.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/gi)]
  const last = fenced.length > 0 ? fenced[fenced.length - 1] : null
  return (last?.[1] ?? text).trim()
}

export function parseImportPayload(text: string): ImportParseResult {
  const jsonText = extractJsonText(text)
  let raw: unknown
  try {
    raw = JSON.parse(jsonText)
  } catch {
    return { ok: false, problems: [{ item: null, field: null, message: '不是合法的 JSON（請貼上 AI 輸出的 JSON code block）' }] }
  }
  if (!isRecord(raw)) {
    return { ok: false, problems: [{ item: null, field: null, message: '最外層必須是 JSON 物件' }] }
  }
  if (raw.schema !== IMPORT_SCHEMA) {
    return { ok: false, problems: [{ item: null, field: 'schema', message: `schema 必須是 ${IMPORT_SCHEMA}` }] }
  }
  const kind = raw.kind
  if (typeof kind !== 'string' || !KINDS.includes(kind as ImportKind)) {
    return { ok: false, problems: [{ item: null, field: 'kind', message: 'kind 必須是 records 或 plan' }] }
  }
  if (!Array.isArray(raw.items)) {
    return { ok: false, problems: [{ item: null, field: 'items', message: 'items 必須是陣列' }] }
  }
  if (raw.items.length > MAX_IMPORT_ITEMS) {
    return { ok: false, problems: [{ item: null, field: 'items', message: `一次最多 ${MAX_IMPORT_ITEMS} 筆` }] }
  }
  const problems: ImportProblem[] = []
  const items: ImportItem[] = []
  raw.items.forEach((entry: unknown, index: number) => {
    const item = parseItem(entry, index + 1, problems)
    if (item) items.push(item)
  })
  if (problems.length > 0) return { ok: false, problems }
  const term = stringOrNull(raw.term)
  if (term !== null && !isValidTerm(term)) {
    return { ok: false, problems: [{ item: null, field: 'term', message: '學期格式必須是 115-1～115-4（上／下／暑／寒修）' }] }
  }
  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings.filter((warning): warning is string => typeof warning === 'string')
    : []
  return {
    ok: true,
    data: {
      schema: IMPORT_SCHEMA,
      kind: kind as ImportKind,
      school: stringOrNull(raw.school),
      term,
      items,
      warnings,
    },
  }
}

function parseItem(entry: unknown, itemNumber: number, problems: ImportProblem[]): ImportItem | null {
  if (!isRecord(entry)) {
    problems.push({ item: itemNumber, field: null, message: '必須是物件' })
    return null
  }
  const courseName = stringOrNull(entry.courseName)
  if (!courseName) {
    problems.push({ item: itemNumber, field: 'courseName', message: '缺少課名' })
  }
  const credits = finiteOrNull(entry.credits)
  if (credits !== null && credits < 0) {
    problems.push({ item: itemNumber, field: 'credits', message: '學分不能是負數' })
  }
  const score = finiteOrNull(entry.score)
  if (score !== null && (score < 0 || score > 100)) {
    problems.push({ item: itemNumber, field: 'score', message: '成績必須在 0–100' })
  }
  let status: ImportStatus = 'unknown'
  if (entry.status !== undefined && entry.status !== null) {
    if (typeof entry.status === 'string' && STATUSES.includes(entry.status as ImportStatus)) {
      status = entry.status as ImportStatus
    } else {
      problems.push({ item: itemNumber, field: 'status', message: 'status 不合法' })
    }
  }
  const instructors = Array.isArray(entry.instructors)
    ? entry.instructors.filter((value): value is string => typeof value === 'string')
    : []
  const slots: ImportSlot[] = []
  if (entry.slots !== undefined && entry.slots !== null) {
    if (!Array.isArray(entry.slots)) {
      problems.push({ item: itemNumber, field: 'slots', message: 'slots 必須是陣列' })
    } else {
      entry.slots.forEach((slot: unknown, slotIndex: number) => {
        if (
          !isRecord(slot) ||
          typeof slot.weekday !== 'number' ||
          slot.weekday < 1 ||
          slot.weekday > 7 ||
          typeof slot.periodCode !== 'string'
        ) {
          problems.push({ item: itemNumber, field: `slots[${slotIndex}]`, message: '需要 weekday 1–7 與 periodCode' })
          return
        }
        slots.push({ weekday: slot.weekday, periodCode: slot.periodCode, room: stringOrNull(slot.room) })
      })
    }
  }
  if (!courseName || problems.some((problem) => problem.item === itemNumber)) return null
  return {
    courseCode: stringOrNull(entry.courseCode),
    courseName,
    credits,
    score,
    grade: stringOrNull(entry.grade),
    outcome: stringOrNull(entry.outcome),
    type: stringOrNull(entry.type),
    term: stringOrNull(entry.term),
    category: stringOrNull(entry.category),
    sectionId: stringOrNull(entry.sectionId),
    instructors,
    slots,
    status,
  }
}
