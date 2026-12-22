import { describe, expect, it } from 'vitest'
import { csvTextToPayload } from './csv-payload'

const CSV = 'courseCode,courseName,credits,category,status,term\nCS101,程式設計,3,REQ,passed,115-1\nCS102,,2,unknown,inProgress,115-2\n'

describe('CSV → unidays.import/v1', () => {
  it('解析固定欄位 CSV，缺課名時用課號，unknown 分類留 null', () => {
    const result = csvTextToPayload(CSV, '115-1')
    expect(result.problems).toEqual([])
    expect(result.payload?.term).toBe('115-1')
    expect(result.payload?.items).toEqual([
      { courseCode: 'CS101', courseName: '程式設計', credits: 3, score: null, grade: null, outcome: null, type: null, category: 'REQ', sectionId: null, instructors: [], slots: [], status: 'passed' },
      { courseCode: 'CS102', courseName: 'CS102', credits: 2, score: null, grade: null, outcome: null, type: null, category: null, sectionId: null, instructors: [], slots: [], status: 'inProgress' },
    ])
  })

  it('不是 CSV 標頭就回 null 且沒有問題（交給 JSON 錯誤處理）', () => {
    expect(csvTextToPayload('這不是 JSON 也不是 CSV', null)).toEqual({ payload: null, problems: [] })
    expect(csvTextToPayload('{"schema":"unidays.import/v1"}', null)).toEqual({ payload: null, problems: [] })
  })

  it('欄位錯誤時回報問題且不產生 payload', () => {
    const result = csvTextToPayload('courseCode,courseName,credits,category,status,term\nCS101,課,-1,REQ,passed,115-1\n', null)
    expect(result.payload).toBeNull()
    expect(result.problems[0]).toContain('第 2 列')
  })

  it('接受 BOM 與 CRLF', () => {
    const result = csvTextToPayload('\uFEFF' + CSV.replace(/\n/g, '\r\n'), null)
    expect(result.payload?.items).toHaveLength(2)
  })
})
