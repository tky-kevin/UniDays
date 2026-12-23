// 學生資料存取：records／assignments／checklist_states／plans → 引擎輸入。
import type { QueryFn } from '../app.js'
import { isPassed, type PassingState } from '../../src/rules/passing.js'
import type {
  AssignmentValue,
  ChecklistStateOverride,
  PlanItemInput,
  RecordInput,
} from '../../src/rules/types.js'

export interface RecordRow {
  record_key: string
  code: string | null
  name: string
  credits: string | number
  status: string
  term: string | null
  score: string | number | null
  grade: string | null
  type: string | null
  outcome: string | null
  raw: Record<string, unknown> | null
  source: string
  synced_at: Date | string
  created_at?: Date | string
  updated_at?: Date | string
  /** 課程主檔（LEFT JOIN courses；未匯入時為 null）。 */
  primary_area?: string | null
  secondary_area?: string | null
  requirement_kind?: string | null
  department?: string | null
}

function numberOrNull(value: string | number | null): number | null {
  if (value === null || value === undefined) return null
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function rowToRecordInput(row: RecordRow): RecordInput {
  return {
    recordKey: row.record_key,
    code: row.code,
    name: row.name,
    credits: numberOrNull(row.credits) ?? 0,
    status: row.status,
    term: row.term,
    score: numberOrNull(row.score),
    grade: row.grade,
    type: row.type,
    outcome: row.outcome,
    raw: row.raw,
    primaryArea: row.primary_area ?? null,
    secondaryArea: row.secondary_area ?? null,
    requirementKind: row.requirement_kind ?? null,
    department: row.department ?? null,
  }
}

export function timeOf(value: Date | string | null): string | null {
  if (value === null || value === undefined) return null
  return value instanceof Date ? value.toISOString() : String(value)
}

export interface RecordDto {
  key: string
  code: string | null
  name: string
  credits: number
  /** 以目前選定規則 passingScore 即時計算的狀態：passed／failed／inProgress／exempt／unknown。 */
  status: PassingState
  storedStatus: string
  term: string | null
  score: number | null
  grade: string | null
  type: string | null
  outcome: string | null
  source: string
  syncedAt: string | null
}

export function rowToRecordDto(row: RecordRow, passingScore: number): RecordDto {
  const input = rowToRecordInput(row)
  return {
    key: row.record_key,
    code: row.code,
    name: row.name,
    credits: input.credits,
    status: isPassed(input, passingScore),
    storedStatus: row.status,
    term: row.term,
    score: input.score ?? null,
    grade: row.grade,
    type: row.type,
    outcome: row.outcome,
    source: row.source,
    syncedAt: timeOf(row.synced_at),
  }
}

export async function loadRecordRows(query: QueryFn, userId: string): Promise<RecordRow[]> {
  const result = await query(
    `select r.record_key, r.code, r.name, r.credits, r.status, r.term, r.score, r.grade, r.type, r.outcome,
            r.raw, r.source, r.synced_at, r.created_at, r.updated_at,
            c.primary_area, c.secondary_area, c.requirement_kind, c.department
       from records r
       left join courses c on c.course_code = r.code
      where r.user_id = $1::uuid
      order by r.term desc nulls last, r.name, r.record_key`,
    [userId],
  )
  return result.rows as RecordRow[]
}

export async function loadRecordInputs(query: QueryFn, userId: string): Promise<RecordInput[]> {
  const rows = await loadRecordRows(query, userId)
  return rows.map(rowToRecordInput)
}

export interface AssignmentRow {
  course_key: string
  category_id: string | null
  tags: string[] | null
}

export async function loadAssignmentRows(query: QueryFn, userId: string): Promise<AssignmentRow[]> {
  const result = await query(
    `select course_key, category_id, tags from assignments where user_id = $1::uuid order by course_key`,
    [userId],
  )
  return result.rows as AssignmentRow[]
}

export async function loadAssignments(
  query: QueryFn,
  userId: string,
): Promise<Record<string, AssignmentValue>> {
  const rows = await loadAssignmentRows(query, userId)
  const map: Record<string, AssignmentValue> = {}
  for (const row of rows) {
    map[row.course_key] = {
      categoryId: row.category_id,
      tags: row.tags ?? [],
    }
  }
  return map
}

export interface ChecklistStateRow {
  item_id: string
  state: 'done' | 'pending'
}

export async function loadChecklistStates(
  query: QueryFn,
  userId: string,
  ruleId: string,
): Promise<Record<string, ChecklistStateOverride>> {
  const result = await query(
    `select item_id, state from checklist_states where user_id = $1::uuid and rule_id = $2`,
    [userId, ruleId],
  )
  const map: Record<string, ChecklistStateOverride> = {}
  for (const row of result.rows as ChecklistStateRow[]) {
    map[row.item_id] = { state: row.state }
  }
  return map
}

export interface PlanRow {
  id: string
  owner_id: string
  rule_id: string
  name: string
  created_at: Date | string
  updated_at: Date | string
}

export interface PlanItemRow {
  id: string
  plan_id: string
  term: string
  code: string | null
  name: string
  credits: string | number
  category_hint: string | null
  offering_id: string | null
  section_id: string | null
  instructors: string[] | null
  meeting_slots: unknown
  captured_at: Date | string | null
  sort: number
  /** 課程主檔（LEFT JOIN courses；未匯入時為 null）。 */
  primary_area?: string | null
  secondary_area?: string | null
  requirement_kind?: string | null
  department?: string | null
}

export function planItemFromRow(row: PlanItemRow): PlanItemInput {
  return {
    id: row.id,
    term: row.term,
    code: row.code,
    name: row.name,
    credits: numberOrNull(row.credits) ?? 0,
    categoryHint: row.category_hint,
    offeringId: row.offering_id,
    sectionId: row.section_id,
    instructors: row.instructors ?? [],
    meetingSlots: Array.isArray(row.meeting_slots)
      ? (row.meeting_slots as PlanItemInput['meetingSlots'])
      : [],
    capturedAt: timeOf(row.captured_at),
    primaryArea: row.primary_area ?? null,
    secondaryArea: row.secondary_area ?? null,
    requirementKind: row.requirement_kind ?? null,
    department: row.department ?? null,
  }
}

export async function loadPlanRow(query: QueryFn, userId: string, planId: string): Promise<PlanRow | null> {
  const result = await query(
    `select id, owner_id, rule_id, name, created_at, updated_at from plans where id = $1::uuid and owner_id = $2::uuid`,
    [planId, userId],
  )
  return (result.rows[0] as PlanRow | undefined) ?? null
}

export async function loadPlanItemRows(query: QueryFn, planId: string): Promise<PlanItemRow[]> {
  const result = await query(
    `select i.id, i.plan_id, i.term, i.code, i.name, i.credits, i.category_hint, i.offering_id, i.section_id,
            i.instructors, i.meeting_slots, i.captured_at, i.sort,
            c.primary_area, c.secondary_area, c.requirement_kind, c.department
       from plan_items i
       left join courses c on c.course_code = i.code
      where i.plan_id = $1::uuid
      order by i.sort, i.created_at, i.id`,
    [planId],
  )
  return result.rows as PlanItemRow[]
}

export async function loadPlanItems(query: QueryFn, planId: string): Promise<PlanItemInput[]> {
  const rows = await loadPlanItemRows(query, planId)
  return rows.map(planItemFromRow)
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}
