// 請求身分解析：demo 身分（僅非 production）→ 真實 session → DEV_USER_SUB。
// api-spec §2：cookie 工作階段是唯一認證方式；demo cookie 與 DEV_USER_SUB 只是本機展示用。
import type { IncomingMessage } from 'node:http'
import type { QueryFn } from '../app.js'
import { parseCookies } from '../http/cookies.js'
import { readSession } from './session.js'

export const SESSION_COOKIE = 'planner_session'
/** 只有非 production 會讀；讓 demo 介面直接切換 dev-student／dev-admin／dev-sysadmin。 */
export const DEMO_COOKIE = 'planner_demo_identity'

export interface Identity {
  userId: string
  email: string
  role: 'student' | 'admin' | 'sysadmin'
  googleSub: string
  /** `session`＝真的登入；`dev`＝本機替身，畫面上必須標示。 */
  source: 'session' | 'dev'
}

export interface IdentityOptions {
  devUserSub?: string
  nodeEnv?: string
}

interface UserRow {
  user_id: string
  email: string
  role: 'student' | 'admin' | 'sysadmin'
  google_sub: string
}

/**
 * 顯示名稱與系所不在此查；需要時再由各自的 route 撈，避免每次請求多打一次 join。
 *
 * 規則：
 * 0. 非 production 且帶 `planner_demo_identity` → 先用該 dev 使用者，讓 demo 可即時切換。
 * 1. 有 session cookie → 只認真實 session；session 無效就回 null（不默默退回 demo 身分）。
 * 2. 沒有 session 且非 production 且設了 DEV_USER_SUB → 用該 users 列。
 * 3. 其餘一律 null（呼叫端回 401 AUTH_REQUIRED）。
 */
export async function resolveIdentity(
  req: IncomingMessage,
  query: QueryFn,
  options: IdentityOptions = {},
): Promise<Identity | null> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development'
  const cookies = parseCookies(req.headers.cookie)

  const demoSub = cookies[DEMO_COOKIE]?.trim()
  if (nodeEnv !== 'production' && demoSub) {
    const demo = await query(`select user_id, email, role, google_sub from users where google_sub = $1`, [demoSub])
    const row = demo.rows[0] as UserRow | undefined
    if (row) {
      return { userId: row.user_id, email: row.email, role: row.role, googleSub: row.google_sub, source: 'dev' }
    }
  }

  const token = cookies[SESSION_COOKIE]
  if (token) {
    const session = await readSession(query, token)
    if (!session) return null
    return {
      userId: session.userId,
      email: session.email,
      role: session.role,
      googleSub: session.googleSub,
      source: 'session',
    }
  }

  const devUserSub = options.devUserSub?.trim()
  if (!devUserSub || nodeEnv === 'production') return null

  const result = await query(`select user_id, email, role, google_sub from users where google_sub = $1`, [devUserSub])
  const row = result.rows[0] as UserRow | undefined
  if (!row) return null
  return { userId: row.user_id, email: row.email, role: row.role, googleSub: row.google_sub, source: 'dev' }
}
