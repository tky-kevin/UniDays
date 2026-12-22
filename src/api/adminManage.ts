// 平台管理端 API client：規則列表／草稿／發布／副本／刪除／測試與使用者角色。
import { apiFetch } from './client'
import type { RuleTestCase, RuleTestCaseResult } from '../rules/types'
import type { RuleDetailDto, RuleDto } from './rules'

export interface AdminManageMe {
  userId: string
  email: string
  role: 'student' | 'admin' | 'sysadmin'
  isSysadmin: boolean
  isStaff: boolean
}

export interface AdminManagedUser {
  userId: string
  email: string
  role: string
  googleSub: string
  createdAt: string | null
  lastLoginAt: string | null
}

export interface AdminManagedRule extends RuleDto {
  canEdit?: boolean
  canPublish?: boolean
  canDelete?: boolean
  canCopy?: boolean
}

export interface AdminRuleDetailResponse {
  rule: RuleDetailDto
  canEdit: boolean
  canPublish: boolean
  canDelete: boolean
  canCopy: boolean
}

export interface AdminManagedTestResult {
  ruleId: string
  suite: string
  passed: number
  failed: number
  results: RuleTestCaseResult[]
}

export function getAdminManageMe(): Promise<AdminManageMe> {
  return apiFetch<AdminManageMe>('/api/admin/manage/me')
}

export function listAdminUsers(q?: string): Promise<{ users: AdminManagedUser[] }> {
  const query = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''
  return apiFetch<{ users: AdminManagedUser[] }>(`/api/admin/manage/users${query}`)
}

export function setUserRole(
  userId: string,
  role: 'student' | 'admin',
): Promise<Omit<AdminManagedUser, 'createdAt' | 'lastLoginAt'>> {
  return apiFetch(`/api/admin/manage/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  })
}

export function listManagedRules(filters: { q?: string; status?: string; owner?: string } = {}): Promise<{ items: AdminManagedRule[] }> {
  const params = new URLSearchParams()
  if (filters.q?.trim()) params.set('q', filters.q.trim())
  if (filters.status) params.set('status', filters.status)
  if (filters.owner) params.set('owner', filters.owner)
  const query = params.toString()
  return apiFetch<{ items: AdminManagedRule[] }>(`/api/admin/manage/rules${query ? `?${query}` : ''}`)
}

export function getManagedRule(ruleId: string): Promise<AdminRuleDetailResponse> {
  return apiFetch<AdminRuleDetailResponse>(`/api/admin/manage/rules/${encodeURIComponent(ruleId)}`)
}

export function createManagedRule(input: {
  definition?: unknown
  name?: string
  school?: string | null
  testCases?: RuleTestCase[]
}): Promise<AdminRuleDetailResponse> {
  return apiFetch<AdminRuleDetailResponse>('/api/admin/manage/rules', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateManagedRule(
  ruleId: string,
  input: { definition: unknown; testCases?: RuleTestCase[] },
): Promise<AdminRuleDetailResponse> {
  return apiFetch<AdminRuleDetailResponse>(`/api/admin/manage/rules/${encodeURIComponent(ruleId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function copyManagedRule(ruleId: string, name?: string): Promise<AdminRuleDetailResponse & { copiedFrom: RuleDto }> {
  return apiFetch<AdminRuleDetailResponse & { copiedFrom: RuleDto }>(
    `/api/admin/manage/rules/${encodeURIComponent(ruleId)}/copy`,
    { method: 'POST', body: JSON.stringify(name ? { name } : {}) },
  )
}

export function publishManagedRule(ruleId: string): Promise<AdminRuleDetailResponse> {
  return apiFetch<AdminRuleDetailResponse>(`/api/admin/manage/rules/${encodeURIComponent(ruleId)}/publish`, {
    method: 'POST',
  })
}

export function deleteManagedRule(ruleId: string): Promise<{ deleted: boolean; id: string }> {
  return apiFetch<{ deleted: boolean; id: string }>(`/api/admin/manage/rules/${encodeURIComponent(ruleId)}`, {
    method: 'DELETE',
  })
}

export function runManagedRuleTests(
  ruleId: string,
  input: { definition?: unknown; testCases?: RuleTestCase[] } = {},
): Promise<AdminManagedTestResult> {
  return apiFetch<AdminManagedTestResult>(`/api/admin/manage/rules/${encodeURIComponent(ruleId)}/test`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
