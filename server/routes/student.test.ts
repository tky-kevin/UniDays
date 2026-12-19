import { describe, expect, it } from 'vitest'
import {
  effectiveRecord,
  findRequirement,
  isValidRecordKey,
  parseConditionOverride,
  parseManualRecord,
  parseRecordPatch,
} from './student.js'
import type { RecordOverrideRow, StudentRecordRow } from './student.js'
import type { RuleBundle } from '../../src/engine/ruleEngine.js'

const row = (overrides: Partial<StudentRecordRow> = {}): StudentRecordRow => ({
  record_key: 'ais:1',
  course_code: 'CS101',
  course_name: '程式設計',
  credits: '3.0',
  category: 'REQ',
  status: 'passed',
  tags: ['core'],
  owner: 'own',
  term: '113-1',
  synced_at: new Date('2026-11-17T04:00:00+08:00'),
  ...overrides,
})

const override = (field: string, value: string): RecordOverrideRow => ({
  record_key: 'ais:1',
  field,
  value,
})

describe('student：有效紀錄與個人修正', () => {
  it('沒有修正時回傳 AIS 原始值，source=ais', () => {
    const result = effectiveRecord(row(), [])
    expect(result.credits).toBe(3)
    expect(result.category).toBe('REQ')
    expect(result.status).toBe('passed')
    expect(result.source).toBe('ais')
    expect(result.overridden).toEqual([])
    expect(result.original.credits).toBe(3)
  })

  it('修正覆蓋學分、分類與狀態，原始值保留', () => {
    const result = effectiveRecord(row(), [override('credits', '2'), override('category', 'ELE'), override('status', 'transfer')])
    expect(result.credits).toBe(2)
    expect(result.category).toBe('ELE')
    expect(result.status).toBe('transfer')
    expect(result.overridden).toEqual(['category', 'credits', 'status'])
    expect(result.original.credits).toBe(3)
    expect(result.original.status).toBe('passed')
  })

  it('課名修正使用 DB 欄位 course_name', () => {
    const result = effectiveRecord(row(), [override('course_name', '資料結構')])
    expect(result.courseName).toBe('資料結構')
    expect(result.overridden).toEqual(['course_name'])
  })

  it('manual: 前綴視為個人新增；excluded 可作為狀態', () => {
    const result = effectiveRecord(row({ record_key: 'manual:abc', status: 'passed' }), [
      { record_key: 'manual:abc', field: 'status', value: 'excluded' },
    ])
    expect(result.source).toBe('manual')
    expect(result.status).toBe('excluded')
  })

  it('dev- 前綴視為種子示範，不冒充 AIS', () => {
    const result = effectiveRecord(row({ record_key: 'dev-07' }), [])
    expect(result.source).toBe('seed')
  })
})

describe('student：PATCH 驗證', () => {
  it('接受合法欄位並四捨五入到一位小數', () => {
    const result = parseRecordPatch({ credits: 2.26, category: 'ELE', status: 'excluded', courseName: ' 資料結構 ' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual({ credits: 2.3, category: 'ELE', status: 'excluded', courseName: '資料結構' })
    }
  })

  it('拒絕未知欄位與非法值，且不部分儲存', () => {
    const unknown = parseRecordPatch({ foo: 1 })
    expect(unknown.ok).toBe(false)

    const invalid = parseRecordPatch({ credits: -1, category: 'NOPE', status: 'done' })
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) expect(invalid.problems.map((problem) => problem.field).sort()).toEqual(['category', 'credits', 'status'])
  })

  it('空物件不是有效修正', () => {
    expect(parseRecordPatch({}).ok).toBe(false)
  })
})

describe('student：新增個人紀錄', () => {
  it('課程代碼、學分、狀態必填，分類預設 unknown', () => {
    const result = parseManualRecord({ courseCode: 'CS999', credits: 2, status: 'transfer' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.category).toBe('unknown')
      expect(result.value.courseName).toBeNull()
    }
  })

  it('缺學分或狀態時回報對應欄位', () => {
    const result = parseManualRecord({ courseCode: 'CS999' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems.map((problem) => problem.field).sort()).toEqual(['credits', 'status'])
  })
})

describe('student：條件覆蓋驗證', () => {
  it('只接受 met／notMet／unknown 與合法 bundleId', () => {
    expect(parseConditionOverride({ bundleId: 'cse-113-day', state: 'met' }).ok).toBe(true)
    expect(parseConditionOverride({ bundleId: 'CSE', state: 'met' }).ok).toBe(false)
    expect(parseConditionOverride({ bundleId: 'cse-113-day', state: 'passed' }).ok).toBe(false)
  })

  it('找得到巢狀條件，並保留 kind 與 statusKey', () => {
    const bundle = {
      schemaVersion: '1.0',
      bundleId: 'cse-113-day',
      allocation: {},
      requirements: [
        {
          id: 'R99',
          kind: 'and',
          children: [{ id: 'R15', kind: 'status', statusKey: 'englishThreshold' }],
        },
      ],
    } as unknown as RuleBundle
    expect(findRequirement(bundle, 'R99')).toEqual({ kind: 'and' })
    expect(findRequirement(bundle, 'R15')).toEqual({ kind: 'status', statusKey: 'englishThreshold' })
    expect(findRequirement(bundle, 'NOPE')).toBeNull()
  })

  it('recordKey 不得為空或含控制字元', () => {
    expect(isValidRecordKey('ais:123')).toBe(true)
    expect(isValidRecordKey('')).toBe(false)
    expect(isValidRecordKey('a\nb')).toBe(false)
  })
})
