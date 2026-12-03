// 課程主檔查詢（api-spec §7.12）。
import { apiFetch } from './client'

export interface CourseSummary {
  courseCode: string
  courseName: string
  courseNameEn: string | null
  credits: number
  hours: number | null
  department: string | null
  departmentId: string | null
  requirementKind: string | null
  primaryArea: string | null
  secondaryArea: string | null
  curriculumAttribute: string | null
  offeringCount: number
  latestTerm: string | null
  offeredTerms: string[]
}

export interface CourseSearchResult {
  items: CourseSummary[]
  nextCursor: string | null
}

export interface CourseOffering {
  offeringId: string
  term: string
  section: string
  instructors: string[]
  meetingSlots: Array<{ weekday: number; periodCode: string; sourceCode?: string; room?: string | null }>
  scheduleStatus: string
  classroom: string | null
  distanceLearning: boolean | null
}

export interface CoursePrerequisites {
  textZh: string | null
  textEn: string | null
  codes: string[]
  confidence: string | null
  source?: string | null
}

export interface CourseDetail extends CourseSummary {
  description: string | null
  prerequisitesTextZh: string | null
  prerequisitesTextEn: string | null
  sustainableGoals: string[]
  featureDomains: string[]
}

export interface CourseDetailData {
  course: CourseDetail
  offerings: CourseOffering[]
  prerequisites: CoursePrerequisites | null
  aliases: Array<{ aisCourseCode: string; canonicalCourseCode: string; courseName: string | null; reason: string | null }>
}

export interface CourseSearchQuery {
  q?: string
  dept?: string
  term?: string
  requirement?: string
  area?: string
  limit?: number
  cursor?: string
}

export function searchCourses(query: CourseSearchQuery): Promise<CourseSearchResult> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value))
    }
  }
  return apiFetch<CourseSearchResult>(`/api/courses?${params.toString()}`)
}

export function getCourse(courseCode: string): Promise<CourseDetailData> {
  return apiFetch<CourseDetailData>(`/api/courses/${encodeURIComponent(courseCode)}`)
}
