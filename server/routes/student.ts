// 學生端個人資料 API：修課紀錄、個人修正、條件覆蓋。
// 規格：docs/design/api-spec.md §7.9（本版新增）。
// 邊界：只處理本人資料；原始 AIS 快照不因個人修正而改寫，修正一律存 student_overrides。
import { randomUUID } from 'node:crypto'
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { fail, isoNow, makeMeta, ok } from '../http/envelope.js'
import { asObject, isSameOrigin, readJsonBody, RequestBodyError } from '../http/request.js'
import { resolveIdentity } from '../auth/identity.js'
import type { Identity } from '../auth/identity.js'
import type { RuleBundle, RequirementState } from '../../src/engine/ruleEngine.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_RECORD_KEY = 200
const MAX_COURSE_NAME = 200
const MAX_CREDITS = 60

const RECORD_STATUSES = new Set([
  'passed',
  'failed',
  'inProgress',
  'transfer',
  'waived',
  'excluded',
  'unknown',
])
const RECORD_CATEGORIES = new Set(['CE', 'REQ', 'ELE', 'required', 'elective', 'unknown'])
const CONDITION_STATES = new Set<RequirementState>(['met', 'notMet', 'unknown'])

export interface StudentRecordRow {
  record_key: string
  course_code: string
  course_name: string | null
  credits: string | number
  category: string
  status: string
  tags: string[] | null
  owner: string
  term: string | null
  synced_at: Date | string
  raw?: unknown
}

export interface RecordOverrideRow {
  record_key: string
  field: string
  value: string
}

export interface StudentProfileRow {
  dept_id: string | null
  entry_year: number | null
  program: string | null
}

export interface EffectiveRecord {
  recordKey: string
  courseCode: string
  courseName: string | null
  credits: number
  category: string
  status: string
  term: string | null
  tags: string[]
  owner: string
  source: 'ais' | 'manual' | 'seed'
  /** AIS 原始課號（分類可能把 courseCode 正規化成課名）；沒有時為 null。 */
  sourceCourseCode: string | null
  syncedAt: string
  overridden: string[]
  original: {
    courseName: string | null
    credits: number
    category: string
    status: string
  }
}

export interface RecordPatch {
  credits?: number
  category?: string
  status?: string
  courseName?: string
}

export interface Problem {
  field: string
  reason: string
}

type ParseResult<T> = { ok: true; value: T } | { ok: false; problems: Problem[] }

function timeOf(value: Date | string): string {
  return value instanceof Date ? isoNow(value) : value
}

