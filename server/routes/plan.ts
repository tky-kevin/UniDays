// 修課計畫 API：docs/design/api-spec.md §7.11。
// 邊界：一個使用者每個學期一份計畫；計畫只引用課程主檔，不在這裡改寫修課紀錄。
// what-if 由 `GET /api/me/progress?scenario=planned&planTerm=…` 重算，不另存一份規則結果。
import type { QueryFn, Reply, Route, RouteContext } from '../app.js'
import { fail, isoNow, makeMeta, ok } from '../http/envelope.js'
import { asObject, isSameOrigin, readJsonBody, RequestBodyError } from '../http/request.js'
import { resolveIdentity } from '../auth/identity.js'
import { classifyCourse, loadClassificationTable } from '../ais/classify.js'
import type { ClassificationTable } from '../ais/classify.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const MAX_PLAN_ITEMS = 30
const TERM_PATTERN = /^\d{3}-[1-4]$/

export interface PlanItemInput {
  courseCode: string
  sectionId: string
  /** offering 主鍵（catalog identityKey 的穩定 digest）；空字串代表舊資料／未指定。 */
  offeringId: string
}

export interface PlanPutBody {
  term: string
  items: PlanItemInput[]
}

export interface Problem {
  field: string
  reason: string
}

type ParseResult<T> = { ok: true; value: T } | { ok: false; problems: Problem[] }

export function parsePlanPut(value: unknown): ParseResult<PlanPutBody> {
  const object = asObject(value)
  if (!object) return { ok: false, problems: [{ field: 'body', reason: '必須是 JSON 物件' }] }
  const problems: Problem[] = []

  const term = typeof object.term === 'string' ? object.term.trim() : ''
  if (!TERM_PATTERN.test(term)) problems.push({ field: 'term', reason: '格式必須是 115-1' })

  const rawItems = object.items
  if (!Array.isArray(rawItems)) {
    problems.push({ field: 'items', reason: '必須是陣列' })
    return { ok: false, problems }
  }
  if (rawItems.length > MAX_PLAN_ITEMS) {
    problems.push({ field: 'items', reason: `最多 ${MAX_PLAN_ITEMS} 門` })
  }

  const items: PlanItemInput[] = []
  const seen = new Set<string>()
  rawItems.forEach((raw, index) => {
    const item = asObject(raw)
    if (!item) {
      problems.push({ field: `items[${index}]`, reason: '必須是物件' })
      return
    }
    const courseCode = typeof item.courseCode === 'string' ? item.courseCode.trim() : ''
    const sectionId = item.sectionId === undefined || item.sectionId === null
      ? ''
      : typeof item.sectionId === 'string'
        ? item.sectionId.trim()
        : null
    const offeringId = item.offeringId === undefined || item.offeringId === null
      ? ''
      : typeof item.offeringId === 'string'
        ? item.offeringId.trim()
        : null
    if (courseCode.length === 0 || courseCode.length > 40) {
      problems.push({ field: `items[${index}].courseCode`, reason: '長度必須是 1–40' })
    }
    if (sectionId === null || sectionId.length > 20) {
      problems.push({ field: `items[${index}].sectionId`, reason: '長度必須是 0–20' })
    }
    if (offeringId === null || offeringId.length > 80) {
      problems.push({ field: `items[${index}].offeringId`, reason: '長度必須是 0–80' })
    }
    // 課號可能重複（同課號多班／多老師）：去重鍵必須含 section＋offering。
    const dedupeKey = `${courseCode}\u0000${sectionId ?? ''}\u0000${offeringId ?? ''}`
    if (courseCode.length > 0 && seen.has(dedupeKey)) {
      problems.push({ field: `items[${index}].courseCode`, reason: `重複的課程 ${courseCode}` })
    }
    if (courseCode.length > 0) seen.add(dedupeKey)
    if (courseCode.length > 0 && sectionId !== null && offeringId !== null) {
      items.push({ courseCode, sectionId, offeringId })
    }
  })

  return problems.length === 0 ? { ok: true, value: { term, items } } : { ok: false, problems }
}

