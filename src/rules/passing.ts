// 統一及格判定：GPA 與檢核引擎共用。
// 有數字分數的紀錄一律用套用規則的 passingScore 即時判定，不依賴同步時寫入的 status。
import type { RecordInput } from './types'

export type PassingState = 'passed' | 'failed' | 'inProgress' | 'exempt' | 'unknown'

function normalizedOutcome(record: RecordInput): string {
  return typeof record.outcome === 'string' ? record.outcome.trim().toLowerCase() : ''
}

function validScore(record: RecordInput): number | null {
  return typeof record.score === 'number' && Number.isFinite(record.score) && record.score >= 0 && record.score <= 100
    ? record.score
    : null
}

/**
 * 判定順序：
 * 1. 修課中／未公布、排除、exempt（只作條件證據）
 * 2. 文字通過／不通過 outcome
 * 3. 有百分制分數 → 與 passingScore 比較（唯一及格線）
 * 4. 沒有分數時才依紀錄狀態（transfer／waived 視為通過）
 */
export function isPassed(record: RecordInput, passingScore: number): PassingState {
  const outcome = normalizedOutcome(record)
  const status = typeof record.status === 'string' ? record.status.trim() : ''
  const score = validScore(record)

  if (outcome === 'unpublished' || status === 'inProgress' || status === 'planned') return 'inProgress'
  if (outcome === 'withdrawn' || status === 'excluded') return 'unknown'
  if (outcome === 'exempt') return 'exempt'
  if (outcome === 'passed') return 'passed'
  if (outcome === 'failed') return 'failed'

  // 數字成績：以規則 passingScore 為唯一及格線。
  if (score !== null && (outcome === 'numeric' || outcome === '')) {
    return score >= passingScore ? 'passed' : 'failed'
  }

  // 沒有數字分數時看紀錄狀態。
  if (status === 'passed' || status === 'transfer' || status === 'waived') return 'passed'
  if (status === 'failed') return 'failed'
  if (status === 'inProgress') return 'inProgress'
  return 'unknown'
}

/** 只有 passed 計入已取得學分；exempt 不計。 */
export function isEarnedStatus(state: PassingState): boolean {
  return state === 'passed'
}
