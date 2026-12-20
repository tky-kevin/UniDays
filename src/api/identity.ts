// 前端身分解析：優先序與 server/auth/identity.ts 一致。
// 有效 Demo cookie → Google session → 非 production 的 Demo fallback。
// 頭像選單與管理端守門共用這份判斷，避免兩邊規則分岔。
import { apiFetch } from './client'
import { DEMO_IDENTITY_LABELS, type DemoIdentity, type DemoResponse } from '@/components/demoIdentities'

export interface SessionResponse {
  user: { userId: string; email: string; displayName: string | null }
  role: 'student' | 'admin' | 'sysadmin'
  expiresAt: string
}

export type EffectiveIdentity =
  | {
      kind: 'google'
      email: string
      role: 'student' | 'admin' | 'sysadmin'
    }
  | {
      kind: 'demo'
      sub: string
      email: string
      label: string
    }

export interface IdentitySources {
  session: SessionResponse | null
  demo: DemoResponse | null
}

/** 舊版 seed 的 Demo 帳號角色欄位未必同步，因此以保留帳號 sub 判斷管理權。 */
export function isDemoAdmin(sub: string): boolean {
  return sub === 'dev-admin' || sub === 'dev-sysadmin'
}

export function resolveEffectiveIdentity(
  session: SessionResponse | null,
  demo: DemoResponse | null,
): EffectiveIdentity | null {
  if (demo?.enabled && Array.isArray(demo.identities)) {
    const demoIdentity: DemoIdentity =
      demo.identities.find((identity) => identity.sub === demo.current) ??
      ({ sub: demo.current, email: '', role: 'student' } satisfies DemoIdentity)
    if (demo.source === 'cookie' || !session) {
      return {
        kind: 'demo',
        sub: demoIdentity.sub,
        email: demoIdentity.email,
        label: DEMO_IDENTITY_LABELS[demoIdentity.sub] ?? demoIdentity.sub,
      }
    }
  }

  if (session) {
    return {
      kind: 'google',
      email: session.user.email,
      role: session.role,
    }
  }

  return null
}

/** 管理端只保留平台管理員（admin）與最高管理員（sysadmin）；系所管理員機制已移除。 */
export function canAccessAdmin(identity: EffectiveIdentity | null): boolean {
  if (!identity) return false
  if (identity.kind === 'demo') return isDemoAdmin(identity.sub)
  return identity.role === 'sysadmin' || identity.role === 'admin'
}

export async function fetchIdentitySources(): Promise<IdentitySources> {
  const [sessionResult, demoResult] = await Promise.allSettled([
    apiFetch<SessionResponse>('/auth/session'),
    apiFetch<DemoResponse>('/auth/demo'),
  ])
  const sessionValue = sessionResult.status === 'fulfilled' ? sessionResult.value : null
  const demoValue = demoResult.status === 'fulfilled' ? demoResult.value : null
  return {
    session: sessionValue?.user?.email ? sessionValue : null,
    demo: demoValue?.enabled && Array.isArray(demoValue.identities) ? demoValue : null,
  }
}

export async function loadEffectiveIdentity(): Promise<EffectiveIdentity | null> {
  const { session, demo } = await fetchIdentitySources()
  return resolveEffectiveIdentity(session, demo)
}
