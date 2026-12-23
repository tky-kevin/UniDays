// GPA 計算：通用百分制透明化規則。
// 學期平均 = Σ(分數 × 學分) ÷ Σ學分；取得學分只計 isPassed() 判為 passed 的科目；
// 及格線唯一來源是套用規則的 passingScore（沒有規則時用 DEFAULT_PASSING_SCORE）。
// 不及格科目仍計入平均；預估（inProgress/planned/excluded/unknown）與 0 學分 exempt 不計入取得學分；
// 有學分的 exempt（抵免，AIS「抵」）計入取得學分但不進平均。
import { isPassed } from '../rules/passing'
import { DEFAULT_PASSING_SCORE } from '../rules/types'
import {
  DEFAULT_GRADING_SCHEME,
  gradeBandFor,
  schemeNotes,
  type GradeBand,
  type GradingScheme,
} from './gradingSchemes'

export type { GradeBand, GradingScheme }

export type GradeStatus =
  | 'passed'
  | 'failed'
  | 'inProgress'
  | 'planned'
  | 'transfer'
  | 'waived'
  | 'excluded'
  | 'exempt'
  | 'unknown'
export type LetterGrade = string

export interface GradeRecord {
  courseCode: string | null
  courseName: string
  credits: number
  score: number | null
  status: GradeStatus
  term: string | null
  /** 原始 outcome（numeric／unpublished／exempt 等）；有數字分數時可即時以 passingScore 重算。 */
  outcome?: string | null
  /** 是否計入主修平均；由呼叫端決定，未提供視為 true。 */
  countsToMajor?: boolean
}

export interface GpaSummary {
  /** 加權平均，四捨五入到小數 1 位；沒有可計分的科目時為 null。 */
  average: number | null
  /** 依計分規定 bands 換算的加權平均績點，四捨五入到小數 2 位。 */
  pointsAverage: number | null
  gradedCredits: number
  earnedCredits: number
  gradedCourses: number
  earnedCourses: number
}

export interface TermGpa {
  term: string
  summary: GpaSummary
}

export interface GpaReport {
  overall: GpaSummary
  major: GpaSummary
  /** 依學期時間排序的趨勢；沒有學期的紀錄不進趨勢，但仍計入整體。 */
  terms: TermGpa[]
  /** 本次計算實際使用的及格分數（規則 passingScore 或系統預設）。 */
  passingScore: number
}

/** 計算方式說明頁的預設等第對照（80–100 A、70–79 B、60–69 C、0–59 F）。 */
export const GRADE_BANDS: readonly GradeBand[] = DEFAULT_GRADING_SCHEME.bands

export const GPA_RULES = {
  maxScore: DEFAULT_GRADING_SCHEME.maxScore,
  formula: 'Σ(分數 × 學分) ÷ Σ學分',
  notes: schemeNotes(DEFAULT_GRADING_SCHEME),
} as const

function isValidScore(score: number | null, maxScore = DEFAULT_GRADING_SCHEME.maxScore): score is number {
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= maxScore
}

function passingState(record: GradeRecord, passingScore: number) {
  return isPassed(
    {
      name: record.courseName,
      credits: record.credits,
      score: record.score,
      status: record.status,
      outcome: record.outcome ?? null,
    },
    passingScore,
  )
}

/** 百分制換算等第；分數必須在 0–100，其餘丟 RangeError，不猜。 */
export function letterGrade(score: number, bands: readonly GradeBand[] = GRADE_BANDS): LetterGrade {
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    throw new RangeError('分數必須在 0–100 之間')
  }
  return gradeBandFor(score, bands)?.letter ?? 'F'
}

/** 分數對應績點；分數不合法回 null。 */
export function gradePoints(score: number, bands: readonly GradeBand[] = GRADE_BANDS): number | null {
  if (!Number.isFinite(score) || score < 0 || score > 100) return null
  return gradeBandFor(score, bands)?.points ?? null
}

function subjectKeyOf(record: GradeRecord): string {
  const code = typeof record.courseCode === 'string' ? record.courseCode.normalize('NFKC').replace(/\s+/g, '').toUpperCase() : ''
  if (code) return code
  return record.courseName.normalize('NFKC').replace(/\s+/g, '').toLowerCase()
}

function summarize(
  records: readonly GradeRecord[],
  scheme: GradingScheme,
  passingScore: number,
): GpaSummary {
  let weighted = 0
  let gradedCredits = 0
  let gradedCourses = 0
  let earnedCredits = 0
  let earnedCourses = 0
  let pointWeighted = 0
  const earnedSubjects = new Set<string>()
  for (const record of records) {
    const state = passingState(record, passingScore)
    const gradable =
      (state === 'passed' || state === 'failed') &&
      record.outcome !== 'exempt' &&
      Number.isFinite(record.credits) &&
      record.credits > 0 &&
      isValidScore(record.score, scheme.maxScore)
    if (gradable && record.score !== null) {
      weighted += record.score * record.credits
      const band = gradeBandFor(record.score, scheme.bands, scheme.maxScore)
      pointWeighted += (band?.points ?? 0) * record.credits
      gradedCredits += record.credits
      gradedCourses += 1
    }
    if (state === 'passed' && Number.isFinite(record.credits) && record.credits > 0) {
      // 同科目重修只計一次（與檢核引擎一致）。
      const key = subjectKeyOf(record)
      if (!earnedSubjects.has(key)) {
        earnedSubjects.add(key)
        earnedCredits += record.credits
        earnedCourses += 1
      }
    }
  }
  const average = gradedCredits > 0 ? Math.round((weighted / gradedCredits) * 10) / 10 : null
  const pointsAverage = gradedCredits > 0 ? Math.round((pointWeighted / gradedCredits) * 100) / 100 : null
  return {
    average,
    pointsAverage,
    gradedCredits: Math.round(gradedCredits * 100) / 100,
    earnedCredits: Math.round(earnedCredits * 100) / 100,
    gradedCourses,
    earnedCourses,
  }
}

function compareTerms(left: string, right: string): number {
  const pattern = /^(\d+)-(\d+)$/
  const a = pattern.exec(left)
  const b = pattern.exec(right)
  if (a && b) {
    const yearDiff = Number(a[1]) - Number(b[1])
    if (yearDiff !== 0) return yearDiff
    return Number(a[2]) - Number(b[2])
  }
  return left.localeCompare(right)
}

export function computeGpa(
  records: readonly GradeRecord[],
  scheme: GradingScheme = DEFAULT_GRADING_SCHEME,
  passingScore: number = DEFAULT_PASSING_SCORE,
): GpaReport {
  const majorRecords = records.filter((record) => record.countsToMajor !== false)
  const byTerm = new Map<string, GradeRecord[]>()
  for (const record of records) {
    if (!record.term) continue
    const list = byTerm.get(record.term)
    if (list) list.push(record)
    else byTerm.set(record.term, [record])
  }
  const terms = [...byTerm.keys()].sort(compareTerms).map((term) => ({
    term,
    summary: summarize(byTerm.get(term) ?? [], scheme, passingScore),
  }))
  return {
    overall: summarize(records, scheme, passingScore),
    major: summarize(majorRecords, scheme, passingScore),
    terms,
    passingScore,
  }
}
