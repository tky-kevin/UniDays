// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { evaluate } from '../rules/engine'
import type { RuleDefinition } from '../rules/types'
import type { ProgressData } from '../api/progress'

const loadProgress = vi.fn()
const loadAssignments = vi.fn()
const getRuleSelection = vi.fn()
const listPlans = vi.fn()
const setAssignment = vi.fn(async (..._args: unknown[]) => ({ item: null, items: [] }))

vi.mock('../api/progress', () => ({
  loadProgress: (...args: unknown[]) => loadProgress(...args),
  loadAssignments: (...args: unknown[]) => loadAssignments(...args),
  setAssignment: (...args: unknown[]) => setAssignment(...args),
  setChecklistState: vi.fn(async () => ({ itemId: 'conduct', state: 'done' })),
  clearChecklistState: vi.fn(async () => ({ itemId: 'conduct', restored: true })),
}))
vi.mock('../api/ruleSelection', () => ({
  getRuleSelection: (...args: unknown[]) => getRuleSelection(...args),
  setRuleSelection: vi.fn(),
}))
vi.mock('../api/plan', () => ({ listPlans: (...args: unknown[]) => listPlans(...args) }))
vi.mock('../api/rules', () => ({ updateRule: vi.fn() }))
vi.mock('../components/SyncDialog', () => ({ SyncDialog: () => null }))

import ProgressPage from './ProgressPage'

const rule: RuleDefinition = {
  schemaVersion: '2.0',
  name: '測試畢業規則',
  school: '測試大學',
  totalCredits: 10,
  passingScore: 60,
  typeMap: {},
  categories: [
    { id: 'CE', name: '共同教育', minCredits: 0 },
    { id: 'REQ', name: '必修', minCredits: 6 },
    { id: 'ELE', name: '選修', minCredits: 4 },
  ],
  checklist: [
    { id: 'conduct', label: '操行' },
    { id: 'swim', label: '游泳' },
  ],
  advanced: {
    classify: [
      { match: { nameContains: '游泳' }, to: 'ELE' },
      { match: { nameContains: '人文探索' }, to: 'CE', tags: ['general', 'domainHuman'] },
    ],
    subCategories: [
      { id: 'domainHuman', name: '人文探索', parent: 'CE', minCredits: 0, maxCredits: 4, tags: ['domainHuman'] },
    ],
    derive: [{ checklistId: 'swim', rule: { type: 'exists', match: { nameContains: '游泳' } } }],
    requirements: [{ id: 'req', label: '指定必修', courses: ['游泳', '資訊專題討論'] }],
  },
}

function fixture(): ProgressData {
  const result = evaluate(
    rule,
    [
      { recordKey: 'r1', name: '程式設計', credits: 3, status: 'passed', score: 90, outcome: 'numeric' },
      { recordKey: 'r2', name: '游泳', credits: 2, status: 'passed', score: null },
      { recordKey: 'r3', name: '未分類課', credits: 1, status: 'passed', score: 80, outcome: 'numeric' },
      { recordKey: 'r4', name: '書法【人文探索】', credits: 2, status: 'passed', score: 85, outcome: 'numeric' },
    ],
    { scenario: 'inProgress', checklistStates: { conduct: { state: 'pending' } } },
  )
  return {
    selectedRule: {
      id: 'usr-copy',
      name: rule.name,
      school: rule.school ?? null,
      totalCredits: rule.totalCredits,
      passingScore: rule.passingScore,
      categoryCount: rule.categories.length,
      checklistCount: rule.checklist.length,
      status: 'published',
      visibility: 'private',
      ownerId: 'u1',
      ownerEmail: 'student@example.edu',
      isOfficial: false,
      isCopy: true,
      baseRuleId: 'official',
      baseRuleName: '官方原始規則',
      contentHash: 'sha256:x',
      testCaseCount: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      publishedAt: '2026-01-01T00:00:00Z',
      definition: rule,
      testCases: [],
      sourceKind: 'copy',
    },
    result,
    narrative: null,
    recordCount: 3,
    dataSyncedAt: null,
    planId: null,
    plan: null,
  }
}

