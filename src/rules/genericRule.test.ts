import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { evaluate } from './engine'
import { renderRuleZh } from './render'
import { validateRule } from './schema'

describe('rule engine and schema are department-agnostic', () => {
  it('supports arbitrary category ids, labels, tags, aliases and checklist ids', () => {
    const validation = validateRule({
      schemaVersion: '2.0',
      name: '跨域設計學系 120 入學',
      school: '示例大學',
      totalCredits: 18,
      passingScore: 70,
      typeMap: { 校定共同: 'COMMON', 系必修: 'MAJOR', 選修: 'FREE' },
      categories: [
        { id: 'COMMON', name: '校定共同', minCredits: 6 },
        { id: 'MAJOR', name: '主修必修', minCredits: 10 },
        { id: 'FREE', name: '自由選修', minCredits: 2 },
      ],
      checklist: [
        { id: 'portfolio', label: '作品集' },
        { id: 'lab', label: '實驗課' },
      ],
      advanced: {
        priority: ['MAJOR', 'COMMON', 'FREE'],
        subCategories: [
          { id: 'arts', name: '藝術素養', parent: 'COMMON', minCredits: 2, maxCredits: 4, tags: ['arts'] },
          { id: 'capstone', name: '總整課', parent: 'MAJOR', minCredits: 2, courses: ['專題實作'] },
        ],
        caps: [{ scope: 'tag', id: 'arts', maxCredits: 4 }],
        classify: [
          { match: { nameContains: '藝術' }, to: 'COMMON', tags: ['arts'] },
          { match: { codePrefix: 'ZZ' }, to: 'MAJOR', tags: ['required'] },
        ],
        requirements: [
          {
            id: 'core',
            label: '兩門主修核心',
            courses: ['設計方法', '專題實作'],
            chooseAtLeast: 2,
            aliases: { 設計方法: ['ZZ100'] },
          },
        ],
        derive: [{ checklistId: 'portfolio', rule: { type: 'exists', match: { nameContains: '作品集' } } }],
        termCredits: { min: 9, max: 27 },
      },
    })
    expect(validation.ok).toBe(true)
    if (!validation.ok) return
    const rule = validation.rule

    const result = evaluate(
      rule,
      [
        { code: 'GEN101', name: '藝術鑑賞', credits: 2, status: 'passed', score: 80, outcome: 'numeric', type: '校定共同' },
        { code: 'GEN102', name: '跨域工作坊', credits: 2, status: 'passed', score: 80, outcome: 'numeric', type: '校定共同' },
        { code: 'ZZ100', name: '設計方法', credits: 3, status: 'passed', score: 80, outcome: 'numeric', type: '系必修' },
        { code: 'ZZ200', name: '專題實作', credits: 3, status: 'inProgress', type: '系必修' },
        { code: 'PF1', name: '作品集', credits: 0, status: 'passed', score: 95, outcome: 'numeric' },
      ],
      { scenario: 'inProgress', assignments: { GEN102: { tags: ['arts'] } } },
    )

    expect(result.categories.find((category) => category.id === 'COMMON')?.countedCredits).toBe(4)
    expect(result.categories.find((category) => category.id === 'MAJOR')?.countedCredits).toBe(6)
    expect(result.subCategories.find((sub) => sub.id === 'arts')?.countedCredits).toBe(4)
    expect(result.subCategories.find((sub) => sub.id === 'capstone')?.countedCredits).toBe(3)
    expect(result.trace.find((entry) => entry.code === 'GEN102')?.tags).toContain('arts')
    expect(result.requirements[0]).toMatchObject({
      id: 'core',
      satisfied: true,
      matched: ['設計方法', '專題實作'],
    })
    expect(result.checklist.find((item) => item.id === 'portfolio')?.state).toBe('done')

    const narrative = renderRuleZh(rule)
    expect(narrative.title).toBe('跨域設計學系 120 入學')
    expect(narrative.sections.flatMap((section) => section.lines).join('\n')).toContain('主修必修')
    expect(narrative.sections.flatMap((section) => section.lines).join('\n')).toContain('藝術素養')
  })

  it('validates and evaluates the 115 merchant marine seed rule', () => {
    const raw: unknown = JSON.parse(readFileSync('src/rules/fixtures/115-mmd.json', 'utf8'))
    const validation = validateRule(raw)
    expect(validation.ok).toBe(true)
    if (!validation.ok) return
    const result = evaluate(
      validation.rule,
      [
        { name: '通識：音樂', credits: 2, status: 'passed', score: 80, outcome: 'numeric', type: '通識' },
        { name: '航海學', credits: 3, status: 'passed', score: 80, outcome: 'numeric', type: '選修' },
      ],
      { scenario: 'completed' },
    )
    expect(result.categories.find((category) => category.id === 'CE')?.countedCredits).toBe(2)
    expect(result.categories.find((category) => category.id === 'ELE')?.countedCredits).toBe(3)
    expect(result.tagRules.find((tagRule) => tagRule.tag === 'mainField')?.countedCredits).toBe(3)
  })
})
