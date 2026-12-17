// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RecordsPage from './RecordsPage'
import type { StudentRecord } from '../api/records'

function record(overrides: Partial<StudentRecord> & { recordKey: string; courseCode: string }): StudentRecord {
  return {
    courseName: null,
    credits: 3,
    category: 'REQ',
    status: 'passed',
    term: '115-1',
    tags: [],
    owner: 'self',
    source: 'ais',
    sourceCourseCode: null,
    syncedAt: '2026-12-05T18:32:00+08:00',
    overridden: [],
    original: { courseName: null, credits: 3, category: 'REQ', status: 'passed' },
    ...overrides,
  }
}

const RECORDS: StudentRecord[] = [
  record({ recordKey: 'ais:1', courseCode: 'B5703N01', courseName: '程式設計', term: '115-1' }),
  record({ recordKey: 'ais:2', courseCode: 'B5703M97', courseName: '微積分（上）', term: '115-1' }),
  record({ recordKey: 'ais:3', courseCode: 'B00002GE', courseName: '英文（一）', term: '114-2', category: 'unknown', status: 'unknown' }),
  record({ recordKey: 'manual:1', courseCode: 'X001', courseName: '抵免課', source: 'manual', term: null }),
]

describe('成績頁（S9 真實資料）', () => {
  function setup() {
    const load = vi.fn(async () => ({ records: RECORDS, dataSyncedAt: '2026-12-05T18:32:00+08:00' }))
    render(<RecordsPage load={load} />)
    return load
  }

  it('按學期分組顯示，搜尋可過濾', async () => {
    const user = userEvent.setup()
    setup()
    expect(await screen.findByRole('heading', { name: '成績同步' })).toBeTruthy()
    expect(screen.getByText('115-1 學期')).toBeTruthy()
    expect(screen.getByText('程式設計')).toBeTruthy()
    // 搜尋過濾
    await user.type(screen.getByLabelText('搜尋修課紀錄'), '微積分')
    expect(screen.getByText('微積分（上）')).toBeTruthy()
    expect(screen.queryByText('程式設計')).toBeNull()
  })

  it('待確認頁籤只顯示未分類', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText('程式設計')
    await user.click(screen.getByRole('button', { name: '待確認' }))
    expect(screen.getByText('英文（一）')).toBeTruthy()
    expect(screen.queryByText('程式設計')).toBeNull()
  })

  it('修正模式才出現編輯按鈕', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText('程式設計')
    expect(screen.queryByRole('button', { name: '編輯' })).toBeNull()
    await user.click(screen.getByRole('button', { name: '修正資料' }))
    const rows = screen.getAllByRole('button', { name: '編輯' })
    expect(rows.length).toBeGreaterThan(0)
    // 個人新增的分頁
    await user.click(screen.getByRole('button', { name: '個人新增' }))
    expect(screen.getByText('抵免課')).toBeTruthy()
    expect(within(screen.getByText('抵免課').closest('.stu-list-row') as HTMLElement).getByRole('button', { name: '刪除' })).toBeTruthy()
  })
})
