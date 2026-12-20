// 路由共用小工具：統一 envelope、JSON body 讀取與平台管理員檢查。
import type { IncomingMessage } from 'node:http'
import type { QueryFn, Reply, RouteContext } from '../app.js'
import { fail, makeMeta } from '../http/envelope.js'
import { asObject, readJsonBody, RequestBodyError } from '../http/request.js'
import { resolveIdentity } from '../auth/identity.js'
import type { Identity, IdentityOptions } from '../auth/identity.js'

export const NO_STORE = { 'Cache-Control': 'no-store' }

export function errorReply(
  status: number,
  code: string,
  message: string,
  requestId: string,
  details?: unknown[],
): Reply {
  return {
    status,
    body: fail({ code, message, ...(details ? { details } : {}), retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

export function okReply(data: unknown, requestId: string): Reply {
  return {
    status: 200,
    body: { data, meta: makeMeta(requestId) },
    headers: NO_STORE,
  }
}

export async function readObjectBody(
  req: IncomingMessage,
  requestId: string,
  limit?: number,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; reply: Reply }> {
  let raw: unknown
  try {
    raw = await readJsonBody(req, limit)
  } catch (error) {
    if (error instanceof RequestBodyError) {
      const message =
        error.reason === 'too-large'
          ? '請求內容過大。'
          : error.reason === 'missing'
            ? '缺少請求內容。'
            : '請求 body 不是合法 JSON。'
      return { ok: false, reply: errorReply(400, 'REQUEST_INVALID', message, requestId) }
    }
    throw error
  }
  const body = asObject(raw)
  if (!body) return { ok: false, reply: errorReply(400, 'REQUEST_INVALID', '請求 body 必須是 JSON 物件。', requestId) }
  return { ok: true, body }
}

export interface RouteAuth {
  identity: Identity | null
  requireIdentity: () => Promise<Identity | null>
  requireAdmin: () => Promise<Identity | null>
}

export function makeAuth(query: QueryFn, options: IdentityOptions): {
  identityFor: (ctx: RouteContext) => Promise<Identity | null>
  requireIdentityReply: (ctx: RouteContext) => Promise<{ identity: Identity } | { reply: Reply }>
  requireAdminReply: (ctx: RouteContext) => Promise<{ identity: Identity } | { reply: Reply }>
} {
  const identityFor = (ctx: RouteContext) => resolveIdentity(ctx.req, query, options)
  async function requireIdentityReply(ctx: RouteContext): Promise<{ identity: Identity } | { reply: Reply }> {
    const identity = await identityFor(ctx)
    if (!identity) return { reply: errorReply(401, 'AUTH_REQUIRED', '請先登入。', ctx.requestId) }
    return { identity }
  }
  async function requireAdminReply(ctx: RouteContext): Promise<{ identity: Identity } | { reply: Reply }> {
    const result = await requireIdentityReply(ctx)
    if ('reply' in result) return result
    if (result.identity.role !== 'admin' && result.identity.role !== 'sysadmin') {
      return { reply: errorReply(403, 'AUTH_FORBIDDEN', '需要平台管理員權限。', ctx.requestId) }
    }
    return result
  }
  return { identityFor, requireIdentityReply, requireAdminReply }
}
