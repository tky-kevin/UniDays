// 規則測試案例：解析、驗證與試跑（管理端「跑測試」與發布前預覽共用）。
import { evaluate } from './engine'
import type { PlanItemInput, RecordInput, RuleDefinition, RuleTestCase, RuleTestCaseResult } from './types'

export interface TestCaseProblem {
  field: string
  reason: string
}

export type TestCaseParseResult =
  | { ok: true; testCases: RuleTestCase[] }
  | { ok: false; problems: TestCaseProblem[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseRuleTestCases(value: unknown): TestCaseParseResult {
  if (value === undefined || value === null) return { ok: true, testCases: [] }
  if (!Array.isArray(value)) return { ok: false, problems: [{ field: 'testCases', reason: '必須是陣列' }] }
  if (value.length > 50) return { ok: false, problems: [{ field: 'testCases', reason: '最多 50 個測試案例' }] }
  const problems: TestCaseProblem[] = []
  const testCases: RuleTestCase[] = []
  value.forEach((raw, index) => {
    const prefix = `testCases[${index}]`
    if (!isRecord(raw)) {
      problems.push({ field: prefix, reason: '必須是物件' })
      return
    }
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : ''
    if (!name) problems.push({ field: `${prefix}.name`, reason: '必填' })
    if (!isRecord(raw.input)) {
      problems.push({ field: `${prefix}.input`, reason: '必須是物件' })
      return
    }
    const input = raw.input
    if (!Array.isArray(input.records)) {
      problems.push({ field: `${prefix}.input.records`, reason: '必須是陣列' })
      return
    }
    const records: RecordInput[] = []
    input.records.forEach((entry, recordIndex) => {
      if (!isRecord(entry)) {
        problems.push({ field: `${prefix}.input.records[${recordIndex}]`, reason: '必須是物件' })
        return
      }
      const recordName = typeof entry.name === 'string' ? entry.name.trim() : ''
      const credits = typeof entry.credits === 'number' ? entry.credits : Number.NaN
      if (!recordName) problems.push({ field: `${prefix}.input.records[${recordIndex}].name`, reason: '必填' })
      if (!Number.isFinite(credits) || credits < 0) {
        problems.push({ field: `${prefix}.input.records[${recordIndex}].credits`, reason: '必須是大於等於 0 的數字' })
      }
      if (!recordName || !Number.isFinite(credits)) return
      records.push({
        code: typeof entry.code === 'string' ? entry.code : null,
        name: recordName,
        credits,
        status: typeof entry.status === 'string' ? entry.status : null,
        term: typeof entry.term === 'string' ? entry.term : null,
        score: typeof entry.score === 'number' && Number.isFinite(entry.score) ? entry.score : null,
        grade: typeof entry.grade === 'string' ? entry.grade : null,
        type: typeof entry.type === 'string' ? entry.type : null,
        outcome: typeof entry.outcome === 'string' ? entry.outcome : null,
        tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === 'string') : [],
      })
    })
    let plan: PlanItemInput[] | undefined
    if (input.plan !== undefined) {
      if (!Array.isArray(input.plan)) {
        problems.push({ field: `${prefix}.input.plan`, reason: '必須是陣列' })
      } else {
        plan = []
        input.plan.forEach((entry, planIndex) => {
          if (!isRecord(entry)) {
            problems.push({ field: `${prefix}.input.plan[${planIndex}]`, reason: '必須是物件' })
            return
          }
          const itemName = typeof entry.name === 'string' ? entry.name.trim() : ''
          const credits = typeof entry.credits === 'number' ? entry.credits : Number.NaN
          const term = typeof entry.term === 'string' && entry.term.trim() ? entry.term.trim() : '115-1'
          if (!itemName) problems.push({ field: `${prefix}.input.plan[${planIndex}].name`, reason: '必填' })
          if (!Number.isFinite(credits) || credits < 0) {
            problems.push({ field: `${prefix}.input.plan[${planIndex}].credits`, reason: '必須是大於等於 0 的數字' })
          }
          if (!itemName || !Number.isFinite(credits)) return
          plan!.push({
            id: typeof entry.id === 'string' ? entry.id : undefined,
            term,
            name: itemName,
            credits,
            code: typeof entry.code === 'string' ? entry.code : null,
            categoryHint: typeof entry.categoryHint === 'string' ? entry.categoryHint : null,
          })
        })
      }
    }
    if (!isRecord(raw.expect)) {
      problems.push({ field: `${prefix}.expect`, reason: '必須是物件' })
      return
    }
    const expectRaw = raw.expect
    const expect: RuleTestCase['expect'] = {}
    if (expectRaw.overall !== undefined) {
      if (expectRaw.overall !== 'complete' && expectRaw.overall !== 'incomplete') {
        problems.push({ field: `${prefix}.expect.overall`, reason: '必須是 complete 或 incomplete' })
      } else expect.overall = expectRaw.overall
    }
    if (expectRaw.totalCountedCredits !== undefined) {
      if (typeof expectRaw.totalCountedCredits !== 'number' || !Number.isFinite(expectRaw.totalCountedCredits)) {
        problems.push({ field: `${prefix}.expect.totalCountedCredits`, reason: '必須是數字' })
      } else expect.totalCountedCredits = expectRaw.totalCountedCredits
    }
    if (expectRaw.totalGap !== undefined) {
      if (typeof expectRaw.totalGap !== 'number' || !Number.isFinite(expectRaw.totalGap)) {
        problems.push({ field: `${prefix}.expect.totalGap`, reason: '必須是數字' })
      } else expect.totalGap = expectRaw.totalGap
    }
    if (expectRaw.categoryStates !== undefined) {
      if (!isRecord(expectRaw.categoryStates)) {
        problems.push({ field: `${prefix}.expect.categoryStates`, reason: '必須是物件' })
      } else {
        const states: Record<string, 'met' | 'notMet'> = {}
        for (const [key, state] of Object.entries(expectRaw.categoryStates)) {
          if (state !== 'met' && state !== 'notMet') {
            problems.push({ field: `${prefix}.expect.categoryStates.${key}`, reason: '必須是 met 或 notMet' })
          } else states[key] = state
        }
        expect.categoryStates = states
      }
    }
    if (expectRaw.missingKinds !== undefined) {
      if (!Array.isArray(expectRaw.missingKinds) || !expectRaw.missingKinds.every((item) => typeof item === 'string')) {
        problems.push({ field: `${prefix}.expect.missingKinds`, reason: '必須是字串陣列' })
      } else expect.missingKinds = [...(expectRaw.missingKinds as string[])]
    }
    const assignments: Record<string, { categoryId?: string | null; tags?: string[] }> = {}
    if (isRecord(input.assignments)) {
      for (const [key, rawAssignment] of Object.entries(input.assignments)) {
        if (isRecord(rawAssignment)) {
          assignments[key] = {
            categoryId: typeof rawAssignment.categoryId === 'string' ? rawAssignment.categoryId : null,
            tags: Array.isArray(rawAssignment.tags)
              ? rawAssignment.tags.filter((tag): tag is string => typeof tag === 'string')
              : [],
          }
        }
      }
    }
    const checklistStates: Record<string, { state: 'done' | 'pending' }> = {}
    if (isRecord(input.checklistStates)) {
      for (const [key, rawState] of Object.entries(input.checklistStates)) {
        if (isRecord(rawState) && (rawState.state === 'done' || rawState.state === 'pending')) {
          checklistStates[key] = { state: rawState.state }
        }
      }
    }
    const scenario =
      input.scenario === 'completed' || input.scenario === 'inProgress' || input.scenario === 'planned'
        ? input.scenario
        : undefined
    if (!name) return
    testCases.push({
      ...(typeof raw.id === 'string' && raw.id.trim() ? { id: raw.id.trim() } : {}),
      name,
      input: {
        records,
        ...(Object.keys(assignments).length > 0 ? { assignments } : {}),
        ...(Object.keys(checklistStates).length > 0 ? { checklistStates } : {}),
        ...(scenario ? { scenario } : {}),
        ...(plan ? { plan } : {}),
      },
      expect,
    })
  })
  return problems.length > 0 ? { ok: false, problems } : { ok: true, testCases }
}

export function runRuleTestCase(rule: RuleDefinition, testCase: RuleTestCase): RuleTestCaseResult {
  const result = evaluate(rule, testCase.input.records, {
    scenario: testCase.input.scenario ?? (testCase.input.plan ? 'planned' : 'inProgress'),
    assignments: testCase.input.assignments,
    checklistStates: testCase.input.checklistStates,
    plan: testCase.input.plan,
  })
  const problems: string[] = []
  const expect = testCase.expect
  if (expect.overall !== undefined && result.overall !== expect.overall) {
    problems.push(`預期 overall=${expect.overall}，實際 ${result.overall}`)
  }
  if (expect.totalCountedCredits !== undefined && Math.abs(result.total.countedCredits - expect.totalCountedCredits) > 0.001) {
    problems.push(`預期總計入 ${expect.totalCountedCredits} 學分，實際 ${result.total.countedCredits}`)
  }
  if (expect.totalGap !== undefined && Math.abs(result.total.gap - expect.totalGap) > 0.001) {
    problems.push(`預期總缺口 ${expect.totalGap}，實際 ${result.total.gap}`)
  }
  if (expect.categoryStates) {
    for (const [id, state] of Object.entries(expect.categoryStates)) {
      const actual = result.categories.find((category) => category.id === id)
      if (!actual) problems.push(`找不到分類 ${id}`)
      else if (actual.state !== state) problems.push(`分類 ${id} 預期 ${state}，實際 ${actual.state}`)
    }
  }
  if (expect.missingKinds) {
    const actualKinds = new Set(result.missing.map((item) => item.kind))
    for (const kind of expect.missingKinds) {
      if (!actualKinds.has(kind as never)) problems.push(`缺口清單缺少 ${kind}`)
    }
  }
  return { name: testCase.name, passed: problems.length === 0, problems, result }
}

export function runRuleTestCases(rule: RuleDefinition, testCases: readonly RuleTestCase[]): RuleTestCaseResult[] {
  return testCases.map((testCase) => runRuleTestCase(rule, testCase))
}