function numberOf(value: string | number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** 把 DB 原始列＋個人修正合成畫面要用的有效值；不修改原始 snapshot。 */
export function effectiveRecord(
  row: StudentRecordRow,
  overrides: readonly RecordOverrideRow[],
): EffectiveRecord {
  const fields = new Map<string, string>()
  for (const override of overrides) {
    if (override.record_key === row.record_key) fields.set(override.field, override.value)
  }
  const creditsValue = fields.get('credits')
  const credits = creditsValue === undefined ? numberOf(row.credits) : Number(creditsValue)
  const raw = typeof row.raw === 'object' && row.raw !== null ? (row.raw as Record<string, unknown>) : null
  const rawCode = typeof raw?.courseCode === 'string' ? raw.courseCode.trim() : ''
  return {
    recordKey: row.record_key,
    courseCode: row.course_code,
    courseName: fields.get('course_name') ?? row.course_name,
    sourceCourseCode: rawCode.length > 0 ? rawCode : null,
    credits: Number.isFinite(credits) ? credits : numberOf(row.credits),
    category: fields.get('category') ?? row.category,
    status: fields.get('status') ?? row.status,
    term: row.term,
    tags: row.tags ?? [],
    owner: row.owner ?? 'own',
    source: row.record_key.startsWith('manual:')
      ? 'manual'
      : row.record_key.startsWith('dev-')
        ? 'seed'
        : 'ais',
    syncedAt: timeOf(row.synced_at),
    overridden: [...fields.keys()].sort(),
    original: {
      courseName: row.course_name,
      credits: numberOf(row.credits),
      category: row.category,
      status: row.status,
    },
  }
}

/** PATCH body：只接受 credits／category／status／courseName，且至少要有一項。 */
export function parseRecordPatch(value: unknown): ParseResult<RecordPatch> {
  const body = asObject(value)
  if (!body) return { ok: false, problems: [{ field: 'body', reason: '必須是 JSON 物件' }] }

  const allowed = new Set(['credits', 'category', 'status', 'courseName'])
  const problems: Problem[] = []
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) problems.push({ field: key, reason: '不允許的欄位' })
  }

  const patch: RecordPatch = {}
  if (body.credits !== undefined) {
    const credits = body.credits
    if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0 || credits > MAX_CREDITS) {
      problems.push({ field: 'credits', reason: `必須是 0–${MAX_CREDITS} 的數字` })
    } else {
      patch.credits = Math.round(credits * 10) / 10
    }
  }
  if (body.category !== undefined) {
    if (typeof body.category !== 'string' || !RECORD_CATEGORIES.has(body.category)) {
      problems.push({ field: 'category', reason: '不支援的分類' })
    } else {
      patch.category = body.category
    }
  }
  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !RECORD_STATUSES.has(body.status)) {
      problems.push({ field: 'status', reason: '不支援的狀態' })
    } else {
      patch.status = body.status
    }
  }
  if (body.courseName !== undefined) {
    if (typeof body.courseName !== 'string') {
      problems.push({ field: 'courseName', reason: '必須是字串' })
    } else {
      const name = body.courseName.trim()
      if (name.length === 0 || name.length > MAX_COURSE_NAME) {
        problems.push({ field: 'courseName', reason: `長度必須是 1–${MAX_COURSE_NAME}` })
      } else {
        patch.courseName = name
      }
    }
  }

  if (problems.length === 0 && Object.keys(patch).length === 0) {
    problems.push({ field: 'body', reason: '至少要提供一個可修改欄位' })
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, value: patch }
}

/** POST body：新增一筆個人紀錄（抵免、免修、資料缺漏）。 */
export function parseManualRecord(
  value: unknown,
): ParseResult<{
  courseCode: string
  credits: number
  category: string
  status: string
  courseName: string | null
  term: string | null
}> {
  const body = asObject(value)
  if (!body) return { ok: false, problems: [{ field: 'body', reason: '必須是 JSON 物件' }] }

  const allowed = new Set(['courseCode', 'credits', 'category', 'status', 'courseName', 'term'])
  const problems: Problem[] = []
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) problems.push({ field: key, reason: '不允許的欄位' })
  }

  const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : ''
  if (courseCode.length === 0 || courseCode.length > 40) {
    problems.push({ field: 'courseCode', reason: '長度必須是 1–40' })
  }

  const credits = body.credits
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0 || credits > MAX_CREDITS) {
    problems.push({ field: 'credits', reason: `必須是 0–${MAX_CREDITS} 的數字` })
  }

  const status = body.status
  if (typeof status !== 'string' || !RECORD_STATUSES.has(status)) {
    problems.push({ field: 'status', reason: '不支援的狀態' })
  }

  const category = body.category ?? 'unknown'
  if (typeof category !== 'string' || !RECORD_CATEGORIES.has(category)) {
    problems.push({ field: 'category', reason: '不支援的分類' })
  }

  let courseName: string | null = null
  if (body.courseName !== undefined && body.courseName !== null) {
    if (typeof body.courseName !== 'string') {
      problems.push({ field: 'courseName', reason: '必須是字串' })
    } else {
      const name = body.courseName.trim()
      if (name.length === 0 || name.length > MAX_COURSE_NAME) {
        problems.push({ field: 'courseName', reason: `長度必須是 1–${MAX_COURSE_NAME}` })
      } else {
        courseName = name
      }
    }
  }

  let term: string | null = null
  if (body.term !== undefined && body.term !== null && body.term !== '') {
    if (typeof body.term !== 'string' || !/^\d{3}-[1-4]$/.test(body.term.trim())) {
      problems.push({ field: 'term', reason: '格式必須是 115-1' })
    } else {
      term = body.term.trim()
    }
  }

  return problems.length > 0
    ? { ok: false, problems }
    : {
        ok: true,
        value: {
          courseCode,
          credits: Math.round((credits as number) * 10) / 10,
          category: category as string,
          status: status as string,
          courseName,
          term,
        },
      }
}

