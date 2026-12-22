// 規則資料存取：官方規則（owner_id IS NULL）與學生規則共用 rules 表。
// 發布後規則內容不可修改；需要修改時使用「建立副本」產生新規則。
import { createHash, randomUUID } from 'node:crypto'
import type { QueryFn } from '../app.js'
import { validateRule } from '../../src/rules/schema.js'
import type { RuleDefinition, RuleTestCase } from '../../src/rules/types.js'

export const RULE_SELECT = `
  select r.id, r.owner_id, r.name, r.school, r.total_credits, r.passing_score, r.payload,
         r.status, r.visibility, r.base_rule_id, r.base_rule_content_hash, r.test_cases,
         r.created_at, r.updated_at, r.published_at,
         u.email as owner_email, b.name as base_rule_name
    from rules r
    left join users u on u.user_id = r.owner_id
    left join rules b on b.id = r.base_rule_id`

export interface RuleRow {
  id: string
  owner_id: string | null
  name: string
  school: string | null
  total_credits: string | number
  passing_score: string | number
  payload: RuleDefinition
  status: 'draft' | 'published'
  visibility: 'private' | 'public'
  base_rule_id: string | null
  base_rule_content_hash: string | null
  test_cases: RuleTestCase[]
  created_at: Date | string
  updated_at: Date | string
  published_at: Date | string | null
  owner_email?: string | null
  base_rule_name?: string | null
}

export interface RuleDto {
  id: string
  name: string
  school: string | null
  totalCredits: number
  passingScore: number
  categoryCount: number
  checklistCount: number
  status: 'draft' | 'published'
  visibility: 'private' | 'public'
  ownerId: string | null
  ownerEmail: string | null
  isOfficial: boolean
  isCopy: boolean
  baseRuleId: string | null
  baseRuleName: string | null
  contentHash: string | null
  testCaseCount: number
  createdAt: string
  updatedAt: string
  publishedAt: string | null
}

export interface RuleDetailDto extends RuleDto {
  definition: RuleDefinition
  testCases: RuleTestCase[]
}

export function isAdminRole(role: string): boolean {
  return role === 'admin' || role === 'sysadmin'
}

function iso(value: Date | string | null): string | null {
  if (value === null || value === undefined) return null
  return value instanceof Date ? value.toISOString() : String(value)
}

