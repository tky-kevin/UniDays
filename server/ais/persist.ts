// 把一次成功同步寫進資料庫。全部用單一 statement（每個 statement 各自原子），
// 不開跨 statement 交易：QueryFn 走 pool，BEGIN/COMMIT 不保證同一條連線。
// 失敗時保留前次快照：只有在 AIS 讀取全部成功後才會呼叫這裡。
import type { QueryFn } from '../app.js'
import type { SyncRecord } from './sync.js'

export interface PersistSyncInput {
  query: QueryFn
  userId: string
  records: readonly SyncRecord[]
  /** AIS 成績頁的系所名稱；只用來在使用者尚未設定系所時自動對應 departments.name。 */
  departmentName: string | null
  syncedAt: string
}

export interface PersistResult {
  insertedOrUpdated: number
  removed: number
}

function toRow(record: SyncRecord): Record<string, unknown> {
  return {
    record_key: record.recordKey,
    code: record.code,
    name: record.name,
    credits: record.credits,
    status: record.status,
    term: record.term,
    score: record.score,
    grade: record.grade,
    type: record.type,
    outcome: record.outcome,
    raw: record.raw ?? null,
  }
}

export async function persistSync({ query, userId, records, departmentName, syncedAt }: PersistSyncInput): Promise<PersistResult> {
  const rows = records.map(toRow)
  const keys = rows.map((row) => row.record_key as string)

  let insertedOrUpdated = 0
  if (rows.length > 0) {
    const result = await query(
      `insert into records
         (user_id, record_key, code, name, credits, status, term, score, grade, type, outcome, raw, source, synced_at)
       select $1::uuid, x.record_key, x.code, x.name, x.credits, x.status, x.term, x.score, x.grade,
              x.type, x.outcome, x.raw, 'ais', $3::timestamptz
         from jsonb_to_recordset($2::jsonb) as x(
           record_key text, code text, name text, credits numeric, status text, term text,
           score numeric, grade text, type text, outcome text, raw jsonb)
       on conflict (user_id, record_key) do update set
         code       = excluded.code,
         name       = excluded.name,
         credits    = excluded.credits,
         status     = excluded.status,
         term       = excluded.term,
         score      = excluded.score,
         grade      = excluded.grade,
         type       = excluded.type,
         outcome    = excluded.outcome,
         raw        = excluded.raw,
         source     = 'ais',
         synced_at  = excluded.synced_at,
         updated_at = now()
       returning record_key`,
      [userId, JSON.stringify(rows), syncedAt],
    )
    insertedOrUpdated = result.rows.length
  }

  // AIS 已經沒有的紀錄要移除，否則會留下幽靈學分。只清 `ais:` 開頭，
  // 個人手動與匯入紀錄不動。
  const stale = await query(
    `delete from records
      where user_id = $1::uuid
        and record_key like 'ais:%'
        and not (record_key = any($2::text[]))
      returning record_key`,
    [userId, keys],
  )
  let removed = stale.rows.length

  // 示範帳號（dev-*）的假資料只到第一次真實同步為止。
  if (rows.length > 0) {
    const fixtures = await query(
      `delete from records
        where user_id = $1::uuid and record_key like 'dev-%'
        returning record_key`,
      [userId],
    )
    removed += fixtures.rows.length
  }

  if (departmentName) {
    await query(
      `update users u
          set dept_id = d.dept_id
         from departments d
        where u.user_id = $1::uuid
          and u.dept_id is null
          and d.name = $2
        returning u.user_id`,
      [userId, departmentName],
    )
  }

  await query(
    `insert into student_sync_state (user_id, last_success_at, last_attempt_at, last_result, last_error_code)
     values ($1::uuid, $2::timestamptz, now(), 'ok', null)
     on conflict (user_id) do update set
       last_success_at = excluded.last_success_at,
       last_attempt_at = now(),
       last_result     = 'ok',
       last_error_code = null`,
    [userId, syncedAt],
  )

  return { insertedOrUpdated, removed }
}

/**
 * 記錄一次失敗的同步嘗試。只寫入穩定的錯誤代碼，不寫訊息、不寫帳密。
 * 失敗不覆蓋 `last_success_at`：前次成功的資料仍在，畫面要能顯示「資料時間」。
 */
export async function recordSyncFailure(query: QueryFn, userId: string, error: unknown): Promise<void> {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : 'INTERNAL'
  const safeCode = code.slice(0, 64)
  await query(
    `insert into student_sync_state (user_id, last_attempt_at, last_result, last_error_code)
     values ($1::uuid, now(), 'failed', $2)
     on conflict (user_id) do update set
       last_attempt_at = now(),
       last_result     = 'failed',
       last_error_code = $2`,
    [userId, safeCode],
  )
}
