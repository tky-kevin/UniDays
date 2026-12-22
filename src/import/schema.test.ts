import { describe, expect, it } from 'vitest'
import { MAX_IMPORT_ITEMS, extractJsonText, parseImportPayload } from './schema'

function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 'unidays.import/v1',
    kind: 'records',
    school: null,
    term: '115-1',
    items: [
      {
        courseCode: 'B5711M97',
        courseName: '微積分',
        credits: 3,
        score: 85,
        category: null,
        sectionId: null,
        instructors: ['許玉平'],
        slots: [{ weekday: 2, periodCode: '11', room: null }],
        status: 'passed',
      },
    ],
    warnings: [],
    ...overrides,
  })
}

describe('unidays.import/v1 驗證', () => {
  it('接受合法 payload 並正規化欄位', () => {
    const result = parseImportPayload(payload())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.term).toBe('115-1')
    expect(result.data.items[0]?.courseCode).toBe('B5711M97')
    expect(result.data.items[0]?.status).toBe('passed')
  })

  it('從 AI 回覆中取最後一個 JSON code block', () => {
    const text = ['說明', '```json', '{"old":true}', '```', '再來', '```json', payload(), '```', '摘要'].join('\n')
    expect(extractJsonText(text)).toContain('unidays.import/v1')
    const result = parseImportPayload(text)
    expect(result.ok).toBe(true)
  })

  it('不是 JSON 時回報問題', () => {
    const result = parseImportPayload('這不是 JSON')
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems[0]?.message).toContain('不是合法的 JSON')
  })

  it('schema 版本不對就拒絕', () => {
    const result = parseImportPayload(payload({ schema: 'unidays.import/v0' }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems[0]?.field).toBe('schema')
  })

  it('kind 不合法就拒絕', () => {
    const result = parseImportPayload(payload({ kind: 'grades' }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems[0]?.field).toBe('kind')
  })

  it('逐筆回報錯誤，帶筆數與欄位', () => {
    const bad = payload({
      items: [
        { courseName: '微積分', credits: 3 },
        { courseName: '', credits: 3 },
        { courseName: '物理', credits: -1 },
        { courseName: '化學', credits: 2, score: 120 },
      ],
    })
    const result = parseImportPayload(bad)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems).toContainEqual({ item: 2, field: 'courseName', message: '缺少課名' })
    expect(result.problems).toContainEqual({ item: 3, field: 'credits', message: '學分不能是負數' })
    expect(result.problems).toContainEqual({ item: 4, field: 'score', message: '成績必須在 0–100' })
  })

  it('status 缺省為 unknown，不猜', () => {
    const result = parseImportPayload(payload({ items: [{ courseName: '物理', credits: 2 }] }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.items[0]?.status).toBe('unknown')
  })

  it('接受 failed 狀態並保留，不轉成 unknown', () => {
    const result = parseImportPayload(payload({ items: [{ courseName: '物理', credits: 3, score: 55, status: 'failed' }] }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.items[0]?.status).toBe('failed')
  })

  it('拒絕超過上限的批次', () => {
    const items = Array.from({ length: MAX_IMPORT_ITEMS + 1 }, () => ({ courseName: '課', credits: 1 }))
    const result = parseImportPayload(payload({ items }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems[0]?.message).toContain('一次最多')
  })
})

describe('unidays.import/v1 學期驗證', () => {
  it('接受上／下／暑／寒學期代碼', () => {
    for (const term of ['115-1', '115-2', '115-3', '115-4']) {
      expect(parseImportPayload(payload({ term })).ok, term).toBe(true)
    }
    expect(parseImportPayload(payload({ term: null })).ok).toBe(true)
  })

  it('拒絕非法學期並指出 term 欄位', () => {
    const result = parseImportPayload(payload({ term: '1151' }))
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems[0]).toMatchObject({ field: 'term' })
  })
})
