// 規則 API client：官方／公開／我的規則、建立、修改與刪除。
import { apiFetch } from './client'
import type { RuleDefinition, RuleTestCase, RuleVisibility } from '../rules/types'
import type { RuleNarrative } from '../rules/render'

export interface RuleDto {
  id: string
  name: string
  school: string | null
  totalCredits: number
  passingScore: number
  categoryCount: number
  checklistCount: number
  status: 'draft' | 'published'
  visibility: RuleVisibility
  ownerId: string | null
  ownerEmail: string | null
  isOfficial: boolean
  isCopy: boolean
  baseRuleId: string | null
  baseRuleName: string | null
  contentHash: string | null
  testCaseCount: number
  createdAt: string
  updatedAt: string
  publishedAt: string | null
  canEdit?: boolean
  canDelete?: boolean
  canPublish?: boolean
  canCopy?: boolean
}

export interface RuleDetailDto extends RuleDto {
  definition: RuleDefinition
  testCases: RuleTestCase[]
}

export interface RuleViewData {
  rule: RuleDetailDto
  narrative: RuleNarrative
  canEdit: boolean
}

export type RuleListView = 'official' | 'mine' | 'public' | 'search'

export function listRules(view: RuleListView = 'official', q = ''): Promise<{ items: RuleDto[] }> {
  const params = new URLSearchParams({ view })
  if (q.trim()) params.set('q', q.trim())
  return apiFetch<{ items: RuleDto[] }>(`/api/rules?${params.toString()}`)
}

export function getRule(ruleId: string): Promise<RuleViewData> {
  return apiFetch<RuleViewData>(`/api/rules/${encodeURIComponent(ruleId)}`)
}

export function createRule(
  definition: RuleDefinition,
  visibility: RuleVisibility = 'private',
): Promise<{ rule: RuleDetailDto; copied: boolean }> {
  return apiFetch<{ rule: RuleDetailDto; copied: boolean }>('/api/rules', {
    method: 'POST',
    body: JSON.stringify({ definition, visibility }),
  })
}

export function updateRule(
  ruleId: string,
  definition: RuleDefinition,
  visibility?: RuleVisibility,
): Promise<{ rule: RuleDetailDto; copied: boolean; source: RuleDto | null }> {
  return apiFetch<{ rule: RuleDetailDto; copied: boolean; source: RuleDto | null }>(
    `/api/rules/${encodeURIComponent(ruleId)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ definition, ...(visibility ? { visibility } : {}) }),
    },
  )
}

export function deleteRule(ruleId: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/rules/${encodeURIComponent(ruleId)}`, {
    method: 'DELETE',
  })
}

export function restoreRule(ruleId: string): Promise<{ rule: RuleDetailDto; restoredFrom: RuleDto }> {
  return apiFetch<{ rule: RuleDetailDto; restoredFrom: RuleDto }>(
    `/api/rules/${encodeURIComponent(ruleId)}/restore`,
    { method: 'POST' },
  )
}