interface PlanRow {
  course_code: string
  section_id: string
  offering_id: string
  source_pkno: string | null
  catalog_pkno: string | null
  sort: number
  course_name: string | null
  credits: string | number | null
  category: string
  tags: string[] | null
  source: string
  updated_at: Date | string
  catalog_name: string | null
  catalog_credits: string | number | null
  department: string | null
  requirement_kind: string | null
  primary_area: string | null
  secondary_area: string | null
  prerequisite_text_zh: string | null
  prerequisite_text_en: string | null
  prerequisite_codes: string[] | null
  prerequisite_confidence: string | null
  offered_terms: unknown
}

interface OfferingRow {
  offering_id: string
  course_code: string
  term: string
  section: string
  department: string | null
  instructors: string[] | null
  requirement_kind: string | null
  credits: string | number
  hours: string | number | null
  enrollment_limit_min: number | null
  enrollment_limit_max: number | null
  enrollment: number | null
  meeting_slots: unknown
  classroom: string | null
  distance_learning: boolean | null
  schedule_status: string
  source_pkno: string | null
}

interface PassedRow {
  course_code: string
  course_name: string | null
  source_code: string | null
}

interface ProfileRow {
  dept_id: string | null
  entry_year: number | null
}

interface MeetingSlot {
  weekday: number
  periodCode: string
  sourceCode?: string
  room?: string | null
}

export interface PlanItem {
  courseCode: string
  sectionId: string
  /** 唯一一堂課的主鍵；空字串為舊資料。擴充比對優先用它，課號只供顯示。 */
  offeringId: string
  /** 校務內部主鍵快照（detail 頁 PKNO）；可能為 null，僅備援比對。 */
  sourcePkno: string | null
  courseName: string
  credits: number
  category: string
  tags: string[]
  source: string
  catalog: {
    courseName: string
    credits: number
    department: string | null
    requirementKind: string | null
    primaryArea: string | null
    secondaryArea: string | null
  } | null
  prerequisites: {
    textZh: string | null
    textEn: string | null
    codes: string[]
    confidence: string | null
  } | null
  offerings: Array<{
    offeringId: string
    term: string
    section: string
    instructors: string[]
    meetingSlots: MeetingSlot[]
    scheduleStatus: string
    classroom: string | null
    distanceLearning: boolean | null
  }>
  offeredTerms: string[]
  alreadyPassed: boolean
  risk: {
    prerequisite: 'met' | 'missing' | 'none' | 'unknown'
    offering: 'offered' | 'historical' | 'unknown'
    conflict: 'none' | 'conflict' | 'unknown'
  }
}

export interface PlanData {
  term: string | null
  items: PlanItem[]
  conflicts: Array<{ aCourseCode: string; bCourseCode: string; weekday: number; periodCode: string }>
  updatedAt: string | null
}

export interface PlanRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

let classificationCache: ClassificationTable | null = null

/** 目前只有 113 資工有可用的課名／課號分類；其他系所先回 unknown，不拿別系規則硬套。 */
function classificationFor(profile: ProfileRow | undefined): ClassificationTable | null {
  if (!profile || profile.dept_id !== 'cse' || profile.entry_year !== 113) return null
  try {
    classificationCache ??= loadClassificationTable()
    return classificationCache
  } catch {
    return null
  }
}

function numberOf(value: string | number | null | undefined): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function termsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function slotsOf(value: unknown): MeetingSlot[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((slot): slot is Record<string, unknown> => typeof slot === 'object' && slot !== null)
    .map((slot) => ({
      weekday: Number(slot.weekday),
      periodCode: String(slot.periodCode ?? ''),
      sourceCode: typeof slot.sourceCode === 'string' ? slot.sourceCode : undefined,
      room: typeof slot.room === 'string' ? slot.room : null,
    }))
    .filter((slot) => Number.isFinite(slot.weekday) && slot.periodCode.length > 0)
}

function offeringDto(row: OfferingRow) {
  return {
    offeringId: row.offering_id,
    term: row.term,
    section: row.section,
    instructors: row.instructors ?? [],
    meetingSlots: slotsOf(row.meeting_slots),
    scheduleStatus: row.schedule_status,
    classroom: row.classroom,
    distanceLearning: row.distance_learning,
  }
}

function selectedOffering(item: PlanItem): PlanItem['offerings'][number] | null {
  if (item.offerings.length === 0) return null
  // 課號可重複：優先用 offering_id 精準定位，其次 section，最後單一候選。
  if (item.offeringId.length > 0) {
    return item.offerings.find((offering) => offering.offeringId === item.offeringId) ?? null
  }
  if (item.sectionId.length > 0) {
    return item.offerings.find((offering) => offering.section === item.sectionId) ?? null
  }
  return item.offerings.length === 1 ? item.offerings[0] : null
}

