// 規則 API：官方規則與學生自訂規則共用 rules 表。
// 官方規則唯讀；使用時由 /api/me/rule-selection 自動建立個人副本。
import { randomUUID } from 'node:crypto'
import type { QueryFn, Route } from '../app.js'
import { isSameOrigin } from '../http/request.js'
import { validateRule } from '../../src/rules/schema.js'
import { renderRuleZh } from '../../src/rules/render.js'
import {
  RULE_SELECT,
  canReadRule,
  ensurePersonalCopy,
  firstRuleProblem,
  hashPayload,
  isAdminRole,
  loadRuleRow,
  setSelectedRule,
  toRuleDetailDto,
  toRuleDto,
  type RuleRow,
} from '../rules/repository.js'
import { errorReply, makeAuth, okReply, readObjectBody } from './helpers.js'

const MAX_BODY = 256 * 1024

export interface RulesRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

function definitionFromBody(body: Record<string, unknown>): unknown {
  return body.definition !== undefined ? body.definition : body
}

function parseVisibility(value: unknown, fallback: 'private' | 'public'): 'private' | 'public' {
  if (value === 'public') return 'public'
  if (value === 'private') return 'private'
  return fallback
}

export function createRulesRoutes({ query, devUserSub, nodeEnv }: RulesRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  return [
    {
      method: 'GET',
      path: '/api/rules',
      handler: async (ctx) => {
        const view = ctx.url.searchParams.get('view') ?? 'official'
        const q = ctx.url.searchParams.get('q')?.trim() ?? ''
        const limit = Math.min(200, Math.max(1, Number(ctx.url.searchParams.get('limit') ?? 100) || 100))
        const params: unknown[] = []
        const clauses: string[] = []
        let identityUserId: string | null = null
        if (view === 'mine') {
          const identity = await auth.identityFor(ctx)
          if (!identity) return errorReply(401, 'AUTH_REQUIRED', '請先登入。', ctx.requestId)
          identityUserId = identity.userId
          params.push(identity.userId)
          clauses.push(`r.owner_id = $${params.length}::uuid`)
        } else if (view === 'public') {
          clauses.push(`r.owner_id is not null`, `r.status = 'published'`, `r.visibility = 'public'`)
        } else if (view === 'search') {
          clauses.push(`r.status = 'published'`, `(r.owner_id is null or r.visibility = 'public')`)
        } else {
          clauses.push(`r.owner_id is null`, `r.status = 'published'`)
        }
        if (q) {
          params.push(`%${q}%`)
          clauses.push(`(r.name ilike $${params.length} or coalesce(r.school, '') ilike $${params.length})`)
        }
        params.push(limit)
        const order = view === 'official' || view === 'search' ? `r.owner_id nulls first, r.name` : `r.updated_at desc`
        const result = await query(
          `${RULE_SELECT} where ${clauses.join(' and ')} order by ${order} limit $${params.length}`,
          params,
        )
        const rows = result.rows as RuleRow[]
        const items = rows.map((row) => {
          const dto = toRuleDto(row)
          return {
            ...dto,
            canEdit: identityUserId !== null && row.owner_id === identityUserId,
            canDelete: identityUserId !== null && row.owner_id === identityUserId,
          }
        })
        return okReply({ items }, ctx.requestId)
      },
    },
    {
      method: 'GET',
      path: '/api/rules/:ruleId',
      handler: async (ctx) => {
        const identity = await auth.identityFor(ctx)
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        if (!canReadRule(row, identity?.userId ?? null, identity?.role ?? 'student')) {
          return errorReply(403, 'AUTH_FORBIDDEN', '沒有權限閱讀這份規則。', ctx.requestId)
        }
        const detail = toRuleDetailDto(row)
        return okReply(
          {
            rule: detail,
            narrative: renderRuleZh(detail.definition),
            canEdit: identity ? row.owner_id === identity.userId : false,
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'POST',
      path: '/api/rules',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsed.ok) return parsed.reply
        const validation = validateRule(definitionFromBody(parsed.body))
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', firstRuleProblem(validation.problems), ctx.requestId, validation.problems)
        }
        const definition = validation.rule
        const visibility = parseVisibility(parsed.body.visibility, 'private')
        const id = `usr-${randomUUID()}`
        await query(
          `insert into rules
             (id, owner_id, name, school, total_credits, passing_score, payload, status, visibility,
              base_rule_content_hash, published_at)
           values ($1, $2::uuid, $3, $4, $5, $6, $7::jsonb, 'published', $8, $9, now())`,
          [
            id,
            authResult.identity.userId,
            definition.name,
            definition.school ?? null,
            definition.totalCredits,
            definition.passingScore,
            JSON.stringify(definition),
            visibility,
            hashPayload(definition),
          ],
        )
        const created = await loadRuleRow(query, id)
        if (!created) return errorReply(500, 'INTERNAL', '建立規則失敗。', ctx.requestId)
        return okReply({ rule: toRuleDetailDto(created), copied: false }, ctx.requestId)
      },
    },
    {
      method: 'PUT',
      path: '/api/rules/:ruleId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const identity = authResult.identity
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        if (isAdminRole(identity.role) && row.owner_id !== identity.userId) {
          return errorReply(403, 'AUTH_FORBIDDEN', '平台規則請由管理端編輯。', ctx.requestId)
        }
        const parsed = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsed.ok) return parsed.reply
        const validation = validateRule(definitionFromBody(parsed.body))
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', firstRuleProblem(validation.problems), ctx.requestId, validation.problems)
        }
        const definition = validation.rule

        let target = row
        let copied = false
        let source: RuleRow | null = null
        if (row.owner_id !== identity.userId) {
          // 官方／公開規則唯讀：第一次修改自動建立個人副本、切換並套用修改。
          const copy = await ensurePersonalCopy(query, identity.userId, row.id)
          if (!copy) return errorReply(403, 'AUTH_FORBIDDEN', '這份規則目前無法使用。', ctx.requestId)
          target = copy.row
          copied = copy.copied
          source = copy.source ?? row
          if (copy.row.owner_id !== identity.userId) {
            return errorReply(403, 'AUTH_FORBIDDEN', '無法修改這份規則。', ctx.requestId)
          }
        }
        const visibility =
          parsed.body.visibility === undefined
            ? target.visibility
            : parseVisibility(parsed.body.visibility, target.visibility)
        await query(
          `update rules
              set name = $2, school = $3, total_credits = $4, passing_score = $5,
                  payload = $6::jsonb, visibility = $7, updated_at = now()
            where id = $1`,
          [
            target.id,
            definition.name,
            definition.school ?? null,
            definition.totalCredits,
            definition.passingScore,
            JSON.stringify(definition),
            visibility,
          ],
        )
        if (target.id !== row.id) {
          await setSelectedRule(query, identity.userId, target.id)
        }
        const updated = await loadRuleRow(query, target.id)
        if (!updated) return errorReply(500, 'INTERNAL', '更新規則失敗。', ctx.requestId)
        return okReply(
          {
            rule: toRuleDetailDto(updated),
            copied,
            source: source ? toRuleDto(source) : null,
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'POST',
      path: '/api/rules/:ruleId/restore',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const identity = authResult.identity
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        if (row.owner_id !== identity.userId) {
          return errorReply(403, 'AUTH_FORBIDDEN', '只有自己的個人副本可以還原。', ctx.requestId)
        }
        if (!row.base_rule_id) {
          return errorReply(400, 'RULE_RESTORE_UNAVAILABLE', '這份規則是自訂規則，沒有可還原的來源規則。', ctx.requestId)
        }
        const base = await loadRuleRow(query, row.base_rule_id)
        if (!base) return errorReply(404, 'RULE_NOT_FOUND', '來源規則已被刪除，無法還原。', ctx.requestId)
        const validation = validateRule(base.payload)
        if (!validation.ok) {
          return errorReply(400, 'RULE_VALIDATION_FAILED', '來源規則目前格式不合法，無法還原。', ctx.requestId)
        }
        const definition = validation.rule
        await query(
          `update rules
              set name = $2, school = $3, total_credits = $4, passing_score = $5,
                  payload = $6::jsonb, base_rule_content_hash = $7, updated_at = now()
            where id = $1`,
          [
            row.id,
            definition.name,
            definition.school ?? null,
            definition.totalCredits,
            definition.passingScore,
            JSON.stringify(definition),
            hashPayload(definition),
          ],
        )
        const updated = await loadRuleRow(query, row.id)
        if (!updated) return errorReply(500, 'INTERNAL', '還原規則失敗。', ctx.requestId)
        return okReply({ rule: toRuleDetailDto(updated), restoredFrom: toRuleDto(base) }, ctx.requestId)
      },
    },
    {
      method: 'DELETE',
      path: '/api/rules/:ruleId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const identity = authResult.identity
        const row = await loadRuleRow(query, ctx.params.ruleId)
        if (!row) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        const isOwner = row.owner_id === identity.userId
        if (!isOwner && !isAdminRole(identity.role)) {
          return errorReply(403, 'AUTH_FORBIDDEN', '沒有權限刪除這份規則。', ctx.requestId)
        }
        await query(`delete from rules where id = $1`, [row.id])
        return okReply({ deleted: true, id: row.id }, ctx.requestId)
      },
    },
  ]
}
