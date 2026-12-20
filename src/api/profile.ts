// `GET/PATCH /api/me/profile`、`GET /api/departments` 與 `PUT/GET/DELETE /api/me/avatar`。
import { apiFetch } from './client'

export type Program = 'day' | 'night'

export interface ProfilePatch {
  deptId?: string
  entryYear?: number
  program?: Program
  /** 空字串或 null 代表清除自訂顯示名稱。 */
  displayName?: string | null
}

export interface ProfileData {
  email: string | null
  displayName: string | null
  /** 已設定頭像時是帶版本參數的 `/api/me/avatar?...`；未設定時為 null。 */
  avatarUrl: string | null
  deptId: string | null
  entryYear: number | null
  program: Program | null
  /** 已綁定的 AIS 學號（遮蔽後，例如 `013***40`）；尚未綁定時為 `null`。 */
  studentIdMasked: string | null
}

export interface Department {
  deptId: string
  name: string
  college: string | null
}

export function getProfile(): Promise<ProfileData> {
  return apiFetch<ProfileData>('/api/me/profile')
}

export function updateProfile(patch: ProfilePatch): Promise<ProfileData> {
  return apiFetch<ProfileData>('/api/me/profile', { method: 'PATCH', body: JSON.stringify(patch) })
}

export function getDepartments(): Promise<{ departments: Department[] }> {
  return apiFetch<{ departments: Department[] }>('/api/departments')
}

export function uploadAvatar(dataUrl: string): Promise<{ avatarUrl: string | null }> {
  return apiFetch<{ avatarUrl: string | null }>('/api/me/avatar', {
    method: 'PUT',
    body: JSON.stringify({ dataUrl }),
  })
}

export function deleteAvatar(): Promise<void> {
  return apiFetch<void>('/api/me/avatar', { method: 'DELETE' })
}
