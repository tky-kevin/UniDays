// 統一規則模型：基本欄位與 advanced 進階欄位放在同一份 JSON。
// 只使用可序列化的白名單資料描述，不支援 regex 或程式碼。

export const RULE_SCHEMA_VERSION = '2.0' as const
export const DEFAULT_PASSING_SCORE = 60
export const MAX_RULE_CREDITS = 400

export type RuleStatus = 'draft' | 'published'
export type RuleVisibility = 'private' | 'public'
export type RecordStatus =
  | 'passed'
  | 'failed'
  | 'inProgress'
  | 'transfer'
  | 'waived'
  | 'excluded'
  | 'unknown'
  | 'planned'

export interface RecordInput {
  id?: string
  recordKey?: string | null
  code?: string | null
  name: string
  credits: number
  /** 資料庫儲存的原始狀態；實際是否及格仍由 isPassed(record, passingScore) 判定。 */
  status?: RecordStatus | string | null
  term?: string | null
  /** 百分制數字成績；有值時一律以規則 passingScore 判定及格。 */
  score?: number | null
  grade?: string | null
  type?: string | null
  /** numeric／unpublished／exempt／passed／failed／withdrawn 等。 */
  outcome?: string | null
  tags?: readonly string[]
  raw?: Record<string, unknown> | null
  /** 課程主檔屬性（courses 表 LEFT JOIN 補上；缺資料為 null）。規則可用 attr 比對。 */
  primaryArea?: string | null
  secondaryArea?: string | null
  requirementKind?: string | null
  department?: string | null
}

export interface RuleMatch {
  code?: string
  codePrefix?: string
  name?: string
  namePrefix?: string
  nameContains?: string
  /** 白名單格式 key:value 或 key=value，例如 outcome:exempt、type:通識、term:113-1、secondaryArea:人文探索。 */
  attr?: string
}

export interface RuleCategory {
  id: string
  name: string
  minCredits: number
  maxCredits?: number | null
  courses?: readonly string[]
  note?: string
  source?: string
}

export interface RuleSubCategory {
  id: string
  name: string
  parent: string
  minCredits: number
  maxCredits?: number | null
  courses?: readonly string[]
  /** 以 classification 的 tags 比對（任一 tag 命中即算入子分類）。 */
  tags?: readonly string[]
  note?: string
}

export interface RuleCap {
  scope: 'category' | 'tag'
  id: string
  maxCredits: number
  overflowTo?: string
  /** 只支援 scope=category：搭配 overflowTo，限制最多轉出的學分數，其餘不計。 */
  overflowMaxCredits?: number
  /** 只支援 scope=tag：此標籤上限只認列計入指定分類的學分（例如額外共同教育只在計入 ELE 時共用 8 學分上限）。 */
  inCategory?: string
}

export interface RuleClassifyEntry {
  match: RuleMatch
  to: string
  tags?: readonly string[]
}

export interface RuleTagRule {
  tag: string
  minCredits?: number
  maxCredits?: number
}

export interface RuleRequirement {
  id: string
  label: string
  courses: readonly string[]
  chooseAtLeast?: number
  /** 課程名稱的替代識別（例如 AIS 課號 B5711M97 對應「微積分(上)」）；一個項目仍只算一門。 */
  aliases?: Readonly<Record<string, readonly string[]>>
}

export type DeriveRule =
  | { type: 'exists'; match: RuleMatch; outcome?: string; status?: string }
  | { type: 'semesterCount'; tag?: string; match?: RuleMatch; min: number }
  | { type: 'count'; tag?: string; match?: RuleMatch; min: number }
  | { type: 'tagCredits'; tag: string; minCredits: number }
  | { type: 'credits'; tag?: string; match?: RuleMatch; minCredits: number }

export interface RuleDeriveEntry {
  checklistId: string
  rule: DeriveRule
}

export interface RuleChecklistItem {
  id: string
  label: string
  note?: string
  source?: string
}

export interface RuleAdvanced {
  priority?: readonly string[]
  subCategories?: readonly RuleSubCategory[]
  caps?: readonly RuleCap[]
  classify?: readonly RuleClassifyEntry[]
  exclude?: readonly RuleMatch[]
  tagRules?: readonly RuleTagRule[]
  requirements?: readonly RuleRequirement[]
  derive?: readonly RuleDeriveEntry[]
  termCredits?: { min?: number; max?: number }
}

export interface RuleDefinition {
  schemaVersion?: typeof RULE_SCHEMA_VERSION
  name: string
  school?: string | null
  totalCredits: number
  passingScore: number
  typeMap: Record<string, string>
  categories: readonly RuleCategory[]
  checklist: readonly RuleChecklistItem[]
  advanced?: RuleAdvanced
}

export interface AssignmentValue {
  categoryId?: string | null
  tags?: readonly string[]
}

export interface ChecklistOverride {
  state: 'done' | 'pending'
}

export interface PlanItemInput {
  id?: string
  term: string
  name: string
  credits: number
  code?: string | null
  categoryHint?: string | null
  offeringId?: string | null
  sectionId?: string | null
  instructors?: readonly string[]
  meetingSlots?: ReadonlyArray<{
    weekday?: number
    periodCode?: string
    room?: string | null
    [key: string]: unknown
  }>
  capturedAt?: string | null
  /** 課程主檔屬性（規劃項目以課號 LEFT JOIN courses 補上；缺資料為 null）。 */
  primaryArea?: string | null
  secondaryArea?: string | null
  requirementKind?: string | null
  department?: string | null
}

