import { describe, expect, it } from 'vitest'
import { buildImportPrompt } from './prompt'

describe('AI 匯入提示詞', () => {
  it('帶入學校與學期，並要求先問再猜', () => {
    const prompt = buildImportPrompt({ kind: 'records', school: '國立臺灣海洋大學', term: '115-1' })
    expect(prompt).toContain('學校：國立臺灣海洋大學')
    expect(prompt).toContain('學期：115-1')
    expect(prompt).toContain('不確定就先問我')
    expect(prompt).toContain('unidays.import/v1')
  })

  it('課表與成績單用不同說法，未指定時不捏造', () => {
    const plan = buildImportPrompt({ kind: 'plan' })
    expect(plan).toContain('課表')
    expect(plan).toContain('學校：（未指定）')
    const records = buildImportPrompt({ kind: 'records' })
    expect(records).toContain('成績單')
  })

  it('輸出穩定，可作為合約快照', () => {
    expect(buildImportPrompt({ kind: 'records', term: '115-1' })).toBe(
      buildImportPrompt({ kind: 'records', term: '115-1' }),
    )
  })
})
