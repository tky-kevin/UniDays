import { describe, expect, it } from 'vitest'
import { parsePlanPut } from '../routes/plan.js'

// S5 根本解：offering 才是真相，courses 只是課號索引。
// 同課號多班（不同系／班／老師）必須並存，不能互蓋。
// 此測試鎖定三條不變量，不依賴 DB。

function stableDigest(value: string): string {
  let hash = 0x811c9dc5
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

function identityKey(termId: string, courseCode: string, department: string, section: string): string {
  return `${termId}|${courseCode}|${department}|${section}`
}

describe('S5 offering 真相', () => {
  it('同課號不同系／班 → identityKey 不同 → offering_id 不同', () => {
    const a = identityKey('1152', 'B5703N54', '資訊工程', 'A')
    const b = identityKey('1152', 'B5703N54', '通識中心', 'B')
    expect(a).not.toBe(b)
    const idA = `catalog-1152-${stableDigest(a)}`
    const idB = `catalog-1152-${stableDigest(b)}`
    expect(idA).not.toBe(idB)
  })

  it('courses 索引 first-wins：同課號第二班不蓋掉第一班的系', () => {
    const courses = new Map<string, { courseCode: string; department: string | null }>()
    const upsertIndex = (courseCode: string, department: string | null) => {
      if (!courses.has(courseCode)) courses.set(courseCode, { courseCode, department })
    }
    upsertIndex('B5703N54', '資訊工程')
    upsertIndex('B5703N54', '通識中心')
    expect(courses.size).toBe(1)
    expect(courses.get('B5703N54')?.department).toBe('資訊工程')
  })

  it('offerings 按 offering_id 並存：同課號兩班各有老師／時間', () => {
    const offerings = new Map<string, { offeringId: string; instructors: string[] }>()
    offerings.set('catalog-1152-aaaa', { offeringId: 'catalog-1152-aaaa', instructors: ['張三'] })
    offerings.set('catalog-1152-bbbb', { offeringId: 'catalog-1152-bbbb', instructors: ['李四'] })
    expect(offerings.size).toBe(2)
    expect(offerings.get('catalog-1152-aaaa')?.instructors).toEqual(['張三'])
    expect(offerings.get('catalog-1152-bbbb')?.instructors).toEqual(['李四'])
  })

  it('plan 去重鍵含 offering：同課號不同 offering 可並存，同鍵才擋', () => {
    const ok = parsePlanPut({
      term: '115-2',
      items: [
        { courseCode: 'B5703N54', sectionId: 'A', offeringId: 'catalog-1152-aaaa' },
        { courseCode: 'B5703N54', sectionId: 'B', offeringId: 'catalog-1152-bbbb' },
      ],
    })
    expect(ok.ok).toBe(true)

    const dup = parsePlanPut({
      term: '115-2',
      items: [
        { courseCode: 'B5703N54', sectionId: 'A', offeringId: 'catalog-1152-aaaa' },
        { courseCode: 'B5703N54', sectionId: 'A', offeringId: 'catalog-1152-aaaa' },
      ],
    })
    expect(dup.ok).toBe(false)
  })
})
