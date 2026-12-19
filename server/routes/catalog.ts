// 課程主檔查詢 API：docs/design/api-spec.md §7.10。
// 只回傳已匯入的 bounded catalog；缺資料以 null 表示，不補值、不宣稱全校完整。
import type { QueryFn, Reply, Route } from '../app.js'
import { fail, makeMeta, ok } from '../http/envelope.js'

const NO_STORE = { 'Cache-Control': 'no-store' }
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

export interface CourseRow {
  course_code: string
  course_name_zh: string
  course_name_en: string | null
  credits: string | number
  hours: string | number | null
  department: string | null
  department_id: string | null
  requirement_kind: string | null
  primary_area: string | null
  secondary_area: string | null
  curriculum_attribute: string | null
  offering_count?: number
  latest_term?: string | null
  offered_terms?: unknown
}

export interface OfferingRow {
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
}

export interface PrerequisiteRow {
  course_code: string
  prerequisite_text_zh: string | null
  prerequisite_text_en: string | null
  prerequisite_codes: string[] | null
  confidence: string
  source: string | null
}

export interface AliasRow {
  ais_course_code: string
  canonical_course_code: string
  course_name: string | null
  reason: string | null
}

export interface CatalogRouteOptions {
  query: QueryFn
}

function textParam(value: string | null): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed.length === 0 ? null : trimmed
}

/** LIKE 的萬用字元不能讓使用者直接注入；反斜線本身也要跳脫。 */
function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
}

