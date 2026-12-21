// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RecordsPage from './RecordsPage'
import type { RecordsResponse, StudentRecord } from '../api/records'

const loadRecords = vi.fn()
const createRecord = vi.fn()
const patchRecord = vi.fn()
const deleteRecord = vi.fn()

vi.mock('../api/records', () => ({
  loadRecords: (...args: unknown[]) => loadRecords(...args),
  createRecord: (...args: unknown[]) => createRecord(...args),
  patchRecord: (...args: unknown[]) => patchRecord(...args),
  deleteRecord: (...args: unknown[]) => deleteRecord(...args),
}))
vi.mock('wouter', () => ({ useLocation: () => ['/', () => undefined] }))
vi.mock('../components/SyncDialog', () => ({ SyncDialog: () => null }))
vi.mock('../components/ImportDialog', () => ({ ImportDialog: () => null }))
vi.mock('../components/ClassifyDialog', () => ({ ClassifyDialog: () => null }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const record: StudentRecord = {
  key: 'r1',
  code: 'CS101',
  name: '程式設計',
  credits: 3,
  status: 'passed',
  storedStatus: 'passed',
  term: '114-1',
  score: 90,
  grade: 'A',
  type: '必修',
  outcome: 'numeric',
  source: 'manual',
  syncedAt: null,
}

const response: RecordsResponse = {
  records: [record],
  passingScore: 60,
  passingScoreSource: 'rule',
  selectedRuleId: 'rule-1',
  selectedRuleName: '測試規則',
  dataSyncedAt: null,
}

beforeEach(() => {
  loadRecords.mockResolvedValue(response)
  createRecord.mockResolvedValue({ record })
  patchRecord.mockResolvedValue({ record })
  deleteRecord.mockResolvedValue({ deleted: true, key: 'r1' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('RecordsPage', () => {
  it('顯示紀錄列表、及格線來源與可搜尋篩選', async () => {
    const user = userEvent.setup()
    render(<RecordsPage />)
    expect(await screen.findByText('程式設計')).toBeInTheDocument()
    expect(screen.getByText(/依規則「測試規則」/)).toBeInTheDocument()
    expect(screen.getByText(/共 1 筆；顯示 1 筆/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('搜尋修課紀錄'), '不存在的課程')
    expect(await screen.findByText('沒有符合篩選條件的紀錄。')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('搜尋修課紀錄'))
    expect(await screen.findByText('程式設計')).toBeInTheDocument()
  })

  it('新增紀錄會檢查必填欄位並呼叫 createRecord', async () => {
    const user = userEvent.setup()
    render(<RecordsPage />)
    await screen.findByText('程式設計')
    await user.click(screen.getByRole('button', { name: '新增紀錄' }))
    await user.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByRole('alert')).toHaveTextContent('課名必填。')

    await user.type(screen.getByLabelText('課名'), '資料結構')
    await user.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() =>
      expect(createRecord).toHaveBeenCalledWith(
        expect.objectContaining({ name: '資料結構', credits: 3, status: 'passed', outcome: null }),
      ),
    )
  })

  it('編輯與刪除紀錄會呼叫對應 API', async () => {
    const user = userEvent.setup()
    render(<RecordsPage />)
    await screen.findByText('程式設計')

    await user.click(screen.getByRole('button', { name: '編輯 程式設計' }))
    const nameInput = await screen.findByLabelText('課名')
    await user.clear(nameInput)
    await user.type(nameInput, '程式設計（重修）')
    await user.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() =>
      expect(patchRecord).toHaveBeenCalledWith(
        'r1',
        expect.objectContaining({ name: '程式設計（重修）', credits: 3, score: 90 }),
      ),
    )

    await screen.findByText('程式設計')
    await user.click(screen.getByRole('button', { name: '刪除 程式設計' }))
    await waitFor(() => expect(deleteRecord).toHaveBeenCalledWith('r1'))
  })

  it('分數或學期格式錯誤時不送出', async () => {
    const user = userEvent.setup()
    render(<RecordsPage />)
    await screen.findByText('程式設計')
    await user.click(screen.getByRole('button', { name: '編輯 程式設計' }))
    const score = await screen.findByLabelText(/分數/)
    await user.clear(score)
    await user.type(score, '101')
    const form = screen.getByRole('button', { name: '儲存' }).closest('form')
    expect(form).not.toBeNull()
    fireEvent.submit(form!)
    expect(screen.getByRole('alert')).toHaveTextContent('分數必須是 0–100 的數字。')

    await user.clear(score)
    await user.type(score, '88')
    const term = screen.getByLabelText('學期')
    await user.clear(term)
    await user.type(term, '1155')
    await user.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByRole('alert')).toHaveTextContent('學期格式必須是 115-1')
    expect(patchRecord).not.toHaveBeenCalled()
  })
})
