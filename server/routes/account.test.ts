import { afterEach, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp } from '../app.js'
import type { QueryFn } from '../app.js'
import { createAccountRoutes } from './account.js'
import { detectImageMime } from './account.js'

const silent = { info: () => undefined, error: () => undefined }
const open: Server[] = []

const DEV_USER = {
  user_id: '6f1c0000-0000-4000-8000-000000000001',
  email: 'dev@example.com',
  role: 'student',
  google_sub: 'dev-student',
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from([0x56, 0x50, 0x38, 0x20]),
])

interface FakeState {
  avatar: { mime_type: string; bytes: Buffer; updated_at: string } | null
  puts: number
  deletes: number
}

function fakeState(overrides: Partial<FakeState> = {}): FakeState {
  return { avatar: null, puts: 0, deletes: 0, ...overrides }
}

function fakeQuery(state: FakeState): QueryFn {
  return async (text, params) => {
    if (text.includes('where google_sub')) return { rows: [DEV_USER] }
    if (text.includes('from sessions')) return { rows: [] }
    if (text.includes('from departments')) {
      return {
        rows: [
          { dept_id: 'cse', name: '資訊工程學系', college: '工學院' },
          { dept_id: 'mmd', name: '商船學系', college: null },
        ],
      }
    }
    if (text.includes('insert into user_avatars')) {
      state.puts += 1
      state.avatar = {
        mime_type: String(params?.[1]),
        bytes: params?.[2] as Buffer,
        updated_at: '2026-12-20T00:00:00.000Z',
      }
      return { rows: [{ updated_at: state.avatar.updated_at }] }
    }
    if (text.includes('delete from user_avatars')) {
      state.deletes += 1
      state.avatar = null
      return { rows: [] }
    }
    if (text.includes('from user_avatars')) {
      return state.avatar ? { rows: [state.avatar] } : { rows: [] }
    }
    return { rows: [] }
  }
}

