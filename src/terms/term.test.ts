import { describe, expect, it } from 'vitest'
import { compareTerms, formatTerm, isValidTerm, termLabel } from './term'

describe('學期模型（上／下／暑／寒）', () => {
  it('接受 115-1 到 115-4，拒絕其他格式', () => {
    expect(isValidTerm('115-1')).toBe(true)
    expect(isValidTerm('115-2')).toBe(true)
    expect(isValidTerm('115-3')).toBe(true)
    expect(isValidTerm('115-4')).toBe(true)
    expect(isValidTerm('115-5')).toBe(false)
    expect(isValidTerm('1151')).toBe(false)
    expect(isValidTerm('15-1')).toBe(false)
    expect(isValidTerm(null)).toBe(false)
  })

  it('標籤與顯示：暑修、寒假有獨立標示', () => {
    expect(termLabel('115-3')).toBe('暑期')
    expect(termLabel('115-4')).toBe('寒假')
    expect(formatTerm('115-1')).toBe('115-1（上學期）')
    expect(formatTerm('bad')).toBe('bad')
    expect(termLabel('bad')).toBeNull()
  })

  it('排序先學年再學期，暑修／寒假排在上下學期之後', () => {
    const terms = ['115-2', '114-4', '115-4', '114-3', '115-1', '115-3']
    expect([...terms].sort(compareTerms)).toEqual(['114-3', '114-4', '115-1', '115-2', '115-3', '115-4'])
  })
})