function numberOf(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function termsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function courseDto(row: CourseRow) {
  return {
    courseCode: row.course_code,
    courseName: row.course_name_zh,
    courseNameEn: row.course_name_en,
    credits: numberOf(row.credits) ?? 0,
    hours: numberOf(row.hours),
    department: row.department,
    departmentId: row.department_id,
    requirementKind: row.requirement_kind,
    primaryArea: row.primary_area,
    secondaryArea: row.secondary_area,
    curriculumAttribute: row.curriculum_attribute,
    offeringCount: Number(row.offering_count ?? 0),
    latestTerm: row.latest_term ?? null,
    offeredTerms: termsOf(row.offered_terms),
  }
}

function offeringDto(row: OfferingRow) {
  return {
    offeringId: row.offering_id,
    term: row.term,
    section: row.section,
    department: row.department,
    instructors: row.instructors ?? [],
    requirementKind: row.requirement_kind,
    credits: numberOf(row.credits) ?? 0,
    hours: numberOf(row.hours),
    enrollmentLimitMin: row.enrollment_limit_min,
    enrollmentLimitMax: row.enrollment_limit_max,
    enrollment: row.enrollment,
    meetingSlots: Array.isArray(row.meeting_slots) ? row.meeting_slots : [],
    classroom: row.classroom,
    distanceLearning: row.distance_learning,
    scheduleStatus: row.schedule_status,
  }
}

function badRequest(requestId: string, field: string, reason: string): Reply {
  return {
    status: 400,
    body: fail(
      {
        code: 'REQUEST_INVALID',
        message: `${field} 不合法：${reason}`,
        details: [{ field, reason }],
        retryable: false,
      },
      makeMeta(requestId),
    ),
  }
}

function notFound(requestId: string, courseCode: string): Reply {
  return {
    status: 404,
    body: fail(
      {
        code: 'COURSE_NOT_FOUND',
        message: `課程主檔沒有 ${courseCode}。`,
        details: [{ field: 'courseCode', reason: 'not-found' }],
        retryable: false,
      },
      makeMeta(requestId),
    ),
  }
}

export function createCatalogRoutes({ query }: CatalogRouteOptions): Route[] {
  return [
    {
      method: 'GET',
      path: '/api/courses',
      handler: async ({ requestId, url }) => {
        const q = textParam(url.searchParams.get('q'))
        const dept = textParam(url.searchParams.get('dept'))
        const term = textParam(url.searchParams.get('term'))
        const requirement = textParam(url.searchParams.get('requirement'))
        const area = textParam(url.searchParams.get('area'))
        const cursor = textParam(url.searchParams.get('cursor'))

        if (q !== null && q.length > 100) return badRequest(requestId, 'q', '最多 100 個字元')
        if (term !== null && !/^\d{3}-[1-4]$/.test(term)) {
          return badRequest(requestId, 'term', '格式必須是 113-1')
        }
        if (requirement !== null && !['required', 'elective', 'generalEducation', 'unknown'].includes(requirement)) {
          return badRequest(requestId, 'requirement', '只接受 required／elective／generalEducation／unknown')
        }

        const limitRaw = url.searchParams.get('limit')
        const limit = limitRaw === null ? DEFAULT_LIMIT : Number(limitRaw)
        if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
          return badRequest(requestId, 'limit', `必須是 1–${MAX_LIMIT} 的整數`)
        }

        const rows = (
          await query(
            `select c.course_code, c.course_name_zh, c.course_name_en, c.credits, c.hours,
                    c.department, c.department_id, c.requirement_kind,
                    c.primary_area, c.secondary_area, c.curriculum_attribute,
                    (select count(*)::int from course_offerings o
                      where o.course_code = c.course_code) as offering_count,
                    (select max(o.term) from course_offerings o
                      where o.course_code = c.course_code) as latest_term,
                    (select coalesce(jsonb_agg(distinct o.term order by o.term desc), '[]'::jsonb)
                       from course_offerings o
                      where o.course_code = c.course_code) as offered_terms
               from courses c
              where ($1::text is null or (
                       c.course_code ilike $1 escape '\\'
                    or c.course_name_zh ilike $1 escape '\\'
                    or coalesce(c.course_name_en, '') ilike $1 escape '\\'
                    ))
                and ($2::text is null or c.department = $2 or c.department_id = $2)
                and ($3::text is null or c.requirement_kind = $3)
                and ($4::text is null or c.primary_area = $4 or c.secondary_area = $4)
                and ($5::text is null or exists (
                      select 1 from course_offerings o2
                       where o2.course_code = c.course_code and o2.term = $5))
                and ($6::text is null or c.course_code > $6)
              order by c.course_code
              limit $7`,
            [
              q === null ? null : likePattern(q),
              dept,
              requirement,
              area,
              term,
              cursor,
              limit + 1,
            ],
          )
        ).rows as CourseRow[]

        const hasMore = rows.length > limit
        const items = (hasMore ? rows.slice(0, limit) : rows).map(courseDto)
        return {
          status: 200,
          body: ok(
            {
              items,
              nextCursor: hasMore ? items[items.length - 1]?.courseCode ?? null : null,
            },
            makeMeta(requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
    {
      method: 'GET',
      path: '/api/courses/:courseCode',
      handler: async ({ requestId, params }) => {
        const courseCode = params.courseCode?.trim() ?? ''
        if (courseCode.length === 0 || courseCode.length > 40) {
          return badRequest(requestId, 'courseCode', '長度必須是 1–40')
        }

        const courseRows = (
          await query(
            `select course_code, course_name_zh, course_name_en, credits, hours,
                    department, department_id, requirement_kind,
                    primary_area, secondary_area, curriculum_attribute,
                    description, objective_zh, objective_en,
                    prerequisites_text_zh, prerequisites_text_en,
                    core_competencies, sustainable_goals, feature_domains,
                    source_pkno, last_seen_term
               from courses where course_code = $1`,
            [courseCode],
          )
        ).rows as Array<CourseRow & Record<string, unknown>>
        const course = courseRows[0]
        if (!course) return notFound(requestId, courseCode)

        const offerings = (
          await query(
            `select offering_id, course_code, term, section, department, instructors,
                    requirement_kind, credits, hours, enrollment_limit_min, enrollment_limit_max,
                    enrollment, meeting_slots, classroom, distance_learning, schedule_status
               from course_offerings
              where course_code = $1
              order by term desc, section, offering_id`,
            [courseCode],
          )
        ).rows as OfferingRow[]

        const prerequisiteRows = (
          await query(
            `select course_code, prerequisite_text_zh, prerequisite_text_en,
                    prerequisite_codes, confidence, source
               from course_prerequisites where course_code = $1`,
            [courseCode],
          )
        ).rows as PrerequisiteRow[]
        const prerequisite = prerequisiteRows[0]

        const aliases = (
          await query(
            `select ais_course_code, canonical_course_code, course_name, reason
               from course_aliases
              where ais_course_code = $1 or canonical_course_code = $1
              order by ais_course_code`,
            [courseCode],
          )
        ).rows as AliasRow[]

        return {
          status: 200,
          body: ok(
            {
              course: {
                ...courseDto(course),
                description: course.description ?? null,
                objectiveZh: course.objective_zh ?? null,
                objectiveEn: course.objective_en ?? null,
                prerequisitesTextZh: course.prerequisites_text_zh ?? null,
                prerequisitesTextEn: course.prerequisites_text_en ?? null,
                coreCompetencies: course.core_competencies ?? null,
                sustainableGoals: Array.isArray(course.sustainable_goals) ? course.sustainable_goals : [],
                featureDomains: Array.isArray(course.feature_domains) ? course.feature_domains : [],
                sourcePkno: course.source_pkno ?? null,
                lastSeenTerm: course.last_seen_term ?? null,
              },
              offerings: offerings.map(offeringDto),
              prerequisites: prerequisite
                ? {
                    textZh: prerequisite.prerequisite_text_zh,
                    textEn: prerequisite.prerequisite_text_en,
                    codes: prerequisite.prerequisite_codes ?? [],
                    confidence: prerequisite.confidence,
                    source: prerequisite.source,
                  }
                : null,
              aliases: aliases.map((alias) => ({
                aisCourseCode: alias.ais_course_code,
                canonicalCourseCode: alias.canonical_course_code,
                courseName: alias.course_name,
                reason: alias.reason,
              })),
            },
            makeMeta(requestId),
          ),
          headers: NO_STORE,
        }
      },
    },
  ]
}
