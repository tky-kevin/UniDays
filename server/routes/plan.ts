// 修課規劃 API（P8）：多份 plans／plan_items，規劃項目走同一套檢核引擎。
// 規劃項目一律把名稱、學分、課號複製進項目；不寫入 records。
import type { QueryFn, Route } from '../app.js'
import { evaluate } from '../../src/rules/engine.js'
import { validatePlan } from '../../src/rules/planValidator.js'
import type { PlanItemInput, RuleDefinition } from '../../src/rules/types.js'
import {
  ensurePersonalCopy,
  getSelectedRuleRow,
  loadRuleRow,
  ruleDefinitionFromRow,
  toRuleDetailDto,
  type RuleRow,
} from '../rules/repository.js'
import {
  isUuid,
  loadAssignments,
  loadChecklistStates,
  loadPlanItemRows,
  loadPlanItems,
  loadPlanRow,
  loadRecordInputs,
  planItemFromRow,
  timeOf,
  type PlanRow,
} from '../rules/data.js'
import { errorReply, makeAuth, okReply, readObjectBody } from './helpers.js'

const MAX_PLAN_ITEMS = 100
const MAX_NAME = 120
const MAX_CREDITS = 60

export interface PlanRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

interface ParsedItem {
  term: string
  code: string | null
  name: string
  credits: number
  categoryHint: string | null
  offeringId: string | null
  sectionId: string | null
  instructors: string[]
  meetingSlots: unknown[]
  capturedAt: string | null
}

type ItemValidation = { ok: true; items: ParsedItem[] } | { ok: false; problems: { field: string; reason: string }[] }

function optionalString(
  value: unknown,
  field: string,
  problems: { field: string; reason: string }[],
  max: number,
): string | null | undefined {
  if (value === undefined || value === null) return null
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

export function parsePlanItems(value: unknown): ItemValidation {
  if (!Array.isArray(value)) return { ok: false, problems: [{ field: 'items', reason: '必須是陣列' }] }
  if (value.length > MAX_PLAN_ITEMS) {
    return { ok: false, problems: [{ field: 'items', reason: `一份規劃最多 ${MAX_PLAN_ITEMS} 門課` }] }
  }
  const problems: { field: string; reason: string }[] = []
  const items: ParsedItem[] = []
  value.forEach((raw, index) => {
    const prefix = `items[${index}]`
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      problems.push({ field: prefix, reason: '必須是物件' })
      return
    }
    const entry = raw as Record<string, unknown>
    const term = typeof entry.term === 'string' ? entry.term.trim() : ''
    if (!term || term.length > 20) problems.push({ field: `${prefix}.term`, reason: '學期必填且最多 20 字元' })
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (!name || name.length > 200) problems.push({ field: `${prefix}.name`, reason: '課名必填且最多 200 字元' })
    const creditsRaw = entry.credits
    const credits = typeof creditsRaw === 'number' ? creditsRaw : Number.NaN
    if (!Number.isFinite(credits) || credits < 0 || credits > MAX_CREDITS) {
      problems.push({ field: `${prefix}.credits`, reason: `學分必填，必須是 0–${MAX_CREDITS} 的數字` })
    }
    const code = optionalString(entry.code, `${prefix}.code`, problems, 60)
    const categoryHint = optionalString(entry.categoryHint, `${prefix}.categoryHint`, problems, 60)
    const offeringId = optionalString(entry.offeringId, `${prefix}.offeringId`, problems, 200)
    const sectionId = optionalString(entry.sectionId, `${prefix}.sectionId`, problems, 80)
    let instructors: string[] = []
    if (entry.instructors !== undefined) {
      if (!Array.isArray(entry.instructors) || !entry.instructors.every((nameValue) => typeof nameValue === 'string')) {
        problems.push({ field: `${prefix}.instructors`, reason: '必須是字串陣列' })
      } else {
        instructors = (entry.instructors as string[]).map((value) => value.trim()).filter(Boolean).slice(0, 20)
      }
    }
    let meetingSlots: unknown[] = []
    if (entry.meetingSlots !== undefined) {
      if (!Array.isArray(entry.meetingSlots) || entry.meetingSlots.length > 50) {
        problems.push({ field: `${prefix}.meetingSlots`, reason: '必須是最多 50 項的陣列' })
      } else {
        meetingSlots = entry.meetingSlots.filter((slot) => typeof slot === 'object' && slot !== null)
      }
    }
    let capturedAt: string | null = null
    if (entry.capturedAt !== undefined && entry.capturedAt !== null && entry.capturedAt !== '') {
      if (typeof entry.capturedAt !== 'string' || Number.isNaN(Date.parse(entry.capturedAt))) {
        problems.push({ field: `${prefix}.capturedAt`, reason: '必須是合法時間字串或 null' })
      } else {
        capturedAt = new Date(entry.capturedAt).toISOString()
      }
    }
    if (!term || !name || !Number.isFinite(credits) || code === undefined || categoryHint === undefined || offeringId === undefined || sectionId === undefined) return
    items.push({
      term,
      code: code ?? null,
      name,
      credits: Math.round(credits * 10) / 10,
      categoryHint: categoryHint ?? null,
      offeringId: offeringId ?? null,
      sectionId: sectionId ?? null,
      instructors,
      meetingSlots,
      capturedAt,
    })
  })
  return problems.length > 0 ? { ok: false, problems } : { ok: true, items }
}

