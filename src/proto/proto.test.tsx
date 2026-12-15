// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProtoHome from './ProtoHome'
import ProtoPlan from './ProtoPlan'

describe('可點原型（opencode 視覺）', () => {
  it('首頁只回答一個問題：還差幾學分', () => {
    render(<ProtoHome />)
    expect(screen.getByRole('heading', { name: 'Graduation' })).toBeTruthy()
    expect(screen.getByText('系內選修')).toBeTruthy()
    // 免責只留一行
    expect(screen.getByText('參考用，認定以系辦公告為準。')).toBeTruthy()
  })

  it('排課像購物車：搜尋→加入→移除', async () => {
    const user = userEvent.setup()
    render(<ProtoPlan />)
    const searchSection = screen.getByRole('region', { name: '課程搜尋' })
    const cartSection = screen.getByRole('region', { name: '我的清單' })
    // 同課號兩班並列（S5 成果展示）
    expect(screen.getAllByText('軟體工程')).toHaveLength(2)
    // 加入第一班（張志明），老師與時間必須出現在清單供人工確認
    await user.click(within(searchSection).getAllByRole('button', { name: '加入' })[0])
    expect(within(cartSection).getByText('軟體工程')).toBeTruthy()
    expect(within(cartSection).getByText(/張志明/)).toBeTruthy()
    // 搜尋過濾
    await user.clear(screen.getByLabelText('搜尋課程'))
    await user.type(screen.getByLabelText('搜尋課程'), '網路')
    expect(screen.getByText('計算機網路')).toBeTruthy()
    expect(screen.queryByText('資料庫系統')).toBeNull()
    // 加入搜尋結果
    await user.click(within(searchSection).getByRole('button', { name: '加入' }))
    expect(within(cartSection).getByText('計算機網路')).toBeTruthy()
    // 逐筆移除
    await user.click(within(cartSection).getByRole('button', { name: '移除計算機網路' }))
    await user.click(within(cartSection).getByRole('button', { name: '移除軟體工程' }))
    expect(screen.getByText('還沒加入任何課，從上面搜尋加入吧')).toBeTruthy()
  })
})
