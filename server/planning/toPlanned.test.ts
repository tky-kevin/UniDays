// S2 鎖定：toPlanned 純函式行為（與 progress.ts 歷史一致，不重算）。
import { describe, expect, it } from 'vitest'
import { toPlannedRecords } from './toPlanned'

describe('toPlannedRecords 純函式', () => {
  it('同輸入同輸出、無副作用', () => {
    const rows = [
      { course_code: 'B5711M97', course_name: '微積分', catalog_name: '微積分(上)', catalog_credits: 3, credits: 3, requirement_kind: 'required' },
    ] as const
    const a = toPlannedRecords('115-1', rows, null)
    const b = toPlannedRecords('115-1', rows, null)
    expect(a).toEqual(b)
    expect(a.engine[0]).toMatchObject({ courseCode: 'B5711M97', credits: 3, status: 'planned', category: 'REQ' })
    expect(a.display[0]?.record_key).toBe('plan:115-1:B5711M97')
  })

  it('classification hint 優先於 requirement_kind', () => {
    const rows = [
      { course_code: 'X', course_name: '核心課', catalog_name: null, catalog_credits: null, credits: 2, requirement_kind: 'elective' },
    ] as const
    const out = toPlannedRecords('115-1', rows, () => ({ category: 'CE', tags: ['inner'], canonical: 'CANON' }))
    expect(out.engine[0]).toMatchObject({ courseCode: 'CANON', category: 'CE' })
  })

  it('未知種類回 unknown，不猜', () => {
    const rows = [
      { course_code: 'U1', course_name: '神秘課', catalog_name: null, catalog_credits: null, credits: 2, requirement_kind: 'elective' },
    ] as const
    const out = toPlannedRecords('115-1', rows, null)
    expect(out.engine[0]?.category).toBe('unknown')
  })
})
