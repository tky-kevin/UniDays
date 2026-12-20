// Demo 身分切換：只在非 production 啟用。
// 介面可切 dev-student／dev-admin／dev-sysadmin，不需要改環境變數重啟。
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { fail, makeMeta, ok } from '../http/envelope.js'
import { clearCookie, parseCookies, serializeCookie } from '../http/cookies.js'
import { asObject, isSameOrigin, readJsonBody, RequestBodyError } from '../http/request.js'
import { DEMO_COOKIE } from '../auth/identity.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const DEMO_SUBS = ['dev-student', 'dev-admin', 'dev-sysadmin'] as const
const SEVEN_DAYS = 7 * 24 * 60 * 60

interface DemoRow {
  google_sub: string
  email: string
  role: 'student' | 'admin' | 'sysadmin'
}

function notFound(requestId: string): Reply {
  return {
    status: 404,
    body: fail({ code: 'RESOURCE_NOT_FOUND', message: 'Demo 身分切換只在非 production 環境提供。', retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

function badRequest(requestId: string, message: string): Reply {
  return {
    status: 400,
    body: fail({ code: 'REQUEST_INVALID', message, retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

function originMismatch(requestId: string): Reply {
  return {
    status: 403,
    body: fail({ code: 'AUTH_ORIGIN_MISMATCH', message: '請求來源與站台不同源。', retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

type BodyResult = { kind: 'ok'; value: unknown } | { kind: 'error'; reply: Reply }

async function readBody(req: RouteContext['req'], requestId: string): Promise<BodyResult> {
  try {
    const raw = await readJsonBody(req)
    return { kind: 'ok', value: raw ?? {} }
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return {
        kind: 'error',
        reply: badRequest(requestId, error.reason === 'too-large' ? '請求 body 過大。' : '請求 body 不是合法 JSON。'),
      }
    }
    throw error
  }
}

export interface DemoRouteOptions {
  query: QueryFn
  nodeEnv?: string
}

export function createDemoRoutes({ query, nodeEnv }: DemoRouteOptions): Route[] {
  const disabled = (): boolean => (nodeEnv ?? process.env.NODE_ENV ?? 'development') === 'production'
  const load = async (): Promise<DemoRow[]> => {
    const result = await query(
      `select google_sub, email, role from users where google_sub = any($1::text[]) order by google_sub`,
      [DEMO_SUBS],
    )
    return result.rows as DemoRow[]
  }

  return [
    {
      method: 'GET',
      path: '/auth/demo',
      handler: async (ctx) => {
        if (disabled()) return notFound(ctx.requestId)
        const rows = await load()
        const cookies = parseCookies(ctx.req.headers.cookie)
        const cookieSub = cookies[DEMO_COOKIE]?.trim() ?? ''
        const cookieIdentity = rows.some((row) => row.google_sub === cookieSub)
        const fallback = process.env.DEV_USER_SUB?.trim() || 'dev-student'
        const current = cookieIdentity
          ? cookieSub
          : rows.some((row) => row.google_sub === fallback)
            ? fallback
            : (rows[0]?.google_sub ?? 'dev-student')
        return {
          status: 200,
          body: ok(
            {
              enabled: true,
              current,
              // cookie＝使用者明確選過 Demo 身分（resolveIdentity 會優先採用）；
              // fallback＝只是預設替身，若同時有 Google session，實際生效的是 session。
              source: cookieIdentity ? 'cookie' : 'fallback',
              identities: rows.map((row) => ({
                sub: row.google_sub,
                email: row.email,
                role: row.role,
              })),
            },
            makeMeta(ctx.requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'POST',
      path: '/auth/demo',
      handler: async (ctx) => {
        if (disabled()) return notFound(ctx.requestId)
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const body = await readBody(ctx.req, ctx.requestId)
        if (body.kind === 'error') return body.reply
        const object = asObject(body.value)
        const sub = object && typeof object.sub === 'string' ? object.sub.trim() : ''
        if (!sub) return badRequest(ctx.requestId, '缺少 sub。')

        const rows = await load()
        const target = rows.find((row) => row.google_sub === sub)
        if (!target) return badRequest(ctx.requestId, `不支援的 demo 身分：${sub}`)

        return {
          status: 200,
          body: ok(
            { sub: target.google_sub, email: target.email, role: target.role },
            makeMeta(ctx.requestId),
          ),
          headers: {
            ...NO_STORE,
            'Set-Cookie': serializeCookie(DEMO_COOKIE, target.google_sub, {
              maxAgeSeconds: SEVEN_DAYS,
              httpOnly: true,
              sameSite: 'Lax',
              secure: Boolean((ctx.req.socket as { encrypted?: boolean }).encrypted),
            }),
          },
        }
      },
    },
    {
      method: 'DELETE',
      path: '/auth/demo',
      handler: async (ctx) => {
        if (disabled()) return notFound(ctx.requestId)
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        return {
          status: 204,
          headers: { ...NO_STORE, 'Set-Cookie': clearCookie(DEMO_COOKIE) },
        }
      },
    },
  ]
}