function toIso(value: Date | string | null | undefined): string | null {
  return timeOf(value ?? null)
}

async function insertItems(query: QueryFn, planId: string, items: readonly ParsedItem[]): Promise<void> {
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]!
    await query(
      `insert into plan_items
         (plan_id, term, code, name, credits, category_hint, offering_id, section_id,
          instructors, meeting_slots, captured_at, sort)
       values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::text[], $10::jsonb, $11::timestamptz, $12)`,
      [
        planId,
        item.term,
        item.code,
        item.name,
        item.credits,
        item.categoryHint,
        item.offeringId,
        item.sectionId,
        item.instructors,
        JSON.stringify(item.meetingSlots),
        item.capturedAt,
        index,
      ],
    )
  }
}

async function planDetail(query: QueryFn, plan: PlanRow) {
  const rows = await loadPlanItemRows(query, plan.id)
  const rule = await loadRuleRow(query, plan.rule_id)
  const items = rows.map((row, index) => ({
    ...planItemFromRow(row),
    sort: index,
  }))
  return {
    id: plan.id,
    ownerId: plan.owner_id,
    ruleId: plan.rule_id,
    ruleName: rule?.name ?? null,
    name: plan.name,
    createdAt: toIso(plan.created_at),
    updatedAt: toIso(plan.updated_at),
    items,
  }
}

async function resolvePlanRule(
  query: QueryFn,
  userId: string,
  requestedRuleId: string | null,
): Promise<{ row: RuleRow } | { error: string }> {
  if (requestedRuleId) {
    const source = await loadRuleRow(query, requestedRuleId)
    if (!source) return { error: 'RULE_NOT_FOUND' }
    if (source.owner_id === userId) return { row: source }
    if (source.status !== 'published' || (source.owner_id !== null && source.visibility !== 'public')) {
      return { error: 'RULE_NOT_FOUND' }
    }
    const copy = await ensurePersonalCopy(query, userId, source.id)
    if (!copy) return { error: 'RULE_NOT_FOUND' }
    return { row: copy.row }
  }
  const selected = await getSelectedRuleRow(query, userId)
  if (!selected) return { error: 'RULE_NOT_SELECTED' }
  return { row: selected }
}

async function loadPlanRuleForEvaluation(query: QueryFn, userId: string, plan: PlanRow): Promise<RuleRow | null> {
  const rule = await loadRuleRow(query, plan.rule_id)
  if (!rule) return null
  if (rule.owner_id === userId) return rule
  const copy = await ensurePersonalCopy(query, userId, rule.id)
  return copy?.row ?? null
}