/** 條件覆蓋 body：bundleId＋state；unknown 代表清除覆蓋。 */
export function parseConditionOverride(value: unknown): ParseResult<{ bundleId: string; state: RequirementState }> {
  const body = asObject(value)
  if (!body) return { ok: false, problems: [{ field: 'body', reason: '必須是 JSON 物件' }] }
  const allowed = new Set(['bundleId', 'state'])
  const problems: Problem[] = []
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) problems.push({ field: key, reason: '不允許的欄位' })
  }
  const bundleId = typeof body.bundleId === 'string' ? body.bundleId.trim() : ''
  if (!/^[a-z0-9][a-z0-9-]*$/.test(bundleId)) {
    problems.push({ field: 'bundleId', reason: '格式不合法' })
  }
  const state = body.state
  if (typeof state !== 'string' || !CONDITION_STATES.has(state as RequirementState)) {
    problems.push({ field: 'state', reason: '只接受 met／notMet／unknown' })
  }
  return problems.length > 0
    ? { ok: false, problems }
    : { ok: true, value: { bundleId, state: state as RequirementState } }
}

/** 找出單一條件節點，讓路由可以限制「只有非學分條件能由學生手動設定」。 */
export function findRequirement(bundle: RuleBundle, requirementId: string): { kind: string; statusKey?: string } | null {
  const walk = (nodes: unknown): { kind: string; statusKey?: string } | null => {
    if (!Array.isArray(nodes)) return null
    for (const node of nodes) {
      if (typeof node !== 'object' || node === null) continue
      const record = node as { id?: unknown; kind?: unknown; statusKey?: unknown; children?: unknown }
      if (record.id === requirementId && typeof record.kind === 'string') {
        return {
          kind: record.kind,
          ...(typeof record.statusKey === 'string' ? { statusKey: record.statusKey } : {}),
        }
      }
      const found = walk(record.children)
      if (found) return found
    }
    return null
  }
  return walk(bundle.requirements)
}

export function isValidRecordKey(value: string): boolean {
  return value.length > 0 && value.length <= MAX_RECORD_KEY && !/[\u0000-\u001f]/.test(value)
}

function badRequest(requestId: string, message: string, problems: readonly Problem[] = []): Reply {
  return {
    status: 400,
    body: fail(
      {
        code: 'REQUEST_INVALID',
        message,
        ...(problems.length > 0 ? { details: [...problems] } : {}),
        retryable: false,
      },
      makeMeta(requestId),
    ),
    headers: NO_STORE,
  }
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

function notFound(requestId: string, message: string): Reply {
  return {
    status: 404,
    body: fail({ code: 'RESOURCE_NOT_FOUND', message, retryable: false }, makeMeta(requestId)),
    headers: NO_STORE,
  }
}

function ruleBundleNotFound(requestId: string, message: string): Reply {
  return {
    status: 404,
    body: fail(
      {
        code: 'RULE_BUNDLE_NOT_FOUND',
        message,
        details: [{ field: 'bundleId', reason: 'missing-profile-or-no-published-version' }],
        retryable: false,
      },
      makeMeta(requestId),
    ),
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
        reply: badRequest(
          requestId,
          error.reason === 'too-large' ? '請求 body 過大。' : '請求 body 不是合法 JSON。',
        ),
      }
    }
    throw error
  }
}

export interface StudentRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

