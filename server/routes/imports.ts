// 匯入 API：unidays.import/v1 預覽、提交與整批撤銷。
// 缺學分的項目在預覽標為 invalid，提交時若仍缺學分會拒絕，要求先補填。
import { randomUUID } from 'node:crypto'
import type { QueryFn, Route } from '../app.js'
import { isSameOrigin } from '../http/request.js'
import { parseImportPayload, type ImportItem, type ImportPayload } from '../../src/import/schema.js'
import { buildImportPreview, type ExistingRecord, type ImportPreview, type PreviewEntry } from '../../src/import/preview.js'
import { loadRecordRows } from '../rules/data.js'
import { errorReply, makeAuth, okReply, readObjectBody } from './helpers.js'

const MAX_BODY = 512 * 1024
const RECORD_STATUSES = new Set(['passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown'])

export interface ImportRouteOptions {
  query: QueryFn
  devUserSub?: string
  nodeEnv?: string
}

interface SnapshotRow {
  recordKey: string
  code: string | null
  name: string
  credits: number
  status: string
  term: string | null
  score: number | null
  grade: string | null
  type: string | null
  outcome: string | null
}

function toExisting(rows: Awaited<ReturnType<typeof loadRecordRows>>): ExistingRecord[] {
  return rows.map((row) => ({
    recordKey: row.record_key,
    courseCode: row.code,
    courseName: row.name,
    credits: Number(row.credits),
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    grade: row.grade,
    outcome: row.outcome,
    term: row.term,
    status: row.status,
  }))
}

function parsePayloadFromBody(body: Record<string, unknown>): ReturnType<typeof parseImportPayload> {
  const raw = body.payload
  if (typeof raw === 'string') return parseImportPayload(raw)
  if (raw === undefined || raw === null) {
    return { ok: false, problems: [{ item: null, field: 'payload', message: '缺少 payload' }] }
  }
  return parseImportPayload(JSON.stringify(raw))
}

function payloadProblems(problems: readonly { item: number | null; field: string | null; message: string }[]) {
  return problems.map((problem) => ({
    field: 'payload',
    reason:
      problem.item === null
        ? problem.message
        : `第 ${problem.item} 筆${problem.field ? ` ${problem.field}` : ''}：${problem.message}`,
  }))
}

function statusForRecord(item: ImportItem): string {
  const status = item.status === 'planned' ? 'unknown' : item.status
  return RECORD_STATUSES.has(status) ? status : 'unknown'
}

function snapshotFromItem(item: ImportItem, term: string | null): SnapshotRow {
  return {
    recordKey: '',
    code: item.courseCode ?? null,
    name: item.courseName,
    credits: item.credits ?? 0,
    status: statusForRecord(item),
    term: item.term ?? term,
    score: item.score,
    grade: item.grade,
    type: item.type,
    outcome: item.outcome ?? (typeof item.score === 'number' ? 'numeric' : null),
  }
}

async function insertImportItem(
  query: QueryFn,
  batchId: string,
  userId: string,
  recordKey: string,
  action: 'add' | 'update',
  before: SnapshotRow | null,
  after: SnapshotRow,
): Promise<void> {
  await query(
    `insert into import_items (batch_id, user_id, record_key, action, before, after)
     values ($1::uuid, $2::uuid, $3, $4, $5::jsonb, $6::jsonb)`,
    [batchId, userId, recordKey, action, before ? JSON.stringify(before) : null, JSON.stringify(after)],
  )
}

