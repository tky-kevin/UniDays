import { describe, expect, it } from 'vitest'
import { evaluate } from './engine'
import { parseRuleTestCases, runRuleTestCase, runRuleTestCases } from './testCases'
import type { RuleDefinition } from './types'

const rule: RuleDefinition = {
  schemaVersion: '2.0',
  name: '測試案例規則',
  school: '測試大學',
  totalCredits: 6,
  passingScore: 60,
  typeMap: { 必修: 'REQ' },
  categories: [{ id: 'REQ', name: '必修', minCredits: 6 }],
  checklist: [{ id: 'swim', label: '游泳' }],
  advanced: {
    classify: [
      { match: { nameContains: '程式' }, to: 'REQ', tags: ['required'] },
      { match: { nameContains: '游泳' }, to: 'REQ' },
    ],
    derive: [{ checklistId: 'swim', rule: { type: 'exists', match: { nameContains: '游泳' } } }],
  },
}

describe('規則測試案例', () => {
  it('解析合法測試案例，包含 records、assignments、checklist、scenario 與 plan', () => {
    const parsed = parseRuleTestCases([
      {
        id: 'case-1',
        name: '兩門課達標',
        input: {
          scenario: 'inProgress',
          records: [
            { name: '程式設計', credits: 3, score: 80, status: 'passed', outcome: 'numeric' },
            { name: '游泳', credits: 3, score: 70, status: 'passed', outcome: 'numeric', tags: ['pe'] },
          ],
          assignments: { P1: { categoryId: 'REQ', tags: ['manual'] } },
          checklistStates: { swim: { state: 'done' } },
        },
        expect: { overall: 'complete', totalCountedCredits: 6, totalGap: 0, categoryStates: { REQ: 'met' } },
      },
      {
        name: '有規劃項目',
        input: {
          records: [],
          plan: [{ term: '115-1', name: '程式設計', credits: 6 }],
        },
        expect: { totalCountedCredits: 6, overall: 'complete' },
      },
    ])
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.testCases).toHaveLength(2)
    expect(parsed.testCases[0]?.id).toBe('case-1')
    expect(parsed.testCases[0]?.input.assignments?.P1).toEqual({ categoryId: 'REQ', tags: ['manual'] })
    expect(parsed.testCases[1]?.input.plan?.[0]).toMatchObject({ term: '115-1', name: '程式設計', credits: 6 })
  })

  it('拒絕非法測試案例並指出欄位', () => {
    expect(parseRuleTestCases('not-array')).toEqual({
      ok: false,
      problems: [{ field: 'testCases', reason: '必須是陣列' }],
    })
    expect(parseRuleTestCases(Array.from({ length: 51 }, (_, index) => ({ name: `c${index}` })))).toEqual({
      ok: false,
      problems: [{ field: 'testCases', reason: '最多 50 個測試案例' }],
    })
    const parsed = parseRuleTestCases([
      {
        name: '',
        input: { records: [{ name: '', credits: -1 }] },
        expect: { overall: 'maybe', categoryStates: { REQ: 'unknown' } },
      },
    ])
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    const fields = parsed.problems.map((problem) => problem.field)
    expect(fields).toContain('testCases[0].name')
    expect(fields).toContain('testCases[0].input.records[0].name')
    expect(fields).toContain('testCases[0].input.records[0].credits')
    expect(fields).toContain('testCases[0].expect.overall')
    expect(fields).toContain('testCases[0].expect.categoryStates.REQ')
  })

  it('試跑測試案例並回報符合／不符合預期的差異', () => {
    const passed = runRuleTestCase(rule, {
      name: '通過',
      input: {
        records: [
          { name: '程式設計', credits: 3, status: 'passed', score: 80, outcome: 'numeric' },
          { name: '程式設計(二)', credits: 3, status: 'passed', score: 90, outcome: 'numeric' },
          { name: '游泳', credits: 0, status: 'passed', score: 80, outcome: 'numeric' },
        ],
        scenario: 'completed',
      },
      expect: { overall: 'complete', totalCountedCredits: 6, totalGap: 0, categoryStates: { REQ: 'met' } },
    })
    expect(passed.passed).toBe(true)
    expect(passed.problems).toEqual([])
    expect(passed.result?.checklist.find((item) => item.id === 'swim')?.state).toBe('done')

    const failed = runRuleTestCase(rule, {
      name: '不符合',
      input: { records: [], scenario: 'completed' },
      expect: { overall: 'complete', totalCountedCredits: 6, categoryStates: { REQ: 'met' }, missingKinds: ['category'] },
    })
    expect(failed.passed).toBe(false)
    expect(failed.problems.join('\n')).toContain('預期 overall=complete')
    expect(failed.problems.join('\n')).toContain('預期總計入 6 學分')
    expect(failed.problems.join('\n')).toContain('分類 REQ 預期 met')
    expect(runRuleTestCases(rule, [{ name: '空', input: { records: [] }, expect: {} }])[0]?.passed).toBe(true)
  })

  it('與引擎 default scenario 一致：有 plan 時採 planned', () => {
    const result = runRuleTestCase(rule, {
      name: '規劃',
      input: { records: [], plan: [{ term: '115-1', name: '程式設計', credits: 6 }] },
      expect: {},
    })
    expect(result.passed).toBe(true)
    expect(result.result?.hasPlan).toBe(true)
    expect(evaluate(rule, [], { scenario: 'planned' }).scenario).toBe('planned')
  })
})
