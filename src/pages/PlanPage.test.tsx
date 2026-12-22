// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { evaluate } from '../rules/engine'
import type { RuleDefinition } from '../rules/types'
import type { ProgressData } from '../api/progress'
import type { CompareResult, PlanDetail, PlanSummary } from '../api/plan'

const navigate = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }))
const loadProgress = vi.fn()
const getRuleSelection = vi.fn()
const listPlans = vi.fn()
const getPlan = vi.fn()
const createPlan = vi.fn()
const updatePlan = vi.fn()
const deletePlan = vi.fn()
const validatePlanItems = vi.fn()
const comparePlans = vi.fn()
const searchCourses = vi.fn()
const getCourse = vi.fn()

vi.mock('wouter', () => ({ useLocation: () => ['/plan', navigate] }))
vi.mock('sonner', () => ({ toast }))
vi.mock('../api/progress', () => ({ loadProgress: (...args: unknown[]) => loadProgress(...args) }))
vi.mock('../api/ruleSelection', () => ({ getRuleSelection: (...args: unknown[]) => getRuleSelection(...args) }))
vi.mock('../api/plan', () => ({
  listPlans: (...args: unknown[]) => listPlans(...args),
  getPlan: (...args: unknown[]) => getPlan(...args),
  createPlan: (...args: unknown[]) => createPlan(...args),
  updatePlan: (...args: unknown[]) => updatePlan(...args),
  deletePlan: (...args: unknown[]) => deletePlan(...args),
  validatePlanItems: (...args: unknown[]) => validatePlanItems(...args),
  comparePlans: (...args: unknown[]) => comparePlans(...args),
}))
vi.mock('../api/courses', () => ({
  searchCourses: (...args: unknown[]) => searchCourses(...args),
  getCourse: (...args: unknown[]) => getCourse(...args),
}))

import PlanPage from './PlanPage'

const rule: RuleDefinition = {
  schemaVersion: '2.0',
  name: '測試畢業規則',
  school: '測試大學',
  totalCredits: 12,
  passingScore: 60,
  typeMap: { 必修: 'REQ' },
  categories: [
    { id: 'REQ', name: '必修', minCredits: 6 },
    { id: 'ELE', name: '選修', minCredits: 6 },
  ],
  checklist: [],
  advanced: {
    classify: [
      { match: { nameContains: '程式' }, to: 'REQ' },
      { match: { nameContains: '通識' }, to: 'ELE' },
    ],
    termCredits: { min: 9, max: 27 },
  },
}

const ruleDetail: NonNullable<ProgressData['selectedRule']> = {
  id: 'usr-copy',
  name: rule.name,
  school: rule.school ?? null,
  totalCredits: rule.totalCredits,
  passingScore: rule.passingScore,
  categoryCount: rule.categories.length,
  checklistCount: 0,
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
  sourceKind: 'copy' as const,
}

const existingItems: PlanDetail['items'] = [
  {
    id: 'i1',
    sort: 0,
    term: '115-1',
    code: 'CS201',
    name: '演算法',
    credits: 3,
    categoryHint: null,
    offeringId: null,
    sectionId: null,
    instructors: [],
    meetingSlots: [],
    capturedAt: null,
  },
]

const planA: PlanSummary = {
  id: 'plan-a',
  ownerId: 'u1',
  ruleId: 'usr-copy',
  ruleName: rule.name,
  name: '方案 A',
  itemCount: 1,
  totalCredits: 3,
  createdAt: null,
  updatedAt: null,
}
const planB: PlanSummary = { ...planA, id: 'plan-b', name: '方案 B', itemCount: 2, totalCredits: 6 }

function planDetail(id: string, name: string, items: PlanDetail['items']): PlanDetail {
  return {
    id,
    ownerId: 'u1',
    ruleId: 'usr-copy',
    ruleName: rule.name,
    name,
    createdAt: null,
    updatedAt: null,
    items,
  }
}

