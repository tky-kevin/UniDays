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

describe('排課頁（S9 真實資料）', () => {
  function setup() {
    const fns = {
      loadPlan: vi.fn(async () => EMPTY_PLAN),
      savePlan: vi.fn(async (_term: string, items: readonly { courseCode: string }[]): Promise<PlanData> => ({
        ...EMPTY_PLAN,
        items: items.map((item) => ({
          courseCode: item.courseCode,
          sectionId: '',
          offeringId: '',
          sourcePkno: null,
          courseName: item.courseCode === 'B5703N54' ? '軟體工程' : item.courseCode,
          credits: 3,
          category: 'ELE',
          tags: [],
          source: 'catalog',
          catalog: null,
          prerequisites: null,
          offerings: [],
          offeredTerms: ['115-2'],
          alreadyPassed: false,
          risk: { prerequisite: 'none', offering: 'offered', conflict: 'none' },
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
    }
    render(<PlanPage {...fns} />)
    return fns
  }

  it('搜尋→加入→儲存試算→移除', async () => {
    const user = userEvent.setup()
    const fns = setup()
    expect(await screen.findByRole('heading', { name: '排課' })).toBeTruthy()

    // 搜尋
    await user.type(screen.getByLabelText('搜尋課程'), '軟體工程')
    await user.click(screen.getByRole('button', { name: '搜尋' }))
    const searchSection = screen.getByRole('region', { name: '課程搜尋' })
    expect(await within(searchSection).findByText('軟體工程')).toBeTruthy()

    // 加入購物車
    await user.click(within(searchSection).getByRole('button', { name: '加入' }))
    const cartSection = screen.getByRole('region', { name: '我的清單' })
    expect(within(cartSection).getByText('軟體工程')).toBeTruthy()

    // 儲存並試算
    await user.click(within(cartSection).getByRole('button', { name: '儲存並試算' }))
    expect(fns.savePlan).toHaveBeenCalledWith('115-2', [{ courseCode: 'B5703N54', sectionId: '', offeringId: '' }])
    expect(await screen.findByText(/已儲存 1 門課程/)).toBeTruthy()

    // 移除
    await user.click(within(cartSection).getByRole('button', { name: /移除/ }))
    expect(screen.getByText('還沒加入任何課，從上面搜尋加入吧')).toBeTruthy()
  })
})
