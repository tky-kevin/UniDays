// 需要真實 PostgreSQL：`npm run test:db`
// 驗證計畫的整份取代是 idempotent（同一學期重複 PUT 不會撞主鍵），且會刪掉不在新清單的課程。
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Pool } from 'pg'
import { createApp } from '../app.js'
import type { QueryFn } from '../app.js'
import { createPlanRoutes } from './plan.js'
import { loadDotEnv, readConfig } from '../env.js'

const silent = { info: () => undefined, error: () => undefined }
const USER_SUB = 'test-plan-user'
let pool: Pool
let server: Server | undefined
let base = ''
let userId = ''

beforeAll(async () => {
  loadDotEnv()
  pool = new Pool({ connectionString: readConfig().databaseUrl, connectionTimeoutMillis: 2_000 })
  const user = await pool.query(
    `insert into users (google_sub, email, role, dept_id, entry_year, program)
     values ($1, 'test-plan@example.edu', 'student', 'cse', 113, 'day')
     on conflict (google_sub) do update set dept_id = excluded.dept_id, entry_year = excluded.entry_year, program = excluded.program
     returning user_id`,
    [USER_SUB],
  )
  userId = user.rows[0].user_id
  await pool.query(
    `insert into courses (course_code, course_name_zh, credits, department)
     values ('TEST-PLAN-1', '測試課一', 3, '資訊工程學系'),
            ('TEST-PLAN-2', '測試課二', 2, '資訊工程學系')
     on conflict (course_code) do nothing`,
  )
  const query: QueryFn = async (text, params) => {
    const result = await pool.query(text, params ? [...params] : undefined)
    return { rows: result.rows }
  }
  server = createServer(createApp({ query, routes: createPlanRoutes({ query, devUserSub: USER_SUB }), logger: silent }))
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()))
  await pool.query(`delete from users where google_sub = $1`, [USER_SUB])
  await pool.query(`delete from courses where course_code = any($1::text[])`, [['TEST-PLAN-1', 'TEST-PLAN-2']])
  await pool?.end()
})

async function putPlan(items: Array<{ courseCode: string }>) {
  return fetch(`${base}/api/me/plan`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ term: '115-1', items }),
  })
}

describe('PUT /api/me/plan（真實資料庫）', () => {
  it('同一學期重複 PUT 不會撞主鍵，且會移除不在新清單的課程', async () => {
    const first = await putPlan([{ courseCode: 'TEST-PLAN-1' }, { courseCode: 'TEST-PLAN-2' }])
    expect(first.status).toBe(200)
    const firstBody = (await first.json()) as { data: { items: Array<{ courseCode: string }> } }
    expect(firstBody.data.items.map((item) => item.courseCode).sort()).toEqual(['TEST-PLAN-1', 'TEST-PLAN-2'])

    const second = await putPlan([{ courseCode: 'TEST-PLAN-1' }])
    expect(second.status).toBe(200)
    const secondBody = (await second.json()) as { data: { items: Array<{ courseCode: string }> } }
    expect(secondBody.data.items.map((item) => item.courseCode)).toEqual(['TEST-PLAN-1'])

    const stored = await pool.query(`select course_code from student_plans where user_id = $1 order by course_code`, [userId])
    expect(stored.rows.map((row) => row.course_code)).toEqual(['TEST-PLAN-1'])
  })

  it('空 items 清空該學期計畫', async () => {
    const response = await putPlan([])
    expect(response.status).toBe(200)
    const body = (await response.json()) as { data: { items: unknown[]; term: string } }
    expect(body.data.items).toEqual([])
    expect(body.data.term).toBe('115-1')
  })

  it('不在課程主檔的課回 422 COURSE_NOT_FOUND，且不動原計畫', async () => {
    await putPlan([{ courseCode: 'TEST-PLAN-1' }])
    const response = await putPlan([{ courseCode: 'NOPE-999' }])
    expect(response.status).toBe(422)
    const body = (await response.json()) as { error: { code: string } }
    expect(body.error.code).toBe('COURSE_NOT_FOUND')
    const stored = await pool.query(`select course_code from student_plans where user_id = $1`, [userId])
    expect(stored.rows.map((row) => row.course_code)).toEqual(['TEST-PLAN-1'])
  })
})
