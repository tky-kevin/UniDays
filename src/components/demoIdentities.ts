export interface DemoIdentity {
  sub: string
  email: string
  role: 'student' | 'admin' | 'sysadmin'
}

export interface DemoResponse {
  enabled: boolean
  current: string
  /** cookie＝使用者明確選過 Demo 身分（優先於 Google session）；fallback＝未選過，使用預設替身。 */
  source?: 'cookie' | 'fallback'
  identities: DemoIdentity[]
}

export const DEMO_IDENTITY_LABELS: Record<string, string> = {
  'dev-student': '113級資工學生',
  'dev-admin': '管理員',
  'dev-sysadmin': '系統管理員',
}
