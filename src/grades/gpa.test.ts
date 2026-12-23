import { describe, expect, it } from 'vitest'
import { computeGpa, GRADE_BANDS, letterGrade } from './gpa'
import type { GradeRecord } from './gpa'

function rec(overrides: Partial<GradeRecord> = {}): GradeRecord {
  return {
    courseCode: null,
    courseName: '課',
    credits: 3,
    score: 80,
    status: 'passed',
    term: '113-1',
    countsToMajor: false,
    ...overrides,
  }
}

describe('GPA：加權平均與取得學分', () => {
  it('以學分加權：Σ(分數 × 學分) ÷ Σ學分，四捨五入到小數 1 位', () => {
    const report = computeGpa([
      rec({ score: 85, credits: 3, courseCode: 'A' }),
      rec({ score: 70, credits: 2, courseCode: 'B' }),
    ])
    expect(report.overall).toEqual({
      average: 79,
      pointsAverage: 3.6,
      gradedCredits: 5,
      earnedCredits: 5,
      gradedCourses: 2,
      earnedCourses: 2,
    })
  })

  it('不及格計入平均但不計入取得學分', () => {
    const report = computeGpa([rec({ score: 85, credits: 3 }), rec({ score: 50, credits: 3, status: 'failed' })])
    expect(report.overall.average).toBe(67.5)
    expect(report.overall.gradedCredits).toBe(6)
    expect(report.overall.earnedCredits).toBe(3)
    expect(report.overall.earnedCourses).toBe(1)
  })

  it('通過但沒分數（抵免／停修等）取得學分、不進平均', () => {
    const report = computeGpa([
      rec({ score: null, credits: 2, courseCode: 'A' }),
      rec({ score: 90, credits: 2, courseCode: 'B' }),
    ])
    expect(report.overall.average).toBe(90)
    expect(report.overall.gradedCredits).toBe(2)
    expect(report.overall.earnedCredits).toBe(4)
    expect(report.overall.earnedCourses).toBe(2)
  })

  it('預估與排除狀態不計入平均與學分，即使有分數', () => {
    const report = computeGpa([
      rec({ score: 90 }),
      rec({ score: 10, status: 'inProgress' }),
      rec({ score: 10, status: 'planned' }),
      rec({ score: 10, status: 'excluded' }),
      rec({ score: 10, status: 'unknown', outcome: 'exempt', credits: 0 }),
    ])
    expect(report.overall).toMatchObject({ average: 90, gradedCourses: 1, earnedCourses: 1 })
  })

  it('有數字分數時依 passingScore 即時判定通過與取得學分，不由計分規定決定', () => {
    const records = [
      rec({ score: 65, credits: 3, status: 'passed', courseCode: 'A' }),
      rec({ score: 55, credits: 2, status: 'passed', courseCode: 'B' }),
    ]
    const at60 = computeGpa(records, undefined, 60)
    expect(at60.overall.earnedCredits).toBe(3)
    expect(at60.overall.earnedCourses).toBe(1)
    expect(at60.passingScore).toBe(60)
    const at50 = computeGpa(records, undefined, 50)
    expect(at50.overall.earnedCredits).toBe(5)
    expect(at50.overall.earnedCourses).toBe(2)
    const at70 = computeGpa(records, undefined, 70)
    expect(at70.overall.earnedCredits).toBe(0)
    // 分數與平均仍計入，只是取得學分不同
    expect(at70.overall.average).toBe(at60.overall.average)
  })

  it('有學分的 exempt（抵免）計入取得學分但不進平均；0 學分 exempt 不計', () => {
    const report = computeGpa(
      [
        rec({ score: null, credits: 2, status: 'unknown', outcome: 'exempt', courseCode: 'A' }),
        rec({ score: 90, credits: 2, status: 'unknown', outcome: 'exempt', courseCode: 'B' }),
        rec({ score: null, credits: 0, status: 'unknown', outcome: 'exempt', courseCode: 'C' }),
      ],
      undefined,
      60,
    )
    expect(report.overall.gradedCredits).toBe(0)
    expect(report.overall.average).toBeNull()
    expect(report.overall.earnedCredits).toBe(4)
    expect(report.overall.earnedCourses).toBe(2)
  })

  it('主修平均只計 countsToMajor 的科目，取得學分也跟著限制', () => {
    const report = computeGpa([
      rec({ score: 95, credits: 2, countsToMajor: true }),
      rec({ score: 60, credits: 2, countsToMajor: false }),
    ])
    expect(report.overall.average).toBe(77.5)
    expect(report.major.average).toBe(95)
    expect(report.major.earnedCredits).toBe(2)
  })

  it('0 學分或負學分不計入', () => {
    const report = computeGpa([rec({ score: 100, credits: 0 }), rec({ score: 100, credits: -3 }), rec({ score: 80, credits: 2 })])
    expect(report.overall).toMatchObject({ average: 80, gradedCourses: 1, earnedCredits: 2 })
  })

  it('沒有資料時平均為 null、學分為 0', () => {
    expect(computeGpa([])).toEqual({
      overall: { average: null, pointsAverage: null, gradedCredits: 0, earnedCredits: 0, gradedCourses: 0, earnedCourses: 0 },
      major: { average: null, pointsAverage: null, gradedCredits: 0, earnedCredits: 0, gradedCourses: 0, earnedCourses: 0 },
      terms: [],
      passingScore: 60,
    })
  })
})

describe('GPA：每學期趨勢', () => {
  it('依學期先後排序，沒有學期的紀錄只進整體', () => {
    const report = computeGpa([
      rec({ term: '114-1', score: 80 }),
      rec({ term: '113-2', score: 70 }),
      rec({ term: '113-1', score: 90 }),
      rec({ term: null, score: 60 }),
    ])
    expect(report.terms.map((item) => item.term)).toEqual(['113-1', '113-2', '114-1'])
    expect(report.terms.map((item) => item.summary.average)).toEqual([90, 70, 80])
    expect(report.overall.average).toBe(75)
  })

  it('115-1 排在 114-2 之後', () => {
    const report = computeGpa([rec({ term: '115-1', score: 80 }), rec({ term: '114-2', score: 70 })])
    expect(report.terms.map((item) => item.term)).toEqual(['114-2', '115-1'])
  })
})

describe('等第對照與計算方式', () => {
  it('80–100 A、70–79 B、60–69 C、0–59 F', () => {
    expect(letterGrade(100)).toBe('A')
    expect(letterGrade(80)).toBe('A')
    expect(letterGrade(79.9)).toBe('B')
    expect(letterGrade(70)).toBe('B')
    expect(letterGrade(69)).toBe('C')
    expect(letterGrade(60)).toBe('C')
    expect(letterGrade(59.9)).toBe('F')
    expect(letterGrade(0)).toBe('F')
    expect(GRADE_BANDS.map((band) => band.letter)).toEqual(['A', 'B', 'C', 'F'])
  })

  it('超出 0–100 或非數字丟 RangeError，不猜等第', () => {
    expect(() => letterGrade(101)).toThrow(RangeError)
    expect(() => letterGrade(-1)).toThrow(RangeError)
    expect(() => letterGrade(Number.NaN)).toThrow(RangeError)
  })
})