export function createImportsRoutes({ query, devUserSub, nodeEnv }: ImportRouteOptions): Route[] {
  const auth = makeAuth(query, { devUserSub, nodeEnv })

  async function previewFor(userId: string, payload: ImportPayload): Promise<ImportPreview> {
    const rows = await loadRecordRows(query, userId)
    return buildImportPreview(payload, toExisting(rows))
  }

  return [
    {
      method: 'GET',
      path: '/api/me/imports',
      handler: async (ctx) => {
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const rows = (
          await query(
            `select batch_id, source, summary, created_at, undone_at
               from import_batches where user_id = $1::uuid
              order by created_at desc limit 20`,
            [authResult.identity.userId],
          )
        ).rows as Array<Record<string, unknown>>
        return okReply(
          {
            batches: rows.map((row) => ({
              batchId: row.batch_id,
              source: row.source,
              summary: row.summary ?? null,
              createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
              undoneAt: row.undone_at
                ? row.undone_at instanceof Date
                  ? row.undone_at.toISOString()
                  : String(row.undone_at)
                : null,
            })),
          },
          ctx.requestId,
        )
      },
    },
    {
      method: 'POST',
      path: '/api/me/imports/preview',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const parsedBody = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsedBody.ok) return parsedBody.reply
        const parsed = parsePayloadFromBody(parsedBody.body)
        if (!parsed.ok) {
          return errorReply(400, 'REQUEST_INVALID', '匯入資料不合法。', ctx.requestId, payloadProblems(parsed.problems))
        }
        const preview = await previewFor(authResult.identity.userId, parsed.data)
        return okReply({ payload: parsed.data, preview }, ctx.requestId)
      },
    },
    {
      method: 'POST',
      path: '/api/me/imports',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const userId = authResult.identity.userId
        const parsedBody = await readObjectBody(ctx.req, ctx.requestId, MAX_BODY)
        if (!parsedBody.ok) return parsedBody.reply
        const parsed = parsePayloadFromBody(parsedBody.body)
        if (!parsed.ok) {
          return errorReply(400, 'REQUEST_INVALID', '匯入資料不合法。', ctx.requestId, payloadProblems(parsed.problems))
        }
        const payload = parsed.data
        if (payload.kind !== 'records') {
          return errorReply(400, 'REQUEST_INVALID', '匯入 API 只接受修課紀錄（records）；規劃項目請在規劃頁建立。', ctx.requestId)
        }
        const indexesRaw = parsedBody.body.indexes
        if (!Array.isArray(indexesRaw) || indexesRaw.length === 0) {
          return errorReply(400, 'REQUEST_INVALID', 'indexes 必須是非空陣列。', ctx.requestId)
        }
        const indexes: number[] = []
        const seen = new Set<number>()
        for (const value of indexesRaw) {
          if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= 5000) {
            return errorReply(400, 'REQUEST_INVALID', 'indexes 必須是非負整數。', ctx.requestId)
          }
          if (!seen.has(value)) {
            seen.add(value)
            indexes.push(value)
          }
        }
        let source = 'paste'
        if (parsedBody.body.source !== undefined && parsedBody.body.source !== null) {
          if (typeof parsedBody.body.source !== 'string' || parsedBody.body.source.trim() === '' || parsedBody.body.source.length > 40) {
            return errorReply(400, 'REQUEST_INVALID', 'source 必須是 1–40 字元字串。', ctx.requestId)
          }
          source = parsedBody.body.source.trim()
        }
        const preview = await previewFor(userId, payload)
        const wanted = new Set(indexes)
        const missingCredits = preview.entries.filter(
          (entry) => wanted.has(entry.index) && entry.action === 'invalid' && entry.item.credits === null,
        )
        if (missingCredits.length > 0) {
          return errorReply(
            400,
            'REQUEST_INVALID',
            `第 ${missingCredits.map((entry) => entry.index + 1).join('、')} 筆缺少學分，請先補填後再匯入。`,
            ctx.requestId,
          )
        }
        const adds: PreviewEntry[] = []
        const updates: PreviewEntry[] = []
        let skipped = 0
        for (const entry of preview.entries) {
          if (!wanted.has(entry.index)) continue
          if (entry.action === 'add') adds.push(entry)
          else if (entry.action === 'update' && entry.existingKey) updates.push(entry)
          else skipped += 1
        }
        for (const index of wanted) {
          if (!preview.entries.some((entry) => entry.index === index)) skipped += 1
        }
        if (adds.length === 0 && updates.length === 0) {
          return errorReply(400, 'REQUEST_INVALID', '沒有可匯入的項目（只接受新增或更新）。', ctx.requestId)
        }

        const batchId = randomUUID()
        await query(
          `insert into import_batches (batch_id, user_id, source, payload, summary)
           values ($1::uuid, $2::uuid, $3, $4::jsonb, $5::jsonb)`,
          [batchId, userId, source, JSON.stringify(payload), JSON.stringify({ added: adds.length, updated: updates.length, skipped })],
        )

        for (const entry of adds) {
          const snap = snapshotFromItem(entry.item, payload.term)
          const recordKey = `manual:${randomUUID()}`
          snap.recordKey = recordKey
          const raw = { source: 'import', batchId, sourceLabel: source }
          await query(
            `insert into records
               (user_id, record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source)
             values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, 'import')`,
            [
              userId,
              recordKey,
              snap.code,
              snap.name,
              snap.credits,
              snap.status,
              snap.term,
              snap.score,
              snap.grade,
              snap.type,
              snap.outcome,
              JSON.stringify(raw),
            ],
          )
          await insertImportItem(query, batchId, userId, recordKey, 'add', null, snap)
        }

        for (const entry of updates) {
          const recordKey = entry.existingKey!
          const existingRows = await query(
            `select record_key, code, name, credits, status, term, score, grade, type, outcome
               from records where user_id = $1::uuid and record_key = $2`,
            [userId, recordKey],
          )
          const existing = existingRows.rows[0] as Record<string, unknown> | undefined
          if (!existing) {
            skipped += 1
            continue
          }
          const before: SnapshotRow = {
            recordKey,
            code: existing.code === null ? null : String(existing.code),
            name: String(existing.name),
            credits: Number(existing.credits),
            status: String(existing.status),
            term: existing.term === null ? null : String(existing.term),
            score: existing.score === null ? null : Number(existing.score),
            grade: existing.grade === null ? null : String(existing.grade),
            type: existing.type === null ? null : String(existing.type),
            outcome: existing.outcome === null ? null : String(existing.outcome),
          }
          const after = snapshotFromItem(entry.item, payload.term)
          after.recordKey = recordKey
          if (!after.code) after.code = before.code
          if (!after.term) after.term = before.term
          await query(
            `update records
                set code = $3, name = $4, credits = $5, status = $6, term = $7,
                    score = $8, grade = $9, type = $10, outcome = $11, source = 'import', updated_at = now()
              where user_id = $1::uuid and record_key = $2`,
            [
              userId,
              recordKey,
              after.code,
              after.name,
              after.credits,
              after.status,
              after.term,
              after.score,
              after.grade,
              after.type,
              after.outcome,
            ],
          )
          await insertImportItem(query, batchId, userId, recordKey, 'update', before, after)
        }

        // skipped 可能因更新對象消失而變動；更新批次摘要。
        await query(`update import_batches set summary = $2::jsonb where batch_id = $1::uuid`, [
          batchId,
          JSON.stringify({ added: adds.length, updated: updates.length, skipped }),
        ])
        return okReply({ batchId, added: adds.length, updated: updates.length, skipped }, ctx.requestId)
      },
    },
    {
      method: 'DELETE',
      path: '/api/me/imports/:batchId',
      handler: async (ctx) => {
        if (!isSameOrigin(ctx.req)) return errorReply(403, 'AUTH_ORIGIN_MISMATCH', '同源檢查未通過。', ctx.requestId)
        const authResult = await auth.requireIdentityReply(ctx)
        if ('reply' in authResult) return authResult.reply
        const userId = authResult.identity.userId
        const batch = (
          await query(`select batch_id, undone_at from import_batches where batch_id::text = $1 and user_id = $2::uuid`, [
            ctx.params.batchId,
            userId,
          ])
        ).rows[0] as { batch_id: string; undone_at: Date | string | null } | undefined
        if (!batch) return errorReply(404, 'RESOURCE_NOT_FOUND', '找不到匯入批次。', ctx.requestId)
        if (batch.undone_at) return errorReply(409, 'IMPORT_ALREADY_UNDONE', '這批匯入已經撤銷。', ctx.requestId)
        const items = (
          await query(
            `select item_id, record_key, action, before, after
               from import_items where batch_id = $1::uuid
              order by created_at desc, item_id desc`,
            [batch.batch_id],
          )
        ).rows as Array<{ record_key: string; action: string; before: SnapshotRow | null }>
        let removed = 0
        let restored = 0
        for (const item of items) {
          if (item.action === 'add') {
            const deleted = await query(
              `delete from records where user_id = $1::uuid and record_key = $2 returning record_key`,
              [userId, item.record_key],
            )
            removed += deleted.rows.length
          } else if (item.action === 'update' && item.before) {
            const before = item.before
            await query(
              `update records
                  set code = $3, name = $4, credits = $5, status = $6, term = $7,
                      score = $8, grade = $9, type = $10, outcome = $11, updated_at = now()
                where user_id = $1::uuid and record_key = $2`,
              [
                userId,
                item.record_key,
                before.code,
                before.name,
                before.credits,
                before.status,
                before.term,
                before.score,
                before.grade,
                before.type,
                before.outcome,
              ],
            )
            restored += 1
          }
        }
        await query(`update import_batches set undone_at = now() where batch_id = $1::uuid`, [batch.batch_id])
        return okReply({ batchId: batch.batch_id, undone: true, removed, restored }, ctx.requestId)
      },
    },
  ]
}
