// 修課紀錄 API client：新 records 模型（name／credits 必填，選填 code/term/score/grade/type/outcome/status）。
import { apiFetch } from './client'
import type { PassingState } from '../rules/passing'

export interface StudentRecord {
  key: string
  code: string | null
  name: string
  credits: number
  /** 以目前選定規則 passingScore 即時計算的狀態。 */
  status: PassingState
  storedStatus: string
  term: string | null
  score: number | null
  grade: string | null
  type: string | null
  outcome: string | null
  source: string
  syncedAt: string | null
}

export interface RecordsResponse {
  records: StudentRecord[]
  passingScore: number
  passingScoreSource: 'rule' | 'default'
  selectedRuleId: string | null
  selectedRuleName: string | null
  dataSyncedAt: string | null
}

export interface RecordFields {
  code?: string | null
  name?: string
  credits?: number
  status?: string
  term?: string | null
  score?: number | null
  grade?: string | null
  type?: string | null
  outcome?: string | null
}

export type ManualRecordInput = RecordFields & { name: string; credits: number }
export type RecordPatch = RecordFields

export function loadRecords(): Promise<RecordsResponse> {
  return apiFetch<RecordsResponse>('/api/me/records')
}

export function createRecord(input: ManualRecordInput): Promise<{ record: StudentRecord }> {
  return apiFetch<{ record: StudentRecord }>('/api/me/records', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function patchRecord(recordKey: string, patch: RecordPatch): Promise<{ record: StudentRecord }> {
  return apiFetch<{ record: StudentRecord }>(`/api/me/records/${encodeURIComponent(recordKey)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export function deleteRecord(recordKey: string): Promise<{ deleted: boolean; key: string }> {
  return apiFetch<{ deleted: boolean; key: string }>(`/api/me/records/${encodeURIComponent(recordKey)}`, {
    method: 'DELETE',
  })
}
