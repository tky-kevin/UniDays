// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PlanPage from './PlanPage'
import { loadMockProgress } from '../data/mockProgress'
import type { PlanData } from '../api/plan'
import type { CourseSearchResult } from '../api/courses'

const course = {
  courseCode: 'B5703K59',
  courseName: '軟體工程',
  courseNameEn: null,
  credits: 3,
  hours: 3,
  department: '資訊工程學系',
  departmentId: 'cse',
  requirementKind: 'elective',
  primaryArea: '軟體',
  secondaryArea: null,
  curriculumAttribute: null,
  offeringCount: 1,
  latestTerm: '115-1',
  offeredTerms: ['115-1'],
}

const savedPlan: PlanData = {
  term: '115-1',
  items: [
    {
      courseCode: course.courseCode,
      sectionId: '',
      offeringId: '',
      sourcePkno: null,
      courseName: course.courseName,
      credits: 3,
      category: 'ELE',
      tags: ['inner', 'core'],
      source: 'catalog',
      catalog: {
        courseName: course.courseName,
        credits: 3,
        department: course.department,
        requirementKind: course.requirementKind,
        primaryArea: course.primaryArea,
        secondaryArea: null,
      },
      prerequisites: { textZh: '程式設計', textEn: null, codes: [], confidence: 'text-only' },
      offerings: [],
      offeredTerms: ['115-1'],
      alreadyPassed: false,
      risk: { prerequisite: 'unknown', offering: 'offered', conflict: 'unknown' },
    },
  ],
  conflicts: [],
  updatedAt: '2026-11-18T04:00:00+08:00',
}

describe('修課規劃頁', () => {
  it('搜尋→加入→儲存→顯示 what-if 缺口收斂', async () => {
    const user = userEvent.setup()
    const save = vi.fn(async () => savedPlan)
    render(
      <PlanPage
        loadPlan={async () => ({ term: '115-1', items: [], conflicts: [], updatedAt: null })}
        savePlan={save}
        searchCourses={async (): Promise<CourseSearchResult> => ({ items: [course], nextCursor: null })}
        loadProgress={async (scenario) => loadMockProgress(scenario === 'planned' ? 'completed' : 'inProgress')}
      />,
    )

    expect(await screen.findByRole('heading', { name: '修課規劃' })).toBeVisible()
    await user.type(screen.getByLabelText('課程名稱或課號'), '軟體工程')
    await user.click(screen.getByRole('button', { name: '搜尋' }))
    expect(await screen.findByText('軟體工程')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '加入' }))
    await user.click(screen.getByRole('button', { name: '儲存並試算' }))

    expect(save).toHaveBeenCalledWith('115-1', [{ courseCode: 'B5703K59', sectionId: '', offeringId: '' }])
    expect(await screen.findByText('135')).toBeVisible()
    expect(await screen.findByText('本學期有開課紀錄')).toBeVisible()
    expect(await screen.findByText(/先修原文/)).toBeVisible()
  })

  it('未登入時顯示 Google 登入入口', async () => {
    const { ProgressApiError } = await import('../data/mockProgress')
    render(
      <PlanPage
        loadPlan={async () => {
          throw new ProgressApiError('AUTH_REQUIRED', '請先登入。')
        }}
        loadProgress={async () => {
          throw new ProgressApiError('AUTH_REQUIRED', '請先登入。')
        }}
      />,
    )
    expect(await screen.findByRole('heading', { name: '請用 Google 登入' })).toBeVisible()
  })
})
