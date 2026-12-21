// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { useLocation } from 'wouter'
import { AdminAccessGate } from './AdminAccessGate'
import { canAccessAdmin, resolveEffectiveIdentity, type SessionResponse } from '@/api/identity'
import type { DemoResponse } from './demoIdentities'

const META = { requestId: 'test', generatedAt: '2026-01-01T00:00:00+08:00' }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function mockAuth({
  session = null,
  demo = null,
}: {
  session?: SessionResponse | null
  demo?: DemoResponse | null
}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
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
      return json({ data: {}, meta: META })
    }),
  )
}

function makeSession(overrides: Partial<SessionResponse> = {}): SessionResponse {
  return {
    user: { userId: 'u1', email: 'student@example.edu', displayName: null },
    role: 'student',
    expiresAt: '2026-12-31T00:00:00+08:00',
    ...overrides,
  }
}

function makeDemo(overrides: Partial<DemoResponse> = {}): DemoResponse {
  return {
    enabled: true,
    current: 'dev-student',
    source: 'fallback',
    identities: [
      { sub: 'dev-student', email: 'dev-student@example.edu', role: 'student' },
      { sub: 'dev-admin', email: 'dev-admin@example.edu', role: 'admin' },
      { sub: 'dev-sysadmin', email: 'root@example.edu', role: 'sysadmin' },
    ],
    ...overrides,
  }
}

function LocationProbe() {
  const [location] = useLocation()
  return <span data-testid="location">{location}</span>
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState({}, '', '/')
})

describe('前端身分判斷', () => {
  it('學生、管理員與 Demo 帳號的管理權限', () => {
    expect(canAccessAdmin(null)).toBe(false)
    expect(canAccessAdmin(resolveEffectiveIdentity(makeSession(), null))).toBe(false)
    expect(canAccessAdmin(resolveEffectiveIdentity(makeSession({ role: 'admin' }), null))).toBe(true)
    expect(canAccessAdmin(resolveEffectiveIdentity(makeSession({ role: 'sysadmin' }), null))).toBe(true)

    const demoAdmin = resolveEffectiveIdentity(null, makeDemo({ current: 'dev-admin', source: 'cookie' }))
    expect(canAccessAdmin(demoAdmin)).toBe(true)
    const demoStudent = resolveEffectiveIdentity(null, makeDemo({ current: 'dev-student' }))
    expect(canAccessAdmin(demoStudent)).toBe(false)
  })

  it('明確選過的 Demo cookie 優先於 Google session', () => {
    const demo = makeDemo({ current: 'dev-admin', source: 'cookie' })
    const active = resolveEffectiveIdentity(makeSession(), demo)
    expect(active?.kind).toBe('demo')
    expect(canAccessAdmin(active)).toBe(true)

    const fallback = makeDemo({ current: 'dev-admin', source: 'fallback' })
    const fromSession = resolveEffectiveIdentity(makeSession(), fallback)
    expect(fromSession?.kind).toBe('google')
    expect(canAccessAdmin(fromSession)).toBe(false)
  })
})

describe('AdminAccessGate', () => {
  it('學生帳號進入管理端會自動導回學生首頁，且不掛載管理內容', async () => {
    mockAuth({ session: makeSession() })
    window.history.replaceState({}, '', '/admin/rules')
    render(
      <>
        <AdminAccessGate>
          <p>管理內容</p>
        </AdminAccessGate>
        <LocationProbe />
      </>,
    )

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/'))
    expect(screen.queryByText('管理內容')).toBeNull()
    expect(window.location.pathname).toBe('/')
  })

  it('未登入或只有學生 Demo 身分也會被導回', async () => {
    mockAuth({ demo: makeDemo({ current: 'dev-student' }) })
    window.history.replaceState({}, '', '/admin')
    render(
      <>
        <AdminAccessGate>
          <p>管理內容</p>
        </AdminAccessGate>
        <LocationProbe />
      </>,
    )

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/'))
    expect(screen.queryByText('管理內容')).toBeNull()
  })

  it('管理員與最高管理員可進入管理端', async () => {
    mockAuth({ session: makeSession({ role: 'admin' }) })
    window.history.replaceState({}, '', '/admin')
    render(
      <AdminAccessGate>
        <p>管理內容</p>
      </AdminAccessGate>,
    )

    expect(await screen.findByText('管理內容')).toBeInTheDocument()
  })

  it('Demo 管理員 cookie 可進入管理端，即使同時有學生 Google session', async () => {
    mockAuth({
      session: makeSession(),
      demo: makeDemo({ current: 'dev-sysadmin', source: 'cookie' }),
    })
    window.history.replaceState({}, '', '/admin')
    render(
      <AdminAccessGate>
        <p>管理內容</p>
      </AdminAccessGate>,
    )

    expect(await screen.findByText('管理內容')).toBeInTheDocument()
  })
})
