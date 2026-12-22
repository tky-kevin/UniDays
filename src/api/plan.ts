// 規劃 API client：多份 plans／plan_items、評估比較與規劃驗證器。
import { apiFetch } from './client'
import type { CheckResult, PlanItemInput, RuleDefinition } from '../rules/types'
import type { PlanValidationResult } from '../rules/planValidator'
import type { RuleDetailDto } from './rules'

export interface PlanSummary {
  id: string
  ownerId: string
  ruleId: string
  ruleName: string | null
  name: string
  itemCount: number
  totalCredits: number
  createdAt: string | null
  updatedAt: string | null
}

export interface PlanItem extends PlanItemInput {
  id: string
  sort: number
}

export interface PlanDetail {
  id: string
  ownerId: string
  ruleId: string
  ruleName: string | null
  name: string
  createdAt: string | null
  updatedAt: string | null
  items: PlanItem[]
}

export interface CompareResult {
  left: { plan: PlanDetail; rule: RuleDetailDto; result: CheckResult }
  right: { plan: PlanDetail; rule: RuleDetailDto; result: CheckResult }
  compare: {
    totalGapLeft: number
    totalGapRight: number
    totalDelta: number
    categories: Array<{ id: string; name: string; gapLeft: number; gapRight: number; delta: number }>
  }
}

export function listPlans(): Promise<{ plans: PlanSummary[] }> {
  return apiFetch<{ plans: PlanSummary[] }>('/api/me/plans')
}

export function getPlan(planId: string): Promise<{ plan: PlanDetail }> {
  return apiFetch<{ plan: PlanDetail }>(`/api/me/plans/${encodeURIComponent(planId)}`)
}

export function createPlan(input: { name: string; ruleId?: string; items?: PlanItemInput[] }): Promise<{ plan: PlanDetail }> {
  return apiFetch<{ plan: PlanDetail }>('/api/me/plans', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updatePlan(
  planId: string,
  input: { name?: string; ruleId?: string; items?: PlanItemInput[] },
): Promise<{ plan: PlanDetail }> {
  return apiFetch<{ plan: PlanDetail }>(`/api/me/plans/${encodeURIComponent(planId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function deletePlan(planId: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/me/plans/${encodeURIComponent(planId)}`, {
    method: 'DELETE',
  })
}

export function validatePlanItems(
  planId: string,
  items?: PlanItemInput[],
): Promise<PlanValidationResult> {
  return apiFetch<PlanValidationResult>(`/api/me/plans/${encodeURIComponent(planId)}/validate`, {
    method: 'POST',
    body: JSON.stringify(items ? { items } : {}),
  })
}

export function comparePlans(left: string, right: string): Promise<CompareResult> {
  const params = new URLSearchParams({ left, right })
  return apiFetch<CompareResult>(`/api/me/plans/compare?${params.toString()}`)
}

export type { PlanItemInput, RuleDefinition }
