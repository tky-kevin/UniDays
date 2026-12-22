// `GET /api/me/gpa`：整體平均、取得學分與每學期趨勢；及格線來自目前選定規則。
import { apiFetch } from './client'
import type { GpaReport } from '../grades/gpa'
import type { GradeBand, GradingScheme } from '../grades/gradingSchemes'
import type { RuleDto } from './rules'

export interface GpaResponse {
  report: GpaReport
  passingScore: number
  passingScoreSource: 'rule' | 'default'
  rule: RuleDto | null
  scheme: {
    id: string
    name: string
    maxScore: number
    bands: GradeBand[]
  }
  majorCategories: string[]
  source: 'saved' | 'default'
  recordCount?: number
}

export function loadGpa(): Promise<GpaResponse> {
  return apiFetch<GpaResponse>('/api/me/gpa')
}

export function responseScheme(response: GpaResponse): GradingScheme {
  return {
    id: response.scheme.id,
    name: response.scheme.name,
    description: '',
    maxScore: response.scheme.maxScore,
    bands: response.scheme.bands,
    builtin: true,
  }
}
