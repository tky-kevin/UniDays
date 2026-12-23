import { describe, expect, it } from 'vitest'
import { evaluate } from './engine'
import { isPassed } from './passing'
import { validateRule } from './schema'
import type { RuleDefinition } from './types'

const baseRule: RuleDefinition = {
  schemaVersion: '2.0',
  name: '測試規則',
  school: '測試大學',
  totalCredits: 20,
  passingScore: 60,
  typeMap: { 必修: 'REQ', 選修: 'ELE' },
  categories: [
    { id: 'REQ', name: '必修', minCredits: 6, maxCredits: 8 },
    { id: 'ELE', name: '選修', minCredits: 10 },
  ],
  checklist: [
    { id: 'swim', label: '游泳' },
    { id: 'english', label: '英文' },
  ],
  advanced: {
    priority: ['REQ', 'ELE'],
    subCategories: [{ id: 'core', name: '核心', parent: 'ELE', minCredits: 2, courses: ['演算法'] }],
    caps: [{ scope: 'category', id: 'REQ', maxCredits: 8, overflowTo: 'ELE' }],
    classify: [
      { match: { nameContains: '程式' }, to: 'REQ', tags: ['code'] },
      { match: { name: '演算法' }, to: 'ELE', tags: ['core'] },
      { match: { codePrefix: 'GEN' }, to: 'ELE', tags: ['gen'] },
    ],
    exclude: [{ nameContains: '軍訓' }],
    requirements: [{ id: 'algo', label: '演算法必備', courses: ['演算法'], chooseAtLeast: 1 }],
    derive: [
      { checklistId: 'swim', rule: { type: 'exists', match: { nameContains: '游泳' } } },
      { checklistId: 'english', rule: { type: 'credits', tag: 'english', minCredits: 4 } },
    ],
  },
}

describe('isPassed', () => {
  it('uses passingScore for numeric scores regardless of stored passed status', () => {
    expect(isPassed({ name: 'A', credits: 3, score: 59, status: 'passed', outcome: 'numeric' }, 60)).toBe('failed')
    expect(isPassed({ name: 'A', credits: 3, score: 59, status: 'passed', outcome: 'numeric' }, 50)).toBe('passed')
    expect(isPassed({ name: 'B', credits: 3, score: null, status: 'passed' }, 60)).toBe('passed')
    expect(isPassed({ name: 'C', credits: 3, score: null, status: 'unknown', outcome: 'exempt' }, 60)).toBe('passed')
    expect(isPassed({ name: 'C0', credits: 0, score: null, status: 'unknown', outcome: 'exempt' }, 60)).toBe('exempt')
    expect(isPassed({ name: 'D', credits: 0, status: 'inProgress', outcome: 'unpublished' }, 60)).toBe('inProgress')
    expect(isPassed({ name: 'E', credits: 3, status: 'transfer' }, 60)).toBe('passed')
  })
})

describe('validateRule', () => {
  it('accepts the unified rule and rejects regex-like fields', () => {
    expect(validateRule(baseRule).ok).toBe(true)
    const invalid = validateRule({
      ...baseRule,
      advanced: { classify: [{ match: { regex: '.*' }, to: 'REQ' }] },
    })
    expect(invalid.ok).toBe(false)
  })

  it('validates overflowMaxCredits on caps', () => {
    const ok = validateRule({
      ...baseRule,
      advanced: { caps: [{ scope: 'category', id: 'REQ', maxCredits: 6, overflowTo: 'ELE', overflowMaxCredits: 2 }] },
    })
    expect(ok.ok).toBe(true)
    const tagScope = validateRule({
      ...baseRule,
      advanced: { caps: [{ scope: 'tag', id: 'x', maxCredits: 6, overflowTo: 'ELE', overflowMaxCredits: 2 }] },
    })
    expect(tagScope.ok).toBe(false)
    const noTarget = validateRule({
      ...baseRule,
      advanced: { caps: [{ scope: 'category', id: 'REQ', maxCredits: 6, overflowMaxCredits: 2 }] },
    })
    expect(noTarget.ok).toBe(false)
  })

  it('validates inCategory on tag caps', () => {
    const ok = validateRule({
      ...baseRule,
      advanced: { caps: [{ scope: 'tag', id: 'x', maxCredits: 4, inCategory: 'ELE' }] },
    })
    expect(ok.ok).toBe(true)
    const wrongScope = validateRule({
      ...baseRule,
      advanced: { caps: [{ scope: 'category', id: 'REQ', maxCredits: 4, inCategory: 'ELE' }] },
    })
    expect(wrongScope.ok).toBe(false)
    const unknownCategory = validateRule({
      ...baseRule,
      advanced: { caps: [{ scope: 'tag', id: 'x', maxCredits: 4, inCategory: 'NOPE' }] },
    })
    expect(unknownCategory.ok).toBe(false)
  })
})

