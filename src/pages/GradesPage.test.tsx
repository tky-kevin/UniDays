// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import GradesPage from './GradesPage'
import type { GpaResponse } from '../api/gpa'

vi.mock('../api/preferences', () => ({
  getPreferences: vi.fn(async () => ({
    grading: { selectedId: 'generic-60', custom: [] },
    theme: 'system',
    locale: 'zh-TW',
    updatedAt: null,
  })),
  patchPreferences: vi.fn(async () => ({
    grading: { selectedId: 'generic-60', custom: [] },
    theme: 'system',
    locale: 'zh-TW',
    updatedAt: null,
  })),
}))
vi.mock('wouter', () => ({ useLocation: () => ['/', () => undefined] }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const response = {
  passingScore: 60,
  passingScoreSource: 'rule',
  rule: { id: 'r1', name: '測試規則' },
  recordCount: 2,
  report: {
    passingScore: 60,
    overall: {
      average: 80,
      pointsAverage: 3.5,
      gradedCredits: 6,
      earnedCredits: 6,
      gradedCourses: 2,
      earnedCourses: 2,
    },
    major: {
      average: 80,
      pointsAverage: 3.5,
      gradedCredits: 6,
      earnedCredits: 6,
      gradedCourses: 2,
      earnedCourses: 2,
    },
    terms: [
      {
        term: '114-1',
        summary: {
          average: 80,
          pointsAverage: 3.5,
          gradedCredits: 6,
          earnedCredits: 6,
          gradedCourses: 2,
          earnedCourses: 2,
        },
      },
    ],
  },
} as GpaResponse

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('GradesPage', () => {
  it('顯示規則 passingScore、GPA 摘要與每學期趨勢', async () => {
    render(<GradesPage load={vi.fn(async () => response)} />)
    expect(await screen.findByText(/目前及格分數：60 分/)).toBeInTheDocument()
    expect(screen.getByText(/目前選定規則「測試規則」的 passingScore/)).toBeInTheDocument()
    expect(screen.getByText('計分規定（等第／績點對照）')).toBeInTheDocument()
    expect(screen.getByText('114-1')).toBeInTheDocument()
    expect(screen.getAllByText('80').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('button', { name: /在規則中修改/ })).toBeInTheDocument()
  })

  it('空成績資料顯示引導且不顯示 GPA 摘要', async () => {
    render(
      <GradesPage
        load={vi.fn(async () => ({
          ...response,
          recordCount: 0,
          report: {
            ...response.report,
            overall: { ...response.report.overall, average: null, pointsAverage: null, gradedCredits: 0, earnedCredits: 0, gradedCourses: 0, earnedCourses: 0 },
            major: { ...response.report.major, average: null, pointsAverage: null, gradedCredits: 0, earnedCredits: 0, gradedCourses: 0, earnedCourses: 0 },
            terms: [],
          },
        }))}
      />,
    )
    expect(await screen.findByText('尚未有可分析的修課紀錄')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '前往修課紀錄' })).toBeInTheDocument()
  })

  it('可開啟自訂計分規定對話框', async () => {
    const user = userEvent.setup()
    render(<GradesPage load={vi.fn(async () => response)} />)
    await screen.findByText('計分規定（等第／績點對照）')
    await user.click(screen.getByRole('button', { name: /新增自訂/ }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('名稱')).toHaveValue('自訂等第對照')
    expect(screen.getByText(/及格線不在這裡設定/)).toBeInTheDocument()
  })
})
