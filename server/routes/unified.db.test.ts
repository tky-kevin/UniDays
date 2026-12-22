// 真實 PostgreSQL 整合測試：新單一引擎 API 流程（npm run test:db）。
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { createApp } from '../app.js'
import type { QueryFn } from '../app.js'
import { createSession } from '../auth/session.js'
import { loadDotEnv, readConfig } from '../env.js'
import { createRulesRoutes } from './rules.js'
import { createRuleSelectionRoutes } from './rule-selection.js'
import { createProgressRoutes } from './progress.js'
import { createStudentDataRoutes } from './records.js'
import { createGpaRoutes } from './gpa.js'
import { createPlanRoutes } from './plan.js'
import { createAdminManageRoutes } from './admin-manage.js'
import { createImportsRoutes } from './imports.js'
import { createPreferencesRoutes } from './preferences.js'

const silent = { info: () => undefined, error: () => undefined }

let pool: Pool
let query: QueryFn
let server: Server
let base = ''
let studentId = ''
let adminId = ''
let studentCookie = ''
let adminCookie = ''
const createdRuleIds: string[] = []

async function api(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown } = {},
): Promise<{ status: number; data: any; error: any }> {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.cookie ? { Cookie: options.cookie } : {}),
      ...(options.body !== undefined ? { 'Content-Type': 'application/json', Origin: base } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  const json = (await response.json().catch(() => ({}))) as { data?: unknown; error?: unknown }
  return { status: response.status, data: json.data, error: json.error }
}

function definition(name: string, passingScore = 60) {
  return {
    schemaVersion: '2.0',
    name,
    school: '測試大學',
    totalCredits: 10,
    passingScore,
    typeMap: { 必修: 'REQ', 選修: 'ELE' },
    categories: [
      { id: 'REQ', name: '必修', minCredits: 6, maxCredits: 6 },
      { id: 'ELE', name: '選修', minCredits: 4 },
    ],
    checklist: [{ id: 'swim', label: '游泳' }],
    advanced: {
      priority: ['REQ', 'ELE'],
      caps: [{ scope: 'category', id: 'REQ', maxCredits: 6, overflowTo: 'ELE' }],
      classify: [
        { match: { nameContains: '程式' }, to: 'REQ', tags: ['core'] },
        { match: { nameContains: '游泳' }, to: 'ELE' },
      ],
      derive: [{ checklistId: 'swim', rule: { type: 'exists', match: { nameContains: '游泳' } } }],
      termCredits: { min: 9, max: 9 },
    },
  }
}

beforeAll(async () => {
  loadDotEnv()
  pool = new Pool({ connectionString: readConfig().databaseUrl, connectionTimeoutMillis: 2_000 })
  query = async (text, params) => {
    const result = await pool.query(text, params ? [...params] : undefined)
    return { rows: result.rows }
  }
  const suffix = randomUUID().slice(0, 8)
  const student = await pool.query(
    `insert into users (google_sub, email, role) values ($1, $2, 'student') returning user_id`,
    [`test-unified-student-${suffix}`, `test-unified-student-${suffix}@example.edu`],
  )
  studentId = student.rows[0].user_id
  const admin = await pool.query(
    `insert into users (google_sub, email, role) values ($1, $2, 'admin') returning user_id`,
    [`test-unified-admin-${suffix}`, `test-unified-admin-${suffix}@example.edu`],
  )
  adminId = admin.rows[0].user_id
  studentCookie = `planner_session=${(await createSession(query, studentId)).token}`
  adminCookie = `planner_session=${(await createSession(query, adminId)).token}`
  server = createServer(
    createApp({
      query,
      logger: silent,
      routes: [
        ...createRulesRoutes({ query }),
        ...createRuleSelectionRoutes({ query }),
        ...createProgressRoutes({ query }),
        ...createStudentDataRoutes({ query }),
        ...createGpaRoutes({ query }),
        ...createPlanRoutes({ query }),
        ...createAdminManageRoutes({ query }),
        ...createImportsRoutes({ query }),
        ...createPreferencesRoutes({ query }),
      ],
    }),
  )
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  if (createdRuleIds.length > 0) {
    await pool.query('delete from rules where id = any($1::text[])', [createdRuleIds])
  }
  if (studentId) await pool.query('delete from users where user_id = $1', [studentId])
  if (adminId) await pool.query('delete from users where user_id = $1', [adminId])
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
  await pool?.end()
})