async function evaluatePlan(query: QueryFn, userId: string, plan: PlanRow): Promise<{ payload: unknown } | null> {
  const ruleRow = await loadPlanRuleForEvaluation(query, userId, plan)
  if (!ruleRow) return null
  const definition = ruleDefinitionFromRow(ruleRow)
  const [records, assignments, checklistStates, items] = await Promise.all([
    loadRecordInputs(query, userId),
    loadAssignments(query, userId),
    loadChecklistStates(query, userId, ruleRow.id),
    loadPlanItems(query, plan.id),
  ])
  const result = evaluate(definition as RuleDefinition, records, {
    scenario: 'planned',
    assignments,
    checklistStates,
    plan: items,
  })
  return {
    payload: {
      plan: await planDetail(query, plan),
      rule: toRuleDetailDto(ruleRow),
      result,
    },
  }
}

export function createPlanRoutes({ query, devUserSub, nodeEnv }: PlanRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  return [
    {
      method: 'GET',
      path: '/api/me/plans',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const result = await query(
          `select p.id, p.owner_id, p.rule_id, p.name, p.created_at, p.updated_at,
                  r.name as rule_name,
                  count(i.id)::int as item_count,
                  coalesce(sum(i.credits), 0)::float as total_credits
             from plans p
             join rules r on r.id = p.rule_id
             left join plan_items i on i.plan_id = p.id
            where p.owner_id = $1::uuid
            group by p.id, r.name
            order by p.updated_at desc, p.created_at desc`,
          [authResult.identity.userId],
        )
        const plans = (result.rows as Array<Record<string, unknown>>).map((row) => ({
          id: row.id,
          ownerId: row.owner_id,
          ruleId: row.rule_id,
          ruleName: row.rule_name,
          name: row.name,
          itemCount: row.item_count,
          totalCredits: Number(row.total_credits ?? 0),
          createdAt: toIso(row.created_at as Date | string),
          updatedAt: toIso(row.updated_at as Date | string),
        }))
        return okReply({ plans }, ctx.requestId)
      },
    },
    {
      method: 'POST',
      path: '/api/me/plans',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsed = await readObjectBody(ctx.req, ctx.requestId, 256 * 1024)
        if (!parsed.ok) return parsed.reply
        const userId = authResult.identity.userId
        const name = typeof parsed.body.name === 'string' ? parsed.body.name.trim() : ''
        if (!name || name.length > MAX_NAME) {
          return errorReply(400, 'REQUEST_INVALID', `規劃名稱必填且最多 ${MAX_NAME} 字元。`, ctx.requestId)
        }
        let requestedRuleId: string | null = null
        if (parsed.body.ruleId !== undefined && parsed.body.ruleId !== null) {
          if (typeof parsed.body.ruleId !== 'string' || !parsed.body.ruleId.trim()) {
            return errorReply(400, 'REQUEST_INVALID', 'ruleId 必須是字串。', ctx.requestId)
          }
          requestedRuleId = parsed.body.ruleId.trim()
        }
        const ruleResult = await resolvePlanRule(query, userId, requestedRuleId)
        if ('error' in ruleResult) {
          if (ruleResult.error === 'RULE_NOT_SELECTED') {
            return errorReply(400, 'RULE_NOT_SELECTED', '請先選擇畢業規則，再建立規劃。', ctx.requestId)
          }
          return errorReply(404, 'RULE_NOT_FOUND', '找不到可使用的規則。', ctx.requestId)
        }
        let items: ParsedItem[] = []
        if (parsed.body.items !== undefined) {
          const validated = parsePlanItems(parsed.body.items)
          if (!validated.ok) {
            return errorReply(400, 'REQUEST_INVALID', '規劃項目格式不正確。', ctx.requestId, validated.problems)
          }
          items = validated.items
        }
        const inserted = await query(
          `insert into plans (owner_id, rule_id, name) values ($1::uuid, $2, $3)
           returning id, owner_id, rule_id, name, created_at, updated_at`,
          [userId, ruleResult.row.id, name],
        )
        const plan = inserted.rows[0] as PlanRow
        await insertItems(query, plan.id, items)
        return okReply({ plan: await planDetail(query, plan) }, ctx.requestId)
      },
    },
    {
      method: 'GET',
      path: '/api/me/plans/compare',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const leftId = ctx.url.searchParams.get('left')?.trim() ?? ''
        const rightId = ctx.url.searchParams.get('right')?.trim() ?? ''
        if (!isUuid(leftId) || !isUuid(rightId)) {
          return errorReply(400, 'REQUEST_INVALID', 'left 與 right 必須是規劃 id。', ctx.requestId)
        }
        const userId = authResult.identity.userId
        const leftPlan = await loadPlanRow(query, userId, leftId)
        const rightPlan = await loadPlanRow(query, userId, rightId)
        if (!leftPlan || !rightPlan) return errorReply(404, 'PLAN_NOT_FOUND', '找不到要比較的規劃。', ctx.requestId)
        const leftEval = await evaluatePlan(query, userId, leftPlan)
        const rightEval = await evaluatePlan(query, userId, rightPlan)
        if (!leftEval || !rightEval) {
          return errorReply(404, 'RULE_NOT_FOUND', '規劃使用的規則已不存在。', ctx.requestId)
        }
        const left = leftEval.payload as { plan: unknown; rule: unknown; result: ReturnType<typeof evaluate> }
        const right = rightEval.payload as { plan: unknown; rule: unknown; result: ReturnType<typeof evaluate> }
        const categoryIds = [...new Set([...left.result.categories, ...right.result.categories].map((category) => category.id))]
        const categories = categoryIds.map((id) => {
          const leftCategory = left.result.categories.find((category) => category.id === id)
          const rightCategory = right.result.categories.find((category) => category.id === id)
          const gapLeft = leftCategory?.gap ?? 0
          const gapRight = rightCategory?.gap ?? 0
          return {
            id,
            name: leftCategory?.name ?? rightCategory?.name ?? id,
            gapLeft,
            gapRight,
            delta: Math.round((gapRight - gapLeft) * 100) / 100,
          }
        })
        return okReply(
          {
            left,
            right,
            compare: {
              totalGapLeft: left.result.total.gap,
              totalGapRight: right.result.total.gap,
              totalDelta: Math.round((right.result.total.gap - left.result.total.gap) * 100) / 100,
              categories,
            },
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'GET',
      path: '/api/me/plans/:planId',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        if (!isUuid(ctx.params.planId)) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        const plan = await loadPlanRow(query, authResult.identity.userId, ctx.params.planId)
        if (!plan) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        return okReply({ plan: await planDetail(query, plan) }, ctx.requestId)
      },
    },
    {
      method: 'PUT',
      path: '/api/me/plans/:planId',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        if (!isUuid(ctx.params.planId)) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        const userId = authResult.identity.userId
        const plan = await loadPlanRow(query, userId, ctx.params.planId)
        if (!plan) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        const parsed = await readObjectBody(ctx.req, ctx.requestId, 256 * 1024)
        if (!parsed.ok) return parsed.reply
        let name = plan.name
        if (parsed.body.name !== undefined) {
          if (typeof parsed.body.name !== 'string' || !parsed.body.name.trim() || parsed.body.name.trim().length > MAX_NAME) {
            return errorReply(400, 'REQUEST_INVALID', `規劃名稱必填且最多 ${MAX_NAME} 字元。`, ctx.requestId)
          }
          name = parsed.body.name.trim()
        }
        let ruleId = plan.rule_id
        if (parsed.body.ruleId !== undefined && parsed.body.ruleId !== null) {
          if (typeof parsed.body.ruleId !== 'string' || !parsed.body.ruleId.trim()) {
            return errorReply(400, 'REQUEST_INVALID', 'ruleId 必須是字串。', ctx.requestId)
          }
          const ruleResult = await resolvePlanRule(query, userId, parsed.body.ruleId.trim())
          if ('error' in ruleResult) {
            if (ruleResult.error === 'RULE_NOT_SELECTED') {
              return errorReply(400, 'RULE_NOT_SELECTED', '請先選擇畢業規則。', ctx.requestId)
            }
            return errorReply(404, 'RULE_NOT_FOUND', '找不到可使用的規則。', ctx.requestId)
          }
          ruleId = ruleResult.row.id
        }
        let items: ParsedItem[] | null = null
        if (parsed.body.items !== undefined) {
          const validated = parsePlanItems(parsed.body.items)
          if (!validated.ok) {
            return errorReply(400, 'REQUEST_INVALID', '規劃項目格式不正確。', ctx.requestId, validated.problems)
          }
          items = validated.items
        }
        await query(
          `update plans set name = $2, rule_id = $3, updated_at = now() where id = $1::uuid`,
          [plan.id, name, ruleId],
        )
        if (items) {
          await query(`delete from plan_items where plan_id = $1::uuid`, [plan.id])
          await insertItems(query, plan.id, items)
        }
        const updated = await loadPlanRow(query, userId, plan.id)
        if (!updated) return errorReply(500, 'INTERNAL', '更新規劃失敗。', ctx.requestId)
        return okReply({ plan: await planDetail(query, updated) }, ctx.requestId)
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/plans/:planId',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        if (!isUuid(ctx.params.planId)) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        const plan = await loadPlanRow(query, authResult.identity.userId, ctx.params.planId)
        if (!plan) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        await query(`delete from plans where id = $1::uuid`, [plan.id])
        return okReply({ deleted: true, id: plan.id }, ctx.requestId)
      },
    },
    {
      method: 'POST',
      path: '/api/me/plans/:planId/validate',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        if (!isUuid(ctx.params.planId)) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        const plan = await loadPlanRow(query, authResult.identity.userId, ctx.params.planId)
        if (!plan) return errorReply(404, 'PLAN_NOT_FOUND', '找不到這份規劃。', ctx.requestId)
        const parsed = await readObjectBody(ctx.req, ctx.requestId, 256 * 1024)
        if (!parsed.ok) return parsed.reply
        let items: PlanItemInput[] = await loadPlanItems(query, plan.id)
        if (parsed.body.items !== undefined) {
          const validated = parsePlanItems(parsed.body.items)
          if (!validated.ok) {
            return errorReply(400, 'REQUEST_INVALID', '規劃項目格式不正確。', ctx.requestId, validated.problems)
          }
          items = validated.items.map((item, index) => ({
            ...item,
            id: `draft-${index}`,
            meetingSlots: item.meetingSlots as PlanItemInput['meetingSlots'],
          }))
        }
        const rule = await loadPlanRuleForEvaluation(query, authResult.identity.userId, plan)
        const definition = rule ? (rule.payload as RuleDefinition) : null
        const offerings = (
          await query(
            `select offering_id, course_code, term, section, credits, instructors, meeting_slots
               from course_offerings order by term, course_code limit 5000`,
          )
        ).rows as Array<Record<string, unknown>>
        const prerequisites = (
          await query(`select course_code, prerequisite_text_zh, prerequisite_codes from course_prerequisites limit 5000`)
        ).rows as Array<Record<string, unknown>>
        const validation = validatePlan({
          items,
          termCredits: definition?.advanced?.termCredits,
          offerings: offerings.map((row) => ({
            offeringId: String(row.offering_id),
            courseCode: String(row.course_code),
            term: String(row.term),
            section: row.section === null ? null : String(row.section ?? ''),
            credits: row.credits === null ? null : Number(row.credits),
            instructors: Array.isArray(row.instructors) ? (row.instructors as string[]) : [],
            meetingSlots: Array.isArray(row.meeting_slots) ? (row.meeting_slots as never[]) : [],
          })),
          prerequisites: prerequisites.map((row) => ({
            courseCode: String(row.course_code),
            prerequisiteTextZh: row.prerequisite_text_zh ? String(row.prerequisite_text_zh) : null,
            prerequisiteCodes: Array.isArray(row.prerequisite_codes) ? (row.prerequisite_codes as string[]) : [],
          })),
        })
        return okReply(validation, ctx.requestId)
      },
    },
  ]
}
