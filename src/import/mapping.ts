// 通用匯入欄位對應：CSV／TSV 貼上 → 欄位選擇 → unidays.import/v1 payload。
import type { ImportItem, ImportPayload, ImportStatus } from './schema'

export type ImportField =
  | 'code'
  | 'name'
  | 'credits'
  | 'term'
  | 'status'
  | 'score'
  | 'grade'
  | 'type'
  | 'outcome'

export type ColumnMapping = Record<ImportField, number>

export interface ParsedTable {
  headers: string[]
  rows: string[][]
}

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  code: '課號',
  name: '課名（必填）',
  credits: '學分（必填）',
  term: '學期',
  status: '狀態',
  score: '分數',
  grade: '等第',
  type: '類型',
  outcome: '結果 outcome',
}

const AUTO_PATTERNS: Record<ImportField, RegExp> = {
  code: /^(course.?code|code|課號|課程代碼|選課代碼)$/i,
  name: /^(course.?name|name|課名|課程名稱|科目|科目名稱)$/i,
  credits: /^(credits?|學分|學分數)$/i,
  term: /^(term|semester|學期|學年度學期)$/i,
  status: /^(status|狀態|修課狀態)$/i,
  score: /^(score|grade.?score|分數|成績|學期成績)$/i,
  grade: /^(grade|letter|等第)$/i,
  type: /^(type|category|類型|課程類型|選別)$/i,
  outcome: /^(outcome|結果)$/i,
}

function parseLine(line: string, delimiter: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index]!
    if (inQuotes) {
      if (ch === '"') {
        if (line[index + 1] === '"') {
          current += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

export function parseDelimited(text: string): ParsedTable | null {
  const cleaned = text.replace(/^\uFEFF/, '').trim()
  if (!cleaned) return null
  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim() !== '')
  if (lines.length < 2) return null
  const first = lines[0]!
  const delimiter = first.includes('\t') ? '\t' : first.includes(',') ? ',' : first.includes('，') ? '，' : '\t'
  const headers = parseLine(first, delimiter).map((header) => header.trim())
  if (headers.length === 0) return null
  const rows = lines.slice(1).map((line) => {
    const cells = parseLine(line, delimiter)
    while (cells.length < headers.length) cells.push('')
    return cells.slice(0, headers.length)
  })
  return { headers, rows }
}

export function autoColumnMapping(headers: readonly string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    code: -1,
    name: -1,
    credits: -1,
    term: -1,
    status: -1,
    score: -1,
    grade: -1,
    type: -1,
    outcome: -1,
  }
  headers.forEach((raw, index) => {
    const header = raw.trim()
    for (const field of Object.keys(AUTO_PATTERNS) as ImportField[]) {
      if (mapping[field] !== -1) continue
      if (AUTO_PATTERNS[field].test(header)) {
        mapping[field] = index
        break
      }
    }
  })
  return mapping
}

export function normalizeImportStatus(value: string): ImportStatus {
  const text = value.trim().toLowerCase()
  if (['passed', 'pass', '通過', '及格', 'p'].includes(text)) return 'passed'
  if (['failed', 'fail', '不通過', '不及格', '當掉'].includes(text)) return 'failed'
  if (['inprogress', 'in progress', '修課中', '未公布', 'unpublished'].includes(text)) return 'inProgress'
  if (['transfer', '抵免', '抵'].includes(text)) return 'transfer'
  if (['waived', '免修'].includes(text)) return 'waived'
  return 'unknown'
}

const OUTCOMES = new Set(['numeric', 'unpublished', 'exempt', 'passed', 'failed', 'withdrawn', 'other'])

export function buildPayloadFromMapping(
  table: ParsedTable,
  mapping: ColumnMapping,
  options: { term?: string | null; school?: string | null } = {},
): ImportPayload {
  const cell = (row: string[], field: ImportField): string => {
    const index = mapping[field]
    return index >= 0 ? (row[index] ?? '').trim() : ''
  }
  const items: ImportItem[] = table.rows.map((row) => {
    const name = cell(row, 'name')
    const code = cell(row, 'code') || null
    const creditsText = cell(row, 'credits')
    const creditsNumber = Number(creditsText)
    const credits = creditsText !== '' && Number.isFinite(creditsNumber) && creditsNumber >= 0 ? creditsNumber : null
    const scoreText = cell(row, 'score')
    const scoreNumber = Number(scoreText)
    const score = scoreText !== '' && Number.isFinite(scoreNumber) && scoreNumber >= 0 && scoreNumber <= 100 ? scoreNumber : null
    const outcomeText = cell(row, 'outcome').toLowerCase()
    const outcome = OUTCOMES.has(outcomeText) ? outcomeText : score !== null ? 'numeric' : null
    const statusText = cell(row, 'status')
    const status = statusText !== '' ? normalizeImportStatus(statusText) : score !== null ? 'unknown' : 'unknown'
    const termText = cell(row, 'term')
    return {
      courseCode: code,
      courseName: name || code || '',
      credits,
      score,
      grade: cell(row, 'grade') || null,
      outcome,
      type: cell(row, 'type') || null,
      term: termText || null,
      category: null,
      sectionId: null,
      instructors: [],
      slots: [],
      status,
    }
  })
  return {
    schema: 'unidays.import/v1',
    kind: 'records',
    school: options.school ?? null,
    term: options.term ?? null,
    items,
    warnings: [],
  }
}
