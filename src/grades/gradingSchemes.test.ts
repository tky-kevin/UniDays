import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GRADING_SCHEME,
  GRADING_SCHEME_PRESETS,
  cloneGradingScheme,
  gradeBandFor,
  normalizeGradingSchemeState,
  schemeNotes,
  validateGradingScheme,
} from './gradingSchemes'

describe('計分規定', () => {
  it('內建範本都有唯一 id、完整等第區間且通過驗證', () => {
    const ids = new Set<string>()
    for (const scheme of GRADING_SCHEME_PRESETS) {
      expect(ids.has(scheme.id)).toBe(false)
      ids.add(scheme.id)
      expect(scheme.builtin).toBe(true)
      expect(validateGradingScheme(scheme)).toEqual([])
    }
    expect(validateGradingScheme(DEFAULT_GRADING_SCHEME)).toEqual([])
  })

  it('驗證自訂等第：空白名稱、重複等第、超出範圍與績點', () => {
    const bad = cloneGradingScheme(DEFAULT_GRADING_SCHEME)
    bad.name = ' '
    bad.bands = [
      { min: 80, max: 101, letter: 'A', label: 'A', points: 6 },
      { min: 0, max: 79, letter: 'A', label: 'A', points: 0 },
      { min: 70, max: 60, letter: 'B', label: '', points: -1 },
    ]
    const problems = validateGradingScheme(bad)
    expect(problems).toContain('請填寫範本名稱。')
    expect(problems.join('\n')).toContain('等第名稱「A」重複。')
    expect(problems.join('\n')).toContain('分數範圍需在 0–100 內')
    expect(problems.join('\n')).toContain('績點必須是 0–5')
    expect(problems.join('\n')).toContain('缺少名稱')
  })

  it('gradeBandFor 依分數取得等第與績點，邊界包含上下限', () => {
    expect(gradeBandFor(100, DEFAULT_GRADING_SCHEME.bands)?.letter).toBe('A')
    expect(gradeBandFor(80, DEFAULT_GRADING_SCHEME.bands)?.points).toBe(4)
    expect(gradeBandFor(79, DEFAULT_GRADING_SCHEME.bands)?.letter).toBe('B')
    expect(gradeBandFor(59, DEFAULT_GRADING_SCHEME.bands)?.letter).toBe('F')
    expect(gradeBandFor(120, DEFAULT_GRADING_SCHEME.bands)).toBeNull()
  })

  it('notes 明確說明 bands 不決定及格線', () => {
    expect(schemeNotes(DEFAULT_GRADING_SCHEME).join('\n')).toContain('及格與取得學分依目前套用畢業規則的 passingScore')
  })

  it('normalizeGradingSchemeState 遷移舊版缺少 points 與 passScore 的設定', () => {
    const normalized = normalizeGradingSchemeState({
      selectedId: 'custom-old',
      custom: [
        {
          id: 'custom-old',
          name: '舊自訂',
          passScore: 70,
          maxScore: 100,
          bands: [
            { min: 80, max: 100, letter: 'A', label: 'A' },
            { min: 60, max: 79, letter: 'B', label: 'B' },
            { min: 0, max: 59, letter: 'F', label: 'F' },
          ],
        },
      ],
    })
    expect(normalized?.selected.id).toBe('custom-old')
    expect(normalized?.selected.bands.map((band) => band.points)).toEqual([4, 3, 0])
    expect('passScore' in (normalized?.selected ?? {})).toBe(false)
    expect(normalizeGradingSchemeState({ selectedId: 'unknown', custom: [] })).toBeNull()
    expect(normalizeGradingSchemeState(null)).toBeNull()
  })
})