describe('evaluate', () => {
  it('applies classification priority, caps, overflowTo and subcategories', () => {
    const result = evaluate(baseRule, [
      { code: 'CS101', name: '程式設計', credits: 3, status: 'passed', score: 85, outcome: 'numeric', type: '選修' },
      { code: 'CS102', name: '程式設計(二)', credits: 3, status: 'passed', score: 80, outcome: 'numeric' },
      { code: 'CS201', name: '資料結構', credits: 4, status: 'passed', score: 90, outcome: 'numeric', type: '必修' },
      { code: 'CS202', name: '演算法', credits: 3, status: 'passed', score: 88, outcome: 'numeric' },
      { code: 'GEN1', name: '通識一', credits: 2, status: 'passed', score: 70, outcome: 'numeric' },
      { code: 'MIL1', name: '軍訓', credits: 2, status: 'passed', score: 90, outcome: 'numeric' },
    ])
    expect(result.categories.find((c) => c.id === 'REQ')?.countedCredits).toBe(8)
    expect(result.categories.find((c) => c.id === 'REQ')?.overflowCredits).toBe(2)
    expect(result.categories.find((c) => c.id === 'ELE')?.countedCredits).toBe(7)
    expect(result.unclassified).toEqual([])
    expect(result.subCategories[0]?.countedCredits).toBe(3)
    expect(result.requirements[0]?.satisfied).toBe(true)
    expect(result.trace.find((t) => t.name === '軍訓')?.classificationSource).toBe('excluded')
    expect(result.total.countedCredits).toBe(15)
  })

  it('matches course-catalog attributes (primaryArea／secondaryArea／requirementKind／department) through attr', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      advanced: {
        ...baseRule.advanced,
        classify: [
          { match: { attr: 'secondaryArea:人文探索' }, to: 'ELE', tags: ['domainHuman'] },
          { match: { attr: 'primaryArea:體育課程' }, to: 'ELE', tags: ['pe'] },
          { match: { attr: 'requirementKind:generalEducation' }, to: 'ELE', tags: ['general'] },
          { match: { attr: 'department:資訊工程學系' }, to: 'ELE', tags: ['inner'] },
        ],
      },
    }
    const result = evaluate(rule, [
      { name: 'A', credits: 2, status: 'passed', score: 90, outcome: 'numeric', secondaryArea: '人文探索' },
      { name: 'B', credits: 0, status: 'passed', score: 90, outcome: 'numeric', primaryArea: '體育課程' },
      { name: 'C', credits: 2, status: 'passed', score: 90, outcome: 'numeric', requirementKind: 'generalEducation' },
      { name: 'D', credits: 3, status: 'passed', score: 90, outcome: 'numeric', department: '資訊工程學系' },
    ])
    expect(result.trace.find((t) => t.name === 'A')?.tags).toContain('domainHuman')
    expect(result.trace.find((t) => t.name === 'B')?.tags).toContain('pe')
    expect(result.trace.find((t) => t.name === 'C')?.tags).toContain('general')
    expect(result.trace.find((t) => t.name === 'D')?.tags).toContain('inner')
  })

  it('assignment overrides classify and keeps tags', () => {
    const result = evaluate(
      baseRule,
      [{ code: 'CS101', name: '程式設計', credits: 3, status: 'passed', score: 90, outcome: 'numeric' }],
      { assignments: { CS101: { categoryId: 'ELE', tags: ['manual'] } } },
    )
    const trace = result.trace[0]
    expect(trace?.classificationSource).toBe('assignment')
    expect(trace?.categoryId).toBe('ELE')
    expect(trace?.tags).toEqual(expect.arrayContaining(['manual']))
  })

  it('counts a repeated passed course only once using the best score', () => {
    const result = evaluate(baseRule, [
      { code: 'CS101', name: '程式設計', credits: 3, status: 'passed', score: 60, outcome: 'numeric' },
      { code: 'CS101', name: '程式設計', credits: 3, status: 'passed', score: 95, outcome: 'numeric', term: '114-2' },
    ])
    expect(result.total.countedCredits).toBe(3)
    expect(result.trace.filter((t) => t.countedCredits > 0)).toHaveLength(1)
    expect(result.trace.find((t) => t.countedCredits > 0)?.rawStatus).toBe('passed')
  })

  it('0-credit exempt is evidence only; credit-bearing exempt (抵免) counts as earned credits', () => {
    const result = evaluate(baseRule, [
      { name: '游泳', credits: 0, status: 'unknown', outcome: 'exempt' },
      { name: '抵免學分', credits: 3, status: 'unknown', outcome: 'exempt', type: '選修' },
    ])
    expect(result.total.countedCredits).toBe(3)
    expect(result.unclassified).toEqual([])
    expect(result.trace.find((t) => t.name === '抵免學分')?.countedCredits).toBe(3)
    expect(result.trace.find((t) => t.name === '游泳')?.countedCredits).toBe(0)
    expect(result.checklist.find((c) => c.id === 'swim')?.state).toBe('done')
    expect(result.checklist.find((c) => c.id === 'swim')?.source).toBe('derived')
  })

  it('category overflowMaxCredits caps how many credits flow to the overflow target', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 10,
      categories: [
        { id: 'REQ', name: '必修', minCredits: 0 },
        { id: 'ELE', name: '選修', minCredits: 0 },
      ],
      advanced: {
        ...baseRule.advanced,
        caps: [{ scope: 'category', id: 'REQ', maxCredits: 0, overflowTo: 'ELE', overflowMaxCredits: 4 }],
      },
    }
    const result = evaluate(rule, [
      { code: 'CS101', name: '程式設計', credits: 2, status: 'passed', score: 80, outcome: 'numeric' },
      { code: 'CS102', name: '程式設計(二)', credits: 2, status: 'passed', score: 80, outcome: 'numeric' },
      { code: 'CS103', name: '程式設計(三)', credits: 2, status: 'passed', score: 80, outcome: 'numeric' },
    ])
    expect(result.categories.find((c) => c.id === 'REQ')?.countedCredits).toBe(0)
    expect(result.categories.find((c) => c.id === 'ELE')?.countedCredits).toBe(4)
    expect(result.total.countedCredits).toBe(4)
  })

  it('tag cap with inCategory only counts credits allocated into that category', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 20,
      categories: [
        { id: 'REQ', name: '必修', minCredits: 0 },
        { id: 'ELE', name: '選修', minCredits: 0 },
      ],
      advanced: {
        ...baseRule.advanced,
        caps: [
          { scope: 'tag', id: 'extraCE', maxCredits: 4, inCategory: 'ELE' },
          { scope: 'tag', id: 'domainHuman', maxCredits: 2, overflowTo: 'ELE' },
        ],
        classify: [
          { match: { namePrefix: '博雅' }, to: 'REQ', tags: ['extraCE', 'domainHuman'] },
          { match: { namePrefix: '外文' }, to: 'ELE', tags: ['extraCE'] },
        ],
      },
    }
    const result = evaluate(rule, [
      { name: '博雅一', credits: 2, status: 'passed', score: 90, outcome: 'numeric' },
      { name: '博雅二', credits: 2, status: 'passed', score: 90, outcome: 'numeric' },
      { name: '外文一', credits: 2, status: 'passed', score: 90, outcome: 'numeric' },
      { name: '外文二', credits: 2, status: 'passed', score: 90, outcome: 'numeric' },
    ])
    // 博雅 4 → REQ 計 2、超額 2 轉 ELE；ELE 的 extraCE 上限 4 先給超額 2＋外文一 2，外文二被丟棄
    expect(result.categories.find((c) => c.id === 'REQ')?.countedCredits).toBe(2)
    expect(result.categories.find((c) => c.id === 'ELE')?.countedCredits).toBe(4)
    expect(result.total.countedCredits).toBe(6)
    expect(result.trace.find((t) => t.name === '外文二')?.countedCredits).toBe(0)
  })

  it('checklist override wins, reports conflict and can be restored by omitting override', () => {
    const records = [{ name: '游泳', credits: 0, status: 'passed' }]
    const conflicted = evaluate(baseRule, records, { checklistStates: { swim: { state: 'pending' } } })
    const swim = conflicted.checklist.find((c) => c.id === 'swim')
    expect(swim?.state).toBe('pending')
    expect(swim?.source).toBe('override')
    expect(swim?.conflict).toBe(true)
    const restored = evaluate(baseRule, records)
    expect(restored.checklist.find((c) => c.id === 'swim')?.state).toBe('done')
  })

  it('plans follow passed > inProgress > planned and report duplicate/overflow contributions', () => {
    const records = [
      { code: 'CS101', name: '程式設計', credits: 8, status: 'passed', score: 90, outcome: 'numeric' },
      { code: 'CS102', name: '程式設計(二)', credits: 3, status: 'inProgress', outcome: 'unpublished' },
    ]
    const plan = [
      { id: 'p1', term: '115-1', name: '程式設計', credits: 3, code: 'CS101' },
      { id: 'p2', term: '115-1', name: '程式設計(三)', credits: 4, code: 'CS103' },
      { id: 'p3', term: '115-1', name: '演算法', credits: 3, code: 'CS202' },
    ]
    const result = evaluate(baseRule, records, { scenario: 'planned', plan })
    expect(result.byStatus.earned).toBe(8)
    expect(result.byStatus.inProgress).toBe(3)
    expect(result.byStatus.planned).toBe(7)
    const contributions = new Map(result.itemContribution.map((item) => [item.itemId, item]))
    expect(contributions.get('p1')?.reason).toBe('duplicate')
    expect(contributions.get('p1')?.countedCredits).toBe(0)
    expect(contributions.get('p2')?.reason).toBe('overflow')
    expect(contributions.get('p2')?.countedCredits).toBe(4)
    expect(contributions.get('p3')?.countedCredits).toBe(3)
    expect(result.diff?.totalGapBefore).toBeGreaterThanOrEqual(result.diff?.totalGapAfter ?? 0)
    expect(result.hasPlan).toBe(true)
  })

  it('scenario completed excludes inProgress and planned', () => {
    const records = [
      { code: 'CS101', name: '程式設計', credits: 3, status: 'passed', score: 90, outcome: 'numeric' },
      { code: 'CS102', name: '程式設計(二)', credits: 3, status: 'inProgress', outcome: 'unpublished' },
    ]
    const completed = evaluate(baseRule, records, { scenario: 'completed' })
    expect(completed.total.countedCredits).toBe(3)
    const inProgress = evaluate(baseRule, records, { scenario: 'inProgress' })
    expect(inProgress.total.countedCredits).toBe(6)
  })

  it('tag cap limits credits and drops excess when no overflowTo', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 10,
      categories: [{ id: 'ELE', name: '選修', minCredits: 0 }],
      checklist: [],
      advanced: {
        classify: [{ match: { codePrefix: 'X' }, to: 'ELE', tags: ['capTag'] }],
        caps: [{ scope: 'tag', id: 'capTag', maxCredits: 2 }],
      },
    }
    const result = evaluate(rule, [{ code: 'X1', name: '課程', credits: 3, status: 'passed', score: 80, outcome: 'numeric' }])
    expect(result.total.countedCredits).toBe(2)
    expect(result.trace[0]?.countedCredits).toBe(2)
    expect(result.trace[0]?.overflowCredits).toBe(1)
    expect(result.categories[0]?.overflowCredits).toBe(1)
  })

  it('plan item over cap with no overflowTo gets itemContribution=0 with overflow reason', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 10,
      categories: [{ id: 'REQ', name: '必修', minCredits: 5, maxCredits: 3 }],
      checklist: [],
      advanced: { classify: [{ match: { nameContains: '程式' }, to: 'REQ' }] },
    }
    const result = evaluate(
      rule,
      [{ code: 'CS1', name: '程式設計', credits: 3, status: 'passed', score: 90, outcome: 'numeric' }],
      { scenario: 'planned', plan: [{ id: 'p1', term: '115-1', name: '程式設計(二)', credits: 3, code: 'CS2' }] },
    )
    expect(result.categories[0]?.countedCredits).toBe(3)
    expect(result.itemContribution[0]).toMatchObject({ itemId: 'p1', reason: 'overflow', countedCredits: 0 })
    expect(result.itemContribution[0]?.detail).toContain('超出分類上限')
  })

  it('attr matching treats missing attribute as no match and supports whitelist keys', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 3,
      categories: [{ id: 'CE', name: '共同', minCredits: 3 }],
      checklist: [],
      advanced: {
        classify: [
          { match: { attr: 'type:通識' }, to: 'CE', tags: ['general'] },
          { match: { attr: 'type:不存在' }, to: 'CE', tags: ['wrong'] },
        ],
      },
    }
    const withoutType = evaluate(rule, [{ name: '通識課', credits: 3, status: 'passed' }])
    expect(withoutType.unclassified).toHaveLength(1)
    const withType = evaluate(rule, [{ name: '通識課', credits: 3, status: 'passed', type: '通識' }])
    expect(withType.categories[0]?.countedCredits).toBe(3)
    expect(withType.trace[0]?.tags).toContain('general')
  })

  it('requirements chooseAtLeast counts distinct matched courses', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 6,
      categories: [{ id: 'ELE', name: '選修', minCredits: 6 }],
      checklist: [],
      advanced: {
        classify: [{ match: { codePrefix: 'C' }, to: 'ELE' }],
        requirements: [{ id: 'pick', label: '二選一', courses: ['課程A', '課程B', '課程C'], chooseAtLeast: 2 }],
      },
    }
    const one = evaluate(rule, [
      { code: 'C1', name: '課程A', credits: 3, status: 'passed' },
      { code: 'C2', name: '課程B', credits: 2, status: 'failed' },
    ])
    expect(one.requirements[0]?.satisfied).toBe(false)
    expect(one.requirements[0]?.matched).toEqual(['課程A'])
    const two = evaluate(rule, [
      { code: 'C1', name: '課程A', credits: 3, status: 'passed' },
      { code: 'C2', name: '課程B', credits: 3, status: 'passed' },
    ])
    expect(two.requirements[0]?.satisfied).toBe(true)
  })

  it('subCategories 支援 tag 比對與 maxCredits 上限', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 10,
      categories: [{ id: 'CE', name: '共同教育', minCredits: 4 }],
      checklist: [],
      advanced: {
        classify: [
          { match: { nameContains: '人文探索' }, to: 'CE', tags: ['general', 'domainHuman'] },
        ],
        caps: [{ scope: 'tag', id: 'domainHuman', maxCredits: 4 }],
        subCategories: [
          { id: 'domainHuman', name: '人文探索', parent: 'CE', minCredits: 0, maxCredits: 4, tags: ['domainHuman'] },
        ],
      },
    }
    const result = evaluate(rule, [
      { code: 'H1', name: '書法【人文探索】', credits: 3, status: 'passed', score: 80, outcome: 'numeric' },
      { code: 'H2', name: '藝術【人文探索】', credits: 3, status: 'passed', score: 80, outcome: 'numeric' },
    ])
    expect(result.categories[0]?.countedCredits).toBe(4)
    expect(result.subCategories[0]).toMatchObject({ id: 'domainHuman', maxCredits: 4, countedCredits: 4 })
    expect(result.trace.some((entry) => entry.overflowCredits > 0)).toBe(true)
  })

  it('requirements 支援課號 alias 與課名序號前綴，且不把 alias 額外計入門數', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 6,
      categories: [{ id: 'REQ', name: '必修', minCredits: 6 }],
      checklist: [],
      advanced: {
        classify: [{ match: { codePrefix: 'B57' }, to: 'REQ' }],
        requirements: [
          {
            id: 'req',
            label: '指定必修',
            courses: ['微積分(上)', '資工系專題(一)'],
            aliases: { '微積分(上)': ['B5711M97'] },
          },
        ],
      },
    }
    const result = evaluate(rule, [
      { code: 'B5711M97', name: '微積分', credits: 3, status: 'passed', score: 80, outcome: 'numeric' },
      { code: 'B57030UG', name: '28-資工系專題(一)', credits: 3, status: 'passed', score: 80, outcome: 'numeric' },
    ])
    expect(result.requirements[0]?.satisfied).toBe(true)
    expect(result.requirements[0]?.matched).toEqual(['微積分(上)', '資工系專題(一)'])
    expect(result.requirements[0]?.missing).toEqual([])
  })

  it('exists 推導不會被未通過的同名課程滿足，但 exempt 可以', () => {
    const rule: RuleDefinition = {
      ...baseRule,
      totalCredits: 0,
      categories: [{ id: 'ELE', name: '選修', minCredits: 0 }],
      checklist: [{ id: 'swim', label: '游泳' }],
      advanced: {
        derive: [{ checklistId: 'swim', rule: { type: 'exists', match: { nameContains: '游泳' } } }],
      },
    }
    const failed = evaluate(rule, [{ name: '游泳', credits: 0, status: 'failed', score: 30, outcome: 'numeric' }])
    expect(failed.checklist[0]?.state).toBe('pending')
    const exempt = evaluate(rule, [{ name: '游泳', credits: 0, status: 'unknown', outcome: 'exempt' }])
    expect(exempt.checklist[0]?.state).toBe('done')
  })
})