beforeEach(() => {
  loadProgress.mockResolvedValue(fixture())
  loadAssignments.mockResolvedValue({ items: [] })
  getRuleSelection.mockResolvedValue({ selected: fixture().selectedRule, available: [] })
  listPlans.mockResolvedValue({ plans: [] })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ProgressPage', () => {
  it('顯示統一引擎結果、四段摘要、待分類提示與 checklist 恢復自動', async () => {
    render(<ProgressPage />)
    expect(await screen.findByText('測試畢業規則')).toBeInTheDocument()
    expect(screen.getByText(/個人副本（源自 官方原始規則）/)).toBeInTheDocument()
    expect(screen.getByText('已得')).toBeInTheDocument()
    expect(screen.getByText('修課中')).toBeInTheDocument()
    expect(screen.getByText('尚缺')).toBeInTheDocument()
    // 無規劃時不顯示「規劃中」摘要卡
    expect(screen.queryByText('規劃中')).toBeNull()
    expect(screen.getByText(/待分類 4 學分（2 門）/)).toBeInTheDocument()
    expect(screen.getByText('操行')).toBeInTheDocument()
    expect(screen.getByText('子分類：人文探索')).toBeInTheDocument()
    expect(screen.getByText('已計 2／無最低（上限 4）')).toBeInTheDocument()
    expect(screen.getByText('缺少：資訊專題討論')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '恢復自動' })).toBeInTheDocument()
    await waitFor(() => expect(loadProgress).toHaveBeenCalled())
    // 分類列可直接編輯目標
    expect(screen.getByLabelText('必修 目標學分')).toBeInTheDocument()
  })

  it('可手動指定課程的領域／標籤', async () => {
    const user = userEvent.setup()
    render(<ProgressPage />)
    await screen.findByText('測試畢業規則')
    await user.click(screen.getByRole('tab', { name: '課程與分類' }))
    await user.click(await screen.findByRole('button', { name: '未分類課 領域標籤' }))
    const checkbox = await screen.findByRole('checkbox', { name: '人文探索' })
    expect(checkbox).not.toBeChecked()
    await user.click(checkbox)
    await waitFor(() =>
      expect(setAssignment).toHaveBeenCalledWith({ key: '未分類課', categoryId: null, tags: ['domainHuman'] }),
    )
  })

  it('課程與分類是獨立分頁；按「前往分類」會切到該分頁', async () => {
    const user = userEvent.setup()
    render(<ProgressPage />)
    await screen.findByText('測試畢業規則')
    expect(screen.queryByLabelText('搜尋課程')).toBeNull()
    await user.click(screen.getByRole('button', { name: '前往分類' }))
    expect(await screen.findByLabelText('搜尋課程')).toBeInTheDocument()
    expect(screen.getByText('顯示 4／4 筆課程')).toBeInTheDocument()
  })

  it('修改後重新載入進度時保留目前內容、不顯示載入中（不捲回頁面頂部）', async () => {
    const user = userEvent.setup()
    render(<ProgressPage />)
    await screen.findByText('測試畢業規則')
    expect(loadProgress).toHaveBeenCalledTimes(1)
    const deferred: { resolve?: (value: ProgressData) => void } = {}
    loadProgress.mockImplementationOnce(
      () =>
        new Promise<ProgressData>((resolve) => {
          deferred.resolve = resolve
        }),
    )
    await user.click(screen.getByRole('tab', { name: '課程與分類' }))
    await user.click(await screen.findByRole('button', { name: '未分類課 領域標籤' }))
    const checkbox = await screen.findByRole('checkbox', { name: '人文探索' })
    await user.click(checkbox)
    await waitFor(() => expect(loadProgress).toHaveBeenCalledTimes(2))
    // 重新載入尚未完成時，頁面內容仍在、不切換成「載入中…」
    expect(screen.queryByText('載入中…')).toBeNull()
    expect(screen.getByLabelText('搜尋課程')).toBeInTheDocument()
    deferred.resolve?.(fixture())
    await waitFor(() => expect(screen.getByLabelText('搜尋課程')).toBeInTheDocument())
  })

  it('進度總覽可切換 已完成／包含修課中／包含規劃 視角', async () => {
    const user = userEvent.setup()
    const { container } = render(<ProgressPage />)
    await screen.findByText('測試畢業規則')
    await waitFor(() => expect(loadProgress).toHaveBeenCalledWith(expect.objectContaining({ scenario: 'inProgress' })))
    const toggle = (label: string) =>
      [...container.querySelectorAll('[data-slot="toggle-group-item"]')].find((el) => el.textContent === label) as HTMLElement

    loadProgress.mockClear()
    await user.click(toggle('已完成'))
    await waitFor(() => expect(loadProgress).toHaveBeenCalledWith(expect.objectContaining({ scenario: 'completed' })))

    loadProgress.mockClear()
    await user.click(toggle('包含規劃'))
    await waitFor(() => expect(loadProgress).toHaveBeenCalledWith(expect.objectContaining({ scenario: 'planned' })))
  })
})
