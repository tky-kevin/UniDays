// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StructuredRuleEditor } from './StructuredRuleEditor'

const payload = {
  schemaVersion: '1.0',
  bundleId: 'cse-113-day',
  title: '測試規則',
  sources: [{ sourceId: 'S1', title: '來源', url: '', locator: 'p1' }],
  clauses: [{ clauseId: 'C1', sourceId: 'S1', text: '條文', locator: 'p1' }],
  allocation: {
    totalMin: 135,
    precedence: ['ce', 'req'],
    pools: [{ poolId: 'ce', name: '共同教育', min: 28, selectors: ['category:CE'] }],
    caps: [{ capId: 'CAP-1', name: '上限', max: 6, selectors: ['tag:x'] }],
  },
  requirements: [{ id: 'R01', kind: 'total', name: '總學分', min: 135 }],
}

describe('StructuredRuleEditor', () => {
  it('顯示條件樹、pools、sources 與 clauses', () => {
    render(<StructuredRuleEditor payload={payload} readOnly={false} onChange={() => undefined} />)
    expect(screen.getByRole('heading', { name: '條件樹' })).toBeVisible()
    expect(screen.getByDisplayValue('測試規則')).toBeVisible()
    expect(screen.getAllByDisplayValue('135').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByDisplayValue('category:CE')).toBeVisible()
    expect(screen.getByDisplayValue('條文')).toBeVisible()
  })

  it('新增條件時回傳新的 requirements，保留其他欄位', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<StructuredRuleEditor payload={payload} readOnly={false} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: '新增條件' }))
    const next = onChange.mock.calls[0]?.[0] as typeof payload
    expect(next.requirements).toHaveLength(2)
    expect(next.title).toBe('測試規則')
    expect(next.allocation).toEqual(payload.allocation)
  })

  it('readOnly 時不顯示新增／刪除按鈕', () => {
    render(<StructuredRuleEditor payload={payload} readOnly onChange={() => undefined} />)
    expect(screen.queryByRole('button', { name: '新增條件' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刪除條件' })).not.toBeInTheDocument()
  })
})