function progressFixture(planId: string, name: string, items: PlanDetail['items']): ProgressData {
  const result = evaluate(
    rule,
    [
      { recordKey: 'r1', code: 'CS101', name: '程式設計', credits: 3, status: 'passed', score: 90, outcome: 'numeric' },
      { recordKey: 'r2', name: '通識一', credits: 3, status: 'passed', score: 85, outcome: 'numeric' },
    ],
    { scenario: 'planned', plan: items },
  )
  return {
    selectedRule: ruleDetail,
    result,
    narrative: null,
    recordCount: 2,
    dataSyncedAt: null,
    planId,
    plan: { id: planId, name, ruleId: 'usr-copy', updatedAt: null },
  }
}

const compareResult: CompareResult = {
  left: {
    plan: planDetail('plan-a', '方案 A', existingItems),
    rule: ruleDetail,
    result: progressFixture('plan-a', '方案 A', existingItems).result!,
  },
  right: {
    plan: planDetail('plan-b', '方案 B', []),
    rule: ruleDetail,
    result: progressFixture('plan-b', '方案 B', []).result!,
  },
  compare: {
    totalGapLeft: 6,
    totalGapRight: 0,
    totalDelta: -6,
    categories: [{ id: 'REQ', name: '必修', gapLeft: 3, gapRight: 0, delta: -3 }],
  },
}

