// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProgressPage from './ProgressPage'
import type { ProgressData } from '../data/mockProgress'

vi.mock('../api/records', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../api/records')>()
  return {
    ...mod,
    setConditionOverride: vi.fn(async () => ({ requirementId: 'R15', state: 'met', manual: true })),
    clearConditionOverride: vi.fn(async () => ({ requirementId: 'R15', state: 'unknown', manual: false })),
  }
})

const DATA: ProgressData = {
  bundleId: 'cse-113-day',
  versionId: 'cse-113-day@1',
  scenario: 'inProgress',
  overall: 'incomplete',
  totalCredits: 96,
  requirements: [
    { id: 'R01', name: '總學分', state: 'notMet', kind: 'total', required: true, credits: 96, min: 128, gap: 32 },
    { id: 'R06', name: '系內選修', state: 'notMet', kind: 'pool', required: true, credits: 12, min: 18, gap: 6 },
    { id: 'R15', name: '英文畢業門檻', state: 'unknown', kind: 'status', required: true, statusKey: 'english' },
    { id: 'R04', name: '專業必修', state: 'met', kind: 'courseSet', required: true },
  ],
  openConflicts: [],
  dataSyncedAt: '2026-12-05T18:32:00+08:00',
}

function loaders() {
  return {
    load: vi.fn(async () => DATA),
    loadRule: vi.fn(async () => ({
      versionId: DATA.versionId,
      bundleId: DATA.bundleId,
      versionNo: 1,
      status: 'published',
      sources: [],
      clauses: [],
    })),
  }
}

describe('進度頁（S9 真實資料）', () => {
  it('只回答一個問題：還差幾學分', async () => {
    const { load, loadRule } = loaders()
    render(<ProgressPage load={load} loadRule={loadRule} />)
    expect(await screen.findByRole('heading', { name: '畢業進度' })).toBeTruthy()
    // 總學分大數字
    expect(screen.getByText('96')).toBeTruthy()
    // 未達成列出，附差值
    expect(screen.getByText('系內選修')).toBeTruthy()
    expect(screen.getByText('差 6')).toBeTruthy()
    // 已達成收起只剩一行；未知收進抽屜
    expect(screen.getByText('1／4 已達成')).toBeTruthy()
    expect(screen.getByText('待確認（1）')).toBeTruthy()
    // 免責只留一行
    expect(screen.getByText('參考用，認定以系辦公告為準。')).toBeTruthy()
  })

  it('未登入時導向 Google 登入', async () => {
    const { ProgressApiError } = await import('../data/mockProgress')
    const { loadRule } = loaders()
    render(
      <ProgressPage
        load={vi.fn(async () => {
          throw new ProgressApiError('AUTH_REQUIRED', 'need login')
        })}
        loadRule={loadRule}
      />,
    )
    expect(await screen.findByRole('heading', { name: '請用 Google 登入' })).toBeTruthy()
  })

  it('待確認抽屜可展開並手動設為已達成', async () => {
    const user = userEvent.setup()
    const { load, loadRule } = loaders()
    render(<ProgressPage load={load} loadRule={loadRule} />)
    await screen.findByText('待確認（1）')
    const drawer = screen.getByText('待確認（1）').closest('details') as HTMLElement
    await user.click(within(drawer).getByText('待確認（1）'))
    // 展開英文門檻明細
    await user.click(within(drawer).getByText('英文畢業門檻'))
    await user.click(within(drawer).getByRole('button', { name: '設為已達成' }))
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  })
})
