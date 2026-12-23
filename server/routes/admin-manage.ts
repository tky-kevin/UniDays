// 平台管理端 API：使用者角色管理＋官方規則管理。
// 規則沒有版本鏈：草稿可儲存／發布；發布後唯讀，只能刪除或「建立副本」產生新草稿。
// 管理員可刪除任何規則（含學生公開規則），但不能修改學生規則內容。
import { randomUUID } from 'node:crypto'
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { isSameOrigin } from '../http/request.js'
import { validateRule } from '../../src/rules/schema.js'
import { parseRuleTestCases, runRuleTestCases } from '../../src/rules/testCases.js'
import type { RuleDefinition, RuleTestCase, RuleTestCaseResult } from '../../src/rules/types.js'
import {
  RULE_SELECT,
  firstRuleProblem,
  hashPayload,
  loadRuleRow,
  ruleDefinitionFromRow,
  toRuleDetailDto,
  toRuleDto,
  type RuleRow,
} from '../rules/repository.js'
import { errorReply, makeAuth, okReply, readObjectBody } from './helpers.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_BODY = 512 * 1024

export interface AdminManageRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return value instanceof Date ? value.toISOString() : String(value)
}

function defaultDefinition(body: Record<string, unknown>): RuleDefinition {
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : '新規則草稿'
  const school = typeof body.school === 'string' && body.school.trim() ? body.school.trim() : null
  return {
    schemaVersion: '2.0',
    name,
    school,
    totalCredits: 128,
    passingScore: 60,
    typeMap: {},
    categories: [{ id: 'REQ', name: '必修', minCredits: 0 }],
    checklist: [],
  }
}

