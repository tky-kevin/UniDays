// 固定欄位 CSV → unidays.import/v1：匯入面板同時接受 JSON 與 CSV。
// 只有第一行看起來像 courseCode 標頭時才當 CSV，避免把一般文字誤判。
import { parseRecordsCsv } from '../utils/csv'
import type { ImportPayload, ImportStatus } from './schema'

const STATUS: Record<string, ImportStatus> = {
  passed: 'passed',
  failed: 'failed',
  inProgress: 'inProgress',
  planned: 'planned',
  transfer: 'transfer',
  waived: 'waived',
  unknown: 'unknown',
}

export interface CsvPayloadResult {
  payload: ImportPayload | null
  problems: string[]
}

export function csvTextToPayload(text: string, term: string | null): CsvPayloadResult {
  const head = text.replace(/^\uFEFF/, '').trimStart().toLowerCase()
  if (!head.startsWith('coursecode')) return { payload: null, problems: [] }
  const parsed = parseRecordsCsv(text)
  if (parsed.problems.length > 0) {
    return {
      payload: null,
      problems: parsed.problems.slice(0, 8).map((problem) => `第 ${problem.line} 列：${problem.message}`),
    }
  }
  if (parsed.rows.length === 0) return { payload: null, problems: ['CSV 沒有資料列'] }
  return {
    payload: {
      schema: 'unidays.import/v1',
      kind: 'records',
      school: null,
      term,
      items: parsed.rows.map((row) => ({
        courseCode: row.courseCode || null,
        courseName: row.courseName ?? row.courseCode,
        credits: row.credits,
        score: null,
        grade: null,
        outcome: null,
        type: null,
        category: row.category === 'unknown' ? null : row.category,
        sectionId: null,
        instructors: [],
        slots: [],
        status: STATUS[row.status] ?? 'unknown',
      })),
      warnings: [],
    },
    problems: [],
  }
}