beforeEach(() => {
  getRuleSelection.mockResolvedValue({ selected: ruleDetail, available: [] })
  loadProgress.mockResolvedValue(progressFixture('plan-a', '方案 A', existingItems))
  listPlans.mockResolvedValue({ plans: [planA, planB] })
  getPlan.mockImplementation(async (id: string) =>
    id === 'plan-b'
      ? { plan: planDetail('plan-b', '方案 B', []) }
      : { plan: planDetail('plan-a', '方案 A', existingItems) },
  )
  createPlan.mockResolvedValue({ plan: planDetail('plan-c', '規劃 3', []) })
  updatePlan.mockImplementation(async (id: string, input: { name: string; items: PlanDetail['items'] }) => ({
    plan: planDetail(
      id,
      input.name,
      (input.items ?? []).map((item, index) => ({ ...item, id: item.id ?? `saved-${index}`, sort: index })),
    ),
  }))
  deletePlan.mockResolvedValue({ deleted: true, id: 'plan-a' })
  validatePlanItems.mockResolvedValue({
    available: false,
    note: '目前沒有課程主檔（開課、先修資料）；已檢查每學期學分並發現問題。',
    checks: [
      {
        id: 'termCredits:115-1',
        kind: 'termCredits',
        ok: false,
        message: '學期 115-1 規劃 3 學分，需至少 9 學分。',
      },
    ],
  })
  comparePlans.mockResolvedValue(compareResult)
  searchCourses.mockResolvedValue({
    items: [
      {
        courseCode: 'B01012YN',
        courseName: '微積分',
        courseNameEn: null,
        credits: 3,
        hours: 3,
        department: '共同教育',
        departmentId: null,
        requirementKind: '必修',
        primaryArea: null,
        secondaryArea: null,
        curriculumAttribute: null,
        offeringCount: 1,
        latestTerm: '115-2',
        offeredTerms: ['115-2'],
      },
    ],
    nextCursor: null,
  })
  getCourse.mockResolvedValue({
    course: {
      courseCode: 'B01012YN',
      courseName: '微積分',
      courseNameEn: null,
      credits: 3,
      hours: 3,
      department: '共同教育',
      departmentId: null,
      requirementKind: '必修',
      primaryArea: null,
      secondaryArea: null,
      curriculumAttribute: null,
      offeringCount: 1,
      latestTerm: '115-2',
      offeredTerms: ['115-2'],
      description: null,
      prerequisitesTextZh: null,
      prerequisitesTextEn: null,
      sustainableGoals: [],
      featureDomains: [],
    },
    offerings: [
      {
        offeringId: 'off-1',
        term: '115-2',
        section: '01',
        instructors: ['王老師'],
        meetingSlots: [{ weekday: 1, periodCode: '1-2', room: 'A101' }],
        scheduleStatus: 'normal',
        classroom: 'A101',
        distanceLearning: false,
      },
    ],
    prerequisites: null,
    aliases: [],
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('PlanPage', () => {
  it('未選規則時顯示先選規則引導，可前往畢業進度', async () => {
    getRuleSelection.mockResolvedValue({ selected: null, available: [] })
    loadProgress.mockResolvedValue({ ...progressFixture('plan-a', '方案 A', existingItems), recordCount: 0 })
    const user = userEvent.setup()
    render(<PlanPage />)
    expect(await screen.findByText('先選擇畢業規則')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '前往畢業進度' }))
    expect(navigate).toHaveBeenCalledWith('/')
  })

  it('沒有修課紀錄時顯示先匯入修課紀錄引導', async () => {
    loadProgress.mockResolvedValue({ ...progressFixture('plan-a', '方案 A', existingItems), recordCount: 0 })
    render(<PlanPage />)
    expect(await screen.findByText('先匯入至少一筆修課紀錄')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '前往修課紀錄' })).toBeInTheDocument()
  })

  it('載入規劃、手動新增項目、儲存、驗證與比較兩方案', async () => {
    const user = userEvent.setup()
    const { container } = render(<PlanPage />)
    const planNameInput = await screen.findByLabelText('規劃名稱')
    expect(planNameInput).toHaveValue('方案 A')
    expect(await screen.findByText(/使用規則：測試畢業規則/)).toBeInTheDocument()
    await waitFor(() => expect(loadProgress).toHaveBeenCalledWith({ planId: 'plan-a' }))
    expect(screen.getByText(/總計入/)).toBeInTheDocument()
    expect(screen.getByText('缺口清單')).toBeInTheDocument()

    await user.type(container.querySelector('#new-name')!, '資料結構')
    await user.click(screen.getByRole('button', { name: '加入' }))
    expect(screen.getByDisplayValue('資料結構')).toBeInTheDocument()
    expect(screen.getByText(/有未儲存變更/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /儲存規劃/ }))
    await waitFor(() =>
      expect(updatePlan).toHaveBeenCalledWith('plan-a', {
        name: '方案 A',
        items: expect.arrayContaining([
          expect.objectContaining({ name: '資料結構', credits: 3, term: '115-1' }),
          expect.objectContaining({ name: '演算法', credits: 3, term: '115-1' }),
        ]),
      }),
    )
    expect(toast.success).toHaveBeenCalledWith('已儲存規劃並重新試算。')

    await user.click(screen.getByRole('button', { name: '驗證規劃' }))
    expect(await screen.findByText('學期 115-1 規劃 3 學分，需至少 9 學分。')).toBeInTheDocument()
    expect(screen.getByText(/目前沒有課程主檔/)).toBeInTheDocument()
    expect(validatePlanItems).toHaveBeenCalledWith(
      'plan-a',
      expect.arrayContaining([expect.objectContaining({ name: '資料結構' })]),
    )

    await user.click(screen.getByRole('button', { name: '比較' }))
    expect(await screen.findByText('尚缺 6 學分')).toBeInTheDocument()
    expect(comparePlans).toHaveBeenCalledWith('plan-a', 'plan-b')
    expect(screen.getByText('B 少缺 3')).toBeInTheDocument()
  })

  it('可從課程主檔搜尋並帶入開課快照加入規劃', async () => {
    const user = userEvent.setup()
    render(<PlanPage />)
    await screen.findByLabelText('規劃名稱')

    await user.type(screen.getByLabelText('搜尋課程主檔'), '微積分')
    await user.click(screen.getByRole('button', { name: /搜尋/ }))
    expect(await screen.findByText('B01012YN・3 學分・共同教育')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '加入規劃' }))

    expect(await screen.findByText(/週1 1-2／A101・王老師/)).toBeInTheDocument()
    expect(searchCourses).toHaveBeenCalledWith({ q: '微積分', limit: 10 })
    expect(getCourse).toHaveBeenCalledWith('B01012YN')
  })

  it('可新增與刪除規劃', async () => {
    const user = userEvent.setup()
    render(<PlanPage />)
    await screen.findByLabelText('規劃名稱')

    await user.click(screen.getByRole('button', { name: '新增規劃' }))
    await waitFor(() => expect(createPlan).toHaveBeenCalledWith({ name: '規劃 3' }))
    expect(toast.success).toHaveBeenCalledWith('已建立新規劃。')

    await user.click(screen.getByRole('button', { name: /刪除/ }))
    await waitFor(() => expect(deletePlan).toHaveBeenCalledWith('plan-a'))
    expect(toast.success).toHaveBeenCalledWith('已刪除規劃。')
  })
})
