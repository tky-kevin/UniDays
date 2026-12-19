import { describe, expect, it } from 'vitest'
import { parseRecordsCsv, splitCsvLine } from './csv'

describe('CSV 匯入：固定欄位', () => {
  it('解析標頭與資料列，支援引號與逗號', () => {
    const result = parseRecordsCsv(
      '﻿courseCode,courseName,credits,category,status,term\r\nCS101,"程式設計, 一",3,REQ,passed,113-1\r\nCS102,,2,unknown,transfer,113-2\r\n',
    )
    expect(result.problems).toEqual([])
    expect(result.rows).toEqual([
      { line: 2, courseCode: 'CS101', courseName: '程式設計, 一', credits: 3, category: 'REQ', status: 'passed', term: '113-1' },
      { line: 3, courseCode: 'CS102', courseName: null, credits: 2, category: 'unknown', status: 'transfer', term: '113-2' },
    ])
  })

  it('缺少必要欄位時整批不匯入', () => {
    const result = parseRecordsCsv('courseCode,courseName\nCS101,程式設計\n')
    expect(result.rows).toEqual([])
    expect(result.problems[0]?.message).toContain('缺少必要欄位')
  })

  it('逐列回報錯誤，不猜非法值', () => {
    const result = parseRecordsCsv(
      'courseCode,courseName,credits,category,status,term\nCS101,程式設計,-1,REQ,passed,1131\n',
    )
    expect(result.problems.map((problem) => problem.message).join('|')).toContain('credits')
    expect(result.problems.map((problem) => problem.message).join('|')).toContain('term')
  })

  it('空檔案回報問題', () => {
    expect(parseRecordsCsv('').problems[0]?.message).toContain('空的')
  })

  it('splitCsvLine 處理雙引號跳脫', () => {
    expect(splitCsvLine('a,"b""c",d')).toEqual(['a', 'b"c', 'd'])
  })
})