async function start(options: { devUserSub?: string | undefined; state?: FakeState } = {}): Promise<string> {
  const devUserSub = 'devUserSub' in options ? options.devUserSub : 'dev-student'
  const state = options.state ?? fakeState()
  const query = fakeQuery(state)
  const server = createServer(
    createApp({
      query,
      logger: silent,
      routes: createAccountRoutes({ query, devUserSub, nodeEnv: 'test' }),
    }),
  )
  open.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

function dataUrl(mime: string, bytes: Buffer): string {
  return `data:${mime};base64,${bytes.toString('base64')}`
}

function putAvatar(base: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}/api/me/avatar`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

describe('detectImageMime', () => {
  it('只辨識 PNG／JPEG／WebP 的 magic bytes', () => {
    expect(detectImageMime(PNG)).toBe('image/png')
    expect(detectImageMime(JPEG)).toBe('image/jpeg')
    expect(detectImageMime(WEBP)).toBe('image/webp')
    expect(detectImageMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull()
    expect(detectImageMime(Buffer.from('GIF89a'))).toBeNull()
  })
})

describe('GET /api/departments', () => {
  it('未登入回 401', async () => {
    const base = await start({ devUserSub: undefined })
    const response = await fetch(`${base}/api/departments`)
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe('AUTH_REQUIRED')
  })

  it('回傳啟用中的系所清單，camelCase 欄位', async () => {
    const base = await start()
    const response = await fetch(`${base}/api/departments`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect((await response.json()).data.departments).toEqual([
      { deptId: 'cse', name: '資訊工程學系', college: '工學院' },
      { deptId: 'mmd', name: '商船學系', college: null },
    ])
  })
})

describe('PUT/GET/DELETE /api/me/avatar', () => {
  it('未登入時回 401', async () => {
    const base = await start({ devUserSub: undefined })
    const response = await putAvatar(base, { dataUrl: dataUrl('image/png', PNG) })
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe('AUTH_REQUIRED')
  })

  it('不同源回 403', async () => {
    const base = await start()
    const response = await putAvatar(
      base,
      { dataUrl: dataUrl('image/png', PNG) },
      { Origin: 'https://evil.example' },
    )
    expect(response.status).toBe(403)
    expect((await response.json()).error.code).toBe('AUTH_ORIGIN_MISMATCH')
  })

  it('拒絕 SVG／GIF、偽造 magic bytes、型別不符與超過 256 KB 的檔案', async () => {
    const state = fakeState()
    const base = await start({ state })

    const svg = await putAvatar(base, {
      dataUrl: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`,
    })
    expect(svg.status).toBe(400)
    expect((await svg.json()).error.details[0].reason).toBe('unsupported-format')

    const gif = await putAvatar(base, {
      dataUrl: `data:image/gif;base64,${Buffer.from('GIF89a').toString('base64')}`,
    })
    expect(gif.status).toBe(400)
    expect((await gif.json()).error.details[0].reason).toBe('unsupported-format')

    const fakePng = await putAvatar(base, { dataUrl: dataUrl('image/png', Buffer.from('not an image')) })
    expect(fakePng.status).toBe(400)
    expect((await fakePng.json()).error.details[0].reason).toBe('unsupported-image')

    const mismatch = await putAvatar(base, { dataUrl: dataUrl('image/png', JPEG) })
    expect(mismatch.status).toBe(400)
    expect((await mismatch.json()).error.details[0].reason).toBe('mime-mismatch')

    const tooLarge = Buffer.concat([PNG, Buffer.alloc(256 * 1024)])
    const tooBig = await putAvatar(base, { dataUrl: dataUrl('image/png', tooLarge) })
    expect(tooBig.status).toBe(400)
    expect((await tooBig.json()).error.details[0].reason).toBe('avatar-too-large')

    expect(state.puts).toBe(0)
  })

  it('拒絕未知欄位與非 JSON body', async () => {
    const base = await start()
    const unknown = await putAvatar(base, { dataUrl: dataUrl('image/png', PNG), extra: true })
    expect(unknown.status).toBe(400)
    expect((await unknown.json()).error.details[0].reason).toBe('unknown-field')

    const badJson = await fetch(`${base}/api/me/avatar`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad',
    })
    expect(badJson.status).toBe(400)
    expect((await badJson.json()).error.code).toBe('REQUEST_INVALID')
  })

  it('成功上傳後 GET 回二進位與 no-store，DELETE 後回 404', async () => {
    const state = fakeState()
    const base = await start({ state })

    const missing = await fetch(`${base}/api/me/avatar`)
    expect(missing.status).toBe(404)
    expect((await missing.json()).error.code).toBe('RESOURCE_NOT_FOUND')

    const uploaded = await putAvatar(base, { dataUrl: dataUrl('image/png', PNG) })
    expect(uploaded.status).toBe(200)
    expect((await uploaded.json()).data.avatarUrl).toBe(
      `/api/me/avatar?v=${Date.parse('2026-12-20T00:00:00.000Z')}`,
    )
    expect(state.puts).toBe(1)

    const fetched = await fetch(`${base}/api/me/avatar`)
    expect(fetched.status).toBe(200)
    expect(fetched.headers.get('content-type')).toBe('image/png')
    expect(fetched.headers.get('cache-control')).toBe('private, no-store')
    expect(fetched.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await fetched.arrayBuffer()).equals(PNG)).toBe(true)

    const replaced = await putAvatar(base, { dataUrl: dataUrl('image/webp', WEBP) })
    expect(replaced.status).toBe(200)
    expect(state.avatar?.mime_type).toBe('image/webp')

    const removed = await fetch(`${base}/api/me/avatar`, { method: 'DELETE' })
    expect(removed.status).toBe(204)
    expect(state.deletes).toBe(1)
    expect((await fetch(`${base}/api/me/avatar`)).status).toBe(404)
  })
})
