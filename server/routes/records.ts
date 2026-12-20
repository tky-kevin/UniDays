// 學生修課紀錄、分類指定與 checklist 狀態 API。
// 紀錄狀態以目前選用規則的 passingScore 即時計算；資料庫只保存原始欄位。
import { randomUUID } from 'node:crypto'
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { isSameOrigin } from '../http/request.js'
import { DEFAULT_PASSING_SCORE, type RuleDefinition } from '../../src/rules/types.js'
import { getSelectedRuleRow, type RuleRow } from '../rules/repository.js'
import {
  loadAssignmentRows,
  rowToRecordDto,
  timeOf,
  type RecordRow,
} from '../rules/data.js'
import { errorReply, makeAuth, okReply, readObjectBody } from './helpers.js'

const MAX_TEXT = 200
const MAX_CREDITS = 60
const TERM_PATTERN = /^\d{3}-[1-4]$/
const STATUSES = new Set(['passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown'])
const OUTCOMES = new Set(['numeric', 'unpublished', 'exempt', 'passed', 'failed', 'withdrawn', 'other'])

export interface StudentDataRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

interface ParsedRecordFields {
  code?: string | null
  name?: string
  credits?: number
  status?: string
  term?: string | null
  score?: number | null
  grade?: string | null
  type?: string | null
  outcome?: string | null
}

type Validation = { ok: true; value: ParsedRecordFields } | { ok: false; problems: { field: string; reason: string }[] }

function optionalText(
  value: unknown,
  field: string,
  problems: { field: string; reason: string }[],
  max = MAX_TEXT,
): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string') {
    problems.push({ field, reason: '必須是字串或 null' })
    return undefined
  }
  const trimmed = value.trim()
  if (trimmed.length > max) {
    problems.push({ field, reason: `最多 ${max} 字元` })
    return undefined
  }
  return trimmed === '' ? null : trimmed
}

export function parseRecordBody(value: Record<string, unknown>, mode: 'create' | 'patch'): Validation {
  const problems: { field: string; reason: string }[] = []
  const allowed = new Set(['code', 'name', 'credits', 'status', 'term', 'score', 'grade', 'type', 'outcome'])
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) problems.push({ field: key, reason: '不允許的欄位' })
  }
  const parsed: ParsedRecordFields = {}

  if (value.name !== undefined || mode === 'create') {
    if (typeof value.name !== 'string' || value.name.trim() === '') {
      problems.push({ field: 'name', reason: '必填' })
    } else if (value.name.trim().length > MAX_TEXT) {
      problems.push({ field: 'name', reason: `最多 ${MAX_TEXT} 字元` })
    } else {
      parsed.name = value.name.trim()
    }
  }
  if (value.credits !== undefined || mode === 'create') {
    if (
      typeof value.credits !== 'number' ||
      !Number.isFinite(value.credits) ||
      value.credits < 0 ||
      value.credits > MAX_CREDITS
    ) {
      problems.push({ field: 'credits', reason: `學分必填，必須是 0–${MAX_CREDITS} 的數字` })
    } else {
      parsed.credits = Math.round(value.credits * 10) / 10
    }
  }
  if (value.code !== undefined) {
    const code = optionalText(value.code, 'code', problems, 60)
    if (code !== undefined) parsed.code = code
  }
  if (value.term !== undefined) {
    if (value.term === null || value.term === '') {
      parsed.term = null
    } else if (typeof value.term !== 'string' || !TERM_PATTERN.test(value.term.trim())) {
      problems.push({ field: 'term', reason: '學期格式必須是 115-1（學年-學期）' })
    } else {
      parsed.term = value.term.trim()
    }
  }
  if (value.status !== undefined) {
    if (typeof value.status !== 'string' || !STATUSES.has(value.status)) {
      problems.push({ field: 'status', reason: '不支援的狀態' })
    } else {
      parsed.status = value.status
    }
  } else if (mode === 'create') {
    parsed.status = 'unknown'
  }
  if (value.score !== undefined) {
    if (value.score === null || value.score === '') {
      parsed.score = null
    } else if (typeof value.score !== 'number' || !Number.isFinite(value.score) || value.score < 0 || value.score > 100) {
      problems.push({ field: 'score', reason: '成績必須是 0–100 的數字或 null' })
    } else {
      parsed.score = Math.round(value.score * 100) / 100
    }
  }
  if (value.grade !== undefined) {
    const grade = optionalText(value.grade, 'grade', problems, 20)
    if (grade !== undefined) parsed.grade = grade
  }
  if (value.type !== undefined) {
    const type = optionalText(value.type, 'type', problems, 60)
    if (type !== undefined) parsed.type = type
  }
  if (value.outcome !== undefined) {
    const outcome = optionalText(value.outcome, 'outcome', problems, 30)
    if (outcome !== undefined) {
      if (outcome !== null && !OUTCOMES.has(outcome.toLowerCase())) {
        problems.push({ field: 'outcome', reason: 'outcome 不支援的值' })
      } else {
        parsed.outcome = outcome ? outcome.toLowerCase() : null
      }
    }
  }
  if (mode === 'patch' && Object.keys(parsed).length === 0 && problems.length === 0) {
    problems.push({ field: 'body', reason: '至少要提供一個可修改欄位' })
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, value: parsed }
}