export function createAdminManageRoutes({ query, devUserSub, nodeEnv }: AdminManageRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  async function requireAdminReply(
    ctx: RouteContext,
  ): Promise<{ identity: { userId: string; email: string; role: string } } | { reply: Reply }> {
    return auth.requireAdminReply(ctx)
  }

  async function requireSysadminReply(
    ctx: RouteContext,
  ): Promise<{ identity: { userId: string; email: string; role: string } } | { reply: Reply }> {
    const result = await auth.requireIdentityReply(ctx)
    if ('reply' in result) return result
    if (result.identity.role !== 'sysadmin') {
      return { reply: errorReply(403, 'AUTH_FORBIDDEN', '只有系統管理員可以管理帳號角色。', ctx.requestId) }
    }
    return { identity: result.identity }
  }

  async function parseTestCasesForRequest(
    value: unknown,
    requestId: string,
  ): Promise<{ ok: true; testCases: RuleTestCase[] } | { ok: false; reply: Reply }> {
    const parsed = parseRuleTestCases(value)
    if (!parsed.ok) {
      return {
        ok: false,
        reply: errorReply(400, 'REQUEST_INVALID', '測試案例格式不正確。', requestId, parsed.problems),
      }
    }
    return { ok: true, testCases: parsed.testCases }
  }

  return [
    {
      method: 'GET',
      path: '/api/admin/manage/me',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const identity = authResult.identity
        const isStaff = identity.role === 'admin' || identity.role === 'sysadmin'
        return okReply(
          {
            userId: identity.userId,
            email: identity.email,
            role: identity.role,
            isSysadmin: identity.role === 'sysadmin',
            isStaff,
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'GET',
      path: '/api/admin/manage/users',
      handler: async (ctx) => {
        const authResult = await requireSysadminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const rawQ = ctx.url.searchParams.get('q')?.trim() ?? ''
        const q = rawQ === '' ? null : `%${rawQ.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`
        const rows = (
          await query(
            `select user_id, email, role, google_sub, created_at, last_login_at
               from users
              where ($1::text is null or email ilike $1 escape '\\' or google_sub ilike $1 escape '\\')
              order by email
              limit 200`,
            [q],
          )
        ).rows as Array<Record<string, unknown>>
        return okReply(
          {
            users: rows.map((row) => ({
              userId: String(row.user_id),
              email: String(row.email),
              role: String(row.role),
              googleSub: String(row.google_sub),
              createdAt: iso(row.created_at),
              lastLoginAt: iso(row.last_login_at),
            })),
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'PATCH',
      path: '/api/admin/manage/users/:userId/role',
      handler: async (ctx) => {
        const authResult = await requireSysadminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const role = parsed.body.role
        if (role !== 'student' && role !== 'admin') {
          return errorReply(400, 'REQUEST_INVALID', 'role 只接受 student 或 admin。', ctx.requestId, [
            { field: 'role', reason: '只接受 student 或 admin' },
          ])
        }
        const userId = ctx.params.userId ?? ''
        const updated = await query(
          `update users set role = $2 where user_id::text = $1 and role <> 'sysadmin'
           returning user_id, email, role, google_sub`,
          [userId, role],
        )
        if (updated.rows.length === 0) {
          return errorReply(404, 'RESOURCE_NOT_FOUND', '找不到可修改的使用者（系統管理員不可被改角色）。', ctx.requestId)
        }
        const row = updated.rows[0] as Record<string, unknown>
        return okReply(
          {
            userId: String(row.user_id),
            email: String(row.email),
            role: String(row.role),
            googleSub: String(row.google_sub),
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'GET',
      path: '/api/admin/manage/rules',
      handler: async (ctx) => {
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const q = ctx.url.searchParams.get('q')?.trim() ?? ''
        const status = ctx.url.searchParams.get('status')?.trim() ?? ''
        const owner = ctx.url.searchParams.get('owner')?.trim() ?? ''
        const params: unknown[] = []
        const clauses: string[] = ['true']
        if (q) {
          params.push(`%${q}%`)
          clauses.push(`(r.name ilike $${params.length} or coalesce(r.school, '') ilike $${params.length} or coalesce(u.email, '') ilike $${params.length})`)
        }
        if (status === 'draft' || status === 'published') {
          params.push(status)
          clauses.push(`r.status = $${params.length}`)
        }
        if (owner === 'official') clauses.push(`r.owner_id is null`)
        if (owner === 'student') clauses.push(`r.owner_id is not null`)
        const rows = (
          await query(
            `${RULE_SELECT} where ${clauses.join(' and ')} order by r.updated_at desc, r.name limit 300`,
            params,
          )
        ).rows as RuleRow[]
        return okReply(
          {
            items: rows.map((row) => ({
              ...toRuleDto(row),
              canEdit: row.status === 'draft' && row.owner_id === null,
              canPublish: row.status === 'draft' && row.owner_id === null,
              canDelete: true,
              canCopy: true,
            })),
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'POST',
      path: '/api/admin/manage/rules',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsed.ok) return parsed.reply
        const rawDefinition = parsed.body.definition !== undefined ? parsed.body.definition : defaultDefinition(parsed.body)
        const validation = validateRule(rawDefinition)
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', firstRuleProblem(validation.problems), ctx.requestId, validation.problems)
        }
        const testCasesResult = await parseTestCasesForRequest(parsed.body.testCases, ctx.requestId)
        if (!testCasesResult.ok) return testCasesResult.reply
        const definition = validation.rule
        const id = `off-${randomUUID()}`
        await query(
          `insert into rules
             (id, owner_id, name, school, total_credits, passing_score, payload, status, visibility,
              base_rule_content_hash, test_cases)
           values ($1, null, $2, $3, $4, $5, $6::jsonb, 'draft', 'public', $7, $8::jsonb)`,
          [
            id,
            definition.name,
            definition.school ?? null,
            definition.totalCredits,
            definition.passingScore,
            JSON.stringify(definition),
            hashPayload(definition),
            JSON.stringify(testCasesResult.testCases),
          ],
        )
        const created = await loadRuleRow(query, id)
        if (!created) return errorReply(500, 'INTERNAL', '建立官方規則草稿失敗。', ctx.requestId)
        return okReply(
          { rule: toRuleDetailDto(created), canEdit: true, canPublish: true, canDelete: true, canCopy: true },
          ctx.requestId,
        )
      },
    },
    {
      method: 'GET',
      path: '/api/admin/manage/rules/:ruleId',
      handler: async (ctx) => {
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        const isOfficial = row.owner_id === null
        return okReply(
          {
            rule: toRuleDetailDto(row),
            canEdit: isOfficial && row.status === 'draft',
            canPublish: isOfficial && row.status === 'draft',
            canDelete: true,
            canCopy: true,
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'PUT',
      path: '/api/admin/manage/rules/:ruleId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        if (row.owner_id !== null) {
          return errorReply(403, 'AUTH_FORBIDDEN', '學生規則只能刪除或複製，不能由管理端修改。', ctx.requestId)
        }
        if (row.status === 'published') {
          return errorReply(
            409,
            'RULE_VERSION_IMMUTABLE',
            '已發布的規則不可修改；請建立副本後修改新草稿，再發布並刪除舊規則。',
            ctx.requestId,
          )
        }
        const parsed = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsed.ok) return parsed.reply
        const validation = validateRule(parsed.body.definition !== undefined ? parsed.body.definition : parsed.body)
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', firstRuleProblem(validation.problems), ctx.requestId, validation.problems)
        }
        const tcs = await parseTestCasesForRequest(
          parsed.body.testCases !== undefined ? parsed.body.testCases : row.test_cases,
          ctx.requestId,
        )
        if (!tcs.ok) return tcs.reply
        const definition = validation.rule
        await query(
          `update rules
              set name = $2, school = $3, total_credits = $4, passing_score = $5,
                  payload = $6::jsonb, base_rule_content_hash = $7, test_cases = $8::jsonb, updated_at = now()
            where id = $1`,
          [
            row.id,
            definition.name,
            definition.school ?? null,
            definition.totalCredits,
            definition.passingScore,
            JSON.stringify(definition),
            hashPayload(definition),
            JSON.stringify(tcs.testCases),
          ],
        )
        const updated = await loadRuleRow(query, row.id)
        if (!updated) return errorReply(500, 'INTERNAL', '更新規則草稿失敗。', ctx.requestId)
        return okReply(
          { rule: toRuleDetailDto(updated), canEdit: true, canPublish: true, canDelete: true, canCopy: true },
          ctx.requestId,
        )
      },
    },
    {
      method: 'POST',
      path: '/api/admin/manage/rules/:ruleId/copy',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const baseDefinition = ruleDefinitionFromRow(row)
        const name =
          typeof parsed.body.name === 'string' && parsed.body.name.trim()
            ? parsed.body.name.trim().slice(0, 300)
            : `${baseDefinition.name}（副本）`
        const definition: RuleDefinition = { ...baseDefinition, name }
        const id = `off-${randomUUID()}`
        await query(
          `insert into rules
             (id, owner_id, name, school, total_credits, passing_score, payload, status, visibility,
              base_rule_id, base_rule_content_hash, test_cases)
           values ($1, null, $2, $3, $4, $5, $6::jsonb, 'draft', 'public', $7, $8, $9::jsonb)`,
          [
            id,
            definition.name,
            definition.school ?? null,
            definition.totalCredits,
            definition.passingScore,
            JSON.stringify(definition),
            row.id,
            hashPayload(baseDefinition),
            JSON.stringify(Array.isArray(row.test_cases) ? row.test_cases : []),
          ],
        )
        const created = await loadRuleRow(query, id)
        if (!created) return errorReply(500, 'INTERNAL', '建立規則副本失敗。', ctx.requestId)
        return okReply(
          {
            rule: toRuleDetailDto(created),
            copiedFrom: toRuleDto(row),
            canEdit: true,
            canPublish: true,
            canDelete: true,
            canCopy: true,
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'POST',
      path: '/api/admin/manage/rules/:ruleId/publish',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        if (row.owner_id !== null) {
          return errorReply(400, 'RULE_NOT_DRAFT', '學生規則不需要管理員發布。', ctx.requestId)
        }
        if (row.status === 'published') {
          return errorReply(409, 'RULE_VERSION_IMMUTABLE', '這份規則已經發布，不可再次修改或發布。', ctx.requestId)
        }
        const validation = validateRule(row.payload)
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', firstRuleProblem(validation.problems), ctx.requestId, validation.problems)
        }
        const tcs = parseRuleTestCases(row.test_cases)
        if (!tcs.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', '測試案例格式不正確，請修正後再發布。', ctx.requestId, tcs.problems)
        }
        await query(
          `update rules set status = 'published', published_at = now(), updated_at = now() where id = $1`,
          [row.id],
        )
        const updated = await loadRuleRow(query, row.id)
        if (!updated) return errorReply(500, 'INTERNAL', '發布規則失敗。', ctx.requestId)
        return okReply(
          { rule: toRuleDetailDto(updated), canEdit: false, canPublish: false, canDelete: true, canCopy: true },
          ctx.requestId,
        )
      },
    },
    {
      method: 'DELETE',
      path: '/api/admin/manage/rules/:ruleId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        await query(`delete from rules where id = $1`, [row.id])
        return okReply({ deleted: true, id: row.id }, ctx.requestId)
      },
    },
    {
      method: 'POST',
      path: '/api/admin/manage/rules/:ruleId/test',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await requireAdminReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        const parsed = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsed.ok) return parsed.reply
        const rawDefinition = parsed.body.definition !== undefined ? parsed.body.definition : row.payload
        const validation = validateRule(rawDefinition)
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', firstRuleProblem(validation.problems), ctx.requestId, validation.problems)
        }
        const rawTestCases = parsed.body.testCases !== undefined ? parsed.body.testCases : row.test_cases
        const tcs = await parseTestCasesForRequest(rawTestCases, ctx.requestId)
        if (!tcs.ok) return tcs.reply
        const results: RuleTestCaseResult[] = runRuleTestCases(validation.rule, tcs.testCases)
        const passed = results.filter((result) => result.passed).length
        const failed = results.length - passed
        return {
          status: 200,
          body: {
            data: {
              ruleId: row.id,
              suite: row.name,
              passed,
              failed,
              results,
            },
            meta: { requestId: ctx.requestId, generatedAt: new Date().toISOString() },
          },
          headers: NO_STORE,
        }
      },
    },
  ]
}
