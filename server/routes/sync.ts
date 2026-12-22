// `GET/PATCH /api/me/profile`、`POST /api/me/sync/ais`、`POST /api/me/sync/ais/{syncId}`、`DELETE …`。
// 規格：docs/design/api-spec.md §7.6（同步）／§7.7（學籍與學號綁定）。
// 安全：只有本人能同步自己的資料；密碼不落庫、不落日誌；學號綁在 Google 身分底下，回應只給遮蔽後的帳號。
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { fail, makeMeta, ok } from '../http/envelope.js'
import type { ErrorCodeLike } from '../http/envelope.js'
import { asObject, isSameOrigin, readJsonBody, RequestBodyError } from '../http/request.js'
import { resolveIdentity } from '../auth/identity.js'
import type { Identity } from '../auth/identity.js'
import { AisSyncService, SyncError, maskAccount } from '../ais/sync.js'
import { createAisImporter } from '../importers/ais.js'
import { ImporterRegistry } from '../importers/registry.js'
import { ImporterError } from '../importers/types.js'
import { avatarUrlFor } from './account.js'

const NO_STORE = { 'Cache-Control': 'no-store' }

function unauthorized(requestId: string): Reply {
  return {
    status: 401,
    body: fail({ code: 'AUTH_REQUIRED', message: '請先登入。', retryable: false }, makeMeta(requestId)),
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

function badRequest(requestId: string, message: string, details: unknown[] = []): Reply {
  return {
    status: 400,
    body: fail({ code: 'REQUEST_INVALID', message, details, retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

function syncFailure(requestId: string, error: SyncError | unknown): Reply {
  if (error instanceof SyncError) {
    return {
      status: error.httpStatus,
      body: fail(
        {
          code: error.code as ErrorCodeLike,
          message: error.message,
          retryable: error.code !== 'SYNC_NOT_FOUND' && error.code !== 'AIS_CREDENTIALS_NOT_CONFIGURED',
        },
        makeMeta(requestId),
      ),
      headers: NO_STORE,
    }
  }
  return {
    status: 500,
    body: fail(
      { code: 'INTERNAL', message: '伺服器發生未預期的錯誤，請帶著 requestId 回報。', retryable: true },
      makeMeta(requestId),
    ),
    headers: NO_STORE,
  }
}

function unwrapImporterError(error: unknown): unknown {
  if (error instanceof ImporterError) {
    if (error.code === 'IMPORTER_UNAVAILABLE' || error.code === 'IMPORTER_NOT_FOUND') {
      return new SyncError('AIS_CREDENTIALS_NOT_CONFIGURED', 503, error.message)
    }
    if (error.cause !== undefined) return error.cause
  }
  return error
}

type BodyResult = { kind: 'ok'; value: Record<string, unknown> } | { kind: 'error'; reply: Reply }

async function readBodyOrReply(req: RouteContext['req'], requestId: string): Promise<BodyResult> {
  try {
    const raw = await readJsonBody(req)
    if (raw === undefined) return { kind: 'ok', value: {} }
    const object = asObject(raw)
    if (!object) return { kind: 'error', reply: badRequest(requestId, '請求 body 必須是 JSON 物件。') }
    return { kind: 'ok', value: object }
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

interface UserProfileRow {
  dept_id: string | null
  entry_year: number | null
  program: string
  ais_account?: string | null
  email?: string | null
  display_name?: string | null
  avatar_updated_at?: string | Date | null
}

async function loadProfile(query: QueryFn, userId: string): Promise<UserProfileRow | null> {
  const result = await query(
    `select u.dept_id, u.entry_year, u.program, u.ais_account, u.email, u.display_name,
            a.updated_at as avatar_updated_at
       from users u
       left join user_avatars a on a.user_id = u.user_id
      where u.user_id = $1::uuid`,
    [userId],
  )
  return (result.rows[0] as UserProfileRow | undefined) ?? null
}

function profilePayload(row: UserProfileRow) {
  return {
    email: row.email ?? null,
    displayName: row.display_name ?? null,
    avatarUrl: row.avatar_updated_at ? avatarUrlFor(row.avatar_updated_at) : null,
    deptId: row.dept_id,
    entryYear: row.entry_year,
    program: row.program ?? 'day',
    studentIdMasked: row.ais_account ? maskAccount(row.ais_account) : null,
  }
}

const ACCOUNT_PATTERN = /^[A-Za-z0-9]{4,32}$/
const DISPLAY_NAME_MAX = 50

function normalizeAccount(value: string): string {
  return value.trim().toUpperCase()
}

export interface SyncRouteOptions {
  query: QueryFn
  service: AisSyncService
  /** AIS 插件是否可用；現在每位學生自帶學號／密碼，正式環境固定為 true。 */
  aisConfigured?: boolean
  devUserSub?: string
  nodeEnv?: string
}

export function createSyncRoutes({ query, service, aisConfigured = true, devUserSub, nodeEnv }: SyncRouteOptions): Route[] {
  const identityFor = (ctx: RouteContext): Promise<Identity | null> =>
    resolveIdentity(ctx.req, query, { devUserSub, nodeEnv })
  const importers = new ImporterRegistry()
  importers.register(createAisImporter({ service, configured: aisConfigured }))

  return [
    {
      method: 'POST',
      path: '/api/me/sync/ais',
      handler: async (ctx) => {
        const { requestId } = ctx
        if (!isSameOrigin(ctx.req)) return originMismatch(requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)

        const body = await readBodyOrReply(ctx.req, requestId)
        if (body.kind === 'error') return body.reply
        const fields = body.value
        const allowed = new Set(['account', 'password'])
        for (const key of Object.keys(fields)) {
          if (!allowed.has(key)) {
            return badRequest(requestId, `不允許的欄位：${key}`, [{ field: key, reason: 'unknown-field' }])
          }
        }
        if (fields.account !== undefined && typeof fields.account !== 'string') {
          return badRequest(requestId, '學號必須是字串。', [{ field: 'account', reason: 'must-be-string' }])
        }
        if (fields.password !== undefined && typeof fields.password !== 'string') {
          return badRequest(requestId, '密碼必須是字串。', [{ field: 'password', reason: 'must-be-string' }])
        }

        let requestedAccount: string | null = null
        if (typeof fields.account === 'string') {
          const normalized = normalizeAccount(fields.account)
          if (!ACCOUNT_PATTERN.test(normalized)) {
            return badRequest(requestId, '學號格式不正確（4–32 碼英數字）。', [
              { field: 'account', reason: 'must-be-4-32-alphanumeric' },
            ])
          }
          requestedAccount = normalized
        }
        const password = typeof fields.password === 'string' ? fields.password : ''

        const profile = await loadProfile(query, identity.userId)
        const boundAccount = profile?.ais_account?.trim() ? normalizeAccount(profile.ais_account) : null
        const account = requestedAccount ?? boundAccount
        if (!account) {
          return badRequest(requestId, '尚未綁定學號，請先輸入學號。', [{ field: 'account', reason: 'required' }])
        }
        if (password.length === 0) {
          return badRequest(requestId, '請輸入 AIS 密碼。', [{ field: 'password', reason: 'required' }])
        }
        // 這次有帶學號＝首次綁定或更換學號；否則沿用已綁定的學號。
        const source: 'bound' | 'request' = requestedAccount ? 'request' : 'bound'

        try {
          const plugin = importers.requireAvailable('ais')
          const started = await plugin.start({ userId: identity.userId, account, password, source })
          return {
            status: 202,
            body: ok(
              {
                syncId: started.challengeId,
                captchaImage: started.challenge?.imageDataUrl ?? '',
                expiresAt: started.challenge?.expiresAt ?? '',
                accountMasked: started.accountMasked ?? '',
                source: (started.meta?.source as 'bound' | 'request' | undefined) ?? source,
              },
              makeMeta(requestId),
            ),
            headers: NO_STORE,
          }
        } catch (error) {
          return syncFailure(requestId, unwrapImporterError(error))
        }
      },
    },
    {
      method: 'POST',
      path: '/api/me/sync/ais/:syncId',
      handler: async (ctx) => {
        const { requestId, params } = ctx
        if (!isSameOrigin(ctx.req)) return originMismatch(requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)

        const body = await readBodyOrReply(ctx.req, requestId)
        if (body.kind === 'error') return body.reply
        const captcha = body.value.captcha
        if (typeof captcha !== 'string') {
          return badRequest(requestId, '缺少 captcha（四碼英數字）。', [{ field: 'captcha', reason: 'required' }])
        }

        try {
          const plugin = importers.requireAvailable('ais')
          const outcome = await plugin.complete({ userId: identity.userId, challengeId: params.syncId ?? null, answer: captcha })
          const profile = await loadProfile(query, identity.userId)
          const missing: string[] = []
          if (!profile?.dept_id) missing.push('deptId')
          if (!profile?.entry_year) missing.push('entryYear')
          const meta = (outcome.meta ?? {}) as { counts?: unknown; dataSyncedAt?: unknown; unmatched?: unknown; persisted?: unknown }
          return {
            status: 200,
            body: ok(
              {
                status: 'succeeded' as const,
                counts: meta.counts,
                dataSyncedAt: meta.dataSyncedAt,
                unmatched: meta.unmatched ?? [],
                profile: {
                  deptId: profile?.dept_id ?? null,
                  entryYear: profile?.entry_year ?? null,
                  program: profile?.program ?? 'day',
                  missing,
                },
                warnings: outcome.warnings,
                persisted: meta.persisted,
              },
              makeMeta(requestId),
            ),
            headers: NO_STORE,
          }
        } catch (error) {
          return syncFailure(requestId, unwrapImporterError(error))
        }
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/sync/ais/:syncId',
      handler: async (ctx) => {
        const { requestId, params } = ctx
        if (!isSameOrigin(ctx.req)) return originMismatch(requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)
        const result = service.cancel(identity.userId, params.syncId)
        if (result === 'not-found') {
          return {
            status: 404,
            body: fail(
              { code: 'SYNC_NOT_FOUND', message: '找不到這個同步，可能已完成或已過期。', retryable: false },
              makeMeta(requestId),
            ),
            headers: NO_STORE,
          }
        }
        return { status: 204, headers: NO_STORE }
      },
    },
    {
      method: 'GET',
      path: '/api/me/profile',
      handler: async (ctx) => {
        const { requestId } = ctx
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)
        const row = await loadProfile(query, identity.userId)
        if (!row) return unauthorized(requestId)
        return {
          status: 200,
          body: ok(profilePayload(row), makeMeta(requestId)),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'PATCH',
      path: '/api/me/profile',
      handler: async (ctx) => {
        const { requestId } = ctx
        if (!isSameOrigin(ctx.req)) return originMismatch(requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)

        const body = await readBodyOrReply(ctx.req, requestId)
        if (body.kind === 'error') return body.reply
        const fields = body.value

        const allowed = new Set(['deptId', 'entryYear', 'program', 'displayName'])
        for (const key of Object.keys(fields)) {
          if (!allowed.has(key)) {
            return badRequest(requestId, `不允許的欄位：${key}`, [{ field: key, reason: 'unknown-field' }])
          }
        }

        const details: unknown[] = []
        let deptId: string | null = null
        let entryYear: number | null = null
        let program: string | null = null
        let displayName: string | null = null
        let displayNameProvided = false

        if (fields.deptId !== undefined) {
          if (typeof fields.deptId !== 'string' || fields.deptId.trim() === '') {
            details.push({ field: 'deptId', reason: 'must-be-non-empty-string' })
          } else {
            deptId = fields.deptId.trim()
            const found = await query(`select dept_id from departments where dept_id = $1`, [deptId])
            if (found.rows.length === 0) details.push({ field: 'deptId', reason: 'unknown-department' })
          }
        }
        if (fields.entryYear !== undefined) {
          const value = fields.entryYear
          if (typeof value !== 'number' || !Number.isInteger(value) || value < 100 || value > 130) {
            details.push({ field: 'entryYear', reason: 'must-be-integer-100-130' })
          } else entryYear = value
        }
        if (fields.program !== undefined) {
          if (fields.program !== 'day' && fields.program !== 'night') {
            details.push({ field: 'program', reason: "must-be-'day'-or-'night'" })
          } else program = fields.program
        }
        if (fields.displayName !== undefined) {
          if (fields.displayName !== null && typeof fields.displayName !== 'string') {
            details.push({ field: 'displayName', reason: 'must-be-string-or-null' })
          } else {
            const trimmed = typeof fields.displayName === 'string' ? fields.displayName.trim() : ''
            if (trimmed.length > DISPLAY_NAME_MAX) {
              details.push({ field: 'displayName', reason: 'must-be-at-most-50-chars' })
            } else {
              displayName = trimmed === '' ? null : trimmed
              displayNameProvided = true
            }
          }
        }
        if (details.length > 0) return badRequest(requestId, '學籍或顯示名稱資料不合法。', details)
        if (deptId === null && entryYear === null && program === null && !displayNameProvided) {
          return badRequest(requestId, '至少提供一個欄位（deptId／entryYear／program／displayName）。')
        }

        const updated = await query(
          `update users
              set dept_id    = coalesce($2, dept_id),
                  entry_year = coalesce($3, entry_year),
                  program    = coalesce($4, program),
                  display_name = case when $5::boolean then $6 else display_name end
            where user_id = $1::uuid
          returning user_id`,
          [identity.userId, deptId, entryYear, program, displayNameProvided, displayName],
        )
        if (updated.rows.length === 0) return unauthorized(requestId)
        const row = await loadProfile(query, identity.userId)
        if (!row) return unauthorized(requestId)
        return {
          status: 200,
          body: ok(profilePayload(row), makeMeta(requestId)),
          headers: NO_STORE,
        }
      },
    },
  ]
}
