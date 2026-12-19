import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Alert } from '../components/Alert'
import { AppShell } from '../components/AppShell'
import { EmptyState } from '../components/EmptyState'
import { Skeleton } from '../components/Skeleton'
import { SyncDialog } from '../components/SyncDialog'
import { ProgressApiError } from '../data/mockProgress'
import { categoryLabel, recordStatusLabel } from '../data/recordLabels'
import { parseRecordsCsv } from '../utils/csv'
import {
  clearRecordOverride,
  createRecord,
  deleteRecord,
  loadRecords,
  patchRecord,
} from '../api/records'
import type { ManualRecordInput, RecordPatch, StudentRecord } from '../api/records'

type Loader = () => Promise<{ records: StudentRecord[]; dataSyncedAt: string | null }>

type View =
  | { status: 'loading' }
  | { status: 'ready'; records: StudentRecord[]; dataSyncedAt: string | null }
  | { status: 'error'; code: string; requestId: string | null; message: string }
  | { status: 'unauthenticated' }

type Editor =
  | { mode: 'edit'; record: StudentRecord }
  | { mode: 'create' }

const STATUS_OPTIONS = ['passed', 'failed', 'inProgress', 'transfer', 'waived', 'excluded', 'unknown']
const CATEGORY_OPTIONS = ['CE', 'REQ', 'ELE', 'required', 'elective', 'unknown']

type RecordTab = 'all' | 'pending' | 'overridden' | 'manual'

const RECORD_TABS: Array<{ value: RecordTab; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待確認' },
  { value: 'overridden', label: '已修正' },
  { value: 'manual', label: '個人新增' },
]

function formatTime(value: string | null): string {
  if (!value) return '尚未同步'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
}

function statusClass(status: string): string {
  if (status === 'passed' || status === 'transfer' || status === 'waived') return 'state-met'
  if (status === 'failed') return 'state-notMet'
  if (status === 'inProgress') return 'state-inprogress'
  return 'state-unknown'
}

function displayTitle(record: StudentRecord): { title: string; secondary: string } {
  const looksLikeCode = /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(record.courseCode) && /[0-9]/.test(record.courseCode)
  const code = record.sourceCourseCode ?? (looksLikeCode ? record.courseCode : null)
  const name = record.courseName && record.courseName !== code ? record.courseName : null
  const title = name ?? record.courseName ?? code ?? record.courseCode
  const secondary = code !== null && code !== title ? code : code === null ? '未提供課號' : '課名未提供'
  return { title, secondary }
}

