// `GET /api/rules/{versionId}`：條件詳情要顯示的條文與來源（api-spec §7.4）。
import { apiFetch } from './client'

export interface RuleSource {
  sourceId: string
  title: string
  url: string | null
  locator: string
  retrievedAt: string | null
}

export interface RuleClause {
  clauseId: string
  sourceId: string
  locator: string
  text: string
  reading: string | null
}

export interface RuleVersionDetail {
  versionId: string
  bundleId: string
  versionNo: number
  status: string
  sources: RuleSource[]
  clauses: RuleClause[]
}

export function loadRuleVersion(versionId: string): Promise<RuleVersionDetail> {
  return apiFetch<RuleVersionDetail>(`/api/rules/${encodeURIComponent(versionId)}`)
}