export function createStudentRoutes({ query, devUserSub, nodeEnv }: StudentRouteOptions): Route[] {
  const identityFor = (ctx: RouteContext): Promise<Identity | null> =>
    resolveIdentity(ctx.req, query, { devUserSub, nodeEnv })

  const loadProfile = async (userId: string): Promise<StudentProfileRow | null> => {
    const result = await query(`select dept_id, entry_year, program from users where user_id = $1::uuid`, [userId])
    return (result.rows[0] as StudentProfileRow | undefined) ?? null
  }

  const loadRecord = async (userId: string, recordKey: string): Promise<StudentRecordRow | null> => {
    const result = await query(
      `select record_key, course_code, course_name, credits, category, status, tags, owner, term, raw, synced_at
         from student_records
        where user_id = $1::uuid and record_key = $2`,
      [userId, recordKey],
    )
    return (result.rows[0] as StudentRecordRow | undefined) ?? null
  }

  const loadRecordOverrides = async (userId: string, recordKey?: string): Promise<RecordOverrideRow[]> => {
    const result = await query(
      `select record_key, field, value
         from student_overrides
        where user_id = $1::uuid${recordKey === undefined ? '' : ' and record_key = $2'}`,
      recordKey === undefined ? [userId] : [userId, recordKey],
    )
    return result.rows as RecordOverrideRow[]
  }

  return [
    {
      method: 'GET',
      path: '/api/me/records',
      handler: async (ctx) => {
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const rows = (
          await query(
            `select record_key, course_code, course_name, credits, category, status, tags, owner, term, raw, synced_at
               from student_records
              where user_id = $1::uuid
              order by course_code, term nulls last, record_key`,
            [identity.userId],
          )
        ).rows as StudentRecordRow[]
        const overrides = await loadRecordOverrides(identity.userId)
        const sync = (
          await query(`select last_success_at from student_sync_state where user_id = $1::uuid`, [identity.userId])
        ).rows[0] as { last_success_at: Date | null } | undefined
        return {
          status: 200,
          body: ok(
            {
              records: rows.map((row) => effectiveRecord(row, overrides)),
              dataSyncedAt: sync?.last_success_at ? isoNow(sync.last_success_at) : null,
            },
            makeMeta(ctx.requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'POST',
      path: '/api/me/records',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const body = await readBody(ctx.req, ctx.requestId)
        if (body.kind === 'error') return body.reply
        const parsed = parseManualRecord(body.value)
        if (!parsed.ok) return badRequest(ctx.requestId, '新增紀錄的內容不合法。', parsed.problems)

        const recordKey = `manual:${randomUUID()}`
        const raw = { source: 'manual', ...parsed.value }
        await query(
          `insert into student_records
             (user_id, record_key, course_code, course_name, credits, category, status, term, raw, synced_at)
           values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, now())`,
          [
            identity.userId,
            recordKey,
            parsed.value.courseCode,
            parsed.value.courseName ?? null,
            parsed.value.credits,
            parsed.value.category,
            parsed.value.status,
            parsed.value.term,
            JSON.stringify(raw),
          ],
        )
        const row = await loadRecord(identity.userId, recordKey)
        if (!row) return notFound(ctx.requestId, '新增的紀錄不存在。')
        return {
          status: 201,
          body: ok(effectiveRecord(row, []), makeMeta(ctx.requestId)),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'PATCH',
      path: '/api/me/records/:recordKey',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const recordKey = ctx.params.recordKey ?? ''
        if (!isValidRecordKey(recordKey)) return notFound(ctx.requestId, '找不到這筆修課紀錄。')
        const row = await loadRecord(identity.userId, recordKey)
        if (!row) return notFound(ctx.requestId, '找不到這筆修課紀錄。')

        const body = await readBody(ctx.req, ctx.requestId)
        if (body.kind === 'error') return body.reply
        const parsed = parseRecordPatch(body.value)
        if (!parsed.ok) return badRequest(ctx.requestId, '修正內容不合法。', parsed.problems)

        for (const [field, value] of Object.entries(parsed.value)) {
          const dbField = field === 'courseName' ? 'course_name' : field
          await query(
            `insert into student_overrides (user_id, record_key, field, value)
             values ($1::uuid, $2, $3, $4)
             on conflict (user_id, record_key, field)
             do update set value = excluded.value, updated_at = now()`,
            [identity.userId, recordKey, dbField, String(value)],
          )
        }
        const overrides = await loadRecordOverrides(identity.userId, recordKey)
        return {
          status: 200,
          body: ok(effectiveRecord(row, overrides), makeMeta(ctx.requestId)),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/records/:recordKey/override',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const recordKey = ctx.params.recordKey ?? ''
        if (!isValidRecordKey(recordKey)) return notFound(ctx.requestId, '找不到這筆修課紀錄。')
        const row = await loadRecord(identity.userId, recordKey)
        if (!row) return notFound(ctx.requestId, '找不到這筆修課紀錄。')
        await query(`delete from student_overrides where user_id = $1::uuid and record_key = $2`, [
          identity.userId,
          recordKey,
        ])
        return {
          status: 200,
          body: ok(effectiveRecord(row, []), makeMeta(ctx.requestId)),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/records/:recordKey',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const recordKey = ctx.params.recordKey ?? ''
        if (!isValidRecordKey(recordKey)) return notFound(ctx.requestId, '找不到這筆修課紀錄。')
        if (!recordKey.startsWith('manual:')) {
          return badRequest(ctx.requestId, '只有個人新增的紀錄可以刪除；AIS 紀錄請用「排除」或「恢復原始值」。')
        }
        await query(`delete from student_overrides where user_id = $1::uuid and record_key = $2`, [
          identity.userId,
          recordKey,
        ])
        await query(`delete from student_records where user_id = $1::uuid and record_key = $2`, [
          identity.userId,
          recordKey,
        ])
        return { status: 204, headers: NO_STORE }
      },
    },
    {
      method: 'PUT',
      path: '/api/me/condition-overrides/:requirementId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const requirementId = ctx.params.requirementId ?? ''
        const body = await readBody(ctx.req, ctx.requestId)
        if (body.kind === 'error') return body.reply
        const parsed = parseConditionOverride(body.value)
        if (!parsed.ok) return badRequest(ctx.requestId, '條件覆蓋的內容不合法。', parsed.problems)

        const profile = await loadProfile(identity.userId)
        if (!profile?.dept_id || profile.entry_year === null) {
          return ruleBundleNotFound(ctx.requestId, '你的系所或入學年度尚未設定，無法儲存條件覆蓋。')
        }
        const versions = (
          await query(
            `select v.payload
               from rule_bundles b
               join rule_versions v on v.bundle_id = b.bundle_id
              where b.bundle_id = $1 and b.dept_id = $2 and b.entry_year = $3 and b.program = $4
                and v.status = 'published'
              order by v.version_no desc
              limit 1`,
            [parsed.value.bundleId, profile.dept_id, profile.entry_year, profile.program ?? 'day'],
          )
        ).rows as Array<{ payload: RuleBundle }>
        if (versions.length === 0) {
          return ruleBundleNotFound(ctx.requestId, '找不到適用於你的已發布規則版本。')
        }
        const node = findRequirement(versions[0].payload, requirementId)
        if (!node) {
          return badRequest(ctx.requestId, '這個條件不存在於目前規則版本。', [
            { field: 'requirementId', reason: 'unknown-requirement' },
          ])
        }
        if (node.kind !== 'status' && !node.statusKey) {
          return badRequest(ctx.requestId, '只有無法從教務資料判定的條件可以手動設定；學分與課程條件請修正修課紀錄。', [
            { field: 'requirementId', reason: 'manual-override-only-status' },
          ])
        }

        if (parsed.value.state === 'unknown') {
          await query(
            `delete from student_condition_overrides
              where user_id = $1::uuid and bundle_id = $2 and requirement_id = $3`,
            [identity.userId, parsed.value.bundleId, requirementId],
          )
          return {
            status: 200,
            body: ok(
              { requirementId, state: 'unknown', manual: false },
              makeMeta(ctx.requestId),
            ),
            headers: NO_STORE,
          }
        }

        await query(
          `insert into student_condition_overrides (user_id, bundle_id, requirement_id, state)
           values ($1::uuid, $2, $3, $4)
           on conflict (user_id, bundle_id, requirement_id)
           do update set state = excluded.state, updated_at = now()`,
          [identity.userId, parsed.value.bundleId, requirementId, parsed.value.state],
        )
        return {
          status: 200,
          body: ok(
            { requirementId, state: parsed.value.state, manual: true },
            makeMeta(ctx.requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/condition-overrides/:requirementId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const requirementId = ctx.params.requirementId ?? ''
        const bundleId = ctx.url.searchParams.get('bundleId') ?? ''
        if (!/^[a-z0-9][a-z0-9-]*$/.test(bundleId)) {
          return badRequest(ctx.requestId, 'bundleId 格式不合法。', [{ field: 'bundleId', reason: 'invalid' }])
        }
        await query(
          `delete from student_condition_overrides
            where user_id = $1::uuid and bundle_id = $2 and requirement_id = $3`,
          [identity.userId, bundleId, requirementId],
        )
        return {
          status: 200,
          body: ok({ requirementId, state: 'unknown', manual: false }, makeMeta(ctx.requestId)),
          headers: NO_STORE,
        }
      },
    },
  ]
}
