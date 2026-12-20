// 學生選擇畢業規則：官方與公開學生規則唯讀；選用時自動建立／沿用個人副本。
import type { QueryFn, Route } from '../app.js'
import { isSameOrigin } from '../http/request.js'
import {
  RULE_SELECT,
  canSelectRule,
  ensurePersonalCopy,
  getSelectedRuleRow,
  loadRuleRow,
  setSelectedRule,
  toRuleDetailDto,
  toRuleDto,
  type RuleRow,
} from '../rules/repository.js'
import { errorReply, makeAuth, okReply, readObjectBody } from './helpers.js'

export interface RuleSelectionRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

async function listAvailable(query: QueryFn, userId: string, q: string): Promise<RuleRow[]> {
  const params: unknown[] = [userId]
  let searchClause = ''
  if (q) {
    params.push(`%${q}%`)
    searchClause = ` and (r.name ilike $2 or coalesce(r.school, '') ilike $2)`
  }
  const result = await query(
    `${RULE_SELECT}
      where r.status = 'published'
        and (r.owner_id is null or r.visibility = 'public')
        and (r.owner_id is null or r.owner_id <> $1::uuid or r.base_rule_id is null)${searchClause}
      order by r.owner_id nulls first, r.name
      limit 200`,
    params,
  )
  return result.rows as RuleRow[]
}

export function createRuleSelectionRoutes({ query, devUserSub, nodeEnv }: RuleSelectionRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  return [
    {
      method: 'GET',
      path: '/api/me/rule-selection',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const identity = authResult.identity
        const q = ctx.url.searchParams.get('q')?.trim() ?? ''
        const selectedRow = await getSelectedRuleRow(query, identity.userId)
        const availableRows = await listAvailable(query, identity.userId, q)
        return okReply(
          {
            selected: selectedRow ? toRuleDetailDto(selectedRow) : null,
            available: availableRows.map((row) => ({
              ...toRuleDto(row),
              canEdit: row.owner_id === identity.userId,
            })),
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'PUT',
      path: '/api/me/rule-selection',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const identity = authResult.identity
        const parsed = await readObjectBody(ctx.req, ctx.requestId)
        if (!parsed.ok) return parsed.reply
        const ruleId = typeof parsed.body.ruleId === 'string' ? parsed.body.ruleId.trim() : ''
        if (!ruleId) {
          return errorReply(400, 'REQUEST_INVALID', '缺少 ruleId。', ctx.requestId, [
            { field: 'ruleId', reason: 'required' },
          ])
        }
        const source = await loadRuleRow(query, ruleId)
        if (!source) return errorReply(404, 'RULE_NOT_FOUND', '找不到這份規則。', ctx.requestId)
        const usable = source.status === 'published' && (source.owner_id === identity.userId || canSelectRule(source))
        if (!usable) {
          return errorReply(404, 'RULE_NOT_FOUND', '找不到可使用的已發布規則。', ctx.requestId)
        }
        const copy = await ensurePersonalCopy(query, identity.userId, source.id)
        if (!copy) return errorReply(404, 'RULE_NOT_FOUND', '找不到可使用的已發布規則。', ctx.requestId)
        await setSelectedRule(query, identity.userId, copy.row.id)
        const q = ctx.url.searchParams.get('q')?.trim() ?? ''
        const availableRows = await listAvailable(query, identity.userId, q)
        return okReply(
          {
            selected: toRuleDetailDto(copy.row),
            copied: copy.copied,
            switchedToCopy: copy.row.id !== source.id,
            sourceRule: copy.row.id !== source.id ? toRuleDto(source) : null,
            available: availableRows.map((row) => ({
              ...toRuleDto(row),
              canEdit: row.owner_id === identity.userId,
            })),
          },
          ctx.requestId,
        )
      },
    },
  ]
}
