// 修課計畫（api-spec §7.13）。
import { apiFetch } from './client'

export interface PlanItem {
  courseCode: string
  sectionId: string
  offeringId: string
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
    meetingSlots: Array<{ weekday: number; periodCode: string; room?: string | null }>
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

export interface PlanInputItem {
  courseCode: string
  sectionId?: string
  offeringId?: string
}

// plan-export v1：S1 僅凍結型別與 client，server 實作見 S4。
// App 與瀏覽器擴充共用同一形狀，fill-only。
// 主鍵是 offeringId（課號可重複）；sourcePkno 僅備援；display 只供人工確認。
export interface PlanExportItem {
  courseCode: string
  sectionId: string
  offeringId: string
  sourcePkno: string | null
  order: number
  backupFor: string | null
  display?: {
    courseName: string
    instructors: string[]
    meetingSlots: Array<{ weekday: number; periodCode: string; room?: string | null }>
    classroom: string | null
  } | null
}

export interface PlanExportData {
  format: 'plan-export-v1'
  term: string
  items: PlanExportItem[]
  exportedAt: string
}

export function loadPlan(term?: string): Promise<PlanData> {
  const query = term ? `?term=${encodeURIComponent(term)}` : ''
  return apiFetch<PlanData>(`/api/me/plan${query}`)
}

export function savePlan(term: string, items: readonly PlanInputItem[]): Promise<PlanData> {
  return apiFetch<PlanData>('/api/me/plan', {
    method: 'PUT',
    body: JSON.stringify({
      term,
      items: items.map((item) => ({
        courseCode: item.courseCode,
        sectionId: item.sectionId ?? '',
        offeringId: item.offeringId ?? '',
      })),
    }),
  })
}

export function loadPlanExport(term?: string): Promise<PlanExportData> {
  const query = term ? `?term=${encodeURIComponent(term)}` : ''
  return apiFetch<PlanExportData>(`/api/me/plan/export${query}`)
}
