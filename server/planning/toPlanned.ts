// 純函式：計畫列 → what-if 暫存紀錄（S2 核心純化）。
// 不碰 DB、不讀檔、不讀時間、不讀隨機；同輸入必得同輸出。
// IO（讀 student_plans / courses / classification 表）留在 routes 層，這裡只做轉換。
import type { CourseRecordInput } from '../../src/engine/ruleEngine.js'

export interface PlannedInputRow {
  course_code: string
  course_name: string | null
  catalog_name: string | null
  catalog_credits: string | number | null
  credits: string | number | null
  requirement_kind: string | null
}

export interface ClassifiedHint {
  category: string
  tags: string[]
  canonical: string
}

export type ClassifyFn = (courseName: string, courseCode: string) => ClassifiedHint | null

export interface PlannedDisplayRow {
  record_key: string
  course_code: string
  course_name: string | null
  credits: number
  category: string
  status: 'planned'
  tags: string[]
  owner: 'own'
  term: string
}

function numberOf(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

/** 與 progress.ts 歷史行為一致：canonical 優先、CE/REQ 後備、否則 unknown。 */
export function toPlannedRecords(
  term: string,
  rows: readonly PlannedInputRow[],
  classify: ClassifyFn | null,
): { engine: CourseRecordInput[]; display: PlannedDisplayRow[] } {
  const engine: CourseRecordInput[] = []
  const display: PlannedDisplayRow[] = []
  for (const row of rows) {
    const name = row.catalog_name ?? row.course_name ?? row.course_code
    const hint = classify ? classify(name, row.course_code) : null
    const category =
      hint?.category ??
      (row.requirement_kind === 'generalEducation'
        ? 'CE'
        : row.requirement_kind === 'required'
          ? 'REQ'
          : 'unknown')
    const tags = hint?.tags ?? []
    const canonical = hint?.canonical ?? row.course_code
    const credits = numberOf(row.catalog_credits ?? row.credits)
    engine.push({ courseCode: canonical, credits, status: 'planned', category, owner: 'own', tags })
    display.push({
      record_key: `plan:${term}:${row.course_code}`,
      course_code: canonical,
      course_name: name,
      credits,
      category,
      status: 'planned',
      tags,
      owner: 'own',
      term,
    })
  }
  return { engine, display }
}
