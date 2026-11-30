import { describe, expect, it } from 'vitest'
import { parsePlanPut } from './plan.js'

describe('plan：PUT body 驗證', () => {
  it('接受合法學期與課程，sectionId 省略時補空字串', () => {
    const result = parsePlanPut({
      term: '115-1',
      items: [{ courseCode: 'B5703K59' }, { courseCode: 'B5703N54', sectionId: 'A' }],
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual({
        term: '115-1',
        items: [
          { courseCode: 'B5703K59', sectionId: '' },
          { courseCode: 'B5703N54', sectionId: 'A' },
        ],
      })
    }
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

  it('拒絕空課程代碼與過長欄位', () => {
    expect(parsePlanPut({ term: '115-1', items: [{ courseCode: ' ' }] }).ok).toBe(false)
    expect(parsePlanPut({ term: '115-1', items: [{ courseCode: 'A'.repeat(41) }] }).ok).toBe(false)
    expect(
      parsePlanPut({ term: '115-1', items: [{ courseCode: 'A', sectionId: 'S'.repeat(21) }] }).ok,
    ).toBe(false)
  })

  it('items 不是陣列時指出欄位', () => {
    const result = parsePlanPut({ term: '115-1', items: {} })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems[0]?.field).toBe('items')
  })
})