/** 只宣稱「已知的星期／節次重疊」；週次資訊不足時回 unknown，不假裝無衝堂。 */
function markConflicts(items: PlanItem[]): PlanData['conflicts'] {
  const slots = new Map<string, Array<{ courseCode: string; slot: MeetingSlot }>>()
  let checked = true
  for (const item of items) {
    const offering = selectedOffering(item)
    if (!offering || offering.meetingSlots.length === 0 || offering.scheduleStatus === 'unknown') {
      checked = false
      continue
    }
    for (const slot of offering.meetingSlots) {
      const key = `${slot.weekday}|${slot.periodCode}`
      const entries = slots.get(key) ?? []
      entries.push({ courseCode: item.courseCode, slot })
      slots.set(key, entries)
    }
  }

  const conflicts: PlanData['conflicts'] = []
  if (checked) {
    for (const [key, entries] of slots) {
      if (entries.length < 2) continue
      const [weekday, periodCode] = key.split('|')
      for (let index = 0; index < entries.length; index += 1) {
        for (let other = index + 1; other < entries.length; other += 1) {
          if (entries[index].courseCode === entries[other].courseCode) continue
          conflicts.push({
            aCourseCode: entries[index].courseCode,
            bCourseCode: entries[other].courseCode,
            weekday: Number(weekday),
            periodCode,
          })
        }
      }
    }
    for (const item of items) item.risk.conflict = 'none'
    for (const conflict of conflicts) {
      for (const item of items) {
        if (item.courseCode === conflict.aCourseCode || item.courseCode === conflict.bCourseCode) {
          item.risk.conflict = 'conflict'
        }
      }
    }
  } else {
    for (const item of items) item.risk.conflict = 'unknown'
  }
  return conflicts
}

