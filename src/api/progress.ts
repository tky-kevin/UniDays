// 學生進度 API：統一引擎 CheckResult（含目前選用規則、checklist 與規劃 P8）。
import { apiFetch } from './client'
import type { CheckResult, EvaluateContext, Scenario } from '../rules/types'
import type { RuleDetailDto } from './rules'
import type { RuleNarrative } from '../rules/render'

export interface ProgressData {
  selectedRule: (RuleDetailDto & { sourceKind: 'official' | 'copy' | 'custom' }) | null
  result: CheckResult | null
  narrative: RuleNarrative | null
  recordCount: number
  dataSyncedAt: string | null
  planId: string | null
  plan: { id: string; name: string; ruleId: string; updatedAt: string | null } | null
}

export interface ProgressOptions {
  scenario?: Scenario
  planId?: string
}

export function loadProgress(options: ProgressOptions = {}): Promise<ProgressData> {
  const params = new URLSearchParams()
  if (options.scenario) params.set('scenario', options.scenario)
  if (options.planId) params.set('planId', options.planId)
  const query = params.toString()
  return apiFetch<ProgressData>(`/api/me/progress${query ? `?${query}` : ''}`)
}

export function loadAssignments(): Promise<{ items: Array<{ key: string; categoryId: string | null; tags: string[] }> }> {
  return apiFetch('/api/me/assignments')
}

export function setAssignment(input: {
  key: string
  categoryId: string | null
  tags?: string[]
}): Promise<{ item: { key: string; categoryId: string | null; tags: string[] } | null; items: Array<{ key: string; categoryId: string | null; tags: string[] }> }> {
  return apiFetch('/api/me/assignments', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function deleteAssignment(key: string): Promise<{ item: null; items: Array<{ key: string; categoryId: string | null; tags: string[] }> }> {
  return apiFetch(`/api/me/assignments/${encodeURIComponent(key)}`, { method: 'DELETE' })
}

export function applyAssignmentsBulk(
  items: Array<{ key: string; categoryId: string | null; tags?: string[] }>,
): Promise<{ applied: number; items: Array<{ key: string; categoryId: string | null; tags: string[] }> }> {
  return apiFetch('/api/me/assignments/bulk', {
    method: 'POST',
    body: JSON.stringify({ items }),
  })
}

export function setChecklistState(
  ruleId: string,
  itemId: string,
  state: 'done' | 'pending',
): Promise<{ itemId: string; state: 'done' | 'pending' }> {
  return apiFetch(`/api/me/checklist-states/${encodeURIComponent(ruleId)}/${encodeURIComponent(itemId)}`, {
    method: 'PUT',
    body: JSON.stringify({ state }),
  })
}

export function clearChecklistState(ruleId: string, itemId: string): Promise<{ itemId: string; restored: boolean }> {
  return apiFetch(`/api/me/checklist-states/${encodeURIComponent(ruleId)}/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  })
}

export type { CheckResult, EvaluateContext }
