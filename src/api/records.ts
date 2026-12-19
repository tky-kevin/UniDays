// 學生端個人資料 API：修課紀錄與條件覆蓋（api-spec §7.9）。
import { apiFetch } from './client'

export type StudentRecordStatus =
  | 'passed'
  | 'failed'
  | 'inProgress'
  | 'transfer'
  | 'waived'
  | 'excluded'
  | 'unknown'

export type StudentRecordCategory = 'CE' | 'REQ' | 'ELE' | 'required' | 'elective' | 'unknown'

export interface StudentRecord {
  recordKey: string
  courseCode: string
  courseName: string | null
  credits: number
  category: string
  status: string
  term: string | null
  tags: string[]
  owner: string
  source: 'ais' | 'manual' | 'seed'
  /** AIS 原始課號；分類把 courseCode 正規化成課名時仍可顯示。 */
  sourceCourseCode: string | null
  syncedAt: string
  overridden: string[]
  original: {
    courseName: string | null
    credits: number
    category: string
    status: string
  }
}

export interface RecordsResponse {
  records: StudentRecord[]
  dataSyncedAt: string | null
}

export interface RecordPatch {
  credits?: number
  category?: string
  status?: string
  courseName?: string
}

export interface ManualRecordInput {
  courseCode: string
  courseName?: string
  credits: number
  category?: string
  status: string
  term?: string | null
}

export interface ConditionOverrideResult {
  requirementId: string
  state: 'met' | 'notMet' | 'unknown'
  manual: boolean
}

export function loadRecords(): Promise<RecordsResponse> {
  return apiFetch<RecordsResponse>('/api/me/records')
}

export function createRecord(input: ManualRecordInput): Promise<StudentRecord> {
  return apiFetch<StudentRecord>('/api/me/records', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function patchRecord(recordKey: string, patch: RecordPatch): Promise<StudentRecord> {
  return apiFetch<StudentRecord>(`/api/me/records/${encodeURIComponent(recordKey)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export function clearRecordOverride(recordKey: string): Promise<StudentRecord> {
  return apiFetch<StudentRecord>(`/api/me/records/${encodeURIComponent(recordKey)}/override`, {
    method: 'DELETE',
  })
}

export function deleteRecord(recordKey: string): Promise<void> {
  return apiFetch<void>(`/api/me/records/${encodeURIComponent(recordKey)}`, { method: 'DELETE' })
}

export function setConditionOverride(
  bundleId: string,
  requirementId: string,
  state: 'met' | 'notMet' | 'unknown',
): Promise<ConditionOverrideResult> {
  return apiFetch<ConditionOverrideResult>(
    `/api/me/condition-overrides/${encodeURIComponent(requirementId)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ bundleId, state }),
    },
  )
}

export function clearConditionOverride(bundleId: string, requirementId: string): Promise<ConditionOverrideResult> {
  const query = new URLSearchParams({ bundleId })
  return apiFetch<ConditionOverrideResult>(
    `/api/me/condition-overrides/${encodeURIComponent(requirementId)}?${query.toString()}`,
    { method: 'DELETE' },
  )
}
