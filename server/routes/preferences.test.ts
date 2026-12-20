import { describe, expect, it } from 'vitest'
import type { IncomingMessage } from 'node:http'
import { createPreferencesRoutes } from './preferences.js'
import type { QueryFn } from '../app.js'

function setup() {
  let stored: Record<string, unknown> | null = null
  const query: QueryFn = async (text, params) => {
    if (text.includes('from users where google_sub')) {
      return { rows: [{ user_id: 'u1', email: 'student@example.edu', role: 'student', google_sub: 'dev-student' }] }
    }
    if (text.includes('select preferences from user_preferences')) {
      return { rows: stored ? [{ preferences: stored }] : [] }
    }
    if (text.includes('insert into user_preferences')) {
      const patch = JSON.parse(String(params?.[1] ?? '{}')) as Record<string, unknown>
      stored = { ...(stored ?? {}), ...patch }
      return { rows: [{ preferences: stored }] }
    }
    return { rows: [] }
  }
  return { query, getStored: () => stored }
}

async function invoke(
  routes: ReturnType<typeof createPreferencesRoutes>,
  index: number,
  query: QueryFn,
  body?: unknown,
  options: { devUserSub?: string } = {},
) {
  void options
  const request = {
    headers: {},
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  } as unknown as IncomingMessage
  return routes[index]!.handler({
    req: request,
    url: new URL('http://localhost/api/me/preferences'),
    requestId: 'req-1',
    query,
    params: {},
  })
}

describe('使用者偏好設定 API', () => {
  it('GET 空資料回空物件；PATCH 可分別儲存主題、計分規定與最近搜尋', async () => {
    const { query, getStored } = setup()
    const routes = createPreferencesRoutes({ query, devUserSub: 'dev-student', nodeEnv: 'test' })

    const initial = await invoke(routes, 0, query)
    expect(initial.status).toBe(200)
    expect((initial.body as any).data.preferences).toEqual({})

    const themed = await invoke(routes, 1, query, { theme: 'dark' })
    expect(themed.status).toBe(200)
    expect((themed.body as any).data.preferences.theme).toBe('dark')

    const grading = await invoke(routes, 1, query, {
      grading: {
        selectedId: 'custom-1',
        custom: [
          {
            id: 'custom-1',
            name: '我的對照表',
            description: '自訂',
            maxScore: 100,
            builtin: false,
            bands: [
              { min: 80, max: 100, letter: 'A', label: 'A', points: 4 },
              { min: 0, max: 79, letter: 'F', label: 'F', points: 0 },
            ],
          },
        ],
      },
    })
    expect(grading.status).toBe(200)
    expect((grading.body as any).data.preferences.grading.selectedId).toBe('custom-1')

    const recent = await invoke(routes, 1, query, { recentSearches: ['課表', '學分', '課表', '  '] })
    expect(recent.status).toBe(200)
    expect((recent.body as any).data.preferences.recentSearches).toEqual(['課表', '學分'])
    expect((recent.body as any).data.preferences.theme).toBe('dark')
    expect(getStored()).toMatchObject({ theme: 'dark' })

    const readBack = await invoke(routes, 0, query)
    expect((readBack.body as any).data.preferences.grading.selectedId).toBe('custom-1')
  })

  it('拒絕不合法欄位、主題、計分規定與最近搜尋', async () => {
    const { query } = setup()
    const routes = createPreferencesRoutes({ query, devUserSub: 'dev-student', nodeEnv: 'test' })

    const unknown = await invoke(routes, 1, query, { foo: 'bar' })
    expect(unknown.status).toBe(400)
    const badTheme = await invoke(routes, 1, query, { theme: 'blue' })
    expect(badTheme.status).toBe(400)
    const badSelected = await invoke(routes, 1, query, { grading: { selectedId: 'nope', custom: [] } })
    expect(badSelected.status).toBe(400)
    const badBand = await invoke(routes, 1, query, {
      grading: {
        selectedId: 'custom-1',
        custom: [
          {
            id: 'custom-1',
            name: '壞範本',
            description: '',
            maxScore: 100,
            bands: [{ min: 0, max: 100, letter: 'A', label: 'A' }],
          },
        ],
      },
    })
    expect(badBand.status).toBe(400)
    const badRecent = await invoke(routes, 1, query, { recentSearches: 'not-array' })
    expect(badRecent.status).toBe(400)
  })
})
