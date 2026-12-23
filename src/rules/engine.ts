// 統一畢業檢核引擎：規則、修課紀錄、個人指定與規劃 → CheckResult。
// 純函式、不讀 DB、不碰時間與隨機；同一輸入永遠得到同一輸出。
import { assignmentKey, courseInList, matchesRuleMatch, subjectKey } from './catalog'
import { isPassed } from './passing'
import type {
  AssignmentValue,
  CategoryCheckResult,
  CheckResult,
  ChecklistResult,
  ChecklistStateOverride,
  CountedCourse,
  DeriveRule,
  EvaluateContext,
  MissingItem,
  PlanDiff,
  PlanItemContribution,
  PlanItemInput,
  RecordInput,
  RequirementResult,
  RuleCap,
  RuleChecklistItem,
  RuleDefinition,
  RuleMatch,
  Scenario,
  SkippedCourse,
  StatusBreakdown,
  TagRuleResult,
  TraceEntry,
  UnclassifiedEntry,
} from './types'

type ActiveStatus = 'passed' | 'inProgress' | 'planned'
const STATUS_ORDER: Record<ActiveStatus, number> = { passed: 0, inProgress: 1, planned: 2 }
const SCENARIOS = new Set<Scenario>(['completed', 'inProgress', 'planned'])

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function scoreOf(record: RecordInput): number {
  return typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : -1
}

interface BaseEntry {
  key: string
  order: number
  assignmentKey: string
  subject: string
  record: RecordInput
  credits: number
  planned: boolean
  itemId: string | null
  term: string | null
  rawStatus: string | null
  state: ReturnType<typeof isPassed>
  outcome: string
  /** 依 scenario 是否納入分配。 */
  scenarioIncluded: boolean
  activeStatus: ActiveStatus | null
  categoryId: string | null
  categoryName: string | null
  classificationSource: TraceEntry['classificationSource']
  tags: string[]
  excluded: boolean
  duplicate: boolean
  reason: string | null
}

interface EntryAllocation {
  totalCounted: number
  ownKept: number
  dropped: number
  countedByCategory: Map<string, number>
  statusByCategory: Map<string, number>
}

function scenarioAllows(status: ActiveStatus, scenario: Scenario): boolean {
  if (status === 'passed') return true
  if (status === 'inProgress') return scenario !== 'completed'
  return scenario === 'planned'
}

function activeStatusOf(record: RecordInput, state: ReturnType<typeof isPassed>): ActiveStatus | null {
  const rawStatus = typeof record.status === 'string' ? record.status : ''
  if (state === 'passed') return rawStatus === 'planned' ? 'planned' : 'passed'
  if (state === 'inProgress') return rawStatus === 'planned' ? 'planned' : 'inProgress'
  return null
}

function planToRecord(item: PlanItemInput): RecordInput {
  return {
    id: item.id,
    code: item.code ?? null,
    name: item.name,
    credits: item.credits,
    status: 'planned',
    term: item.term,
    type: item.categoryHint ?? null,
    tags: [],
    primaryArea: item.primaryArea ?? null,
    secondaryArea: item.secondaryArea ?? null,
    requirementKind: item.requirementKind ?? null,
    department: item.department ?? null,
  }
}

