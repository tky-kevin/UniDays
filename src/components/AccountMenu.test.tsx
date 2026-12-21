// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AccountMenu } from './AccountMenu'
import type { DemoResponse } from './demoIdentities'
import type { ProfileData } from '@/api/profile'

const META = { requestId: 'test', generatedAt: '2026-01-01T00:00:00+08:00' }

const PROFILE: ProfileData = {
  email: 'dev-student@example.edu',
  displayName: '小海',
  avatarUrl: '/api/me/avatar?v=1',
  deptId: 'cse',
  entryYear: 113,
  program: 'day',
  studentIdMasked: 'B12****78',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface MockOptions {
  session?: {
    user: { userId: string; email: string; displayName: string | null }
    role: 'student' | 'admin' | 'sysadmin'
    expiresAt: string
  } | null
  demo?: DemoResponse | null
  profile?: ProfileData | null
}

function mockApi({ session = null, demo = null, profile = null }: MockOptions) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url === '/auth/session') {
      return session
        ? json({ data: session, meta: META })
        : json({ error: { code: 'AUTH_REQUIRED', message: '請先登入。', retryable: false }, meta: META }, 401)
    }
    if (url === '/auth/demo') {
      return demo
        ? json({ data: demo, meta: META })
        : json({ error: { code: 'RESOURCE_NOT_FOUND', message: 'not found', retryable: false }, meta: META }, 404)
    }
    if (url === '/api/me/profile') {
      return json({ data: profile ?? {}, meta: META })
    }
    if (url === '/api/departments') {
      return json({
        data: { departments: [{ deptId: 'cse', name: '資訊工程學系', college: '工學院' }] },
        meta: META,
      })
    }
    return json({ data: {}, meta: META })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const DEMO_IDENTITIES = [
  { sub: 'dev-admin', email: 'dev-admin@example.edu', role: 'student' as const },
  { sub: 'dev-student', email: 'dev-student@example.edu', role: 'student' as const },
  { sub: 'dev-sysadmin', email: 'root@example.edu', role: 'sysadmin' as const },
]

const DEMO_ENABLED: DemoResponse = {
  enabled: true,
  current: 'dev-student',
  source: 'fallback',
  identities: DEMO_IDENTITIES,
}

async function openMenu() {
  const user = userEvent.setup()
  const trigger = screen.getByRole('button', { name: '帳號選單' })
  await waitFor(() => expect(trigger).not.toBeDisabled())
  await user.click(trigger)
  return user
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AccountMenu 帳號選單', () => {
  it('Google session：顯示 Email、角色與登出，不顯示登入', async () => {
    mockApi({
      session: {
        user: { userId: 'u1', email: 'student@example.edu', displayName: null },
        role: 'student',
        expiresAt: '2026-12-31T00:00:00+08:00',
      },
    })
    render(<AccountMenu />)
    await openMenu()

    expect(await screen.findByText('student@example.edu')).toBeInTheDocument()
    expect(screen.getByText('Google 帳號 · 學生')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /登出/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /用 Google 登入/ })).toBeNull()
  })

  it('管理員 session 顯示管理端入口', async () => {
    mockApi({
      session: {
        user: { userId: 'u2', email: 'admin@example.edu', displayName: null },
        role: 'admin',
        expiresAt: '2026-12-31T00:00:00+08:00',
      },
    })
    render(<AccountMenu />)
    await openMenu()

    expect(await screen.findByText('Google 帳號 · 管理員')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /管理端/ })).toHaveAttribute('href', '/admin')
  })

  it('開發環境：顯示目前 Demo 身分與可切換清單', async () => {
    mockApi({ demo: DEMO_ENABLED })
    render(<AccountMenu />)
    await openMenu()

    expect(await screen.findByText('Demo 身分 · dev-student@example.edu')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: '學生（113 資工）' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: '管理員' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /用 Google 登入/ })).toBeInTheDocument()
  })

  it('明確選過的 Demo cookie 優先於 Google session', async () => {
    mockApi({
      session: {
        user: { userId: 'u1', email: 'student@example.edu', displayName: null },
        role: 'student',
        expiresAt: '2026-12-31T00:00:00+08:00',
      },
      demo: { ...DEMO_ENABLED, current: 'dev-admin', source: 'cookie' },
    })
    render(<AccountMenu />)
    await openMenu()

    expect(await screen.findByText('Demo 身分 · dev-admin@example.edu')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: '管理員' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitem', { name: /管理端/ })).toHaveAttribute('href', '/admin')
  })

  it('選單顯示自訂名稱與「帳戶設定」，從設定更換學號會開啟同步對話框', async () => {
    mockApi({ demo: DEMO_ENABLED, profile: PROFILE })
    render(<AccountMenu />)
    const user = await openMenu()

    expect(await screen.findByText('小海')).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: /帳戶設定/ }))

    const settings = await screen.findByRole('dialog', { name: '帳戶設定' })
    expect(settings).toBeVisible()
    expect(await screen.findByText('dev-student@example.edu')).toBeVisible()
    expect(screen.getByText('B12****78')).toBeVisible()

    await user.click(screen.getByRole('button', { name: /更換學號/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '帳戶設定' })).toBeNull())
    expect(await screen.findByRole('dialog', { name: '同步教務資料' })).toBeVisible()
    expect(await screen.findByLabelText('學號')).toBeVisible()
    expect(screen.getByRole('button', { name: '開始同步' })).toBeVisible()
  })

  it('未登入且非開發環境：顯示尚未登入與 Google 登入', async () => {
    mockApi({})
    render(<AccountMenu />)
    await openMenu()

    expect(await screen.findByText('尚未登入')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /用 Google 登入/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /登出/ })).toBeNull()
  })
})