async function loadPlan(
  query: QueryFn,
  userId: string,
  profile: ProfileRow | undefined,
  requestedTerm: string | null,
): Promise<PlanData> {
  let term = requestedTerm
  if (term === null) {
    const latest = (
      await query(`select term from student_plans where user_id = $1::uuid order by term desc limit 1`, [userId])
    ).rows[0] as { term: string } | undefined
    term = latest?.term ?? null
  }
  if (term === null) return { term: null, items: [], conflicts: [], updatedAt: null }

  const rows = (
    await query(
      `select p.course_code, p.section_id, p.offering_id, p.source_pkno, p.sort, p.course_name, p.credits, p.category, p.tags,
              p.source, p.updated_at,
              c.course_name_zh as catalog_name, c.credits as catalog_credits,
              c.department, c.requirement_kind, c.primary_area, c.secondary_area,
              c.source_pkno as catalog_pkno,
              pr.prerequisite_text_zh, pr.prerequisite_text_en,
              pr.prerequisite_codes, pr.confidence as prerequisite_confidence,
              (select coalesce(jsonb_agg(distinct o.term order by o.term desc), '[]'::jsonb)
                 from course_offerings o
                where o.course_code = p.course_code) as offered_terms
         from student_plans p
         left join courses c on c.course_code = p.course_code
         left join course_prerequisites pr on pr.course_code = p.course_code
        where p.user_id = $1::uuid and p.term = $2
        order by p.sort, p.course_code`,
      [userId, term],
    )
  ).rows as PlanRow[]

  if (rows.length === 0) {
    return { term, items: [], conflicts: [], updatedAt: null }
  }

  const codes = rows.map((row) => row.course_code)
  const offerings = (
    await query(
      `select offering_id, course_code, term, section, department, instructors,
              requirement_kind, credits, hours, enrollment_limit_min, enrollment_limit_max,
              enrollment, meeting_slots, classroom, distance_learning, schedule_status,
              source_pkno
         from course_offerings
        where term = $1 and course_code = any($2::text[])
        order by course_code, section, offering_id`,
      [term, codes],
    )
  ).rows as OfferingRow[]
  const offeringsByCode = new Map<string, OfferingRow[]>()
  for (const offering of offerings) {
    const list = offeringsByCode.get(offering.course_code) ?? []
    list.push(offering)
    offeringsByCode.set(offering.course_code, list)
  }

  const passedRows = (
    await query(
      `select course_code, course_name, coalesce(raw->>'courseCode', '') as source_code
         from student_records
        where user_id = $1::uuid and status in ('passed', 'transfer', 'waived')`,
      [userId],
    )
  ).rows as PassedRow[]
  const passed = new Set<string>()
  for (const row of passedRows) {
    passed.add(row.course_code.toLowerCase())
    if (row.source_code) passed.add(row.source_code.toLowerCase())
    if (row.course_name) passed.add(row.course_name.toLowerCase())
  }

  const classification = classificationFor(profile)
  const items: PlanItem[] = rows.map((row) => {
    const name = row.catalog_name ?? row.course_name ?? row.course_code
    const classified = classification
      ? classifyCourse(classification, { courseName: name, courseCode: row.course_code })
      : null
    const category = classified?.category ?? (
      row.requirement_kind === 'generalEducation' ? 'CE' : row.requirement_kind === 'required' ? 'REQ' : 'unknown'
    )
    const tags = classified?.tags ?? []
    const canonical = classified?.courseCode ?? row.course_code
    const credit = numberOf(row.catalog_credits ?? row.credits)
    const itemOfferings = (offeringsByCode.get(row.course_code) ?? []).map(offeringDto)
    const offeredTerms = termsOf(row.offered_terms)
    const prereqCodes = row.prerequisite_codes ?? []
    const prereqText = row.prerequisite_text_zh ?? row.prerequisite_text_en ?? ''
    const prerequisiteRisk: PlanItem['risk']['prerequisite'] =
      row.prerequisite_text_zh === null && row.prerequisite_text_en === null && prereqCodes.length === 0
        ? 'unknown'
        : prereqCodes.length > 0
          ? prereqCodes.every((code) => passed.has(code.toLowerCase()))
            ? 'met'
            : 'missing'
          : prereqText.trim().length === 0
            ? 'none'
            : 'unknown'
    return {
      courseCode: row.course_code,
      sectionId: row.section_id,
      offeringId: row.offering_id ?? '',
      sourcePkno: row.source_pkno ?? row.catalog_pkno ?? null,
      courseName: name,
      credits: credit,
      category,
      tags,
      source: row.source,
      catalog: row.catalog_name
        ? {
            courseName: row.catalog_name,
            credits: numberOf(row.catalog_credits),
            department: row.department,
            requirementKind: row.requirement_kind,
            primaryArea: row.primary_area,
            secondaryArea: row.secondary_area,
          }
        : null,
      prerequisites:
        row.prerequisite_text_zh === null && row.prerequisite_text_en === null && prereqCodes.length === 0
          ? null
          : {
              textZh: row.prerequisite_text_zh,
              textEn: row.prerequisite_text_en,
              codes: prereqCodes,
              confidence: row.prerequisite_confidence,
            },
      offerings: itemOfferings,
      offeredTerms,
      alreadyPassed:
        passed.has(canonical.toLowerCase()) ||
        passed.has(row.course_code.toLowerCase()) ||
        passed.has(name.toLowerCase()),
      risk: {
        prerequisite: prerequisiteRisk,
        offering: itemOfferings.length > 0 ? 'offered' : offeredTerms.length > 0 ? 'historical' : 'unknown',
        conflict: 'unknown',
      },
    }
  })

  const conflicts = markConflicts(items)
  const updatedAt = rows
    .map((row) => (row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at)))
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => b.getTime() - a.getTime())[0]

  return {
    term,
    items,
    conflicts,
    updatedAt: updatedAt ? isoNow(updatedAt) : null,
  }
}

type BodyResult = { kind: 'ok'; value: unknown } | { kind: 'error'; reply: Reply }

async function readBody(req: RouteContext['req'], requestId: string): Promise<BodyResult> {
  try {
    const raw = await readJsonBody(req)
    return { kind: 'ok', value: raw ?? {} }
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return {
        kind: 'error',
        reply: {
          status: 400,
          body: fail(
            {
              code: 'REQUEST_INVALID',
              message: error.reason === 'too-large' ? '請求 body 過大。' : '請求 body 不是合法 JSON。',
              retryable: false,
            },
            makeMeta(requestId),
          ),
        },
      }
    }
    throw error
  }
}