export function evaluate(rule: RuleDefinition, records: readonly RecordInput[], ctx: EvaluateContext = {}): CheckResult {
  const scenario: Scenario = ctx.scenario && SCENARIOS.has(ctx.scenario) ? ctx.scenario : 'inProgress'
  const assignments = ctx.assignments ?? {}
  const overrides: Readonly<Record<string, ChecklistStateOverride>> = ctx.checklistStates ?? ctx.conditionStates ?? {}
  const advanced = rule.advanced
  const categories = rule.categories
  const categoryById = new Map(categories.map((category) => [category.id, category]))
  const priority = advanced?.priority ?? []
  const priorityIndex = new Map(priority.map((id, index) => [id, index]))

  const allRecords: RecordInput[] = [...records]
  if (ctx.plan) allRecords.push(...ctx.plan.map(planToRecord))
  const planItemIndexes = new Set<number>()
  if (ctx.plan) {
    for (let index = 0; index < ctx.plan.length; index += 1) {
      planItemIndexes.add(records.length + index)
    }
  }

  function classify(record: RecordInput): {
    categoryId: string | null
    categoryName: string | null
    source: TraceEntry['classificationSource']
    tags: string[]
    excluded: boolean
  } {
    const assignment = assignments[assignmentKey(record)]
    let matchedClassify: { to: string; tags: string[] } | null = null
    const classifyEntries = advanced?.classify ?? []
    const matched = classifyEntries.filter((entry) => matchesRuleMatch(entry.match, record))
    if (matched.length > 0) {
      if (priorityIndex.size > 0) {
        matched.sort((a, b) => {
          const ai = priorityIndex.get(a.to) ?? Number.MAX_SAFE_INTEGER
          const bi = priorityIndex.get(b.to) ?? Number.MAX_SAFE_INTEGER
          if (ai !== bi) return ai - bi
          return classifyEntries.indexOf(a) - classifyEntries.indexOf(b)
        })
      }
      matchedClassify = { to: matched[0].to, tags: [...(matched[0].tags ?? [])] }
    }

    if (advanced?.exclude?.some((match) => matchesRuleMatch(match, record))) {
      return { categoryId: null, categoryName: null, source: 'excluded', tags: matchedClassify?.tags ?? [], excluded: true }
    }

    const assignmentCategory = assignment?.categoryId && categoryById.has(assignment.categoryId) ? assignment.categoryId : null
    const tags = [...new Set([...(assignment?.tags ?? []), ...(matchedClassify?.tags ?? [])])]
    if (assignmentCategory) {
      return {
        categoryId: assignmentCategory,
        categoryName: categoryById.get(assignmentCategory)?.name ?? null,
        source: 'assignment',
        tags,
        excluded: false,
      }
    }
    if (matchedClassify && categoryById.has(matchedClassify.to)) {
      return {
        categoryId: matchedClassify.to,
        categoryName: categoryById.get(matchedClassify.to)?.name ?? null,
        source: 'classify',
        tags,
        excluded: false,
      }
    }
    const typeValue = typeof record.type === 'string' ? record.type.trim() : ''
    if (typeValue) {
      const mapped = rule.typeMap[typeValue] ?? rule.typeMap[typeValue.toLowerCase()]
      if (mapped && categoryById.has(mapped)) {
        return {
          categoryId: mapped,
          categoryName: categoryById.get(mapped)?.name ?? null,
          source: 'typeMap',
          tags,
          excluded: false,
        }
      }
    }
    return { categoryId: null, categoryName: null, source: 'unclassified', tags, excluded: false }
  }

  const entries: BaseEntry[] = allRecords.map((record, order) => {
    const planned = planItemIndexes.has(order)
    const state = planned ? 'inProgress' : isPassed(record, rule.passingScore)
    // 規劃項目一律以 planned 狀態進入分配。
    const status = planned ? 'planned' : activeStatusOf(record, state)
    const included = planned ? scenario === 'planned' : status !== null && scenarioAllows(status, scenario)
    const classification = classify(record)
    const rawStatus = typeof record.status === 'string' ? record.status : null
    const credits = Number.isFinite(record.credits) && record.credits > 0 ? record.credits : 0
    return {
      key: `${record.recordKey || record.id || 'record'}#${order}`,
      order,
      assignmentKey: assignmentKey(record),
      subject: subjectKey(record),
      record,
      credits,
      planned,
      itemId: planned ? record.id ?? null : null,
      term: typeof record.term === 'string' ? record.term : null,
      rawStatus,
      state,
      outcome: typeof record.outcome === 'string' ? record.outcome.trim().toLowerCase() : '',
      scenarioIncluded: included,
      activeStatus: included && status ? status : null,
      categoryId: classification.categoryId,
      categoryName: classification.categoryName,
      classificationSource: classification.source,
      tags: classification.tags,
      excluded: classification.excluded,
      duplicate: false,
      reason: null,
    }
  })

  // 1. 排除／未通過／情境未納入等狀態理由。
  for (const entry of entries) {
    if (entry.excluded) entry.reason = '排除課程'
    else if (entry.planned && scenario !== 'planned') entry.reason = '情境未計入規劃'
    else if (!entry.planned && entry.state === 'failed') entry.reason = '未通過'
    else if (!entry.planned && entry.state === 'exempt') entry.reason = '0 學分抵免／免修只作條件證據，不計學分'
    else if (!entry.planned && entry.state === 'unknown' && entry.rawStatus !== 'planned' && entry.rawStatus !== 'inProgress') {
      entry.reason = '狀態不明'
    } else if (!entry.scenarioIncluded) entry.reason = '情境未計入'
  }

  // 2. 同科目去重：重修取最佳及格；已通過 > 修課中 > 規劃中。
  const bySubject = new Map<string, BaseEntry[]>()
  for (const entry of entries) {
    if (entry.excluded || entry.activeStatus === null) continue
    const list = bySubject.get(entry.subject)
    if (list) list.push(entry)
    else bySubject.set(entry.subject, [entry])
  }
  for (const group of bySubject.values()) {
    const passed = group.filter((entry) => entry.activeStatus === 'passed')
    if (passed.length > 0) {
      passed.sort((a, b) => scoreOf(b.record) - scoreOf(a.record) || a.order - b.order)
      for (const entry of group) {
        if (entry === passed[0]) continue
        entry.duplicate = true
        if (passed.includes(entry)) entry.reason = '同科目重修，已取最佳及格紀錄'
        else entry.reason = '已通過相同科目，不重複計入'
      }
      continue
    }
    const inProgress = group.filter((entry) => entry.activeStatus === 'inProgress')
    if (inProgress.length > 0) {
      for (const entry of group) {
        if (entry === inProgress[0]) continue
        entry.duplicate = true
        entry.reason = entry.planned ? '已修課中相同科目，不重複計入' : '同科目重複，取第一筆修課中紀錄'
      }
      continue
    }
    for (const entry of group) {
      if (entry === group[0]) continue
      entry.duplicate = true
      entry.reason = '重複規劃相同科目，不重複計入'
    }
  }

  // 3. 分類結果：active 且 chosen 且已分類才納入分配；未分類列入待分類。
  const allocations = new Map<string, EntryAllocation>()
  for (const entry of entries) {
    allocations.set(entry.key, {
      totalCounted: 0,
      ownKept: 0,
      dropped: 0,
      countedByCategory: new Map(),
      statusByCategory: new Map(),
    })
  }

  const unclassified: UnclassifiedEntry[] = []
  const allocatable: BaseEntry[] = []
  for (const entry of entries) {
    if (entry.excluded || entry.activeStatus === null || entry.duplicate) continue
    if (entry.categoryId === null) {
      if (entry.credits > 0 || entry.planned) {
        unclassified.push({
          key: entry.key,
          assignmentKey: entry.assignmentKey,
          name: entry.record.name,
          code: entry.record.code ?? null,
          credits: entry.credits,
          status: entry.planned ? 'planned' : entry.activeStatus,
          planned: entry.planned,
          term: entry.term,
          itemId: entry.itemId,
        })
      }
      if (!entry.reason) entry.reason = '尚未分類'
      continue
    }
    allocatable.push(entry)
  }

  // 4. 分類上限與 overflowTo／tag cap 分配。
  const categoryCaps = new Map<string, { max: number | null; overflowTo?: string; overflowMax?: number }>()
  for (const category of categories) {
    categoryCaps.set(category.id, {
      max: typeof category.maxCredits === 'number' ? category.maxCredits : null,
    })
  }
  const tagCaps: RuleCap[] = []
  for (const cap of advanced?.caps ?? []) {
    if (cap.scope === 'category') {
      const existing = categoryCaps.get(cap.id)
      if (!existing) continue
      if (existing.max === null || cap.maxCredits < existing.max) existing.max = cap.maxCredits
      if (cap.overflowTo) existing.overflowTo = cap.overflowTo
      if (typeof cap.overflowMaxCredits === 'number') {
        existing.overflowMax =
          existing.overflowMax === undefined ? cap.overflowMaxCredits : Math.min(existing.overflowMax, cap.overflowMaxCredits)
      }
    } else {
      tagCaps.push(cap)
    }
  }

  interface Lot {
    entry: BaseEntry
    credits: number
    tags: string[]
    chain: Set<string>
  }
  const pending = new Map<string, Lot[]>()
  for (const entry of allocatable) {
    if (!entry.categoryId) continue
    const lot: Lot = { entry, credits: entry.credits, tags: [...entry.tags], chain: new Set() }
    const list = pending.get(entry.categoryId)
    if (list) list.push(lot)
    else pending.set(entry.categoryId, [lot])
  }
  const tagUsed = new Map<string, number>()
  const tagCapKey = (cap: RuleCap): string => `${cap.id}\u0000${cap.inCategory ?? ''}`
  const categoryStatus = new Map<string, Record<ActiveStatus, number>>()
  for (const category of categories) {
    categoryStatus.set(category.id, { passed: 0, inProgress: 0, planned: 0 })
  }
  const maxRounds = Math.max(4, categories.length * 3)
  /** 每個來源分類已轉出的學分數（配合 overflowMaxCredits）。 */
  const overflowSent = new Map<string, number>()
  let rounds = 0
  let pendingCount = allocatable.length
  while (pendingCount > 0 && rounds < maxRounds) {
    rounds += 1
    let processedAny = false
    for (const category of categories) {
      const lots = pending.get(category.id)
      if (!lots || lots.length === 0) continue
      pending.set(category.id, [])
      processedAny = true
      lots.sort((a, b) => STATUS_ORDER[a.entry.activeStatus!] - STATUS_ORDER[b.entry.activeStatus!] || a.entry.order - b.entry.order)
      const capInfo = categoryCaps.get(category.id)!
      let capRemaining = capInfo.max === null ? Number.POSITIVE_INFINITY : capInfo.max
      const stats = categoryStatus.get(category.id)!
      for (const lot of lots) {
        pendingCount -= 1
        const catAllowed = Math.min(lot.credits, Math.max(0, capRemaining))
        let allowed = catAllowed
        let limitingTagCap: RuleCap | null = null
        for (const cap of tagCaps) {
          if (!lot.tags.includes(cap.id)) continue
          if (cap.inCategory && cap.inCategory !== category.id) continue
          const key = tagCapKey(cap)
          const used = tagUsed.get(key) ?? 0
          const available = Math.max(0, cap.maxCredits - used)
          if (available < allowed) {
            allowed = available
            limitingTagCap = cap
          }
        }
        if (allowed > 0) {
          capRemaining -= allowed
          stats[lot.entry.activeStatus!] += allowed
          for (const cap of tagCaps) {
            if (!lot.tags.includes(cap.id)) continue
            if (cap.inCategory && cap.inCategory !== category.id) continue
            const key = tagCapKey(cap)
            tagUsed.set(key, (tagUsed.get(key) ?? 0) + allowed)
          }
          const alloc = allocations.get(lot.entry.key)!
          alloc.totalCounted += allowed
          alloc.countedByCategory.set(category.id, (alloc.countedByCategory.get(category.id) ?? 0) + allowed)
          alloc.statusByCategory.set(`${category.id}:${lot.entry.activeStatus}`, allowed)
          if (lot.entry.categoryId === category.id) alloc.ownKept += allowed
        }

        const categoryRemainder = lot.credits - catAllowed
        const tagRemainder = catAllowed - allowed
        if (categoryRemainder > 0) {
          const target = capInfo.overflowTo
          const sent = overflowSent.get(category.id) ?? 0
          const allowance =
            capInfo.overflowMax === undefined ? categoryRemainder : Math.max(0, capInfo.overflowMax - sent)
          const forward = Math.min(categoryRemainder, allowance)
          if (forward > 0 && target && categoryById.has(target) && target !== category.id && !lot.chain.has(target)) {
            overflowSent.set(category.id, sent + forward)
            const chain = new Set(lot.chain)
            chain.add(category.id)
            const list = pending.get(target)
            const forwarded: Lot = { entry: lot.entry, credits: forward, tags: [...lot.tags], chain }
            if (list) list.push(forwarded)
            else pending.set(target, [forwarded])
            pendingCount += 1
          }
          const droppedNow = categoryRemainder - forward
          if (droppedNow > 0) {
            const alloc = allocations.get(lot.entry.key)!
            alloc.dropped += droppedNow
          }
        }
        if (tagRemainder > 0) {
          const target = limitingTagCap?.overflowTo
          if (target && categoryById.has(target) && target !== category.id && limitingTagCap && !lot.chain.has(target)) {
            const chain = new Set(lot.chain)
            chain.add(category.id)
            const forwarded: Lot = {
              entry: lot.entry,
              credits: tagRemainder,
              tags: lot.tags.filter((tag) => tag !== limitingTagCap.id),
              chain,
            }
            const list = pending.get(target)
            if (list) list.push(forwarded)
            else pending.set(target, [forwarded])
            pendingCount += 1
          } else {
            const alloc = allocations.get(lot.entry.key)!
            alloc.dropped += tagRemainder
          }
        }
      }
    }
    if (!processedAny) break
  }
  // 未處理完的 lots 視為超出上限不計。
  if (pendingCount > 0) {
    for (const lots of pending.values()) {
      for (const lot of lots) {
        const alloc = allocations.get(lot.entry.key)!
        alloc.dropped += lot.credits
      }
    }
  }

  // 5. 補上 trace 理由：未分類、超額、部分超額。
  for (const entry of entries) {
    const alloc = allocations.get(entry.key)!
    if (entry.reason) continue
    if (entry.categoryId === null) {
      entry.reason = '尚未分類'
    } else if (entry.credits > 0) {
      if (alloc.totalCounted === 0) entry.reason = '超出分類上限，不計入'
      else if (alloc.totalCounted < entry.credits) entry.reason = `超出上限 ${round2(entry.credits - alloc.totalCounted)} 學分不計`
      else if (alloc.ownKept < entry.credits) entry.reason = '超出原分類上限，轉入其他分類'
    }
  }

  // 6. 分類結果。
  const categoryResults: CategoryCheckResult[] = categories.map((category) => {
    const stats = categoryStatus.get(category.id) ?? { passed: 0, inProgress: 0, planned: 0 }
    const rawCredits = round2(
      allocatable
        .filter((entry) => entry.categoryId === category.id)
        .reduce((sum, entry) => sum + entry.credits, 0),
    )
    const counted: CountedCourse[] = []
    const skipped: SkippedCourse[] = []
    for (const entry of entries) {
      const alloc = allocations.get(entry.key)!
      const categoryCount = alloc.countedByCategory.get(category.id) ?? 0
      if (categoryCount > 0) {
        counted.push({
          key: entry.key,
          name: entry.record.name,
          code: entry.record.code ?? null,
          credits: entry.credits,
          status: entry.planned ? 'planned' : entry.activeStatus ?? entry.state,
          countedCredits: round2(categoryCount),
          tags: entry.tags,
          planned: entry.planned,
        })
      } else if (entry.categoryId === category.id && !entry.excluded) {
        let reason: string | null = entry.reason
        if (!reason) {
          if (entry.duplicate) reason = '重複科目，不重複計入'
          else if (!entry.scenarioIncluded) reason = '情境未計入'
          else if (entry.credits === 0) reason = '0 學分，不計入學分'
          else reason = '未計入'
        }
        skipped.push({
          key: entry.key,
          name: entry.record.name,
          credits: entry.credits,
          reason,
          status: entry.planned ? 'planned' : entry.activeStatus ?? entry.state,
        })
      }
    }
    const earnedCredits = round2(stats.passed)
    const inProgressCredits = round2(stats.inProgress)
    const plannedCredits = round2(stats.planned)
    const countedCredits = round2(earnedCredits + inProgressCredits + plannedCredits)
    const ownKept = round2(
      allocatable
        .filter((entry) => entry.categoryId === category.id)
        .reduce((sum, entry) => sum + allocations.get(entry.key)!.ownKept, 0),
    )
    const gap = round2(Math.max(0, category.minCredits - countedCredits))
    return {
      id: category.id,
      name: category.name,
      targetCredits: category.minCredits,
      maxCredits: categoryCaps.get(category.id)?.max ?? null,
      rawCredits,
      countedCredits,
      earnedCredits,
      inProgressCredits,
      plannedCredits,
      overflowCredits: round2(Math.max(0, rawCredits - ownKept)),
      gap,
      state: gap === 0 ? 'met' : 'notMet',
      ...(category.courses ? { courses: category.courses } : {}),
      ...(category.note ? { note: category.note } : {}),
      counted,
      skipped,
    }
  })
  const categoryResultById = new Map(categoryResults.map((item) => [item.id, item]))

  // 7. 子分類（不額外分配學分，只統計父分類內符合課程／標籤的已計學分）。
  const subCategoryResults: CategoryCheckResult[] = []
  for (const sub of advanced?.subCategories ?? []) {
    const parent = categoryResultById.get(sub.parent)
    const counted: CountedCourse[] = []
    let earned = 0
    let inProgress = 0
    let planned = 0
    if (parent) {
      for (const entry of allocatable) {
        const alloc = allocations.get(entry.key)!
        const parentCount = alloc.countedByCategory.get(sub.parent) ?? 0
        if (parentCount <= 0) continue
        const hasCourses = Boolean(sub.courses && sub.courses.length > 0)
        const hasTags = Boolean(sub.tags && sub.tags.length > 0)
        const matchedByCourses = hasCourses ? courseInList(entry.record, sub.courses) : false
        const matchedByTags = hasTags ? sub.tags!.some((tag) => entry.tags.includes(tag)) : false
        if (hasCourses || hasTags) {
          if (!matchedByCourses && !matchedByTags) continue
        }
        const status = entry.activeStatus!
        if (status === 'passed') earned += parentCount
        else if (status === 'inProgress') inProgress += parentCount
        else planned += parentCount
        counted.push({
          key: entry.key,
          name: entry.record.name,
          code: entry.record.code ?? null,
          credits: entry.credits,
          status: entry.planned ? 'planned' : status,
          countedCredits: round2(parentCount),
          tags: entry.tags,
          planned: entry.planned,
        })
      }
    }
    const rawCredits = round2(earned + inProgress + planned)
    const maxCredits = typeof sub.maxCredits === 'number' ? sub.maxCredits : null
    let overflowCredits = 0
    if (maxCredits !== null && rawCredits > maxCredits) {
      overflowCredits = round2(rawCredits - maxCredits)
      let trim = overflowCredits
      const trimBucket = (value: number): number => {
        if (trim <= 0) return value
        const used = Math.min(value, trim)
        trim = round2(trim - used)
        return round2(value - used)
      }
      // 超過子分類上限時，依「規劃中 → 修課中 → 已通過」順序扣除，保留已通過學分。
      planned = trimBucket(planned)
      inProgress = trimBucket(inProgress)
      earned = trimBucket(earned)
    }
    const countedCredits = round2(earned + inProgress + planned)
    const gap = round2(Math.max(0, sub.minCredits - countedCredits))
    subCategoryResults.push({
      id: sub.id,
      name: sub.name,
      parent: sub.parent,
      targetCredits: sub.minCredits,
      maxCredits,
      rawCredits,
      countedCredits,
      earnedCredits: round2(earned),
      inProgressCredits: round2(inProgress),
      plannedCredits: round2(planned),
      overflowCredits,
      gap,
      state: gap === 0 ? 'met' : 'notMet',
      ...(sub.courses ? { courses: sub.courses } : {}),
      ...(sub.note ? { note: sub.note } : {}),
      counted,
      skipped: [],
    })
  }

  // 8. Requirements（指定課程或 chooseAtLeast；aliases 只作同一門課的替代識別，不額外計數）。
  const requirements: RequirementResult[] = []
  for (const requirement of advanced?.requirements ?? []) {
    const matched: string[] = []
    const missing: string[] = []
    for (const course of requirement.courses) {
      const tokens = [course, ...(requirement.aliases?.[course] ?? [])]
      const found = allocatable.some(
        (entry) => entry.scenarioIncluded && tokens.some((token) => courseInList(entry.record, [token])),
      )
      if (found) matched.push(course)
      else missing.push(course)
    }
    const satisfied =
      requirement.chooseAtLeast !== undefined
        ? matched.length >= requirement.chooseAtLeast
        : missing.length === 0
    requirements.push({
      id: requirement.id,
      label: requirement.label,
      satisfied,
      matched,
      missing,
      ...(requirement.chooseAtLeast !== undefined ? { chooseAtLeast: requirement.chooseAtLeast } : {}),
    })
  }

  // 9. tagRules（依總計入學分）。
  const tagRules: TagRuleResult[] = []
  for (const tagRule of advanced?.tagRules ?? []) {
    const countedCredits = round2(
      allocatable
        .filter((entry) => entry.tags.includes(tagRule.tag))
        .reduce((sum, entry) => sum + allocations.get(entry.key)!.totalCounted, 0),
    )
    const minOk = tagRule.minCredits === undefined || countedCredits >= tagRule.minCredits
    const maxOk = tagRule.maxCredits === undefined || countedCredits <= tagRule.maxCredits
    const gap =
      tagRule.minCredits !== undefined
        ? round2(Math.max(0, tagRule.minCredits - countedCredits))
        : tagRule.maxCredits !== undefined
          ? round2(Math.max(0, countedCredits - tagRule.maxCredits))
          : 0
    tagRules.push({
      tag: tagRule.tag,
      ...(tagRule.minCredits !== undefined ? { minCredits: tagRule.minCredits } : {}),
      ...(tagRule.maxCredits !== undefined ? { maxCredits: tagRule.maxCredits } : {}),
      countedCredits,
      satisfied: minOk && maxOk,
      gap,
    })
  }

  // 10. Checklist：明確設定 > 自動推導 > 待確認。
  const checklistEvidence = entries.filter((entry) => !entry.planned)
  function deriveDone(matchRule: DeriveRule): boolean {
    const ruleValue = matchRule as { type: string; [key: string]: unknown }
    const tag = typeof ruleValue.tag === 'string' ? ruleValue.tag : null
    const match = ruleValue.match as RuleMatch | undefined
    const pick = (entry: BaseEntry): boolean => {
      if (entry.excluded) return false
      if (match && !matchesRuleMatch(match, entry.record)) return false
      if (tag && !entry.tags.includes(tag)) return false
      return true
    }
    if (ruleValue.type === 'exists') {
      const outcome = typeof ruleValue.outcome === 'string' ? ruleValue.outcome.toLowerCase() : null
      const status = typeof ruleValue.status === 'string' ? ruleValue.status.toLowerCase() : null
      return checklistEvidence.some((entry) => {
        if (entry.planned || entry.excluded) return false
        if (!match || !matchesRuleMatch(match, entry.record)) return false
        if (outcome) {
          if (entry.outcome !== outcome && entry.state !== outcome) return false
        }
        if (status) {
          if ((entry.rawStatus ?? '').toLowerCase() !== status) return false
        }
        if (!outcome && !status && entry.state !== 'passed' && entry.state !== 'exempt') return false
        return true
      })
    }
    if (ruleValue.type === 'semesterCount') {
      const min = Number(ruleValue.min) || 0
      const terms = new Set<string>()
      for (const entry of checklistEvidence) {
        if (entry.state !== 'passed') continue
        if (!pick(entry)) continue
        if (entry.term) terms.add(entry.term)
      }
      return terms.size >= min
    }
    if (ruleValue.type === 'count') {
      const min = Number(ruleValue.min) || 0
      const subjects = new Set<string>()
      for (const entry of checklistEvidence) {
        if (entry.state !== 'passed') continue
        if (!pick(entry)) continue
        subjects.add(entry.subject)
      }
      return subjects.size >= min
    }
    if (ruleValue.type === 'tagCredits') {
      const minCredits = Number(ruleValue.minCredits) || 0
      const sum = checklistEvidence
        .filter((entry) => entry.state === 'passed' && entry.tags.includes(tag ?? ''))
        .reduce((total, entry) => total + entry.credits, 0)
      return sum >= minCredits
    }
    const minCredits = Number(ruleValue.minCredits) || 0
    const sum = checklistEvidence
      .filter((entry) => entry.state === 'passed' && pick(entry))
      .reduce((total, entry) => total + entry.credits, 0)
    return sum >= minCredits
  }


  const checklist: ChecklistResult[] = rule.checklist.map((item: RuleChecklistItem) => {
    const deriveEntries = (advanced?.derive ?? []).filter((entry) => entry.checklistId === item.id)
    const derived = deriveEntries.length > 0 ? deriveEntries.some((entry) => deriveDone(entry.rule)) : null
    const derivedState = derived === null ? undefined : derived ? 'done' : 'pending'
    const override = overrides[item.id]
    const overrideState = override?.state ?? override?.status
    const source: ChecklistResult['source'] = overrideState ? 'override' : derivedState ? 'derived' : 'manual'
    const state: ChecklistResult['state'] = overrideState ?? derivedState ?? 'pending'
    const conflict = Boolean(overrideState && derivedState && overrideState !== derivedState)
    return {
      id: item.id,
      label: item.label,
      state,
      source,
      ...(item.note ? { note: item.note } : {}),
      ...(conflict ? { conflict } : {}),
      ...(derivedState ? { derivedState } : {}),
    }
  })

  // 11. Trace 與 plan itemContribution。
  const trace: TraceEntry[] = entries.map((entry) => {
    const alloc = allocations.get(entry.key)!
    const statusLabel = entry.planned
      ? 'planned'
      : entry.activeStatus ?? entry.state
    let overflowCredits = 0
    if (!entry.excluded && entry.activeStatus !== null && !entry.duplicate && entry.credits > 0) {
      overflowCredits = round2(Math.max(0, entry.credits - alloc.totalCounted))
    }
    return {
      key: entry.key,
      assignmentKey: entry.assignmentKey,
      name: entry.record.name,
      code: entry.record.code ?? null,
      term: entry.term,
      credits: entry.credits,
      rawStatus: entry.rawStatus,
      status: statusLabel,
      categoryId: entry.categoryId,
      categoryName: entry.categoryName,
      classificationSource: entry.classificationSource,
      countedCredits: round2(alloc.totalCounted),
      overflowCredits,
      reason: entry.reason,
      tags: entry.tags,
      planned: entry.planned,
      ...(entry.planned ? { itemId: entry.itemId } : {}),
    }
  })
  const traceByOrder = new Map(entries.map((_, index) => [index, trace[index]]))

  const itemContribution: PlanItemContribution[] = []
  if (ctx.plan) {
    ctx.plan.forEach((_, planIndex) => {
      const order = records.length + planIndex
      const entry = entries[order]
      const alloc = allocations.get(entry.key)!
      const tr = traceByOrder.get(order)!
      let reason: PlanItemContribution['reason'] = 'counted'
      let detail = entry.categoryName ? `計入 ${entry.categoryName}` : '已計入'
      if (entry.excluded) {
        reason = 'excluded'
        detail = '排除課程，不計入'
      } else if (entry.duplicate) {
        reason = 'duplicate'
        detail = entry.reason ?? '重複規劃，不重複計入'
      } else if (entry.categoryId === null) {
        reason = 'unclassified'
        detail = '尚未分類，不計入'
      } else if (entry.credits > 0 && alloc.totalCounted <= 0) {
        reason = 'overflow'
        detail = '超出分類上限，不計入'
      } else if (alloc.dropped > 0 || alloc.ownKept < entry.credits) {
        reason = 'overflow'
        const targetCounted = alloc.totalCounted
        detail =
          targetCounted <= 0
            ? '超出分類上限，不計入'
            : alloc.dropped > 0
              ? `計入 ${round2(targetCounted)} 學分，超出 ${round2(entry.credits - targetCounted)} 學分不計`
              : `原分類超額，計入其他分類 ${round2(targetCounted)} 學分`
      } else if (tr.status === 'planned' && entry.credits === 0) {
        detail = '0 學分規劃項目'
      }
      itemContribution.push({
        itemId: entry.itemId,
        key: entry.assignmentKey,
        name: entry.record.name,
        credits: entry.credits,
        categoryId: entry.categoryId,
        countedCredits: round2(alloc.totalCounted),
        reason,
        detail,
      })
    })
  }

  // 12. 總計與 byStatus。
  const earned = round2(categoryResults.reduce((sum, item) => sum + item.earnedCredits, 0))
  const inProgress = round2(categoryResults.reduce((sum, item) => sum + item.inProgressCredits, 0))
  const planned = round2(categoryResults.reduce((sum, item) => sum + item.plannedCredits, 0))
  const totalCounted = round2(earned + inProgress + planned)
  const totalGap = round2(Math.max(0, rule.totalCredits - totalCounted))
  const byStatusCategories: Record<string, StatusBreakdown> = {}
  for (const category of categoryResults) {
    byStatusCategories[category.id] = {
      earned: category.earnedCredits,
      inProgress: category.inProgressCredits,
      planned: category.plannedCredits,
      remaining: round2(
        Math.max(0, category.targetCredits - category.earnedCredits - category.inProgressCredits - category.plannedCredits),
      ),
      target: category.targetCredits,
    }
  }

  // 13. 缺口清單。
  const missing: MissingItem[] = []
  if (totalGap > 0) {
    missing.push({ kind: 'total', id: 'total', label: `總學分還差 ${totalGap}`, gap: totalGap })
  }
  for (const category of categoryResults) {
    if (category.gap > 0) {
      missing.push({
        kind: 'category',
        id: category.id,
        label: `${category.name} 差 ${category.gap} 學分`,
        gap: category.gap,
        ...(category.courses ? { courses: [...category.courses] } : {}),
      })
    }
  }
  for (const sub of subCategoryResults) {
    if (sub.gap > 0) {
      missing.push({
        kind: 'subCategory',
        id: sub.id,
        label: `${sub.name} 差 ${sub.gap} 學分`,
        gap: sub.gap,
        ...(sub.courses ? { courses: [...sub.courses] } : {}),
      })
    }
  }
  for (const requirement of requirements) {
    if (requirement.satisfied) continue
    const needed =
      requirement.chooseAtLeast !== undefined
        ? Math.max(0, requirement.chooseAtLeast - requirement.matched.length)
        : requirement.missing.length
    missing.push({
      kind: 'requirement',
      id: requirement.id,
      label: `${requirement.label} 還缺 ${needed} 門`,
      gap: needed,
      courses: [...requirement.missing],
    })
  }
  for (const tagRule of tagRules) {
    if (tagRule.satisfied) continue
    const label =
      tagRule.minCredits !== undefined
        ? `標籤 ${tagRule.tag} 還差 ${tagRule.gap} 學分`
        : `標籤 ${tagRule.tag} 超出上限 ${tagRule.gap} 學分`
    missing.push({ kind: 'tag', id: tagRule.tag, label, gap: tagRule.gap })
  }

  // 14. 規劃前後 diff（baseline 不含 plan）。
  let diff: PlanDiff | null = null
  if (ctx.plan && ctx.plan.length > 0 && ctx.computeDiff !== false) {
    const baselineScenario: Scenario = scenario === 'planned' ? 'inProgress' : scenario
    const baseline = evaluate(rule, records, {
      ...ctx,
      scenario: baselineScenario,
      plan: undefined,
      computeDiff: false,
    })
    const baselineById = new Map(baseline.categories.map((category) => [category.id, category]))
    diff = {
      totalGapBefore: baseline.total.gap,
      totalGapAfter: totalGap,
      totalDelta: round2(totalGap - baseline.total.gap),
      categories: categoryResults.map((category) => {
        const before = baselineById.get(category.id)?.gap ?? category.gap
        return {
          id: category.id,
          name: category.name,
          gapBefore: before,
          gapAfter: category.gap,
          delta: round2(category.gap - before),
        }
      }),
    }
  }

  const allCategoriesMet = categoryResults.every((category) => category.state === 'met')
  const allSubCategoriesMet = subCategoryResults.every((category) => category.state === 'met')
  const allRequirementsMet = requirements.every((requirement) => requirement.satisfied)
  const allTagRulesMet = tagRules.every((tagRule) => tagRule.satisfied)
  const allChecklistDone = checklist.every((item) => item.state === 'done')
  const overall: CheckResult['overall'] =
    totalGap === 0 && allCategoriesMet && allSubCategoriesMet && allRequirementsMet && allTagRulesMet && allChecklistDone
      ? 'complete'
      : 'incomplete'

  return {
    ruleName: rule.name,
    school: rule.school ?? null,
    scenario,
    passingScore: rule.passingScore,
    total: {
      targetCredits: rule.totalCredits,
      countedCredits: totalCounted,
      gap: totalGap,
      state: totalGap === 0 ? 'met' : 'notMet',
    },
    byStatus: {
      earned,
      inProgress,
      planned,
      remaining: totalGap,
      target: rule.totalCredits,
      categories: byStatusCategories,
    },
    categories: categoryResults,
    subCategories: subCategoryResults,
    checklist,
    requirements,
    tagRules,
    unclassified,
    trace,
    itemContribution,
    missing,
    diff,
    overall,
    hasPlan: Boolean(ctx.plan && ctx.plan.length > 0),
  }
}

/** 便於呼叫端檢查：回傳狀態對應的分類數量等除錯資訊不需要；保留純函式簽名。 */
export function evaluateRule(rule: RuleDefinition, records: readonly RecordInput[], ctx?: EvaluateContext): CheckResult {
  return evaluate(rule, records, ctx)
}

export type { AssignmentValue, PlanItemInput }
