import { describe, expect, it } from 'vitest'
import { validatePlan } from './planValidator'

const items = [
  { id: 'a', term: '115-1', name: '程式設計', credits: 3, code: 'CS101' },
  { id: 'b', term: '115-1', name: '資料結構', credits: 3, code: 'CS201' },
]

describe('validatePlan', () => {
  it('沒有課程主檔時仍檢查每學期學分並回傳 available=false', () => {
    const result = validatePlan({ items, termCredits: { min: 9, max: 27 } })
    expect(result.available).toBe(false)
    expect(result.checks).toHaveLength(1)
    expect(result.checks[0]?.kind).toBe('termCredits')
    expect(result.note).toContain('沒有課程主檔')
  })

  it('有主檔時檢查開課學期、先修與衝堂', () => {
    const result = validatePlan({
      items: [
        { id: 'a', term: '115-1', name: '程式設計', credits: 3, code: 'CS101', meetingSlots: [{ weekday: 1, periodCode: '1' }] },
        { id: 'b', term: '115-1', name: '資料結構', credits: 3, code: 'CS201', meetingSlots: [{ weekday: 1, periodCode: '1' }] },
      ],
      termCredits: { min: 3, max: 6 },
      offerings: [
        { offeringId: 'o1', courseCode: 'CS101', term: '115-1' },
        { offeringId: 'o2', courseCode: 'CS201', term: '115-2' },
      ],
      prerequisites: [{ courseCode: 'CS201', prerequisiteCodes: ['CS101', 'CS102'] }],
    })
    expect(result.available).toBe(true)
    const kinds = result.checks.map((check) => check.kind).sort()
    expect(kinds).toEqual(['conflict', 'prerequisite', 'term'])
  })

  it('沒問題時 checks 為空陣列', () => {
    const result = validatePlan({
      items: [{ id: 'a', term: '115-1', name: '程式設計', credits: 3, code: 'CS101' }],
      offerings: [{ offeringId: 'o1', courseCode: 'CS101', term: '115-1' }],
      prerequisites: [],
      termCredits: { min: 1, max: 27 },
    })
    expect(result.available).toBe(true)
    expect(result.checks).toEqual([])
  })
})
