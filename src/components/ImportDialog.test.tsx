// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ImportPayload } from '../import/schema'
import type { ImportPreview } from '../import/preview'

const previewImport = vi.fn()
const commitImport = vi.fn()

vi.mock('../api/imports', () => ({
  previewImport: (...args: unknown[]) => previewImport(...args),
  commitImport: (...args: unknown[]) => commitImport(...args),
}))
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

import { ImportDialog } from './ImportDialog'

function previewFor(payload: ImportPayload): ImportPreview {
  return {
    entries: payload.items.map((item, index) => ({
      index,
      action: item.credits === null ? 'invalid' : 'add',
      reason: item.credits === null ? '缺少學分，請補填' : null,
      item,
      existingKey: null,
    })),
    counts: {
      add: payload.items.filter((item) => item.credits !== null).length,
      update: 0,
      duplicate: 0,
      invalid: payload.items.filter((item) => item.credits === null).length,
    },
  }
}

beforeEach(() => {
  previewImport.mockImplementation(async (payload: ImportPayload) => ({
    payload,
    preview: previewFor(payload),
  }))
  commitImport.mockResolvedValue({ batchId: 'batch-1', added: 2, updated: 0, skipped: 0 })
})

describe('ImportDialog', () => {
  it('CSV 欄位對應 → 缺學分需補填 → 更新預覽 → 匯入並關閉', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    const onImported = vi.fn()
    render(<ImportDialog open onOpenChange={onOpenChange} onImported={onImported} />)

    await user.type(screen.getByLabelText('預設學期（選填）'), '115-1')
    await user.type(
      screen.getByLabelText(/貼上 CSV/),
      'courseCode,courseName,credits,score,status\nCS101,程式設計,3,95,passed\nCS102,資料結構,,,inProgress',
    )
    await user.click(screen.getByRole('button', { name: '解析文字' }))
    expect(await screen.findByText('欄位對應（共 2 列）')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '套用對應並預覽' }))
    await waitFor(() => expect(previewImport).toHaveBeenCalledTimes(1))
    const firstPayload = previewImport.mock.calls[0]?.[0] as ImportPayload
    expect(firstPayload.schema).toBe('unidays.import/v1')
    expect(firstPayload.items[0]).toMatchObject({ courseCode: 'CS101', courseName: '程式設計', credits: 3, score: 95 })
    expect(firstPayload.items[1]).toMatchObject({ courseCode: 'CS102', courseName: '資料結構', credits: null })

    expect(await screen.findByText(/匯入預覽：新增 1・更新 0・重複 0・需修正 1/)).toBeInTheDocument()
    const fillInput = screen.getByLabelText('補填第 2 筆學分')
    expect(fillInput).toBeInTheDocument()
    // 缺學分項目不可勾選；此時仍可先匯入已勾選的第 1 筆，但第 2 筆要補填後才會被納入。
    expect(screen.getByRole('checkbox', { name: '選取第 2 筆' })).toBeDisabled()

    fireEvent.change(fillInput, { target: { value: '3' } })
    fireEvent.blur(fillInput)
    await waitFor(() => expect(previewImport).toHaveBeenCalledTimes(2))
    const secondPayload = previewImport.mock.calls[1]?.[0] as ImportPayload
    expect(secondPayload.items[1]?.credits).toBe(3)
    expect(await screen.findByText(/匯入預覽：新增 2・更新 0・重複 0・需修正 0/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '匯入勾選項目' }))
    await waitFor(() => expect(commitImport).toHaveBeenCalledTimes(1))
    const [committedPayload, indexes, source] = commitImport.mock.calls[0] as [ImportPayload, number[], string]
    expect(committedPayload.items[1]?.credits).toBe(3)
    expect(indexes).toEqual([0, 1])
    expect(source).toBe('csv')
    expect(onImported).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('AI 轉換成績單分頁顯示未驗證標示、提示詞與 JSON 貼回驗證', async () => {
    const user = userEvent.setup()
    render(<ImportDialog open onOpenChange={vi.fn()} />)

    await user.click(screen.getByRole('tab', { name: /AI 轉換成績單/ }))
    expect(screen.getByText('AI 產生，未經官方驗證')).toBeInTheDocument()
    expect((screen.getByLabelText('成績單轉換提示詞') as HTMLTextAreaElement).value).toContain('unidays.import/v1')

    const response = '```json\n{"schema":"unidays.import/v1","kind":"records","term":"115-1","items":[{"courseName":"程式設計","credits":3,"status":"passed","score":90}]}\n```'
    fireEvent.change(screen.getByLabelText('貼上 AI 回覆的 JSON'), { target: { value: response } })
    await user.click(screen.getByRole('button', { name: '解析並預覽' }))
    await waitFor(() => expect(previewImport).toHaveBeenCalledTimes(1))
    const payload = previewImport.mock.calls[0]?.[0] as ImportPayload
    expect(payload.term).toBe('115-1')
    expect(payload.items[0]).toMatchObject({ courseName: '程式設計', credits: 3, status: 'passed', score: 90 })
    expect(await screen.findByText(/匯入預覽：新增 1/)).toBeInTheDocument()
  })

  it('無效 JSON 顯示錯誤訊息且不呼叫預覽 API', async () => {
    const user = userEvent.setup()
    render(<ImportDialog open onOpenChange={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/貼上 CSV/), { target: { value: '{"schema":"wrong"}' } })
    await user.click(screen.getByRole('button', { name: '解析文字' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('schema 必須是 unidays.import/v1')
    expect(previewImport).not.toHaveBeenCalled()
  })

  it('無法解析的表格文字顯示錯誤', async () => {
    const user = userEvent.setup()
    render(<ImportDialog open onOpenChange={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/貼上 CSV/), { target: { value: '只有一行沒有分隔' } })
    await user.click(screen.getByRole('button', { name: '解析文字' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('無法解析表格')
  })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
