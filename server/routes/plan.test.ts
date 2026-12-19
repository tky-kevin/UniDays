import { describe, expect, it } from 'vitest'
import { parsePlanPut } from './plan.js'

describe('plan：PUT body 驗證', () => {
  it('接受合法學期與課程，sectionId／offeringId 省略時補空字串', () => {
    const result = parsePlanPut({
      term: '115-1',
      items: [{ courseCode: 'B5703K59' }, { courseCode: 'B5703N54', sectionId: 'A' }],
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual({
        term: '115-1',
        items: [
          { courseCode: 'B5703K59', sectionId: '', offeringId: '' },
          { courseCode: 'B5703N54', sectionId: 'A', offeringId: '' },
        ],
      })
    }
  })

  it('同課號不同班可並存，同鍵才算重複', () => {
    const ok = parsePlanPut({
      term: '115-1',
      items: [
        { courseCode: 'B5703N54', sectionId: 'A' },
        { courseCode: 'B5703N54', sectionId: 'B' },
      ],
    })
    expect(ok.ok).toBe(true)
    const dup = parsePlanPut({
      term: '115-1',
      items: [
        { courseCode: 'B5703N54', sectionId: 'A', offeringId: 'O1' },
        { courseCode: 'B5703N54', sectionId: 'A', offeringId: 'O1' },
      ],
    })
    expect(dup.ok).toBe(false)
  })

  it('空 items 可清空該學期計畫', () => {
    expect(parsePlanPut({ term: '115-2', items: [] }).ok).toBe(true)
  })

  it('拒絕非法學期、重複課程與超過 30 門', () => {
    expect(parsePlanPut({ term: '1151', items: [] }).ok).toBe(false)
    expect(parsePlanPut({ term: '115-1', items: [{ courseCode: 'A' }, { courseCode: 'A' }] }).ok).toBe(false)
    const many = Array.from({ length: 31 }, (_, index) => ({ courseCode: `C${index}` }))
    expect(parsePlanPut({ term: '115-1', items: many }).ok).toBe(false)
  })

  it('拒絕空課程代碼、過長欄位與過長 offeringId', () => {
    expect(parsePlanPut({ term: '115-1', items: [{ courseCode: ' ' }] }).ok).toBe(false)
    expect(parsePlanPut({ term: '115-1', items: [{ courseCode: 'A'.repeat(41) }] }).ok).toBe(false)
    expect(
      parsePlanPut({ term: '115-1', items: [{ courseCode: 'A', sectionId: 'S'.repeat(21) }] }).ok,
    ).toBe(false)
    expect(
      parsePlanPut({ term: '115-1', items: [{ courseCode: 'A', offeringId: 'O'.repeat(81) }] }).ok,
    ).toBe(false)
  })

  it('items 不是陣列時指出欄位', () => {
    const result = parsePlanPut({ term: '115-1', items: {} })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems[0]?.field).toBe('items')
  })
})