describe('統一引擎 API 整合', () => {
  let officialId = ''
  let studentRuleId = ''

  it('管理員建立草稿、發布，發布後不可修改；可建立副本', async () => {
    const created = await api('/api/admin/manage/rules', {
      method: 'POST',
      cookie: adminCookie,
      body: { definition: definition('測試官方規則') },
    })
    expect(created.status).toBe(200)
    officialId = created.data.rule.id
    createdRuleIds.push(officialId)
    expect(created.data.rule.status).toBe('draft')

    const edited = await api(`/api/admin/manage/rules/${officialId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { definition: definition('測試官方規則（定稿）') },
    })
    expect(edited.status).toBe(200)

    const published = await api(`/api/admin/manage/rules/${officialId}/publish`, {
      method: 'POST',
      cookie: adminCookie,
      body: {},
    })
    expect(published.status).toBe(200)
    expect(published.data.rule.status).toBe('published')

    const blocked = await api(`/api/admin/manage/rules/${officialId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { definition: definition('偷改') },
    })
    expect(blocked.status).toBe(409)
    expect(blocked.error.code).toBe('RULE_VERSION_IMMUTABLE')

    const copied = await api(`/api/admin/manage/rules/${officialId}/copy`, {
      method: 'POST',
      cookie: adminCookie,
      body: {},
    })
    expect(copied.status).toBe(200)
    expect(copied.data.rule.status).toBe('draft')
    expect(copied.data.rule.baseRuleId).toBe(officialId)
    createdRuleIds.push(copied.data.rule.id)

    const tests = await api(`/api/admin/manage/rules/${copied.data.rule.id}/test`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        testCases: [
          { name: '空資料未完成', input: { records: [] }, expect: { overall: 'incomplete', totalGap: 10 } },
          {
            name: '一門必修通過',
            input: { records: [{ name: '程式設計', credits: 3, status: 'passed', score: 90, outcome: 'numeric' }] },
            expect: { totalCountedCredits: 3 },
          },
        ],
      },
    })
    expect(tests.status).toBe(200)
    expect(tests.data.passed).toBe(2)
    expect(tests.data.failed).toBe(0)
  })

  it('規則 JSON 驗證失敗回 400 RULE_VALIDATION_FAILED 與欄位明細', async () => {
    const invalid = definition('非法規則')
    const response = await api('/api/admin/manage/rules', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        definition: {
          ...invalid,
          advanced: { classify: [{ match: { regex: '.*' }, to: 'REQ' }] },
        },
      },
    })
    expect(response.status).toBe(400)
    expect(response.error.code).toBe('RULE_VALIDATION_FAILED')
    expect(Array.isArray(response.error.details)).toBe(true)
    expect(response.error.details.length).toBeGreaterThan(0)
  })

  it('選用官方規則自動建立並沿用個人副本，baseRuleId 與版本雜湊有記錄', async () => {
    const selection = await api('/api/me/rule-selection', { cookie: studentCookie })
    expect(selection.status).toBe(200)
    expect(selection.data.available.some((rule: any) => rule.id === officialId)).toBe(true)

    const applied = await api('/api/me/rule-selection', {
      method: 'PUT',
      cookie: studentCookie,
      body: { ruleId: officialId },
    })
    expect(applied.status).toBe(200)
    expect(applied.data.copied).toBe(true)
    expect(applied.data.selected.id).not.toBe(officialId)
    expect(applied.data.selected.baseRuleId).toBe(officialId)
    expect(applied.data.selected.contentHash).toMatch(/^sha256:/)
    studentRuleId = applied.data.selected.id

    const again = await api('/api/me/rule-selection', { method: 'PUT', cookie: studentCookie, body: { ruleId: officialId } })
    expect(again.data.copied).toBe(false)
    expect(again.data.selected.id).toBe(studentRuleId)
  })

  it('修課紀錄、手動分類、通過分數與 GPA 取得學分一致', async () => {
    const created = await api('/api/me/records', {
      method: 'POST',
      cookie: studentCookie,
      body: { name: '程式設計', credits: 3, status: 'passed', score: 58, outcome: 'numeric' },
    })
    expect(created.status).toBe(200)
    expect(created.data.record.status).toBe('failed')

    const missingCredits = await api('/api/me/records', {
      method: 'POST',
      cookie: studentCookie,
      body: { name: '缺學分' },
    })
    expect(missingCredits.status).toBe(400)

    const progress = await api('/api/me/progress', { cookie: studentCookie })
    expect(progress.status).toBe(200)
    expect(progress.data.result.passingScore).toBe(60)
    expect(progress.data.result.categories.find((c: any) => c.id === 'REQ').countedCredits).toBe(0)
    expect(progress.data.result.unclassified.length).toBe(0)

    const gpa = await api('/api/me/gpa', { cookie: studentCookie })
    expect(gpa.data.passingScore).toBe(60)
    expect(gpa.data.report.overall.earnedCredits).toBe(0)

    const legacyGpa = await api('/api/me/gpa?passScore=50', { cookie: studentCookie })
    expect(legacyGpa.status).toBe(400)

    // 修改個人副本 passingScore 後，紀錄狀態、進度與 GPA 同時變化。
    const rule = await api(`/api/rules/${studentRuleId}`, { cookie: studentCookie })
    const lowered = await api(`/api/rules/${studentRuleId}`, {
      method: 'PUT',
      cookie: studentCookie,
      body: { definition: { ...rule.data.rule.definition, passingScore: 50 } },
    })
    expect(lowered.status).toBe(200)
    expect(lowered.data.rule.passingScore).toBe(50)

    const records = await api('/api/me/records', { cookie: studentCookie })
    expect(records.data.records[0].status).toBe('passed')
    const progressAfter = await api('/api/me/progress', { cookie: studentCookie })
    expect(progressAfter.data.result.byStatus.earned).toBe(3)
    const gpaAfter = await api('/api/me/gpa', { cookie: studentCookie })
    expect(gpaAfter.data.passingScore).toBe(50)
    expect(gpaAfter.data.report.overall.earnedCredits).toBe(3)
    expect(gpaAfter.data.report.overall.earnedCredits).toBe(progressAfter.data.result.byStatus.earned)
  })

  it('指定分類與 checklist 覆蓋／恢復自動', async () => {
    const records = await api('/api/me/records', { cookie: studentCookie })
    const key = records.data.records[0].key
    const entry = (await api('/api/me/progress', { cookie: studentCookie })).data.result.trace[0]
    const assigned = await api('/api/me/assignments', {
      method: 'PUT',
      cookie: studentCookie,
      body: { key: entry.assignmentKey, categoryId: 'REQ', tags: ['general', 'domainSociety'] },
    })
    expect(assigned.status).toBe(200)
    expect(assigned.data.item.tags).toEqual(['general', 'domainSociety'])
    let progress = await api('/api/me/progress', { cookie: studentCookie })
    expect(progress.data.result.trace[0].classificationSource).toBe('assignment')
    expect(progress.data.result.trace[0].tags).toEqual(expect.arrayContaining(['general', 'domainSociety']))
    expect(progress.data.result.categories.find((c: any) => c.id === 'REQ').countedCredits).toBe(3)

    const override = await api(`/api/me/checklist-states/${studentRuleId}/swim`, {
      method: 'PUT',
      cookie: studentCookie,
      body: { state: 'done' },
    })
    expect(override.status).toBe(200)
    progress = await api('/api/me/progress', { cookie: studentCookie })
    const swim = progress.data.result.checklist[0]
    expect(swim.source).toBe('override')
    expect(swim.state).toBe('done')
    expect(swim.conflict).toBe(true)

    const restored = await api(`/api/me/checklist-states/${studentRuleId}/swim`, {
      method: 'DELETE',
      cookie: studentCookie,
    })
    expect(restored.status).toBe(200)
    progress = await api('/api/me/progress', { cookie: studentCookie })
    expect(progress.data.result.checklist[0].source).toBe('derived')
    expect(progress.data.result.checklist[0].state).toBe('pending')
    void key
  })

  it('多份規劃、重複規劃、無主檔手動規劃與並排比較', async () => {
    const planA = await api('/api/me/plans', {
      method: 'POST',
      cookie: studentCookie,
      body: {
        name: '方案 A',
        items: [
          { term: '115-1', name: '程式設計(二)', credits: 3, code: 'CS2' },
          { term: '115-1', name: '程式設計', credits: 3, code: null },
          { term: '115-1', name: '游泳', credits: 2, code: 'PE1' },
          { term: '115-1', name: '程式設計(四)', credits: 3, code: 'CS4' },
        ],
      },
    })
    expect(planA.status).toBe(200)
    const planAId = planA.data.plan.id
    const planB = await api('/api/me/plans', {
      method: 'POST',
      cookie: studentCookie,
      body: { name: '方案 B', items: [{ term: '115-1', name: '程式設計', credits: 3, code: 'CS1' }] },
    })
    const planBId = planB.data.plan.id

    const evaluated = await api(`/api/me/progress?planId=${planAId}`, { cookie: studentCookie })
    expect(evaluated.status).toBe(200)
    expect(evaluated.data.result.hasPlan).toBe(true)
    expect(evaluated.data.result.byStatus.planned).toBeGreaterThan(0)
    const contributions = evaluated.data.result.itemContribution
    expect(contributions.some((item: any) => item.reason === 'duplicate' && item.countedCredits === 0)).toBe(true)
    expect(contributions.some((item: any) => item.reason === 'overflow')).toBe(true)
    expect(contributions.some((item: any) => item.reason === 'counted' && item.countedCredits > 0)).toBe(true)

    const compared = await api(`/api/me/plans/compare?left=${planAId}&right=${planBId}`, { cookie: studentCookie })
    expect(compared.status).toBe(200)
    expect(compared.data.left.plan.id).toBe(planAId)
    expect(compared.data.right.plan.id).toBe(planBId)
    expect(Array.isArray(compared.data.compare.categories)).toBe(true)

    const validated = await api(`/api/me/plans/${planAId}/validate`, { method: 'POST', cookie: studentCookie, body: {} })
    expect(validated.status).toBe(200)
    // 課程主檔可能已被其他測試／ingestion 匯入，因此 available 可為 true 或 false；
    // 無論如何每學期學分檢查都必須執行。
    expect(typeof validated.data.available).toBe('boolean')
    expect(validated.data.checks.some((check: any) => check.kind === 'termCredits')).toBe(true)
    if (!validated.data.available) expect(validated.data.note).toContain('沒有課程主檔')
  })

  it('通用匯入：缺學分拒絕，補填後可匯入並可撤銷', async () => {
    const payload = {
      schema: 'unidays.import/v1',
      kind: 'records',
      school: null,
      term: '115-2',
      items: [
        { courseCode: 'IMP1', courseName: '匯入課程一', credits: 2, score: 88, outcome: 'numeric', status: 'passed' },
        { courseCode: 'IMP2', courseName: '缺學分課程', credits: null, score: null, outcome: null, status: 'unknown' },
      ],
      warnings: [],
    }
    const preview = await api('/api/me/imports/preview', { method: 'POST', cookie: studentCookie, body: { payload } })
    expect(preview.status).toBe(200)
    expect(preview.data.preview.counts).toMatchObject({ add: 1, invalid: 1 })

    const rejected = await api('/api/me/imports', {
      method: 'POST',
      cookie: studentCookie,
      body: { payload, indexes: [0, 1], source: 'test' },
    })
    expect(rejected.status).toBe(400)
    expect(rejected.error.message).toContain('缺少學分')

    const committed = await api('/api/me/imports', {
      method: 'POST',
      cookie: studentCookie,
      body: {
        payload: { ...payload, items: [payload.items[0], { ...payload.items[1], credits: 1 }] },
        indexes: [0, 1],
        source: 'test',
      },
    })
    expect(committed.status).toBe(200)
    expect(committed.data.added).toBe(2)
    const records = await api('/api/me/records', { cookie: studentCookie })
    expect(records.data.records.length).toBeGreaterThanOrEqual(3)

    const undone = await api(`/api/me/imports/${committed.data.batchId}`, { method: 'DELETE', cookie: studentCookie })
    expect(undone.status).toBe(200)
    expect(undone.data.removed).toBe(2)
  })

  it('學生可公開規則；管理員可刪除學生規則但不能修改', async () => {
    const created = await api('/api/rules', {
      method: 'POST',
      cookie: studentCookie,
      body: { definition: definition('學生公開規則'), visibility: 'public' },
    })
    expect(created.status).toBe(200)
    const publicId = created.data.rule.id
    expect(created.data.rule.visibility).toBe('public')

    const publicList = await api('/api/rules?view=public&q=學生公開規則', { cookie: studentCookie })
    expect(publicList.data.items.some((rule: any) => rule.id === publicId)).toBe(true)

    const blocked = await api(`/api/admin/manage/rules/${publicId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: { definition: definition('管理員偷改') },
    })
    expect(blocked.status).toBe(403)

    const deleted = await api(`/api/admin/manage/rules/${publicId}`, { method: 'DELETE', cookie: adminCookie })
    expect(deleted.status).toBe(200)
    expect(deleted.data.deleted).toBe(true)
  })

  it('還原個人副本可回到來源官方規則內容', async () => {
    const rule = await api(`/api/rules/${studentRuleId}`, { cookie: studentCookie })
    expect(rule.data.rule.definition.passingScore).toBe(50)
    const restored = await api(`/api/rules/${studentRuleId}/restore`, { method: 'POST', cookie: studentCookie })
    expect(restored.status).toBe(200)
    expect(restored.data.rule.definition.passingScore).toBe(60)
  })
})
