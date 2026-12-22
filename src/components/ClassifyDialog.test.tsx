// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RuleDetailDto } from '../api/rules'
import type { StudentRecord } from '../api/records'

const getRuleSelection = vi.fn()
const loadRecords = vi.fn()
const applyAssignmentsBulk = vi.fn()

vi.mock('../api/ruleSelection', () => ({ getRuleSelection: (...args: unknown[]) => getRuleSelection(...args) }))
vi.mock('../api/records', () => ({ loadRecords: (...args: unknown[]) => loadRecords(...args) }))
vi.mock('../api/progress', () => ({ applyAssignmentsBulk: (...args: unknown[]) => applyAssignmentsBulk(...args) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { ClassifyDialog } from './ClassifyDialog'

const definition = {
  schemaVersion: '2.0' as const,
  name: '測試通識規則',
  school: '測試大學',
  totalCredits: 12,
  passingScore: 60,
  typeMap: { 通識: 'CE', 必修: 'REQ' },
  categories: [
    { id: 'CE', name: '共同教育', minCredits: 4 },
    { id: 'REQ', name: '系訂必修', minCredits: 6 },
    { id: 'ELE', name: '選修', minCredits: 2 },
  ],
  checklist: [],
  advanced: {
    subCategories: [
      { id: 'domainSociety', name: '社會脈動', parent: 'CE', minCredits: 0, maxCredits: 4, tags: ['domainSociety'] },
    ],
    classify: [{ match: { attr: 'type:通識' }, to: 'CE', tags: ['general'] }],
  },
}

const ruleDetail: RuleDetailDto = {
  id: 'usr-copy',
  name: definition.name,
  school: definition.school,
  totalCredits: definition.totalCredits,
  passingScore: definition.passingScore,
  categoryCount: definition.categories.length,
  checklistCount: 0,
  status: 'published',
  visibility: 'private',
  ownerId: 'u1',
  ownerEmail: 'student@example.edu',
  isOfficial: false,
  isCopy: true,
  baseRuleId: 'official',
  baseRuleName: '官方規則',
  contentHash: 'sha256:x',
  testCaseCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  publishedAt: '2026-01-01T00:00:00Z',
  definition,
  testCases: [],
}

function record(overrides: Partial<StudentRecord> & Pick<StudentRecord, 'key' | 'name'>): StudentRecord {
  return {
    code: null,
    credits: 2,
    status: 'passed',
    storedStatus: 'passed',
    term: '114-1',
    score: 85,
    grade: null,
    type: '通識',
    outcome: 'numeric',
    source: 'manual',
    syncedAt: null,
    ...overrides,
  }
}

const records = [
  record({ key: 'B9M01ZKU', code: 'B9M01ZKU', name: '社會企業經營與行銷〈全球〉' }),
  record({ key: '程式設計', name: '程式設計', code: null, type: '必修' }),
]

beforeEach(() => {
  getRuleSelection.mockResolvedValue({ selected: ruleDetail, available: [] })
  loadRecords.mockResolvedValue({
    records,
    passingScore: 60,
    passingScoreSource: 'rule',
    selectedRuleId: 'usr-copy',
    selectedRuleName: definition.name,
    dataSyncedAt: null,
  })
  applyAssignmentsBulk.mockResolvedValue({
    applied: 1,
    items: [{ key: 'B9M01ZKU', categoryId: 'CE', tags: ['domainSociety'] }],
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ClassifyDialog', () => {
  it('載入目前規則與課程，提示詞包含完整分類、子分類、可用標籤與線索', async () => {
    render(<ClassifyDialog open onOpenChange={vi.fn()} />)
    expect(await screen.findByLabelText(/提示詞（2 門課程）/)).toBeInTheDocument()
    const prompt = (screen.getByLabelText(/提示詞（2 門課程）/) as HTMLTextAreaElement).value
    expect(prompt).toContain('共同教育')
    expect(prompt).toContain('系訂必修')
    expect(prompt).toContain('## 子分類')
    expect(prompt).toContain('domainSociety｜社會脈動')
    expect(prompt).toContain('## 可用標籤')
    expect(prompt).toContain('## 分類線索')
    expect(prompt).toContain('type:通識')
    expect(prompt).toContain('B9M01ZKU | B9M01ZKU | 社會企業經營與行銷〈全球〉 | 2 學分')
    expect(prompt).toContain('選別=通識')
    expect(screen.getByText('AI 產生，未經官方驗證')).toBeInTheDocument()
  })

  it('驗證分類結果：拒絕不存在分類，合法結果可預覽並批次寫入 assignments', async () => {
    const user = userEvent.setup()
    const onApplied = vi.fn()
    const onOpenChange = vi.fn()
    render(<ClassifyDialog open onOpenChange={onOpenChange} onApplied={onApplied} />)
    await screen.findByLabelText(/提示詞（2 門課程）/)

    const invalid = '{"schema":"unidays.classify/v1","items":[{"key":"B9M01ZKU","categoryId":"NOT_EXIST","tags":[]}]}'
    fireEvent.change(screen.getByLabelText('貼上 AI 回覆的 JSON'), { target: { value: invalid } })
    await user.click(screen.getByRole('button', { name: '驗證預覽' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('分類 NOT_EXIST 不存在於目前規則')
    expect(screen.getByRole('button', { name: '匯入分類' })).toBeDisabled()

    const valid = '```json\n{"schema":"unidays.classify/v1","items":[{"key":"B9M01ZKU","categoryId":"CE","tags":["domainSociety"]},{"key":"UNKNOWN","categoryId":"ELE","tags":[]}]}\n```'
    fireEvent.change(screen.getByLabelText('貼上 AI 回覆的 JSON'), { target: { value: valid } })
    await user.click(screen.getByRole('button', { name: '驗證預覽' }))
    expect(await screen.findByText(/以下 key 不在目前課程清單中/)).toHaveTextContent('UNKNOWN')
    expect(screen.getByText(/標籤 domainSociety/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '匯入分類' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: '匯入分類' }))
    await waitFor(() =>
      expect(applyAssignmentsBulk).toHaveBeenCalledWith([
        { key: 'B9M01ZKU', categoryId: 'CE', tags: ['domainSociety'] },
      ]),
    )
    expect(onApplied).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('尚未選定規則時顯示提示且不能驗證', async () => {
    getRuleSelection.mockResolvedValue({ selected: null, available: [] })
    render(<ClassifyDialog open onOpenChange={vi.fn()} />)
    expect(await screen.findByText('請先選擇畢業規則，才能使用課程分類。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '驗證預覽' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '匯入分類' })).toBeDisabled()
  })
})
