// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SyncDialog } from './SyncDialog'

const META = { requestId: 'req-sync', generatedAt: '2026-11-17T04:00:00+08:00' }

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

function profileBody(studentIdMasked: string | null) {
  return {
    data: { deptId: 'cse', entryYear: 113, program: 'day', studentIdMasked },
    meta: META,
  }
}

const UNBOUND = profileBody(null)
const BOUND = profileBody('B12****34')

function startBody(ttlMs = 120_000, source: 'bound' | 'request' = 'request') {
  return {
    data: {
      syncId: 'sync-1',
      captchaImage: 'data:image/png;base64,AAA',
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
      accountMasked: 'B12****34',
      source,
    },
    meta: META,
  }
}

const RESULT = {
  status: 'succeeded',
  counts: { total: 42, passed: 30, failed: 2, inProgress: 8, unknown: 2 },
  dataSyncedAt: '2026-11-17T04:00:05+08:00',
  unmatched: [{ courseCode: 'XX1', courseName: '未知課程' }],
  profile: { deptId: 'cse', entryYear: 113, missing: [] },
  warnings: ['1 筆課程學分數與課綱不一致'],
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function bodyAt(fetchMock: ReturnType<typeof stubFetch>, index: number): unknown {
  const [, init] = fetchMock.mock.calls[index] as [string, RequestInit]
  return JSON.parse(String(init.body))
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('SyncDialog（AIS 同步）', () => {
  it('首次同步：輸入學號＋密碼 → 驗證碼 → 結果，成功後通知父層重新載入', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onSynced = vi.fn()
    const fetchMock = stubFetch(
      jsonResponse(UNBOUND),
      jsonResponse(startBody(), 202),
      jsonResponse({ data: RESULT, meta: META }),
    )

    render(<SyncDialog onClose={onClose} onSynced={onSynced} />)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')

    const accountInput = await screen.findByLabelText('學號')
    await user.type(accountInput, 'b12345678')
    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/me/profile')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/me/sync/ais')
    expect(bodyAt(fetchMock, 1)).toEqual({ account: 'B12345678', password: 'secret' })

    const image = await screen.findByAltText('AIS 驗證碼')
    expect(image).toHaveAttribute('src', 'data:image/png;base64,AAA')
    expect(screen.getByText('B12****34')).toBeVisible()
    const input = screen.getByLabelText('驗證碼')
    expect(document.activeElement).toBe(input)

    await user.type(input, 'a1b2')
    await user.click(screen.getByRole('button', { name: '確認' }))

    expect(await screen.findByText('同步完成')).toBeVisible()
    expect(screen.getByText('未對應課程 1 筆')).toBeVisible()
    expect(screen.getByText(/XX1/)).toBeVisible()
    expect(screen.getByText(/1 筆課程學分數與課綱不一致/)).toBeVisible()
    expect(onSynced).toHaveBeenCalledTimes(1)

    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/me/sync/ais/sync-1')
    expect(bodyAt(fetchMock, 2)).toEqual({ captcha: 'a1b2' })

    await user.click(screen.getByRole('button', { name: '完成' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('已綁定學號：只顯示遮蔽學號與密碼欄位，開始同步不重送學號', async () => {
    const user = userEvent.setup()
    const fetchMock = stubFetch(jsonResponse(BOUND), jsonResponse(startBody(120_000, 'bound'), 202))

    render(<SyncDialog onClose={vi.fn()} />)

    expect(await screen.findByText('B12****34')).toBeVisible()
    expect(screen.getByText(/已綁定學號/)).toBeVisible()
    expect(screen.queryByLabelText('學號')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))

    expect(await screen.findByAltText('AIS 驗證碼')).toBeVisible()
    expect(bodyAt(fetchMock, 1)).toEqual({ password: 'secret' })
  })

  it('已綁定學號仍可輸入新學號更換，送出時一定帶學號', async () => {
    const user = userEvent.setup()
    const fetchMock = stubFetch(jsonResponse(BOUND), jsonResponse(startBody(), 202))

    render(<SyncDialog onClose={vi.fn()} />)
    await screen.findByText('B12****34')

    await user.click(screen.getByRole('button', { name: '更換學號' }))
    const input = screen.getByLabelText('學號')
    expect(input).toHaveValue('')
    await user.type(input, 'b99999999')
    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))

    await screen.findByAltText('AIS 驗證碼')
    expect(bodyAt(fetchMock, 1)).toEqual({ account: 'B99999999', password: 'secret' })
  })

  it('未填學號或密碼時在欄位旁提示，不送出同步請求', async () => {
    const user = userEvent.setup()
    const fetchMock = stubFetch(jsonResponse(UNBOUND))

    render(<SyncDialog onClose={vi.fn()} />)
    await screen.findByLabelText('學號')
    await user.click(screen.getByRole('button', { name: '開始同步' }))

    expect(await screen.findByText('請輸入 4–32 碼英數字的學號。')).toBeVisible()
    expect(screen.getByText('請輸入 AIS 密碼。')).toBeVisible()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('驗證碼格式不對在欄位旁提示，不送出請求', async () => {
    const user = userEvent.setup()
    const fetchMock = stubFetch(jsonResponse(BOUND), jsonResponse(startBody(120_000, 'bound'), 202))

    render(<SyncDialog onClose={vi.fn()} />)
    await screen.findByText('B12****34')
    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))
    await screen.findByLabelText('驗證碼')

    await user.type(screen.getByLabelText('驗證碼'), '12')
    await user.click(screen.getByRole('button', { name: '確認' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('四碼英數字')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('502 顯示 error.code、message 與「前次快照仍可用」，並可重試或返回修改', async () => {
    const user = userEvent.setup()
    stubFetch(
      jsonResponse(BOUND),
      jsonResponse(startBody(120_000, 'bound'), 202),
      jsonResponse(
        { error: { code: 'AIS_LOGIN_REJECTED', message: 'AIS 帳號或密碼不正確。', retryable: true }, meta: META },
        502,
      ),
    )

    render(<SyncDialog onClose={vi.fn()} />)
    await screen.findByText('B12****34')
    await user.type(screen.getByLabelText('AIS 密碼'), 'wrong')
    await user.click(screen.getByRole('button', { name: '開始同步' }))
    await screen.findByLabelText('驗證碼')

    await user.type(screen.getByLabelText('驗證碼'), 'A1B2')
    await user.click(screen.getByRole('button', { name: '確認' }))

    expect(await screen.findByText('AIS_LOGIN_REJECTED')).toBeVisible()
    expect(screen.getByText('AIS 帳號或密碼不正確。')).toBeVisible()
    expect(screen.getByText(/前次快照仍可用/)).toBeVisible()
    expect(screen.getByRole('button', { name: '再試一次' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(screen.getByLabelText('AIS 密碼')).toHaveValue('wrong')
    expect(screen.queryByText('AIS_LOGIN_REJECTED')).not.toBeInTheDocument()
  })

  it('倒數到 expiresAt 就切到 SYNC_EXPIRED 並停止輸入', async () => {
    vi.useFakeTimers()
    stubFetch(jsonResponse(BOUND), jsonResponse(startBody(2000, 'bound'), 202))

    render(<SyncDialog onClose={vi.fn()} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    fireEvent.change(screen.getByLabelText('AIS 密碼'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: '開始同步' }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    expect(screen.getByAltText('AIS 驗證碼')).toBeVisible()
    expect(screen.getByText('剩餘 2 秒')).toBeVisible()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(screen.getByText('剩餘 1 秒')).toBeVisible()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(screen.getByText('SYNC_EXPIRED')).toBeVisible()
    expect(screen.queryByLabelText('驗證碼')).not.toBeInTheDocument()
    expect(screen.getByText(/驗證碼已逾時/)).toBeVisible()
  })

  it('captcha 階段按 Esc 關閉時呼叫 DELETE 取消同步', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const fetchMock = stubFetch(jsonResponse(BOUND), jsonResponse(startBody(120_000, 'bound'), 202), {
      ok: true,
      status: 204,
      text: async () => '',
    } as unknown as Response)

    render(<SyncDialog onClose={onClose} />)
    await screen.findByText('B12****34')
    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))
    await screen.findByLabelText('驗證碼')

    await user.keyboard('{Escape}')

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const [path, init] = fetchMock.mock.calls[2] as [string, RequestInit]
    expect(path).toBe('/api/me/sync/ais/sync-1')
    expect(init.method).toBe('DELETE')
  })

  it('開始同步失敗時顯示錯誤碼與訊息，非可重試錯誤不給重試', async () => {
    const user = userEvent.setup()
    const fetchMock = stubFetch(
      jsonResponse(BOUND),
      jsonResponse(
        {
          error: {
            code: 'REQUEST_INVALID',
            message: '尚未綁定學號，請先輸入學號。',
            details: [{ field: 'account', reason: 'required' }],
            retryable: false,
          },
          meta: META,
        },
        400,
      ),
    )

    render(<SyncDialog onClose={vi.fn()} />)
    await screen.findByText('B12****34')
    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))

    expect(await screen.findByText('REQUEST_INVALID')).toBeVisible()
    expect(screen.getByText('尚未綁定學號，請先輸入學號。')).toBeVisible()
    expect(screen.queryByRole('button', { name: '再試一次' })).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('查詢綁定狀態失敗時仍可手動輸入學號同步', async () => {
    const user = userEvent.setup()
    stubFetch(
      jsonResponse({ error: { code: 'INTERNAL', message: 'db down', retryable: true }, meta: META }, 500),
      jsonResponse(startBody(), 202),
    )

    render(<SyncDialog onClose={vi.fn()} />)
    expect(await screen.findByText('無法取得已綁定學號，請直接輸入學號。')).toBeVisible()
    await user.type(screen.getByLabelText('學號'), 'B12345678')
    await user.type(screen.getByLabelText('AIS 密碼'), 'secret')
    await user.click(screen.getByRole('button', { name: '開始同步' }))

    expect(await screen.findByAltText('AIS 驗證碼')).toBeVisible()
  })
})