export type Scenario = 'completed' | 'inProgress' | 'planned'

export interface ChecklistStateOverride extends ChecklistOverride {
  /** 舊欄位相容；以 state 為準。 */
  status?: 'done' | 'pending'
}

export interface EvaluateContext {
  scenario?: Scenario
  assignments?: Readonly<Record<string, AssignmentValue>>
  checklistStates?: Readonly<Record<string, ChecklistStateOverride>>
  /** 與 checklistStates 同義；保留給呼叫端以條件狀態命名時使用。 */
  conditionStates?: Readonly<Record<string, ChecklistStateOverride>>
  plan?: readonly PlanItemInput[]
  /** 是否計算不含規劃的 diff（預設 true）。 */
  computeDiff?: boolean
}

export type ClassificationSource =
  | 'assignment'
  | 'classify'
  | 'typeMap'
  | 'unclassified'
  | 'excluded'

export interface TraceEntry {
  key: string
  assignmentKey: string
  name: string
  code: string | null
  term: string | null
  credits: number
  /** 儲存狀態原始值。 */
  rawStatus: string | null
  /** 統一 isPassed 後的狀態：passed／failed／inProgress／exempt／unknown。 */
  status: string
  categoryId: string | null
  categoryName: string | null
  classificationSource: ClassificationSource
  countedCredits: number
  overflowCredits: number
  reason: string | null
  tags: string[]
  planned: boolean
  itemId?: string | null
  subCategoryIds?: string[]
}

export interface CountedCourse {
  key: string
  name: string
  code: string | null
  credits: number
  status: string
  countedCredits: number
  tags: string[]
  planned: boolean
}

export interface SkippedCourse {
  key: string
  name: string
  credits: number
  reason: string
  status: string
}

export interface CategoryCheckResult {
  id: string
  name: string
  parent?: string | null
  targetCredits: number
  maxCredits: number | null
  rawCredits: number
  countedCredits: number
  earnedCredits: number
  inProgressCredits: number
  plannedCredits: number
  overflowCredits: number
  gap: number
  state: 'met' | 'notMet'
  courses?: readonly string[]
  note?: string
  counted: CountedCourse[]
  skipped: SkippedCourse[]
}

export interface ChecklistResult {
  id: string
  label: string
  state: 'done' | 'pending' | 'unknown'
  source: 'derived' | 'override' | 'manual'
  note?: string
  conflict?: boolean
  derivedState?: 'done' | 'pending'
}

export interface RequirementResult {
  id: string
  label: string
  satisfied: boolean
  matched: string[]
  missing: string[]
  chooseAtLeast?: number
}

export interface TagRuleResult {
  tag: string
  minCredits?: number
  maxCredits?: number
  countedCredits: number
  satisfied: boolean
  gap: number
}

export type PlanContributionReason =
  | 'counted'
  | 'overflow'
  | 'duplicate'
  | 'unclassified'
  | 'excluded'
  | 'failed'

export interface PlanItemContribution {
  itemId: string | null
  key: string
  name: string
  credits: number
  categoryId: string | null
  countedCredits: number
  reason: PlanContributionReason
  detail: string
}

export interface MissingItem {
  kind: 'total' | 'category' | 'subCategory' | 'requirement' | 'course' | 'tag' | 'credits'
  id: string
  label: string
  gap: number
  courses?: string[]
}

export interface PlanDiffCategory {
  id: string
  name: string
  gapBefore: number
  gapAfter: number
  delta: number
}

export interface PlanDiff {
  totalGapBefore: number
  totalGapAfter: number
  totalDelta: number
  categories: PlanDiffCategory[]
}

export interface UnclassifiedEntry {
  key: string
  assignmentKey: string
  name: string
  code: string | null
  credits: number
  status: string
  planned: boolean
  term: string | null
  itemId?: string | null
}

export interface StatusBreakdown {
  earned: number
  inProgress: number
  planned: number
  remaining: number
  target: number
}

export interface CheckResult {
  ruleName: string
  school: string | null
  scenario: Scenario
  passingScore: number
  total: {
    targetCredits: number
    countedCredits: number
    gap: number
    state: 'met' | 'notMet'
  }
  byStatus: {
    earned: number
    inProgress: number
    planned: number
    remaining: number
    target: number
    categories: Record<string, StatusBreakdown>
  }
  categories: CategoryCheckResult[]
  subCategories: CategoryCheckResult[]
  checklist: ChecklistResult[]
  requirements: RequirementResult[]
  tagRules: TagRuleResult[]
  unclassified: UnclassifiedEntry[]
  trace: TraceEntry[]
  itemContribution: PlanItemContribution[]
  missing: MissingItem[]
  diff: PlanDiff | null
  overall: 'complete' | 'incomplete'
  hasPlan: boolean
}

export interface RuleTestCase {
  id?: string
  name: string
  input: {
    records: RecordInput[]
    assignments?: Record<string, AssignmentValue>
    checklistStates?: Record<string, ChecklistStateOverride>
    scenario?: Scenario
    plan?: PlanItemInput[]
  }
  expect: {
    overall?: 'complete' | 'incomplete'
    totalCountedCredits?: number
    totalGap?: number
    categoryStates?: Record<string, 'met' | 'notMet'>
    missingKinds?: string[]
  }
}

export interface RuleTestCaseResult {
  name: string
  passed: boolean
  problems: string[]
  result?: CheckResult
}
