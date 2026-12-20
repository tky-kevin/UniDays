import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp } from '../app.js'
import type { QueryFn } from '../app.js'
import { createDemoRoutes } from './demo.js'

const silent = { info: () => undefined, error: () => undefined }
const open: Server[] = []
const originalDevUser = process.env.DEV_USER_SUB

beforeEach(() => {
  delete process.env.DEV_USER_SUB
})

afterEach(() => {
  if (originalDevUser === undefined) delete process.env.DEV_USER_SUB
  else process.env.DEV_USER_SUB = originalDevUser
})

const USERS = [
  { google_sub: 'dev-student', email: 'dev-student@example.edu', role: 'student' },
  { google_sub: 'dev-admin', email: 'dev-admin@example.edu', role: 'student' },
  { google_sub: 'dev-sysadmin', email: 'root@example.edu', role: 'sysadmin' },
]

const query: QueryFn = async (text, params) => {
  if (text.includes('google_sub = any')) {
    const subs = params?.[0] as string[]
    return { rows: USERS.filter((user) => subs.includes(user.google_sub)).sort((a, b) => a.google_sub.localeCompare(b.google_sub)) }
  }
  if (text.includes('google_sub = $1')) {
    return { rows: USERS.filter((user) => user.google_sub === params?.[0]) }
  }
  return { rows: [] }
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

async function start(nodeEnv = 'test'): Promise<string> {
  const server = createServer(
    createApp({ query, routes: createDemoRoutes({ query, nodeEnv }), logger: silent }),
  )
  open.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

async function call(base: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${base}${path}`, init)
  const text = await response.text()
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, any>) : {},
    cookie: response.headers.get('set-cookie'),
  }
}

describe('demo 身分切換', () => {
  it('GET 回傳可切換身分與目前身分', async () => {
    const base = await start()
    const result = await call(base, '/auth/demo')
    expect(result.status).toBe(200)
    expect(result.body.data.enabled).toBe(true)
    expect(result.body.data.current).toBe('dev-student')
    expect(result.body.data.source).toBe('fallback')
    expect(result.body.data.identities.map((identity: any) => identity.sub)).toEqual([
      'dev-admin',
      'dev-student',
      'dev-sysadmin',
    ])
  })

  it('POST 設定 cookie，下一次 GET 反映新身分；DELETE 清除', async () => {
    const base = await start()
    const switched = await call(base, '/auth/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ sub: 'dev-admin' }),
    })
    expect(switched.status).toBe(200)
    expect(switched.body.data.sub).toBe('dev-admin')
    expect(switched.cookie).toContain('planner_demo_identity=dev-admin')

    const withCookie = await call(base, '/auth/demo', {
      headers: { Cookie: 'planner_demo_identity=dev-admin' },
    })
    expect(withCookie.body.data.current).toBe('dev-admin')
    expect(withCookie.body.data.source).toBe('cookie')

    const cleared = await call(base, '/auth/demo', {
      method: 'DELETE',
      headers: { Origin: base },
    })
    expect(cleared.status).toBe(204)
    expect(cleared.cookie).toContain('planner_demo_identity=')
  })

  it('不支援的身分回 400', async () => {
    const base = await start()
    const result = await call(base, '/auth/demo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ sub: 'someone-else' }),
    })
    expect(result.status).toBe(400)
    expect(result.body.error.code).toBe('REQUEST_INVALID')
  })

  it('production 回 404，不開放切換', async () => {
    const base = await start('production')
    const result = await call(base, '/auth/demo')
    expect(result.status).toBe(404)
    expect(result.body.error.code).toBe('RESOURCE_NOT_FOUND')
  })
})
