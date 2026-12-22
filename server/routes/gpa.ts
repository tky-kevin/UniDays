// 成績 API：`GET /api/me/gpa`。
// 及格線唯一來源是目前選定規則的 passingScore；沒有規則時用系統預設 60。
// 計分規定只用於分數→等第/績點對照，從使用者偏好讀取。
import type { QueryFn, Route } from '../app.js'
import { resolveIdentity } from '../auth/identity.js'
import { computeGpa } from '../../src/grades/gpa.js'
import type { GradeRecord, GradeStatus } from '../../src/grades/gpa.js'
import {
  DEFAULT_GRADING_SCHEME,
  normalizeGradingSchemeState,
  type GradingScheme,
} from '../../src/grades/gradingSchemes.js'
import { DEFAULT_PASSING_SCORE } from '../../src/rules/types.js'
import { getSelectedRuleRow, toRuleDto } from '../rules/repository.js'
import { loadRecordRows, type RecordRow } from '../rules/data.js'
import { errorReply, okReply } from './helpers.js'

export interface GpaRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

function normalizeStatus(status: string): GradeStatus {
  switch (status) {
    case 'passed':
    case 'failed':
    case 'inProgress':
    case 'transfer':
    case 'waived':
    case 'excluded':
    case 'unknown':
      return status
    default:
      return 'unknown'
  }
}

export function toGradeRecords(rows: readonly RecordRow[]): GradeRecord[] {
  return rows.map((row) => ({
    courseCode: row.code,
    courseName: row.name,
    credits: Number(row.credits),
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    status: normalizeStatus(row.status),
    outcome: row.outcome,
    term: row.term,
    countsToMajor: true,
  }))
}

async function loadScheme(query: QueryFn, userId: string): Promise<GradingScheme> {
  const result = await query(`select preferences from user_preferences where user_id = $1::uuid`, [userId])
  const row = result.rows[0] as { preferences?: Record<string, unknown> } | undefined
  const gradingRaw = row?.preferences?.grading
  if (gradingRaw && typeof gradingRaw === 'object') {
    const normalized = normalizeGradingSchemeState(gradingRaw)
    if (normalized) return normalized.selected
  }
  return DEFAULT_GRADING_SCHEME
}

export function createGpaRoutes({ query, devUserSub, nodeEnv }: GpaRouteOptions): Route[] {
  return [
    {
      method: 'GET',
      path: '/api/me/gpa',
      handler: async (ctx) => {
        const identity = await resolveIdentity(ctx.req, query, { devUserSub, nodeEnv })
        if (!identity) return errorReply(401, 'AUTH_REQUIRED', '請先登入。', ctx.requestId)
        // 舊 passScore 查詢參數已移除：若使用者仍帶入，明確告知不再接受。
        if (ctx.url.searchParams.has('passScore')) {
          return errorReply(
            400,
            'REQUEST_INVALID',
            'passScore 查詢參數已移除；及格分數一律依目前選定規則的 passingScore。',
            ctx.requestId,
          )
        }
        const rows = await loadRecordRows(query, identity.userId)
        const selected = await getSelectedRuleRow(query, identity.userId)
        const rulePassing = selected ? Number(selected.passing_score) : Number.NaN
        const passingScore = Number.isFinite(rulePassing) ? rulePassing : DEFAULT_PASSING_SCORE
        const scheme = await loadScheme(query, identity.userId)
        const report = computeGpa(toGradeRecords(rows), scheme, passingScore)
        return okReply(
          {
            report,
            passingScore,
            passingScoreSource: selected ? 'rule' : 'default',
            rule: selected ? toRuleDto(selected) : null,
            scheme: {
              id: scheme.id,
              name: scheme.name,
              maxScore: scheme.maxScore,
              bands: scheme.bands,
            },
            majorCategories: [],
            source: selected ? 'saved' : 'default',
            recordCount: rows.length,
          },
          ctx.requestId,
        )
      },
    },
  ]
}
