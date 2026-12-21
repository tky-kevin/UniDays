import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { evaluate } from './engine'
import { validateRule } from './schema'

function loadSeed() {
  const raw: unknown = JSON.parse(readFileSync('db/seed/rules/113-cse.json', 'utf8'))
  const validation = validateRule(raw)
  if (!validation.ok) {
    throw new Error(validation.problems.map((problem) => `${problem.field} ${problem.reason}`).join('；'))
  }
  return validation.rule
}

const rule = loadSeed()

describe('113 CSE seed rule', () => {
  it('only 跨域永續 has a subcategory minimum; the other domains only have max 4', () => {
    const subs = rule.advanced?.subCategories ?? []
    expect(subs.find((sub) => sub.id === 'domainSustain')).toMatchObject({ minCredits: 2, maxCredits: 4 })
    for (const id of ['domainHuman', 'domainSociety', 'domainTech']) {
      expect(subs.find((sub) => sub.id === id)).toMatchObject({ minCredits: 0, maxCredits: 4 })
    }
  })

  it('AIS type=通識 falls back to CE general, while B9K second languages stay ELE', () => {
    const result = evaluate(
      rule,
      [
        {
          code: 'B9M01ZKU',
          name: '社會企業經營與行銷〈全球〉',
          credits: 2,
          status: 'passed',
          score: 90,
          outcome: 'numeric',
          type: '通識',
        },
        { code: 'B9K0203T', name: '韓文(一)', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '選修' },
        { code: 'B9K023GS', name: '越南文(一)', credits: 2, status: 'passed', score: 90, outcome: 'numeric', type: '選修' },
      ],
      { scenario: 'completed' },
    )
    const society = result.trace.find((entry) => entry.code === 'B9M01ZKU')
    expect(society?.categoryId).toBe('CE')
    expect(society?.tags).toEqual(expect.arrayContaining(['general']))
    expect(society?.tags).not.toContain('domainSociety')
    for (const code of ['B9K0203T', 'B9K023GS']) {
      const lang = result.trace.find((entry) => entry.code === code)
      expect(lang?.categoryId).toBe('ELE')
      expect(lang?.tags).not.toContain('general')
    }
  })

  it('manual assignment can move a 博雅 course into 社會脈動 without losing general tag', () => {
    const records = [
      {
        code: 'B9M01ZKU',
        name: '社會企業經營與行銷〈全球〉',
        credits: 2,
        status: 'passed',
        score: 90,
        outcome: 'numeric',
        type: '通識',
      },
    ]
    const withoutTag = evaluate(rule, records, { scenario: 'completed' })
    expect(withoutTag.subCategories.find((sub) => sub.id === 'domainSociety')?.countedCredits).toBe(0)
    const withTag = evaluate(rule, records, {
      scenario: 'completed',
      assignments: { B9M01ZKU: { tags: ['domainSociety'] } },
    })
    expect(withTag.subCategories.find((sub) => sub.id === 'domainSociety')?.countedCredits).toBe(2)
    expect(withTag.subCategories.find((sub) => sub.id === 'general')?.countedCredits).toBe(2)
  })

  it('required-course aliases and AIS sequence prefixes match without guessing 上／下', () => {
    const result = evaluate(
      rule,
      [
        { code: 'B5711M97', name: '微積分', credits: 3, status: 'passed', score: 80, outcome: 'numeric', type: '必修' },
        { code: 'B5721M97', name: '微積分', credits: 3, status: 'passed', score: 80, outcome: 'numeric', type: '必修' },
        {
          code: 'B57030UG',
          name: '28-資工系專題(一)',
          credits: 3,
          status: 'passed',
          score: 80,
          outcome: 'numeric',
          type: '選修',
        },
      ],
      { scenario: 'completed' },
    )
    expect(result.requirements[0]?.matched).toEqual(expect.arrayContaining(['微積分(上)', '微積分(下)', '資工系專題(一)']))
    expect(result.requirements[0]?.missing).not.toContain('微積分(上)')
    expect(result.requirements[0]?.missing).not.toContain('資工系專題(一)')
  })

  it('CSE master-level M57 courses count as inner electives', () => {
    const result = evaluate(
      rule,
      [{ code: 'M5701N5J', name: '資料探勘', credits: 3, status: 'passed', score: 90, outcome: 'numeric', type: '選修' }],
      { scenario: 'completed' },
    )
    const trace = result.trace.find((entry) => entry.code === 'M5701N5J')
    expect(trace?.categoryId).toBe('ELE')
    expect(trace?.tags).toContain('inner')
    expect(result.subCategories.find((sub) => sub.id === 'inner')?.countedCredits).toBe(3)
  })
})