async function selectedPassingScore(query: QueryFn, userId: string): Promise<{
  row: RuleRow | null
  passingScore: number
  source: 'rule' | 'default'
}> {
  const row = await getSelectedRuleRow(query, userId)
  if (!row) return { row: null, passingScore: DEFAULT_PASSING_SCORE, source: 'default' }
  const score = Number(row.passing_score)
  return {
    row,
    passingScore: Number.isFinite(score) ? score : DEFAULT_PASSING_SCORE,
    source: 'rule',
  }
}

async function loadRecordRow(query: QueryFn, userId: string, recordKey: string): Promise<RecordRow | null> {
  const result = await query(
    `select record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source,
            synced_at, created_at, updated_at
       from records where user_id = $1::uuid and record_key = $2`,
    [userId, recordKey],
  )
  return (result.rows[0] as RecordRow | undefined) ?? null
}

export function createStudentDataRoutes({ query, devUserSub, nodeEnv }: StudentDataRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  async function buildRecordsReply(ctx: RouteContext, userId: string): Promise<Reply> {
    const selected = await selectedPassingScore(query, userId)
    const rows = (
      await query(
        `select record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source,
                synced_at, created_at, updated_at
           from records where user_id = $1::uuid
          order by term desc nulls last, name, record_key`,
        [userId],
      )
    ).rows as RecordRow[]
    const sync = (
      await query(`select last_success_at from student_sync_state where user_id = $1::uuid`, [userId])
    ).rows[0] as { last_success_at: Date | string | null } | undefined
    const latestRecordSync = rows.reduce<string | null>((latest, row) => {
      const value = timeOf(row.synced_at)
      if (!value) return latest
      return !latest || value > latest ? value : latest
    }, null)
    return okReply(
      {
        records: rows.map((row) => rowToRecordDto(row, selected.passingScore)),
        passingScore: selected.passingScore,
        passingScoreSource: selected.source,
        selectedRuleId: selected.row?.id ?? null,
        selectedRuleName: selected.row?.name ?? null,
        dataSyncedAt: timeOf(sync?.last_success_at ?? null) ?? latestRecordSync,
      },
      ctx.requestId,
    )
  }

  async function assignmentsPayload(queryFn: QueryFn, userId: string): Promise<Array<{ key: string; categoryId: string | null; tags: string[] }>> {
    const rows = await loadAssignmentRows(queryFn, userId)
    return rows.map((row) => ({ key: row.course_key, categoryId: row.category_id, tags: row.tags ?? [] }))
  }

  async function applyAssignment(
    ctx: RouteContext,
    userId: string,
    key: string,
    categoryId: string | null,
    tags: string[],
  ): Promise<Reply> {
    const trimmedKey = key.trim()
    if (!trimmedKey || trimmedKey.length > 300) {
      return errorReply(400, 'REQUEST_INVALID', '課程 key 不可空白且最多 300 字元。', ctx.requestId)
    }
    const selected = await getSelectedRuleRow(query, userId)
    if (!selected) {
      return errorReply(400, 'RULE_NOT_SELECTED', '請先選擇畢業規則，再指定分類。', ctx.requestId)
    }
    const definition = selected.payload as RuleDefinition
    const categoryIds = new Set(definition.categories.map((category) => category.id))
    if (categoryId !== null && !categoryIds.has(categoryId)) {
      return errorReply(400, 'REQUEST_INVALID', `分類 ${categoryId} 不存在於目前規則。`, ctx.requestId)
    }
    const cleanTags = [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 20)
    if (cleanTags.some((tag) => tag.length > 60)) {
      return errorReply(400, 'REQUEST_INVALID', '標籤最多 60 字元。', ctx.requestId)
    }
    if (categoryId === null && cleanTags.length === 0) {
      await query(`delete from assignments where user_id = $1::uuid and course_key = $2`, [userId, trimmedKey])
    } else {
      await query(
        `insert into assignments (user_id, course_key, category_id, tags, updated_at)
         values ($1::uuid, $2, $3, $4::text[], now())
         on conflict (user_id, course_key) do update
           set category_id = excluded.category_id, tags = excluded.tags, updated_at = now()`,
        [userId, trimmedKey, categoryId, cleanTags],
      )
    }
    return okReply(
      {
        item: categoryId === null && cleanTags.length === 0 ? null : { key: trimmedKey, categoryId, tags: cleanTags },
        items: await assignmentsPayload(query, userId),
      },
      ctx.requestId,
    )
  }

  return [
    {
      method: 'GET',
      path: '/api/me/records',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        return buildRecordsReply(ctx, authResult.identity.userId)
      },
    },
    {
      method: 'POST',
      path: '/api/me/records',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const validated = parseRecordBody(parsed.body, 'create')
        if (!validated.ok) {
          return errorReply(400, 'REQUEST_INVALID', '紀錄欄位不正確。', ctx.requestId, validated.problems)
        }
        const v = validated.value
        const recordKey = `manual:${randomUUID()}`
        await query(
          `insert into records
             (user_id, record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source)
           values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, '{}'::jsonb, 'manual')`,
          [
            authResult.identity.userId,
            recordKey,
            v.code ?? null,
            v.name,
            v.credits,
            v.status ?? 'unknown',
            v.term ?? null,
            v.score ?? null,
            v.grade ?? null,
            v.type ?? null,
            v.outcome ?? (typeof v.score === 'number' ? 'numeric' : null),
          ],
        )
        const row = await loadRecordRow(query, authResult.identity.userId, recordKey)
        const selected = await selectedPassingScore(query, authResult.identity.userId)
        if (!row) return errorReply(500, 'INTERNAL', '新增紀錄失敗。', ctx.requestId)
        return okReply({ record: rowToRecordDto(row, selected.passingScore) }, ctx.requestId)
      },
    },
    {
      method: 'PATCH',
      path: '/api/me/records/:recordKey',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const existing = await loadRecordRow(query, authResult.identity.userId, ctx.params.recordKey)
        if (!existing) return errorReply(404, 'RECORD_NOT_FOUND', '找不到這筆修課紀錄。', ctx.requestId)
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const validated = parseRecordBody(parsed.body, 'patch')
        if (!validated.ok) {
          return errorReply(400, 'REQUEST_INVALID', '紀錄欄位不正確。', ctx.requestId, validated.problems)
        }
        const v = validated.value
        const sets: string[] = []
        const params: unknown[] = [authResult.identity.userId, ctx.params.recordKey]
        const add = (column: string, value: unknown) => {
          params.push(value)
          sets.push(`${column} = $${params.length}`)
        }
        if (v.code !== undefined) add('code', v.code)
        if (v.name !== undefined) add('name', v.name)
        if (v.credits !== undefined) add('credits', v.credits)
        if (v.status !== undefined) add('status', v.status)
        if (v.term !== undefined) add('term', v.term)
        if (v.score !== undefined) add('score', v.score)
        if (v.grade !== undefined) add('grade', v.grade)
        if (v.type !== undefined) add('type', v.type)
        if (v.outcome !== undefined) add('outcome', v.outcome)
        await query(
          `update records set ${sets.join(', ')}, updated_at = now()
            where user_id = $1::uuid and record_key = $2`,
          params,
        )
        const updated = await loadRecordRow(query, authResult.identity.userId, ctx.params.recordKey)
        const selected = await selectedPassingScore(query, authResult.identity.userId)
        if (!updated) return errorReply(500, 'INTERNAL', '更新紀錄失敗。', ctx.requestId)
        return okReply({ record: rowToRecordDto(updated, selected.passingScore) }, ctx.requestId)
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/records/:recordKey',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const existing = await loadRecordRow(query, authResult.identity.userId, ctx.params.recordKey)
        if (!existing) return errorReply(404, 'RECORD_NOT_FOUND', '找不到這筆修課紀錄。', ctx.requestId)
        await query(`delete from records where user_id = $1::uuid and record_key = $2`, [
          authResult.identity.userId,
          ctx.params.recordKey,
        ])
        return okReply({ deleted: true, key: ctx.params.recordKey }, ctx.requestId)
      },
    },
    {
      method: 'GET',
      path: '/api/me/assignments',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        return okReply({ items: await assignmentsPayload(query, authResult.identity.userId) }, ctx.requestId)
      },
    },
    {
      method: 'PUT',
      path: '/api/me/assignments',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const key = typeof parsed.body.key === 'string' ? parsed.body.key : ''
        const categoryId =
          typeof parsed.body.categoryId === 'string' && parsed.body.categoryId.trim() !== ''
            ? parsed.body.categoryId.trim()
            : null
        if (parsed.body.categoryId !== undefined && parsed.body.categoryId !== null && typeof parsed.body.categoryId !== 'string') {
          return errorReply(400, 'REQUEST_INVALID', 'categoryId 必須是字串或 null。', ctx.requestId)
        }
        const tags = Array.isArray(parsed.body.tags)
          ? parsed.body.tags.filter((tag): tag is string => typeof tag === 'string')
          : []
        return applyAssignment(ctx, authResult.identity.userId, key, categoryId, tags)
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/assignments/:key',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        return applyAssignment(ctx, authResult.identity.userId, ctx.params.key, null, [])
      },
    },
    {
      method: 'POST',
      path: '/api/me/assignments/bulk',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId, 256 * 1024)
        if (!parsed.ok) return parsed.reply
        if (!Array.isArray(parsed.body.items)) {
          return errorReply(400, 'REQUEST_INVALID', 'items 必須是陣列。', ctx.requestId)
        }
        if (parsed.body.items.length > 500) {
          return errorReply(400, 'REQUEST_INVALID', '一次最多 500 筆分類指定。', ctx.requestId)
        }
        const selected = await getSelectedRuleRow(query, authResult.identity.userId)
        if (!selected) return errorReply(400, 'RULE_NOT_SELECTED', '請先選擇畢業規則，再匯入分類。', ctx.requestId)
        const definition = selected.payload as RuleDefinition
        const categoryIds = new Set(definition.categories.map((category) => category.id))
        const problems: { field: string; reason: string }[] = []
        const writes: Array<{ key: string; categoryId: string | null; tags: string[] }> = []
        parsed.body.items.forEach((raw, index) => {
          if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
            problems.push({ field: `items[${index}]`, reason: '必須是物件' })
            return
          }
          const entry = raw as Record<string, unknown>
          const key = typeof entry.key === 'string' ? entry.key.trim() : ''
          if (!key || key.length > 300) {
            problems.push({ field: `items[${index}].key`, reason: 'key 必填且最多 300 字元' })
            return
          }
          let categoryId: string | null = null
          if (entry.categoryId !== null && entry.categoryId !== undefined && entry.categoryId !== '') {
            if (typeof entry.categoryId !== 'string' || !categoryIds.has(entry.categoryId)) {
              problems.push({ field: `items[${index}].categoryId`, reason: `分類 ${String(entry.categoryId)} 不存在` })
              return
            }
            categoryId = entry.categoryId
          }
          const tags = Array.isArray(entry.tags)
            ? [...new Set(entry.tags.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.trim()).filter(Boolean))].slice(0, 20)
            : []
          writes.push({ key, categoryId, tags })
        })
        if (problems.length > 0) {
          return errorReply(400, 'REQUEST_INVALID', '分類指定格式不正確。', ctx.requestId, problems)
        }
        let applied = 0
        for (const write of writes) {
          if (write.categoryId === null && write.tags.length === 0) {
            await query(`delete from assignments where user_id = $1::uuid and course_key = $2`, [
              authResult.identity.userId,
              write.key,
            ])
          } else {
            await query(
              `insert into assignments (user_id, course_key, category_id, tags, updated_at)
               values ($1::uuid, $2, $3, $4::text[], now())
               on conflict (user_id, course_key) do update
                 set category_id = excluded.category_id, tags = excluded.tags, updated_at = now()`,
              [authResult.identity.userId, write.key, write.categoryId, write.tags],
            )
          }
          applied += 1
        }
        return okReply({ applied, items: await assignmentsPayload(query, authResult.identity.userId) }, ctx.requestId)
      },
    },
    {
      method: 'PUT',
      path: '/api/me/checklist-states/:ruleId/:itemId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const state = parsed.body.state
        if (state !== 'done' && state !== 'pending') {
          return errorReply(400, 'REQUEST_INVALID', 'state 只接受 done 或 pending。', ctx.requestId)
        }
        const rule = await getSelectedRuleRow(query, authResult.identity.userId)
        if (!rule || rule.id !== ctx.params.ruleId) {
          return errorReply(403, 'AUTH_FORBIDDEN', '只能更新目前選用個人副本的 checklist。', ctx.requestId)
        }
        const definition = rule.payload as RuleDefinition
        if (!definition.checklist.some((item) => item.id === ctx.params.itemId)) {
          return errorReply(404, 'CHECKLIST_ITEM_NOT_FOUND', '找不到這個 checklist 項目。', ctx.requestId)
        }
        await query(
          `insert into checklist_states (user_id, rule_id, item_id, state, updated_at)
           values ($1::uuid, $2, $3, $4, now())
           on conflict (user_id, rule_id, item_id) do update
             set state = excluded.state, updated_at = now()`,
          [authResult.identity.userId, rule.id, ctx.params.itemId, state],
        )
        return okReply({ itemId: ctx.params.itemId, state }, ctx.requestId)
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/checklist-states/:ruleId/:itemId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        await query(
          `delete from checklist_states where user_id = $1::uuid and rule_id = $2 and item_id = $3`,
          [authResult.identity.userId, ctx.params.ruleId, ctx.params.itemId],
        )
        return okReply({ itemId: ctx.params.itemId, restored: true }, ctx.requestId)
      },
    },
  ]
}
