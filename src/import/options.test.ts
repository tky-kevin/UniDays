import { describe, expect, it } from 'vitest'
import {
  AI_TARGETS,
  IMPORT_PRIVACY_NOTE,
  buildAiLaunch,
  describeImportChannels,
  selectEntriesForImport,
} from './options'
import type { PreviewEntry } from './preview'

describe('匯入三選項', () => {
  it('沒有 AIS 時，手動與貼上仍永遠可用', () => {
    const cards = describeImportChannels({ aisAvailable: false })
    expect(cards.map((card) => card.id)).toEqual(['manual', 'paste', 'ais'])
    expect(cards.filter((card) => card.available).map((card) => card.id)).toEqual(['manual', 'paste'])
    expect(cards.find((card) => card.id === 'ais')?.unavailableReason).toBe('尚未設定海大教務系統（AIS）')
  })

  it('AIS 就緒時三個都可用，並使用自訂的不可用原因', () => {
    const ready = describeImportChannels({ aisAvailable: true })
    expect(ready.every((card) => card.available && card.unavailableReason === null)).toBe(true)
    const custom = describeImportChannels({ aisAvailable: false, aisUnavailableReason: '範例大學不使用 AIS' })
    expect(custom.find((card) => card.id === 'ais')?.unavailableReason).toBe('範例大學不使用 AIS')
  })

  it('隱私說明明確：原始檔案不進本系統', () => {
    expect(IMPORT_PRIVACY_NOTE).toContain('只接收你貼回的 JSON')
  })
})

describe('AI 啟動器', () => {
  it('ChatGPT 與 Claude 提供預填提示詞的連結', () => {
    const chatgpt = buildAiLaunch('chatgpt', { kind: 'records', term: '115-1' })
    expect(chatgpt.launchUrl?.startsWith('https://chatgpt.com/?q=')).toBe(true)
    expect(decodeURIComponent(chatgpt.launchUrl ?? '')).toContain('unidays.import/v1')
    expect(chatgpt.copyText).toContain('學期：115-1')
    expect(chatgpt.note).toContain('手機 app')
    const claude = buildAiLaunch('claude', { kind: 'plan' })
    expect(claude.launchUrl?.startsWith('https://claude.ai/new?q=')).toBe(true)
  })

  it('Gemini 只開頁面、不假裝能預填；其他助理沒有連結但仍有複製文字', () => {
    const gemini = buildAiLaunch('gemini', { kind: 'records' })
    expect(gemini.launchUrl).toBe('https://gemini.google.com/app')
    expect(gemini.note).toContain('不支援')
    expect(gemini.copyText).toContain('不確定就先問我')
    const other = buildAiLaunch('other', { kind: 'records' })
    expect(other.launchUrl).toBeNull()
    expect(other.copyText.length).toBeGreaterThan(0)
    expect(AI_TARGETS.map((target) => target.id)).toEqual(['chatgpt', 'claude', 'gemini', 'other'])
  })
})

describe('勾選匯入項目', () => {
  const base = { reason: null }
  const entries: PreviewEntry[] = [
    { index: 0, action: 'add', item: {} as PreviewEntry['item'], ...base },
    { index: 1, action: 'duplicate', item: {} as PreviewEntry['item'], reason: '已存在' },
    { index: 2, action: 'update', item: {} as PreviewEntry['item'], reason: '成績變更' },
    { index: 3, action: 'invalid', item: {} as PreviewEntry['item'], reason: '缺少課名' },
  ]

  it('只收 add/update、忽略 duplicate/invalid 與不存在的 index', () => {
    expect(selectEntriesForImport(entries, [2, 0, 1, 3, 99, 2]).map((entry) => entry.index)).toEqual([0, 2])
  })

  it('沒有勾選時回空陣列', () => {
    expect(selectEntriesForImport(entries, [])).toEqual([])
  })
})
