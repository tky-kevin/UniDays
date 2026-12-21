// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RuleEditorForm } from './RuleEditorForm'
import type { RuleDefinition } from '../rules/types'

const rule: RuleDefinition = {
  schemaVersion: '2.0',
  name: '測試規則',
  school: '測試大學',
  totalCredits: 128,
  passingScore: 60,
  typeMap: { 必修: 'REQ' },
  categories: [{ id: 'REQ', name: '必修', minCredits: 50 }],
  checklist: [{ id: 'swim', label: '游泳' }],
  advanced: {
    classify: [{ match: { nameContains: '通識' }, to: 'REQ' }],
    requirements: [{ id: 'r1', label: '指定必修', courses: ['微積分'] }],
  },
}

afterEach(() => cleanup())

describe('RuleEditorForm', () => {
  it('進階設定預設收起並顯示「進階設定 N 項」與中文預覽', () => {
    render(<RuleEditorForm initialDefinition={rule} mode="student" onSave={() => undefined} />)
    expect(screen.getAllByText('進階設定 2 項').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /進階設定 2 項/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('規則預覽（中文）')).toBeInTheDocument()
    expect(screen.getByText('基本學分要求')).toBeInTheDocument()
    expect(screen.getByText('進階設定')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /用 AI 產生規則/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toBeInTheDocument()
  })

  it('點擊進階設定可展開並看到 JSON 編輯區', async () => {
    const user = userEvent.setup()
    render(<RuleEditorForm initialDefinition={rule} mode="student" onSave={() => undefined} />)
    const trigger = screen.getByRole('button', { name: /進階設定 2 項/ })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByLabelText('進階設定 JSON')).toBeVisible()
  })

  it('修改基本欄位後儲存會回傳驗證後的規則與分享設定', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<RuleEditorForm initialDefinition={rule} mode="student" onSave={onSave} />)
    const nameInput = screen.getByLabelText('名稱')
    await user.clear(nameInput)
    await user.type(nameInput, '修改後規則')
    await user.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0]?.[0]?.name).toBe('修改後規則')
    expect(onSave.mock.calls[0]?.[1]).toBe('private')
  })
})
