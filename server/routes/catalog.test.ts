import { afterEach, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp } from '../app.js'
import type { QueryFn } from '../app.js'
import { createCatalogRoutes } from './catalog.js'

const silent = { info: () => undefined, error: () => undefined }
const open: Server[] = []

const courseRow = (courseCode: string) => ({
  course_code: courseCode,
  course_name_zh: `課程 ${courseCode}`,
  course_name_en: null,
  credits: '3.0',
  hours: '3.0',
  department: '資訊工程學系',
  department_id: 'cse',
  requirement_kind: 'required',
  primary_area: null,
  secondary_area: null,
  curriculum_attribute: null,
  offering_count: 1,
  latest_term: '115-1',
  offered_terms: ['115-1'],
})

async function start(query: QueryFn): Promise<string> {
  const server = createServer(createApp({ query, routes: createCatalogRoutes({ query }), logger: silent }))
  open.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))))
})

describe('GET /api/courses', () => {
  it('回傳分頁結果與 nextCursor，並把 LIKE 萬用字元跳脫', async () => {
    let captured: readonly unknown[] = []
    const query: QueryFn = async (text, params) => {
      captured = params ?? []
      if (text.includes('from courses c')) return { rows: [courseRow('A1'), courseRow('A2'), courseRow('A3')] }
      return { rows: [] }
    }
    const base = await start(query)
    const response = await fetch(`${base}/api/courses?q=50%25&limit=2`)
    const body = (await response.json()) as {
      data: { items: Array<{ courseCode: string }>; nextCursor: string | null }
    }
    expect(response.status).toBe(200)
    expect(body.data.items.map((item) => item.courseCode)).toEqual(['A1', 'A2'])
    expect(body.data.nextCursor).toBe('A2')
    expect(captured[0]).toBe('%50\\%%')
    expect(captured[6]).toBe(3)
  })

  it('拒絕非法 term／limit／requirement，且不查資料庫', async () => {
    let queried = false
    const query: QueryFn = async () => {
      queried = true
      return { rows: [] }
    }
    const base = await start(query)
    expect((await fetch(`${base}/api/courses?term=1151`)).status).toBe(400)
    expect((await fetch(`${base}/api/courses?limit=0`)).status).toBe(400)
    expect((await fetch(`${base}/api/courses?requirement=nope`)).status).toBe(400)
    expect(queried).toBe(false)
  })
})

describe('GET /api/courses/{courseCode}', () => {
  it('回傳課程詳細、開課清單、先修與 offeringCount', async () => {
    const query: QueryFn = async (text) => {
      if (text.includes('from courses c where c.course_code = $1')) {
        return {
          rows: [
            {
              ...courseRow('A1'),
              description: '課程說明',
              objective_zh: '目標',
              objective_en: null,
              prerequisites_text_zh: '無',
              prerequisites_text_en: null,
              core_competencies: null,
              sustainable_goals: ['4'],
              feature_domains: [],
              source_pkno: 'PK1',
              last_seen_term: '115-2',
              offering_count: 2,
              latest_term: '115-2',
              offered_terms: ['115-2', '115-1'],
            },
          ],
        }
      }
      if (text.includes('from course_offerings')) {
        return {
          rows: [
            {
              offering_id: 'o1',
              course_code: 'A1',
              term: '115-2',
              section: '1A',
              department: '資訊工程學系',
              instructors: ['王小明'],
              requirement_kind: 'required',
              credits: '3.0',
              hours: '3.0',
              enrollment_limit_min: null,
              enrollment_limit_max: 60,
              enrollment: 42,
              meeting_slots: [],
              classroom: null,
              distance_learning: false,
              schedule_status: 'normal',
            },
          ],
        }
      }
      return {
        rows: [
          {
            course_code: 'A1',
            prerequisite_text_zh: '無',
            prerequisite_text_en: null,
            prerequisite_codes: [],
            confidence: 'text-only',
            source: 'AIS',
          },
        ],
      }
    }
    const base = await start(query)
    const response = await fetch(`${base}/api/courses/A1`)
    const body = (await response.json()) as {
      data: { course: { offeringCount: number; latestTerm: string }; offerings: unknown[]; prerequisites: { textZh: string } }
    }
    expect(response.status).toBe(200)
    expect(body.data.course.offeringCount).toBe(2)
    expect(body.data.course.latestTerm).toBe('115-2')
    expect(body.data.offerings).toHaveLength(1)
    expect(body.data.prerequisites.textZh).toBe('無')
  })

  it('找不到課程時回 404 COURSE_NOT_FOUND', async () => {
    const query: QueryFn = async () => ({ rows: [] })
    const base = await start(query)
    const response = await fetch(`${base}/api/courses/NOPE`)
    const body = (await response.json()) as { error: { code: string } }
    expect(response.status).toBe(404)
    expect(body.error.code).toBe('COURSE_NOT_FOUND')
  })
})
