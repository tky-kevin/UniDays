// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RecordsPage from './RecordsPage'
import type { StudentRecord } from '../api/records'

const RECORD: StudentRecord = {
  recordKey: 'dev-01',
  courseCode: 'CS101',
  courseName: '程式設計',
  credits: 3,
  category: 'REQ',
  status: 'passed',
  term: '113-1',
  tags: [],
  owner: 'own',
  source: 'ais',
  sourceCourseCode: 'CS101',
  syncedAt: '2026-11-17T04:00:00+08:00',
  overridden: [],
  original: { courseName: '程式設計', credits: 3, category: 'REQ', status: 'passed' },
}

const load = async () => ({ records: [RECORD], dataSyncedAt: '2026-11-17T04:00:00+08:00' })

describe('學生端修課紀錄', () => {
  it('顯示紀錄、來源與修正入口', async () => {
    render(<RecordsPage load={load} />)
    expect(await screen.findByRole('heading', { name: '修課紀錄' })).toBeVisible()
    const row = screen.getByRole('listitem')
    expect(within(row).getByText('CS101')).toBeVisible()
    expect(within(row).getByText('程式設計')).toBeVisible()
    expect(within(row).getByText('AIS')).toBeVisible()
    expect(within(row).getByRole('button', { name: '編輯' })).toBeVisible()
  })

  it('搜尋沒有結果時顯示空狀態', async () => {
    const user = userEvent.setup()
    render(<RecordsPage load={load} />)
    const search = await screen.findByLabelText('搜尋課程')
    await user.type(search, '不存在')
    expect(await screen.findByText('沒有符合條件的紀錄')).toBeVisible()
  })

  it('新增個人紀錄會開啟表單', async () => {
    const user = userEvent.setup()
    render(<RecordsPage load={load} />)
    await user.click(await screen.findByRole('button', { name: '新增個人紀錄' }))
    expect(await screen.findByRole('heading', { name: '新增個人紀錄' })).toBeVisible()
    expect(screen.getByLabelText('課程代碼')).toBeVisible()
  })

  it('待確認 tab 只顯示分類 unknown 的紀錄', async () => {
    const user = userEvent.setup()
    const pending: StudentRecord = {
      ...RECORD,
      recordKey: 'ais:unknown',
      courseCode: 'M5701N5J',
      sourceCourseCode: 'M5701N5J',
      courseName: '資料探勘',
      category: 'unknown',
    }
    render(<RecordsPage load={async () => ({ records: [RECORD, pending], dataSyncedAt: null })} />)
    await user.click(await screen.findByRole('tab', { name: /待確認/ }))
    expect(await screen.findByText('M5701N5J')).toBeVisible()
    expect(screen.queryByText('CS101')).not.toBeInTheDocument()
    expect(screen.getByText(/不確定的分類不會被當成已達成/)).toBeVisible()
  })

  it('匯入 CSV 會開啟固定欄位對話框', async () => {
    const user = userEvent.setup()
    render(<RecordsPage load={load} />)
    await user.click(await screen.findByRole('button', { name: '匯入 CSV' }))
    expect(await screen.findByRole('heading', { name: '匯入 CSV' })).toBeVisible()
    expect(screen.getByText(/courseCode,courseName,credits,category,status,term/)).toBeVisible()
  })
})