function unauthorized(requestId: string): Reply {
  return {
    status: 401,
    body: fail({ code: 'AUTH_REQUIRED', message: '請先登入。', retryable: false }, makeMeta(requestId)),
  }
}

function originMismatch(requestId: string): Reply {
  return {
    status: 403,
    body: fail({ code: 'AUTH_ORIGIN_MISMATCH', message: '請求來源與站台不同源。', retryable: false }, makeMeta(requestId)),
  }
}

function invalid(requestId: string, field: string, reason: string, details?: Problem[]): Reply {
  return {
    status: 400,
    body: fail(
      {
        code: 'REQUEST_INVALID',
        message: `${field} 不合法：${reason}`,
        details: details ?? [{ field, reason }],
        retryable: false,
      },
      makeMeta(requestId),
    ),
  }
}

function unprocessable(requestId: string, code: string, message: string, details: Problem[]): Reply {
  return {
    status: 422,
    body: fail({ code, message, details, retryable: false }, makeMeta(requestId)),
  }
}

export function createPlanRoutes({ query, devUserSub, nodeEnv }: PlanRouteOptions): Route[] {
  const identityFor = (ctx: RouteContext) => resolveIdentity(ctx.req, query, { devUserSub, nodeEnv })
  const profileFor = async (userId: string): Promise<ProfileRow | undefined> =>
    (await query(`select dept_id, entry_year from users where user_id = $1::uuid`, [userId])).rows[0] as
      | ProfileRow
      | undefined

  return [
    {
      method: 'GET',
      path: '/api/me/plan',
      handler: async (ctx) => {
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const term = ctx.url.searchParams.get('term')?.trim() ?? null
        if (term !== null && !TERM_PATTERN.test(term)) {
          return invalid(ctx.requestId, 'term', '格式必須是 115-1')
        }
        const profile = await profileFor(identity.userId)
        const data = await loadPlan(query, identity.userId, profile, term)
        return { status: 200, body: ok(data, makeMeta(ctx.requestId)), headers: NO_STORE }
      },
    },
    {
      method: 'GET',
      path: '/api/me/plan/export',
      handler: async (ctx) => {
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const term = ctx.url.searchParams.get('term')?.trim() ?? null
        if (term !== null && !TERM_PATTERN.test(term)) {
          return invalid(ctx.requestId, 'term', '格式必須是 115-1')
        }
        const profile = await profileFor(identity.userId)
        const data = await loadPlan(query, identity.userId, profile, term)
        if (data.term === null) {
          return invalid(ctx.requestId, 'term', '該學期沒有計畫')
        }
        // plan-export v1：擴充與剪貼簿共用。主鍵 offering_id，課號僅顯示；
        // sourcePkno 可能為 null（detail 未抓到），擴充不得只靠它比對。
        const exportedAt = isoNow()
        return {
          status: 200,
          body: ok(
            {
              format: 'plan-export-v1' as const,
              term: data.term,
              items: data.items.map((item, index) => {
                const selected =
                  item.offerings.find((offering) => offering.offeringId === item.offeringId) ??
                  item.offerings.find((offering) => offering.section === item.sectionId) ??
                  null
                return {
                  courseCode: item.courseCode,
                  sectionId: item.sectionId,
                  offeringId: item.offeringId,
                  sourcePkno: item.sourcePkno,
                  order: index,
                  backupFor: null,
                  display: {
                    courseName: item.courseName,
                    instructors: selected?.instructors ?? [],
                    meetingSlots: selected?.meetingSlots ?? [],
                    classroom: selected?.classroom ?? null,
                  },
                }
              }),
              exportedAt,
            },
            makeMeta(ctx.requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'PUT',
      path: '/api/me/plan',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return originMismatch(ctx.requestId)
        const identity = await identityFor(ctx)
        if (!identity) return unauthorized(ctx.requestId)
        const body = await readBody(ctx.req, ctx.requestId)
        if (body.kind === 'error') return body.reply
        const parsed = parsePlanPut(body.value)
        if (!parsed.ok) {
          return invalid(ctx.requestId, 'body', '計畫內容不合法。', parsed.problems)
        }
        const { term, items } = parsed.value

        if (items.length > 0) {
          const codes = [...new Set(items.map((item) => item.courseCode))]
          const existing = (
            await query(`select course_code from courses where course_code = any($1::text[])`, [codes])
          ).rows as Array<{ course_code: string }>
          const found = new Set(existing.map((row) => row.course_code))
          const missing = codes.filter((code) => !found.has(code))
          if (missing.length > 0) {
            return unprocessable(
              ctx.requestId,
              'COURSE_NOT_FOUND',
              '計畫中有課程不在課程主檔。',
              missing.map((courseCode) => ({ field: 'courseCode', reason: `找不到 ${courseCode}` })),
            )
          }

          // offering_id 有給就必須在該學期存在；課號重複時靠它精準定位。
          const withOffering = items.filter((item) => item.offeringId.length > 0)
          if (withOffering.length > 0) {
            const offerings = (
              await query(
                `select offering_id from course_offerings
                  where term = $1 and offering_id = any($2::text[])`,
                [term, [...new Set(withOffering.map((item) => item.offeringId))]],
              )
            ).rows as Array<{ offering_id: string }>
            const offered = new Set(offerings.map((row) => row.offering_id))
            const missingOfferings = withOffering.filter((item) => !offered.has(item.offeringId))
            if (missingOfferings.length > 0) {
              return unprocessable(
                ctx.requestId,
                'OFFERING_NOT_FOUND',
                '計畫中有開課不存在於該學期。',
                missingOfferings.map((item) => ({
                  field: 'offeringId',
                  reason: `${item.courseCode} 的開課 ${item.offeringId} 不在 ${term}`,
                })),
              )
            }
          }

          const withSection = items.filter((item) => item.sectionId.length > 0 && item.offeringId.length === 0)
          if (withSection.length > 0) {
            const offerings = (
              await query(
                `select course_code, section from course_offerings
                  where term = $1 and course_code = any($2::text[])`,
                [term, [...new Set(withSection.map((item) => item.courseCode))]],
              )
            ).rows as Array<{ course_code: string; section: string }>
            const offered = new Set(offerings.map((row) => `${row.course_code}\u0000${row.section}`))
            const missingOfferings = withSection.filter(
              (item) => !offered.has(`${item.courseCode}\u0000${item.sectionId}`),
            )
            if (missingOfferings.length > 0) {
              return unprocessable(
                ctx.requestId,
                'OFFERING_NOT_FOUND',
                '計畫中有班別不存在於該學期。',
                missingOfferings.map((item) => ({
                  field: 'sectionId',
                  reason: `${item.courseCode} 的班別 ${item.sectionId} 不在 ${term}`,
                })),
              )
            }
          }
        }

        await query(
          `with requested as (
             select * from unnest($3::text[], $4::text[], $5::text[]) with ordinality as x(course_code, section_id, offering_id, ord)
           ),
           ins as (
             insert into student_plans
               (user_id, term, course_code, section_id, offering_id, sort, course_name, credits, category, tags, source, updated_at)
             select $1::uuid, $2, r.course_code, coalesce(r.section_id, ''), coalesce(r.offering_id, ''), (r.ord - 1)::int,
                    c.course_name_zh, c.credits, 'unknown', '{}', 'catalog', now()
               from requested r
               join courses c on c.course_code = r.course_code
             on conflict (user_id, term, course_code, section_id, offering_id) do update
               set sort = excluded.sort,
                   course_name = excluded.course_name,
                   credits = excluded.credits,
                   category = excluded.category,
                   tags = excluded.tags,
                   source = excluded.source,
                   updated_at = now()
             returning 1
           ),
           deleted as (
             delete from student_plans p
              where p.user_id = $1::uuid and p.term = $2
                and not exists (
                  select 1 from requested r
                   where r.course_code = p.course_code
                     and coalesce(r.section_id, '') = p.section_id
                     and coalesce(r.offering_id, '') = p.offering_id
                )
             returning 1
           )
           select (select count(*)::int from ins) as inserted,
                  (select count(*)::int from deleted) as deleted`,
          [
            identity.userId,
            term,
            items.map((item) => item.courseCode),
            items.map((item) => item.sectionId),
            items.map((item) => item.offeringId),
          ],
        )

        const profile = await profileFor(identity.userId)
        const data = await loadPlan(query, identity.userId, profile, term)
        return { status: 200, body: ok(data, makeMeta(ctx.requestId)), headers: NO_STORE }
      },
    },
  ]
}
