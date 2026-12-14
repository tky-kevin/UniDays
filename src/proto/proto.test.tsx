// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProtoHome from './ProtoHome'
import ProtoPlan from './ProtoPlan'

describe('可點原型', () => {
  it('首頁只回答一個問題：還差幾學分', () => {
    render(<ProtoHome />)
    expect(screen.getByText((_content, element) => element?.className === 'proto-hero-sub')).toBeTruthy()
    expect(screen.getAllByText('系內選修').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/缺口排行/)).toBeTruthy()
    // 免責只留一行
    expect(screen.getByText('參考用，認定以系辦公告為準。')).toBeTruthy()
  })

  it('排課像購物車：搜尋→加入→移除', async () => {
    const user = userEvent.setup()
    render(<ProtoPlan />)
    // 同課號兩班並列（S5 成果展示）
    expect(screen.getAllByText('軟體工程')).toHaveLength(2)
    // 搜尋過濾
    await user.clear(screen.getByLabelText('搜尋課程'))
    await user.type(screen.getByLabelText('搜尋課程'), '網路')
    expect(screen.getByText('計算機網路')).toBeTruthy()
    expect(screen.queryByText('資料庫系統')).toBeNull()
    // 加入
    await user.click(screen.getByRole('button', { name: '加入計算機網路' }))
    expect(screen.getByText(/我的清單/)).toBeTruthy()
    expect(screen.getByText(/共 3 學分/)).toBeTruthy()
    // 移除
    await user.click(screen.getByRole('button', { name: /移除/ }))
    expect(screen.getByText('還沒加入任何課，從上面搜尋加入吧')).toBeTruthy()
  })
})
