// 帳戶設定相關端點：`GET /api/departments`、`PUT/GET/DELETE /api/me/avatar`。
// 規格：docs/design/api-spec.md §7.8；密碼與頭像都不落日誌，回應不把二進位轉成 base64。
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { fail, makeMeta, ok } from '../http/envelope.js'
import { asObject, isSameOrigin, readJsonBody, RequestBodyError } from '../http/request.js'
import { resolveIdentity } from '../auth/identity.js'
import type { Identity } from '../auth/identity.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_AVATAR_BYTES = 256 * 1024
// base64 膨脹約 4/3，加上 data URL 前綴與 JSON 外殼仍留有餘裕。
const MAX_AVATAR_BODY_BYTES = 400 * 1024
const AVATAR_DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

export type AvatarMimeType = 'image/png' | 'image/jpeg' | 'image/webp'

export function detectImageMime(bytes: Buffer): AvatarMimeType | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png'
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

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

function notFound(requestId: string, message: string): Reply {
  return {
    status: 404,
    body: fail({ code: 'RESOURCE_NOT_FOUND', message, retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

export interface AccountRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

interface AvatarRow {
  mime_type: string
  bytes: Buffer | Uint8Array | string
  updated_at: string | Date
}

function avatarVersion(value: unknown): string | null {
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isNaN(time) ? null : String(time)
  }
  if (typeof value !== 'string' || value.trim() === '') return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? encodeURIComponent(value) : String(time)
}

export function avatarUrlFor(updatedAt: unknown): string | null {
  const version = avatarVersion(updatedAt)
  return version === null ? null : `/api/me/avatar?v=${version}`
}

export function createAccountRoutes({ query, devUserSub, nodeEnv }: AccountRouteOptions): Route[] {
  const identityFor = (ctx: RouteContext): Promise<Identity | null> =>
    resolveIdentity(ctx.req, query, { devUserSub, nodeEnv })

  return [
    {
      method: 'GET',
      path: '/api/departments',
      handler: async (ctx) => {
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const result = await query(
          `select dept_id, name, college from departments where active = true order by dept_id`,
        )
        const rows = result.rows as Array<{ dept_id: string; name: string; college: string | null }>
        return {
          status: 200,
          body: ok(
            {
              departments: rows.map((row) => ({
                deptId: row.dept_id,
                name: row.name,
                college: row.college ?? null,
              })),
            },
            makeMeta(ctx.requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'PUT',
      path: '/api/me/avatar',
      handler: async (ctx) => {
        const { requestId } = ctx
        if (!isSameOrigin(ctx.req)) return originMismatch(requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)

        let raw: unknown
        try {
          raw = await readJsonBody(ctx.req, MAX_AVATAR_BODY_BYTES)
        } catch (error) {
          if (error instanceof RequestBodyError) {
            return badRequest(
              requestId,
              error.reason === 'too-large' ? '頭像檔案過大（上限 256 KB）。' : '請求 body 不是合法 JSON。',
              [
                {
                  field: 'dataUrl',
                  reason: error.reason === 'too-large' ? 'avatar-too-large' : 'invalid-json',
                },
              ],
            )
          }
          throw error
        }
        const object = asObject(raw)
        if (!object) {
          return badRequest(requestId, '請求 body 必須是 JSON 物件。', [
            { field: 'dataUrl', reason: 'required' },
          ])
        }
        for (const key of Object.keys(object)) {
          if (key !== 'dataUrl') {
            return badRequest(requestId, `不允許的欄位：${key}`, [{ field: key, reason: 'unknown-field' }])
          }
        }
        if (typeof object.dataUrl !== 'string' || object.dataUrl.trim() === '') {
          return badRequest(requestId, '缺少頭像資料（dataUrl）。', [
            { field: 'dataUrl', reason: 'required' },
          ])
        }

        const match = AVATAR_DATA_URL.exec(object.dataUrl.trim())
        if (!match) {
          return badRequest(requestId, '頭像只接受 PNG、JPEG 或 WebP 的 base64 data URL。', [
            { field: 'dataUrl', reason: 'unsupported-format' },
          ])
        }
        const declaredMime = match[1] as AvatarMimeType
        const bytes = Buffer.from(match[2] ?? '', 'base64')
        if (bytes.length === 0) {
          return badRequest(requestId, '頭像檔案是空的。', [{ field: 'dataUrl', reason: 'empty-avatar' }])
        }
        if (bytes.length > MAX_AVATAR_BYTES) {
          return badRequest(requestId, '頭像檔案過大（上限 256 KB）。', [
            { field: 'dataUrl', reason: 'avatar-too-large' },
          ])
        }
        const detectedMime = detectImageMime(bytes)
        if (!detectedMime) {
          return badRequest(requestId, '頭像檔案內容不是 PNG、JPEG 或 WebP（不支援 SVG／GIF）。', [
            { field: 'dataUrl', reason: 'unsupported-image' },
          ])
        }
        if (detectedMime !== declaredMime) {
          return badRequest(requestId, '頭像檔案格式與宣告的類型不符。', [
            { field: 'dataUrl', reason: 'mime-mismatch' },
          ])
        }

        const saved = await query(
          `insert into user_avatars (user_id, mime_type, bytes, updated_at)
           values ($1::uuid, $2, $3, now())
           on conflict (user_id) do update
             set mime_type = excluded.mime_type,
                 bytes = excluded.bytes,
                 updated_at = now()
           returning updated_at`,
          [identity.userId, detectedMime, bytes],
        )
        const updatedAt = (saved.rows[0] as { updated_at?: unknown } | undefined)?.updated_at ?? new Date()
        return {
          status: 200,
          body: ok({ avatarUrl: avatarUrlFor(updatedAt) }, makeMeta(requestId)),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'GET',
      path: '/api/me/avatar',
      handler: async (ctx) => {
        const { requestId } = ctx
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)
        const result = await query(
          `select mime_type, bytes, updated_at from user_avatars where user_id = $1::uuid`,
          [identity.userId],
        )
        const row = result.rows[0] as AvatarRow | undefined
        if (!row) return notFound(requestId, '尚未設定頭像。')
        const body = Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes)
        return {
          status: 200,
          body,
          headers: {
            'Content-Type': row.mime_type,
            'Cache-Control': 'private, no-store',
            'Content-Disposition': 'inline',
            'X-Content-Type-Options': 'nosniff',
          },
        }
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/avatar',
      handler: async (ctx) => {
        const { requestId } = ctx
        if (!isSameOrigin(ctx.req)) return originMismatch(requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(requestId)
        await query(`delete from user_avatars where user_id = $1::uuid`, [identity.userId])
        return { status: 204, headers: NO_STORE }
      },
    },
  ]
}
