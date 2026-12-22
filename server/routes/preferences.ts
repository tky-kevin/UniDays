// 使用者偏好設定：GET/PATCH /api/me/preferences。
// 儲存主題、計分規定（含自訂範本）與最近搜尋，讓偏好跨裝置同步。
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { fail, makeMeta, ok } from '../http/envelope.js'
import { asObject, isSameOrigin, readJsonBody, RequestBodyError } from '../http/request.js'
import { resolveIdentity } from '../auth/identity.js'
import {
  GRADING_SCHEME_PRESETS,
  validateGradingScheme,
  type GradingScheme,
} from '../../src/grades/gradingSchemes.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const ALLOWED_KEYS = new Set(['theme', 'grading', 'recentSearches'])
const MAX_CUSTOM_SCHEMES = 20
const MAX_RECENT_SEARCHES = 6
const MAX_RECENT_LENGTH = 80

export interface PreferencesRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

function unauthorized(requestId: string): Reply {
  return {
    status: 401,
    body: fail({ code: 'AUTH_REQUIRED', message: '請先登入。', retryable: false }, makeMeta(requestId)),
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

function originMismatch(requestId: string): Reply {
  return {
    status: 403,
    body: fail({ code: 'AUTH_ORIGIN_MISMATCH', message: '同源檢查未通過。', retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string; field: string }

function parseGrading(value: unknown): ParseResult<{ selectedId: string; custom: GradingScheme[] }> {
  if (!isRecord(value)) return { ok: false, field: 'grading', message: 'grading 必須是物件。' }
  const selectedId = typeof value.selectedId === 'string' ? value.selectedId.trim() : ''
  if (!selectedId || selectedId.length > 80) {
    return { ok: false, field: 'grading.selectedId', message: 'grading.selectedId 必填且最多 80 字元。' }
  }
  if (!Array.isArray(value.custom)) {
    return { ok: false, field: 'grading.custom', message: 'grading.custom 必須是陣列。' }
  }
  if (value.custom.length > MAX_CUSTOM_SCHEMES) {
    return { ok: false, field: 'grading.custom', message: `自訂計分規定最多 ${MAX_CUSTOM_SCHEMES} 組。` }
  }

  const presetIds = new Set(GRADING_SCHEME_PRESETS.map((preset) => preset.id))
  const ids = new Set<string>()
  const custom: GradingScheme[] = []
  for (let index = 0; index < value.custom.length; index += 1) {
    const raw = value.custom[index]
    if (!isRecord(raw)) {
      return { ok: false, field: `grading.custom[${index}]`, message: '自訂計分規定格式不正確。' }
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    const name = typeof raw.name === 'string' ? raw.name.trim() : ''
    const description = typeof raw.description === 'string' ? raw.description.trim() : ''
    const maxScore = raw.maxScore
    if (!id || id.length > 80 || presetIds.has(id) || ids.has(id)) {
      return {
        ok: false,
        field: `grading.custom[${index}].id`,
        message: '自訂計分規定的 id 不可空白、重複或使用內建 id。',
      }
    }
    if (!name || name.length > 80) {
      return { ok: false, field: `grading.custom[${index}].name`, message: '自訂計分規定名稱必填且最多 80 字元。' }
    }
    if (description.length > 300) {
      return { ok: false, field: `grading.custom[${index}].description`, message: '描述最多 300 字元。' }
    }
    if (typeof maxScore !== 'number' || maxScore !== 100) {
      return {
        ok: false,
        field: `grading.custom[${index}]`,
        message: '自訂計分規定需要 maxScore=100。',
      }
    }
    if (!Array.isArray(raw.bands)) {
      return { ok: false, field: `grading.custom[${index}].bands`, message: 'bands 必須是陣列。' }
    }
    const bands = raw.bands.map((entry) => {
      if (!isRecord(entry)) {
        return { min: Number.NaN, max: Number.NaN, letter: '', label: '', points: Number.NaN }
      }
      const label = typeof entry.label === 'string' ? entry.label.trim() : ''
      const letter = typeof entry.letter === 'string' && entry.letter.trim() !== '' ? entry.letter.trim() : label
      return {
        min: typeof entry.min === 'number' ? entry.min : Number.NaN,
        max: typeof entry.max === 'number' ? entry.max : Number.NaN,
        letter,
        label,
        points: typeof entry.points === 'number' ? entry.points : Number.NaN,
      }
    })
    const candidate: GradingScheme = {
      id,
      name,
      description,
      maxScore,
      bands,
      builtin: false,
    }
    const problems = validateGradingScheme(candidate)
    if (problems.length > 0) {
      return { ok: false, field: `grading.custom[${index}]`, message: problems[0] ?? '自訂計分規定格式不正確。' }
    }
    if (bands.length > 30) {
      return { ok: false, field: `grading.custom[${index}].bands`, message: '等第級距最多 30 個。' }
    }
    ids.add(id)
    custom.push(candidate)
  }

  if (!presetIds.has(selectedId) && !ids.has(selectedId)) {
    return { ok: false, field: 'grading.selectedId', message: 'selectedId 必須是內建或自訂計分規定。' }
  }
  return { ok: true, value: { selectedId, custom } }
}

function parseRecentSearches(value: unknown): ParseResult<string[]> {
  if (!Array.isArray(value)) return { ok: false, field: 'recentSearches', message: 'recentSearches 必須是陣列。' }
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      return { ok: false, field: 'recentSearches', message: 'recentSearches 只能包含文字。' }
    }
    const trimmed = item.trim()
    if (!trimmed) continue
    if (trimmed.length > MAX_RECENT_LENGTH) {
      return { ok: false, field: 'recentSearches', message: `單筆最近搜尋最多 ${MAX_RECENT_LENGTH} 字元。` }
    }
    if (seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
    if (result.length >= MAX_RECENT_SEARCHES) break
  }
  return { ok: true, value: result }
}

export function createPreferencesRoutes({ query, devUserSub, nodeEnv }: PreferencesRouteOptions): Route[] {
  const identityFor = (ctx: RouteContext) => resolveIdentity(ctx.req, query, { devUserSub, nodeEnv })

  return [
    {
      method: 'GET',
      path: '/api/me/preferences',
      handler: async (ctx) => {
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const rows = (
          await query(`select preferences from user_preferences where user_id = $1::uuid`, [identity.userId])
        ).rows as Array<{ preferences?: unknown }>
        const preferences = isRecord(rows[0]?.preferences) ? rows[0].preferences : {}
        return { status: 200, body: ok({ preferences }, makeMeta(ctx.requestId)), headers: NO_STORE }
      },
    },
    {
      method: 'PATCH',
      path: '/api/me/preferences',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)

        let raw: unknown
        try {
          raw = await readJsonBody(ctx.req)
        } catch (error) {
          if (error instanceof RequestBodyError) {
            return badRequest(ctx.requestId, '請求 body 不是合法 JSON。')
          }
          throw error
        }
        const body = asObject(raw)
        if (!body) return badRequest(ctx.requestId, '請求 body 必須是 JSON 物件。')
        for (const key of Object.keys(body)) {
          if (!ALLOWED_KEYS.has(key)) {
            return badRequest(ctx.requestId, `不支援的偏好設定欄位：${key}`, [
              { field: key, reason: 'unknown-field' },
            ])
          }
        }

        const patch: Record<string, unknown> = {}
        if ('theme' in body) {
          if (body.theme !== 'light' && body.theme !== 'dark') {
            return badRequest(ctx.requestId, 'theme 只接受 light 或 dark。', [
              { field: 'theme', reason: 'light-or-dark' },
            ])
          }
          patch.theme = body.theme
        }
        if ('grading' in body) {
          const parsed = parseGrading(body.grading)
          if (!parsed.ok) {
            return badRequest(ctx.requestId, parsed.message, [{ field: parsed.field, reason: 'invalid' }])
          }
          patch.grading = parsed.value
        }
        if ('recentSearches' in body) {
          const parsed = parseRecentSearches(body.recentSearches)
          if (!parsed.ok) {
            return badRequest(ctx.requestId, parsed.message, [{ field: parsed.field, reason: 'invalid' }])
          }
          patch.recentSearches = parsed.value
        }

        const saved = await query(
          `insert into user_preferences (user_id, preferences, updated_at)
           values ($1::uuid, $2::jsonb, now())
           on conflict (user_id) do update
             set preferences = user_preferences.preferences || excluded.preferences,
                 updated_at = now()
           returning preferences`,
          [identity.userId, JSON.stringify(patch)],
        )
        const preferences = isRecord((saved.rows[0] as { preferences?: unknown } | undefined)?.preferences)
          ? ((saved.rows[0] as { preferences: Record<string, unknown> }).preferences)
          : patch
        return { status: 200, body: ok({ preferences }, makeMeta(ctx.requestId)), headers: NO_STORE }
      },
    },
  ]
}
