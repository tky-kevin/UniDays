import { describe, expect, it } from 'vitest'
import { buildClassificationPrompt, buildRuleGenerationPrompt, buildTranscriptPrompt, AI_UNVERIFIED_LABEL } from './aiPrompts'
import { parseClassificationResult } from './classify'
import { autoColumnMapping, buildPayloadFromMapping, parseDelimited } from './mapping'
import { buildImportPreview } from './preview'

describe('三份 AI 提示詞', () => {
  it('規則提示詞要求 schema 2.0 與白名單，不允許 regex', () => {
    const prompt = buildRuleGenerationPrompt({ school: '測試大學', department: '資工系', entryYear: 115 })
    expect(prompt).toContain('schemaVersion')
    expect(prompt).toContain('passingScore')
    expect(prompt).toContain('advanced')
    expect(prompt).toContain('不允許 regex')
    expect(prompt).toContain('測試大學')
  })

  it('成績單提示詞要求學分必填、不猜並輸出 unidays.import/v1', () => {
    const prompt = buildTranscriptPrompt({ school: '測試大學', term: '115-1' })
    expect(prompt).toContain('unidays.import/v1')
    expect(prompt).toContain('學分')
    expect(prompt).toContain('不要猜')
    expect(prompt).toContain('115-1')
  })

  it('分類提示詞列出主分類、子分類、可用標籤與完整分類線索', () => {
    const prompt = buildClassificationPrompt({
      rule: {
        name: '測試規則',
        categories: [
          { id: 'CE', name: '共同教育', minCredits: 28 },
          { id: 'REQ', name: '必修', minCredits: 10 },
        ],
        typeMap: { 通識: 'CE' },
        advanced: {
          subCategories: [
            { id: 'domainSociety', name: '社會脈動', parent: 'CE', minCredits: 0, maxCredits: 4, tags: ['domainSociety'] },
          ],
          classify: Array.from({ length: 35 }, (_, index) => ({
            match: { nameContains: `課${index}` },
            to: 'CE',
            tags: ['general'],
          })),
        },
      },
      courses: [
        {
          key: 'B1',
          code: 'B1',
          name: '通識課',
          credits: 2,
          type: '通識',
          term: '115-1',
          status: 'passed',
        },
      ],
    })
    expect(prompt).toContain('unidays.classify/v1')
    expect(prompt).toContain('CE｜共同教育')
    expect(prompt).toContain('domainSociety｜社會脈動')
    expect(prompt).toContain('domainSociety（社會脈動）')
    expect(prompt).toContain('通識 → CE（共同教育）')
    expect(prompt).toContain('課34')
    expect(prompt).toContain('general')
    expect(prompt).toContain('B1 | B1 | 通識課 | 2 學分 | 選別=通識 | 學期=115-1 | 原始狀態=passed')
    expect(AI_UNVERIFIED_LABEL).toBe('AI 產生，未經官方驗證')
  })
})

describe('AI 分類結果驗證', () => {
  const rule = {
    categories: [
      { id: 'CE', name: '共同教育', minCredits: 28 },
      { id: 'REQ', name: '必修', minCredits: 10 },
    ],
  }

  it('接受合法分類並忽略未知 key；不存在的分類 id 會拒絕', () => {
    const ok = parseClassificationResult(
      '```json\n{"schema":"unidays.classify/v1","items":[{"key":"B1","categoryId":"CE","tags":["general"]},{"key":"B2","categoryId":null,"tags":[]},{"key":"unknown","categoryId":"CE","tags":[]}]}\n```',
      rule,
      ['B1', 'B2'],
    )
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.items).toEqual([
        { key: 'B1', categoryId: 'CE', tags: ['general'] },
        { key: 'B2', categoryId: null, tags: [] },
      ])
      expect(ok.unknownKeys).toEqual(['unknown'])
    }
    const bad = parseClassificationResult(
      { schema: 'unidays.classify/v1', items: [{ key: 'B1', categoryId: 'NOPE' }] },
      rule,
    )
    expect(bad.ok).toBe(false)
  })
})

describe('通用匯入欄位對應與缺學分', () => {
  const csv = '課號,課名,學分,學期,狀態,分數\nCS101,程式設計,3,115-1,通過,85\nCS102,資料結構,,115-1,修課中,\n'

  it('自動對應中文欄位並解析缺學分為 null', () => {
    const table = parseDelimited(csv)!
    const mapping = autoColumnMapping(table.headers)
    expect(mapping.name).toBe(1)
    expect(mapping.credits).toBe(2)
    const payload = buildPayloadFromMapping(table, mapping)
    expect(payload.items).toHaveLength(2)
    expect(payload.items[0]).toMatchObject({ courseCode: 'CS101', courseName: '程式設計', credits: 3, score: 85, outcome: 'numeric', status: 'passed' })
    expect(payload.items[1]?.credits).toBeNull()
  })

  it('缺學分的預覽標為 invalid 並要求補填，補填後可新增', () => {
    const table = parseDelimited(csv)!
    const mapping = autoColumnMapping(table.headers)
    const payload = buildPayloadFromMapping(table, mapping)
    const preview = buildImportPreview(payload, [])
    expect(preview.counts).toMatchObject({ add: 1, invalid: 1 })
    expect(preview.entries[1]?.reason).toContain('請補填')
    const fixed = {
      ...payload,
      items: payload.items.map((item, index) => (index === 1 ? { ...item, credits: 2 } : item)),
    }
    expect(buildImportPreview(fixed, []).counts).toMatchObject({ add: 2, invalid: 0 })
  })
})
