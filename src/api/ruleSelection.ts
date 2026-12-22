// 學生規則選擇 API：官方與公開規則唯讀；選用時自動建立／沿用個人副本。
import { apiFetch } from './client'
import type { RuleDetailDto, RuleDto } from './rules'

export interface RuleSelectionResponse {
  selected: RuleDetailDto | null
  available: RuleDto[]
  copied?: boolean
  switchedToCopy?: boolean
  sourceRule?: RuleDto | null
}

export function getRuleSelection(q = ''): Promise<RuleSelectionResponse> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''
  return apiFetch<RuleSelectionResponse>(`/api/me/rule-selection${query}`)
}

export function setRuleSelection(ruleId: string): Promise<RuleSelectionResponse> {
  return apiFetch<RuleSelectionResponse>('/api/me/rule-selection', {
    method: 'PUT',
    body: JSON.stringify({ ruleId }),
  })
}
