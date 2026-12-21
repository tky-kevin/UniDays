// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GlobalSearchDialog } from './GlobalSearch'
import { navItems } from './layout/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const META = { requestId: 'test', generatedAt: '2026-01-01T00:00:00+08:00' }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockCourseSearch(items: unknown[] = []) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.startsWith('/api/courses')) {
      return json({ data: { items, nextCursor: null }, meta: META })
    }
    return json({ data: {}, meta: META })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.localStorage.clear()
  document.documentElement.classList.remove('dark')
  document.documentElement.style.colorScheme = ''
})

describe('GlobalSearchDialog', () => {
  it('搜尋頁面關鍵字並用鍵盤 Enter 前往', async () => {
    mockCourseSearch()
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(
      <GlobalSearchDialog
        open
        onOpenChange={() => undefined}
        items={navItems}
        onNavigate={onNavigate}
      />,
    )

    const content = document.querySelector('[data-slot="dialog-content"]') as HTMLElement
    expect(content.className).toContain('overflow-hidden')
    expect(content.className).toContain('translate-y-0')
    expect(content.className).not.toContain('-translate-y-1/2')

    await user.type(screen.getByLabelText('搜尋頁面、功能、課程'), '課表')
    expect(screen.getByRole('button', { name: /課表規劃/ })).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(onNavigate).toHaveBeenCalledWith('/plan')
  })

  it('一般彈窗把捲軸收在內層面板，不會突出圓角卡片', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>測試彈窗</DialogTitle>
          </DialogHeader>
          <p>內容</p>
        </DialogContent>
      </Dialog>,
    )

    const content = document.querySelector('[data-slot="dialog-content"]') as HTMLElement
    const body = document.querySelector('[data-slot="dialog-body"]') as HTMLElement
    const close = document.querySelector('[data-slot="dialog-close"]') as HTMLElement
    expect(content.className).toContain('overflow-hidden')
    expect(content.className).not.toContain('overflow-y-auto')
    expect(body).not.toBeNull()
    expect(body.className).toContain('overflow-y-auto')
    expect(body.className).toContain('[scrollbar-gutter:stable]')
    // 關閉鈕要退到捲軸槽內側，不能和右側捲軸重疊。
    expect(close.className).toContain('right-4')
  })

  it('查詢課程主檔並連到課表規劃，且記住最近搜尋', async () => {
    mockCourseSearch([
      {
        courseCode: 'CS101',
        courseName: '程式設計導論',
        courseNameEn: null,
        credits: 3,
        hours: null,
        department: '資訊工程學系',
        departmentId: 'cse',
        requirementKind: null,
        primaryArea: null,
        secondaryArea: null,
        curriculumAttribute: null,
        offeringCount: 1,
        latestTerm: '115-1',
        offeredTerms: ['115-1'],
      },
    ])
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(
      <GlobalSearchDialog
        open
        onOpenChange={() => undefined}
        items={navItems}
        onNavigate={onNavigate}
      />,
    )

    await user.type(screen.getByLabelText('搜尋頁面、功能、課程'), '程式')
    const course = await screen.findByRole('button', { name: /程式設計導論/ })
    await user.click(course)
    expect(onNavigate).toHaveBeenCalledWith('/plan?q=CS101')
    expect(window.localStorage.getItem('unidays-recent-searches')).toContain('程式')
  })

  it('空白查詢顯示最近搜尋，並可用快速動作切換深色模式', async () => {
    window.localStorage.setItem('unidays-recent-searches', JSON.stringify(['學分']))
    mockCourseSearch()
    const user = userEvent.setup()
    render(
      <GlobalSearchDialog
        open
        onOpenChange={() => undefined}
        items={navItems}
        onNavigate={() => undefined}
      />,
    )

    expect(await screen.findByText('最近搜尋')).toBeInTheDocument()
    expect(screen.getByText('學分')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /深色模式/ }))
    await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(true))
    expect(window.localStorage.getItem('unidays-theme')).toBe('dark')
  })
})
