// 學生進度 API：一次回傳目前選用規則的完整 CheckResult（含規劃 P8）。
// 介面只讀這份結果；不再有簡化模型／舊規則雙引擎。
import type { QueryFn, Route } from '../app.js'
import { evaluate } from '../../src/rules/engine.js'
import { renderRuleZh } from '../../src/rules/render.js'
import type { Scenario } from '../../src/rules/types.js'
import { getSelectedRuleRow, loadRuleRow, ruleDefinitionFromRow, toRuleDetailDto } from '../rules/repository.js'
import {
  isUuid,
  loadAssignments,
  loadChecklistStates,
  loadPlanItems,
  loadPlanRow,
  loadRecordRows,
  timeOf,
} from '../rules/data.js'
import { errorReply, makeAuth, okReply } from './helpers.js'

const SCENARIOS = new Set<Scenario>(['completed', 'inProgress', 'planned'])

export interface ProgressRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

export function createProgressRoutes({ query, devUserSub, nodeEnv }: ProgressRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  return [
    {
      method: 'GET',
      path: '/api/me/progress',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const userId = authResult.identity.userId

        const scenarioParam = ctx.url.searchParams.get('scenario')?.trim() ?? ''
        if (scenarioParam && !SCENARIOS.has(scenarioParam as Scenario)) {
          return errorReply(400, 'REQUEST_INVALID', 'scenario 只接受 completed／inProgress／planned。', ctx.requestId)
        }
        const planIdParam = ctx.url.searchParams.get('planId')?.trim() ?? ''
        if (planIdParam && !isUuid(planIdParam)) {
          return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        }

        const recordRows = await loadRecordRows(query, userId)
        const sync = (
          await query(`select last_success_at from student_sync_state where user_id = $1::uuid`, [userId])
        ).rows[0] as { last_success_at: Date | string | null } | undefined
        const latestRecordSync = recordRows.reduce<string | null>((latest, row) => {
          const value = timeOf(row.synced_at)
          if (!value) return latest
          return !latest || value > latest ? value : latest
        }, null)
        const dataSyncedAt = timeOf(sync?.last_success_at ?? null) ?? latestRecordSync

        let plan: { id: string; name: string; ruleId: string; updatedAt: string | null } | null = null
        let planItems = undefined
        let planRuleRow: Awaited<ReturnType<typeof loadRuleRow>> = null
        if (planIdParam) {
          const planRow = await loadPlanRow(query, userId, planIdParam)
          if (!planRow) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
          plan = {
            id: planRow.id,
            name: planRow.name,
            ruleId: planRow.rule_id,
            updatedAt: timeOf(planRow.updated_at),
          }
          planItems = await loadPlanItems(query, planRow.id)
          planRuleRow = await loadRuleRow(query, planRow.rule_id)
        }
        // 有指定規劃時以規劃綁定的規則計算（規劃建立時已指向使用者副本）；
        // 找不到或無權限時才退回目前選用規則。
        const selectedRow =
          planRuleRow && (planRuleRow.owner_id === userId || planRuleRow.status === 'published')
            ? planRuleRow
            : await getSelectedRuleRow(query, userId)
        if (!selectedRow) {
          return okReply(
            {
              selectedRule: null,
              result: null,
              narrative: null,
              recordCount: recordRows.length,
              dataSyncedAt,
              planId: null,
              plan: null,
            },
            ctx.requestId,
          )
        }
        const definition = ruleDefinitionFromRow(selectedRow)

        const scenario: Scenario = (scenarioParam as Scenario) || (plan ? 'planned' : 'inProgress')
        const [records, assignments, checklistStates] = await Promise.all([
          Promise.resolve(recordRows.map((row) => ({
            recordKey: row.record_key,
            code: row.code,
            name: row.name,
            credits: Number(row.credits),
            status: row.status,
            term: row.term,
            score: row.score === null || row.score === undefined ? null : Number(row.score),
            grade: row.grade,
            type: row.type,
            outcome: row.outcome,
            raw: row.raw,
          }))),
          loadAssignments(query, userId),
          loadChecklistStates(query, userId, selectedRow.id),
        ])
        const result = evaluate(definition, records, {
          scenario,
          assignments,
          checklistStates,
          ...(planItems ? { plan: planItems } : {}),
        })
        const detail = toRuleDetailDto(selectedRow)
        return okReply(
          {
            selectedRule: {
              ...detail,
              sourceKind: selectedRow.owner_id === null ? 'official' : selectedRow.base_rule_id ? 'copy' : 'custom',
            },
            result,
            narrative: renderRuleZh(definition),
            recordCount: recordRows.length,
            dataSyncedAt,
            planId: plan ? plan.id : null,
            plan,
          },
          ctx.requestId,
        )
      },
    },
  ]
}
