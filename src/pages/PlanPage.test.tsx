// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PlanPage from './PlanPage'
import type { PlanData } from '../api/plan'
import type { ProgressData } from '../data/mockProgress'

const EMPTY_PLAN: PlanData = { term: '115-2', items: [], conflicts: [], updatedAt: null }

const BASE_PROGRESS: ProgressData = {
  bundleId: 'cse-113-day',
  versionId: 'cse-113-day@1',
  scenario: 'inProgress',
  overall: 'incomplete',
  totalCredits: 96,
  requirements: [
    { id: 'R01', name: '總學分', state: 'notMet', kind: 'total', required: true, credits: 96, min: 128, gap: 32 },
  ],
  openConflicts: [],
  dataSyncedAt: null,
}

const OFFERINGS = [
  {
    offeringId: 'off-a',
    term: '115-2',
    section: 'A',
    instructors: ['張志明'],
    meetingSlots: [{ weekday: 2, periodCode: '3–4', room: 'E101' }],
    scheduleStatus: 'confirmed',
    classroom: 'E101',
    distanceLearning: false,
  },
  {
    offeringId: 'off-b',
    term: '115-2',
    section: 'B',
    instructors: ['李美玲'],
    meetingSlots: [{ weekday: 4, periodCode: '5–6', room: 'E205' }],
    scheduleStatus: 'confirmed',
    classroom: 'E205',
    distanceLearning: false,
  },
]

describe('排課頁（S10 班別挑選）', () => {
  function setup() {
    const fns = {
      loadPlan: vi.fn(async () => EMPTY_PLAN),
      savePlan: vi.fn(async (term: string, items: readonly { courseCode: string; sectionId?: string; offeringId?: string }[]): Promise<PlanData> => ({
        ...EMPTY_PLAN,
        term,
        items: items.map((item) => ({
          courseCode: item.courseCode,
          sectionId: item.sectionId ?? '',
          offeringId: item.offeringId ?? '',
          sourcePkno: null,
          courseName: '軟體工程',
          credits: 3,
          category: 'ELE',
          tags: [],
          source: 'catalog',
          catalog: null,
          prerequisites: null,
          offerings: OFFERINGS.filter((offering) => offering.offeringId === item.offeringId).map((offering) => ({
            ...offering,
            scheduleStatus: 'confirmed' as const,
          })),
          offeredTerms: ['115-2'],
          alreadyPassed: false,
          risk: { prerequisite: 'none' as const, offering: 'offered' as const, conflict: 'none' as const },
        })),
        updatedAt: '2026-12-06T00:00:00+08:00',
      })),
      searchCourses: vi.fn(async () => ({
        items: [
          {
            courseCode: 'B5703N54',
            courseName: '軟體工程',
            courseNameEn: null,
            credits: 3,
            hours: null,
            department: '資訊工程學系',
            departmentId: 'cse',
            requirementKind: 'elective',
            primaryArea: null,
            secondaryArea: null,
            curriculumAttribute: null,
            offeringCount: 2,
            latestTerm: '115-2',
            offeredTerms: ['115-2'],
          },
        ],
        nextCursor: null,
      })),
      loadProgress: vi.fn(async () => BASE_PROGRESS),
      getCourse: vi.fn(async () => ({ offerings: OFFERINGS })),
    }
    render(<PlanPage {...fns} />)
    return fns
  }

  it('同課號兩班並列，挑班加入後帶老師時間儲存', async () => {
    const user = userEvent.setup()
    const fns = setup()
    expect(await screen.findByRole('heading', { name: '排課' })).toBeTruthy()

    await user.type(screen.getByLabelText('搜尋課程'), '軟體工程')
    await user.click(screen.getByRole('button', { name: '搜尋' }))
    const searchSection = screen.getByRole('region', { name: '課程搜尋' })
    expect(await within(searchSection).findByText('軟體工程')).toBeTruthy()

    // 展開班別：同課號兩班並列
    await user.click(within(searchSection).getByRole('button', { name: '選班別' }))
    expect(await within(searchSection).findByText('A・張志明')).toBeTruthy()
    expect(within(searchSection).getByText('B・李美玲')).toBeTruthy()
    expect(fns.getCourse).toHaveBeenCalledWith('B5703N54')

    // 加入 A 班：清單顯示老師與時間供人工確認
    const addButtons = within(searchSection).getAllByRole('button', { name: '加入' })
    await user.click(addButtons[0])
    const cartSection = screen.getByRole('region', { name: '我的清單' })
    expect(within(cartSection).getByText('軟體工程')).toBeTruthy()
    expect(within(cartSection).getByText(/A 張志明/)).toBeTruthy()

    // 儲存帶 offeringId
    await user.click(within(cartSection).getByRole('button', { name: '儲存並試算' }))
    expect(fns.savePlan).toHaveBeenCalledWith('115-2', [
      { courseCode: 'B5703N54', sectionId: 'A', offeringId: 'off-a' },
    ])
    expect(await screen.findByText(/已儲存 1 門課程/)).toBeTruthy()

    // 移除
    await user.click(within(cartSection).getByRole('button', { name: /移除/ }))
    expect(screen.getByText('還沒加入任何課，從上面搜尋加入吧')).toBeTruthy()
  })
})