export function hashPayload(payload: RuleDefinition): string {
  return 'sha256:' + createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

export function ruleDefinitionFromRow(row: RuleRow): RuleDefinition {
  const validation = validateRule(row.payload)
  if (!validation.ok) {
    throw new Error(`規則 ${row.id} 內容不合法：${validation.problems.map((p) => `${p.field} ${p.reason}`).join('；')}`)
  }
  return validation.rule
}

export function toRuleDto(row: RuleRow): RuleDto {
  const definition = row.payload as RuleDefinition
  const totalCredits = Number(row.total_credits)
  const passingScore = Number(row.passing_score)
  return {
    id: row.id,
    name: row.name,
    school: row.school,
    totalCredits: Number.isFinite(totalCredits) ? totalCredits : (definition?.totalCredits ?? 0),
    passingScore: Number.isFinite(passingScore) ? passingScore : (definition?.passingScore ?? 60),
    categoryCount: Array.isArray(definition?.categories) ? definition.categories.length : 0,
    checklistCount: Array.isArray(definition?.checklist) ? definition.checklist.length : 0,
    status: row.status,
    visibility: row.visibility,
    ownerId: row.owner_id,
    ownerEmail: row.owner_email ?? null,
    isOfficial: row.owner_id === null,
    isCopy: row.base_rule_id !== null,
    baseRuleId: row.base_rule_id,
    baseRuleName: row.base_rule_name ?? null,
    contentHash: row.base_rule_content_hash ?? hashPayload(definition),
    testCaseCount: Array.isArray(row.test_cases) ? row.test_cases.length : 0,
    createdAt: iso(row.created_at) ?? '',
    updatedAt: iso(row.updated_at) ?? '',
    publishedAt: iso(row.published_at),
  }
}

export function toRuleDetailDto(row: RuleRow): RuleDetailDto {
  return {
    ...toRuleDto(row),
    definition: ruleDefinitionFromRow(row),
    testCases: Array.isArray(row.test_cases) ? row.test_cases : [],
  }
}

export async function loadRuleRow(query: QueryFn, ruleId: string): Promise<RuleRow | null> {
  const result = await query(`${RULE_SELECT} where r.id = $1`, [ruleId])
  return (result.rows[0] as RuleRow | undefined) ?? null
}

export function canReadRule(row: RuleRow, userId: string | null, role = 'student'): boolean {
  if (isAdminRole(role)) return true
  if (row.owner_id === userId) return true
  if (row.status !== 'published') return false
  if (row.owner_id === null) return true
  return row.visibility === 'public'
}

export function canSelectRule(row: RuleRow): boolean {
  return row.status === 'published' && (row.owner_id === null || row.visibility === 'public')
}

export async function setSelectedRule(query: QueryFn, userId: string, ruleId: string): Promise<void> {
  await query(
    `insert into user_rule_selections (user_id, rule_id, updated_at)
     values ($1::uuid, $2, now())
     on conflict (user_id) do update set rule_id = excluded.rule_id, updated_at = now()`,
    [userId, ruleId],
  )
}

/**
 * 使用規則時自動建立並沿用個人副本：
 * - 自己的規則直接使用。
 * - 官方／公開規則第一次使用時建立私人副本，並複製 checklist_states。
 * - 同一個 owner + baseRuleId 只會有一份副本。
 */
export async function ensurePersonalCopy(
  query: QueryFn,
  userId: string,
  sourceRuleId: string,
): Promise<{ row: RuleRow; copied: boolean; source: RuleRow | null } | null> {
  const source = await loadRuleRow(query, sourceRuleId)
  if (!source) return null
  if (source.owner_id === userId) return { row: source, copied: false, source: null }
  if (!canSelectRule(source)) return null

  const existing = await query(
    `${RULE_SELECT} where r.owner_id = $1::uuid and r.base_rule_id = $2 limit 1`,
    [userId, sourceRuleId],
  )
  if (existing.rows[0]) {
    return { row: existing.rows[0] as RuleRow, copied: false, source }
  }

  const definition = ruleDefinitionFromRow(source)
  const newId = `usr-${randomUUID()}`
  const hash = hashPayload(definition)
  try {
    await query(
      `insert into rules
         (id, owner_id, name, school, total_credits, passing_score, payload, status, visibility,
          base_rule_id, base_rule_content_hash, published_at)
       values ($1, $2::uuid, $3, $4, $5, $6, $7::jsonb, 'published', 'private', $8, $9, now())`,
      [
        newId,
        userId,
        source.name,
        source.school,
        definition.totalCredits,
        definition.passingScore,
        JSON.stringify(definition),
        source.id,
        hash,
      ],
    )
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === '23505') {
      const raced = await query(
        `${RULE_SELECT} where r.owner_id = $1::uuid and r.base_rule_id = $2 limit 1`,
        [userId, sourceRuleId],
      )
      if (raced.rows[0]) return { row: raced.rows[0] as RuleRow, copied: false, source }
    }
    throw error
  }

  await query(
    `insert into checklist_states (user_id, rule_id, item_id, state, updated_at)
     select user_id, $3, item_id, state, now()
       from checklist_states
      where user_id = $1::uuid and rule_id = $2
     on conflict (user_id, rule_id, item_id) do nothing`,
    [userId, source.id, newId],
  )

  const created = await loadRuleRow(query, newId)
  if (!created) throw new Error('建立個人副本後找不到規則')
  return { row: created, copied: true, source }
}

/** 取得目前選用的規則；若選到官方／公開規則，會自動切到個人副本。 */
export async function getSelectedRuleRow(query: QueryFn, userId: string): Promise<RuleRow | null> {
  const result = await query(`${RULE_SELECT} where r.id = (select rule_id from user_rule_selections where user_id = $1::uuid)`, [
    userId,
  ])
  const row = result.rows[0] as RuleRow | undefined
  if (!row) return null
  if (row.owner_id === userId) return row
  if (!canSelectRule(row)) return row
  const copy = await ensurePersonalCopy(query, userId, row.id)
  if (!copy) return row
  await setSelectedRule(query, userId, copy.row.id)
  return copy.row
}

export function firstRuleProblem(problems: readonly { field: string; reason: string }[]): string {
  const first = problems[0]
  return first ? `${first.field ? `${first.field}：` : ''}${first.reason}` : '規則格式不正確。'
}