function RecordForm({
  editor,
  busy,
  onCancel,
  onSave,
}: {
  editor: Editor
  busy: boolean
  onCancel: () => void
  onSave: (value: RecordPatch | ManualRecordInput) => Promise<void>
}) {
  const record = editor.mode === 'edit' ? editor.record : null
  const [courseCode, setCourseCode] = useState(record?.courseCode ?? '')
  const [courseName, setCourseName] = useState(record?.courseName ?? '')
  const [credits, setCredits] = useState(String(record?.credits ?? 3))
  const [category, setCategory] = useState(record?.category ?? 'unknown')
  const [status, setStatus] = useState(record?.status === 'excluded' ? 'excluded' : (record?.status ?? 'passed'))
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = Number(credits)
    if (!Number.isFinite(value) || value < 0) {
      setError('學分必須是 0 以上的數字。')
      return
    }
    setError(null)
    if (editor.mode === 'create') {
      if (courseCode.trim().length === 0) {
        setError('請填課程代碼。')
        return
      }
      await onSave({
        courseCode: courseCode.trim(),
        courseName: courseName.trim() || undefined,
        credits: value,
        category,
        status,
      })
    } else {
      const patch: RecordPatch = {}
      if (value !== record?.credits) patch.credits = value
      if (category !== record?.category) patch.category = category
      if (status !== record?.status) patch.status = status
      const name = courseName.trim()
      if (name.length > 0 && name !== (record?.courseName ?? '')) patch.courseName = name
      if (Object.keys(patch).length === 0) {
        setError('沒有變更；請修改至少一個欄位，或按取消。')
        return
      }
      await onSave(patch)
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <form className="dialog record-dialog" role="dialog" aria-modal="true" aria-labelledby="record-form-title" onSubmit={submit}>
        <div className="dialog-head">
          <h2 id="record-form-title">{editor.mode === 'create' ? '新增個人紀錄' : '修正修課紀錄'}</h2>
          <button type="button" className="dialog-close" onClick={onCancel} aria-label="關閉">
            ×
          </button>
        </div>
        <p className="dialog-note">
          {editor.mode === 'create'
            ? '適合抵免、免修或 AIS 沒有的紀錄；不會寫回教務系統。'
            : '原始 AIS 快照不會被改寫；修正只影響你的檢核結果，可隨時恢復。'}
        </p>

        {editor.mode === 'create' ? (
          <div className="form-field">
            <label htmlFor="record-code">課程代碼</label>
            <input id="record-code" value={courseCode} onChange={(event) => setCourseCode(event.target.value)} maxLength={40} />
          </div>
        ) : (
          <dl className="record-original">
            <div>
              <dt>原始學分</dt>
              <dd>{editor.record.original.credits}</dd>
            </div>
            <div>
              <dt>原始分類</dt>
              <dd>{categoryLabel(editor.record.original.category)}</dd>
            </div>
            <div>
              <dt>原始狀態</dt>
              <dd>{recordStatusLabel(editor.record.original.status)}</dd>
            </div>
          </dl>
        )}

        <div className="form-field">
          <label htmlFor="record-name">課程名稱</label>
          <input id="record-name" value={courseName} onChange={(event) => setCourseName(event.target.value)} maxLength={200} />
        </div>
        <div className="form-field">
          <label htmlFor="record-credits">學分</label>
          <input
            id="record-credits"
            type="number"
            min="0"
            max="60"
            step="0.5"
            value={credits}
            onChange={(event) => setCredits(event.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="record-category">分類</label>
          <select id="record-category" value={category} onChange={(event) => setCategory(event.target.value)}>
            {CATEGORY_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {categoryLabel(value)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="record-status">狀態</label>
          <select id="record-status" value={status} onChange={(event) => setStatus(event.target.value)}>
            {STATUS_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {recordStatusLabel(value)}
              </option>
            ))}
          </select>
        </div>

        {error ? <p className="field-error">{error}</p> : null}

        <div className="dialog-actions">
          <button type="submit" className="button-primary" disabled={busy}>
            {busy ? '儲存中…' : '儲存'}
          </button>
          <button type="button" className="button-secondary" onClick={onCancel} disabled={busy}>
            取消
          </button>
        </div>
      </form>
    </div>
  )
}

function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (message: string) => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = useMemo(() => parseRecordsCsv(text), [text])

  async function readFile(file: File | undefined) {
    if (!file) return
    setText(await file.text())
  }

  async function submit() {
    if (busy || parsed.rows.length === 0 || parsed.problems.length > 0) return
    setBusy(true)
    setError(null)
    try {
      for (const row of parsed.rows) {
        await createRecord({
          courseCode: row.courseCode,
          courseName: row.courseName ?? undefined,
          credits: row.credits,
          category: row.category,
          status: row.status,
          term: row.term,
        })
      }
      onImported(`已匯入 ${parsed.rows.length} 筆個人紀錄；原始 AIS 資料未改變。`)
      onClose()
    } catch (reason) {
      setError(reason instanceof ProgressApiError ? reason.message : '匯入失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <div className="dialog-head">
          <h2 id="import-title">匯入 CSV</h2>
          <button type="button" className="dialog-close" aria-label="關閉" onClick={onClose}>
            ×
          </button>
        </div>
        <p className="dialog-note">
          固定欄位：<code>courseCode,courseName,credits,category,status,term</code>。任何一列錯誤都不會匯入；這只新增個人紀錄，不會寫回教務系統。
        </p>
        <div className="form-field">
          <label htmlFor="csv-file">選擇 CSV 檔</label>
          <input
            id="csv-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => void readFile(event.target.files?.[0])}
          />
        </div>
        <div className="form-field">
          <label htmlFor="csv-paste">或貼上內容</label>
          <textarea
            id="csv-paste"
            rows={8}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="courseCode,courseName,credits,category,status,term"
          />
        </div>
        {parsed.rows.length > 0 ? (
          <div className="csv-preview">
            <p>
              預覽 {parsed.rows.length} 列（最多顯示前 5 列）
            </p>
            <table>
              <thead>
                <tr>
                  <th>課號</th>
                  <th>課名</th>
                  <th>學分</th>
                  <th>分類</th>
                  <th>狀態</th>
                  <th>學期</th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 5).map((row) => (
                  <tr key={row.line}>
                    <td>{row.courseCode}</td>
                    <td>{row.courseName ?? '—'}</td>
                    <td>{row.credits}</td>
                    <td>{categoryLabel(row.category)}</td>
                    <td>{recordStatusLabel(row.status)}</td>
                    <td>{row.term ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {parsed.problems.length > 0 ? (
          <ul className="csv-problems" role="alert">
            {parsed.problems.slice(0, 8).map((problem, index) => (
              <li key={`${problem.line}-${index}`}>
                第 {problem.line} 列：{problem.message}
              </li>
            ))}
            {parsed.problems.length > 8 ? <li>另有 {parsed.problems.length - 8} 個問題。</li> : null}
          </ul>
        ) : null}
        {error ? <p className="field-error">{error}</p> : null}
        <div className="dialog-actions">
          <button
            type="button"
            className="button-primary"
            disabled={busy || parsed.rows.length === 0 || parsed.problems.length > 0}
            onClick={() => void submit()}
          >
            {busy ? '匯入中…' : `匯入 ${parsed.rows.length} 筆`}
          </button>
          <button type="button" className="button-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
        </div>
      </div>
    </div>
  )
}

export default function RecordsPage({ load = loadRecords }: { load?: Loader }) {
  const [view, setView] = useState<View>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [tab, setTab] = useState<RecordTab>('all')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [syncOpen, setSyncOpen] = useState(false)

  useEffect(() => {
    document.title = '修課紀錄｜NTOUER Academic Planner'
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    load()
      .then((data) => {
        if (active) setView({ status: 'ready', ...data })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setView({ status: 'unauthenticated' })
        } else if (error instanceof ProgressApiError) {
          setView({ status: 'error', code: error.code, requestId: error.requestId, message: error.message })
        } else {
          setView({ status: 'error', code: 'INTERNAL', requestId: null, message: '發生未預期的錯誤，請稍後再試。' })
        }
      })
    return () => {
      active = false
    }
  }, [load, reloadKey])

  const reload = () => setReloadKey((key) => key + 1)
  const records = view.status === 'ready' ? view.records : []
  const mixedSources =
    records.some((record) => record.source === 'seed') && records.some((record) => record.source === 'ais')

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return records.filter((record) => {
      if (tab === 'pending' && record.category !== 'unknown') return false
      if (tab === 'overridden' && record.overridden.length === 0) return false
      if (tab === 'manual' && record.source !== 'manual') return false
      if (statusFilter !== 'all' && record.status !== statusFilter) return false
      if (keyword.length === 0) return true
      return (
        record.courseCode.toLowerCase().includes(keyword) ||
        (record.courseName ?? '').toLowerCase().includes(keyword) ||
        (record.term ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [records, search, statusFilter, tab])

  const tabCounts = useMemo(
    () => ({
      all: records.length,
      pending: records.filter((record) => record.category === 'unknown').length,
      overridden: records.filter((record) => record.overridden.length > 0).length,
      manual: records.filter((record) => record.source === 'manual').length,
    }),
    [records],
  )

  async function save(value: RecordPatch | ManualRecordInput) {
    if (!editor) return
    setBusy(true)
    setActionError(null)
    try {
      if (editor.mode === 'create') {
        await createRecord(value as ManualRecordInput)
        setToast('已新增個人紀錄。')
      } else {
        await patchRecord(editor.record.recordKey, value as RecordPatch)
        setToast('已儲存修正；原始 AIS 資料未改變。')
      }
      setEditor(null)
      reload()
    } catch (error) {
      setActionError(error instanceof ProgressApiError ? error.message : '儲存失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  async function restore(record: StudentRecord) {
    setBusy(true)
    setActionError(null)
    try {
      await clearRecordOverride(record.recordKey)
      setToast('已恢復 AIS 原始值。')
      reload()
    } catch (error) {
      setActionError(error instanceof ProgressApiError ? error.message : '恢復失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  async function exclude(record: StudentRecord) {
    if (!window.confirm(`確定要排除「${record.courseName ?? record.courseCode}」？這一筆將不列入檢核。`)) return
    setBusy(true)
    setActionError(null)
    try {
      await patchRecord(record.recordKey, { status: 'excluded' })
      setToast('已排除這筆紀錄；可再按「恢復原始值」。')
      reload()
    } catch (error) {
      setActionError(error instanceof ProgressApiError ? error.message : '排除失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  async function remove(record: StudentRecord) {
    if (!window.confirm(`確定要刪除「${record.courseName ?? record.courseCode}」？這只會刪除你手動新增的紀錄。`)) return
    setBusy(true)
    setActionError(null)
    try {
      await deleteRecord(record.recordKey)
      setToast('已刪除手動新增的紀錄。')
      reload()
    } catch (error) {
      setActionError(error instanceof ProgressApiError ? error.message : '刪除失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  const notice =
    view.status === 'ready'
      ? `資料時間 ${formatTime(view.dataSyncedAt)}｜個人修正不會改寫教務系統`
      : '個人修正只影響你的檢核結果，不會改寫教務系統資料。'

  return (
    <AppShell active="records" notice={notice} noticeLabel="修課資料" signedOut={view.status === 'unauthenticated'}>
      <main id="main-content" className="page-width progress-main">
        <div className="progress-intro">
          <div>
            <h2>修課紀錄</h2>
          </div>
          <div className="intro-actions">
            {view.status === 'unauthenticated' ? null : (
              <button type="button" className="button-primary sync-button" onClick={() => setSyncOpen(true)}>
                同步教務資料
              </button>
            )}
          </div>
        </div>

        {view.status === 'loading' ? <Skeleton /> : null}

        {view.status === 'unauthenticated' ? (
          <section className="state-panel">
            <h2>請用 Google 登入</h2>
            <p>登入後才能看到你的修課紀錄。</p>
            <a className="button-primary" href="/auth/google/start">
              用 Google 登入
            </a>
          </section>
        ) : null}

        {view.status === 'error' ? (
          <section className="state-panel" role="alert">
            <h2>無法載入修課紀錄</h2>
            <p>{view.message}</p>
            <p className="state-request-id">錯誤代碼：{view.code}｜請求編號：{view.requestId ?? '（未提供）'}</p>
            <button type="button" className="button-secondary" onClick={reload}>
              重新載入
            </button>
          </section>
        ) : null}

        {view.status === 'ready' ? (
          <>
            {mixedSources ? (
              <Alert tone="warning" title="種子資料與 AIS 資料同時存在">
                這個帳號同時有種子示範紀錄與 AIS 同步紀錄，同名課程可能被算兩次。請重新執行{' '}
                <code>npm run db:seed</code> 重置示範資料，或再同步一次讓 AIS 取代種子紀錄。
              </Alert>
            ) : null}
            {toast ? (
              <Alert tone="info" title="已更新">
                {toast}
              </Alert>
            ) : null}
            {actionError ? (
              <Alert tone="danger" title="操作沒有完成">
                {actionError}
              </Alert>
            ) : null}

            <div className="record-tabs" role="tablist" aria-label="紀錄分類">
              {RECORD_TABS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  id={`record-tab-${item.value}`}
                  aria-selected={tab === item.value}
                  aria-controls="record-list-panel"
                  className={`filter-button${tab === item.value ? ' is-active' : ''}`}
                  onClick={() => setTab(item.value)}
                >
                  {item.label} <span className="tab-count">{tabCounts[item.value]}</span>
                </button>
              ))}
            </div>

            <div className="record-toolbar" id="record-list-panel" role="tabpanel" aria-labelledby={`record-tab-${tab}`}>
              <div className="filter-group">
                <label className="sr-only" htmlFor="record-search">
                  搜尋課程
                </label>
                <input
                  id="record-search"
                  className="search-input"
                  type="search"
                  placeholder="搜尋課名、課號或學期"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <label className="sr-only" htmlFor="record-filter">
                  依狀態篩選
                </label>
                <select id="record-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="all">全部狀態</option>
                  {STATUS_OPTIONS.map((value) => (
                    <option key={value} value={value}>
                      {recordStatusLabel(value)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="record-toolbar-actions">
                <button type="button" className="button-secondary" onClick={() => setImportOpen(true)}>
                  匯入 CSV
                </button>
                <button type="button" className="button-primary" onClick={() => setEditor({ mode: 'create' })}>
                  新增個人紀錄
                </button>
              </div>
            </div>

            {tab === 'pending' ? (
              <Alert tone="info" title="待確認分類">
                這些紀錄的課名或課號還沒對到官方分類；請按「編輯」選分類，或按「恢復原始值」回到 AIS 的判定。不確定的分類不會被當成已達成。
              </Alert>
            ) : null}

            <p className="record-count">
              共 {visible.length} 筆
              {records.length !== visible.length ? `（全部 ${records.length} 筆）` : ''}
              {search || statusFilter !== 'all' ? '，已套用篩選' : ''}
            </p>

            {visible.length === 0 ? (
              <EmptyState title="沒有符合條件的紀錄" description="清除搜尋或切換狀態，或新增一筆個人紀錄。" />
            ) : (
              <ul className="record-list" aria-label="修課紀錄">
                {visible.map((record) => (
                  <li className="record-row" key={record.recordKey}>
                    <div className="record-main">
                      <div className="record-title">
                        <strong>{displayTitle(record).title}</strong>
                        <span className="record-code">{displayTitle(record).secondary}</span>
                      </div>
                      <div className="record-badges">
                        <span className="tag">
                          {record.source === 'manual' ? '手動新增' : record.source === 'seed' ? '種子示範' : 'AIS'}
                        </span>
                        {record.overridden.length > 0 ? <span className="manual-pill">已修正</span> : null}
                        {record.owner === 'other' ? <span className="tag">外系</span> : null}
                      </div>
                    </div>
                    <dl className="record-meta">
                      <div>
                        <dt>學分</dt>
                        <dd>{record.credits}</dd>
                      </div>
                      <div>
                        <dt>分類</dt>
                        <dd>{categoryLabel(record.category)}</dd>
                      </div>
                      <div>
                        <dt>狀態</dt>
                        <dd>
                          <span className={`state-pill ${statusClass(record.status)}`}>{recordStatusLabel(record.status)}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>學期</dt>
                        <dd>{record.term ?? '—'}</dd>
                      </div>
                    </dl>
                    <div className="record-actions">
                      <button type="button" className="text-button" disabled={busy} onClick={() => setEditor({ mode: 'edit', record })}>
                        編輯
                      </button>
                      {record.status === 'excluded' || record.overridden.length > 0 ? (
                        <button type="button" className="text-button" disabled={busy} onClick={() => void restore(record)}>
                          恢復原始值
                        </button>
                      ) : (
                        <button type="button" className="text-button danger" disabled={busy} onClick={() => void exclude(record)}>
                          排除
                        </button>
                      )}
                      {record.source === 'manual' ? (
                        <button type="button" className="text-button danger" disabled={busy} onClick={() => void remove(record)}>
                          刪除
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </main>

      {editor ? (
        <RecordForm editor={editor} busy={busy} onCancel={() => setEditor(null)} onSave={save} />
      ) : null}
      {importOpen ? (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onImported={(message) => {
            setToast(message)
            reload()
          }}
        />
      ) : null}
      {syncOpen ? <SyncDialog onClose={() => setSyncOpen(false)} onSynced={reload} /> : null}
    </AppShell>
  )
}
