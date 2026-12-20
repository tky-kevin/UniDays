// 使用者偏好設定 API：主題、計分規定與最近搜尋都存到伺服器。
import { apiFetch } from './client'
import type { GradingScheme } from '../grades/gradingSchemes'

export interface GradingPreferences {
  selectedId: string
  custom: GradingScheme[]
}

export interface UserPreferences {
  theme?: 'light' | 'dark'
  grading?: GradingPreferences
  recentSearches?: string[]
}

interface PreferencesEnvelope {
  preferences?: UserPreferences
}

export async function getPreferences(): Promise<UserPreferences> {
  const data = await apiFetch<PreferencesEnvelope>('/api/me/preferences')
  return data?.preferences ?? {}
}

export async function patchPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
  const data = await apiFetch<PreferencesEnvelope>('/api/me/preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
  return data?.preferences ?? {}
}
