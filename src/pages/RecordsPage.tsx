import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import StudentShell from '../student/StudentShell'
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

type RecordTab = 'all' | 'pending' | 'manual'

const RECORD_TABS: Array<{ value: RecordTab; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待確認' },
  { value: 'manual', label: '個人新增' },
]

function formatTime(value: string | null): string {
  if (!value) return '尚未同步'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
}

function statusTone(status: string): 'ok' | 'warn' | undefined {
  if (status === 'passed' || status === 'transfer' || status === 'waived') return 'ok'
  if (status === 'failed') return 'warn'
  return undefined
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
        ) : null}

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
        {parsed.problems.length > 0 ? (
          <ul className="csv-problems" role="alert">
            {parsed.problems.slice(0, 8).map((problem, index) => (
              <li key={`${problem.line}-${index}`}>
                第 {problem.line} 列：{problem.message}
              </li>
            ))}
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
  const [tab, setTab] = useState<RecordTab>('all')
  const [editMode, setEditMode] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [syncOpen, setSyncOpen] = useState(false)
  const [synced, setSynced] = useState(false)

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
  const dataSyncedAt = view.status === 'ready' ? view.dataSyncedAt : null
  const mixedSources = records.some((record) => record.source === 'seed') && records.some((record) => record.source === 'ais')

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return records.filter((record) => {
      if (tab === 'pending' && record.category !== 'unknown') return false
      if (tab === 'manual' && record.source !== 'manual') return false
      if (keyword.length === 0) return true
      return (
        record.courseCode.toLowerCase().includes(keyword) ||
        (record.courseName ?? '').toLowerCase().includes(keyword) ||
        (record.term ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [records, search, tab])

  const byTerm = useMemo(() => {
    const groups = new Map<string, StudentRecord[]>()
    for (const record of visible) {
      const key = record.term ?? '未標示學期'
      const list = groups.get(key) ?? []
      list.push(record)
      groups.set(key, list)
    }
    return [...groups.entries()].sort(([a], [b]) => (a > b ? -1 : a < b ? 1 : 0))
  }, [visible])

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

  return (
    <StudentShell active="records">
      <section className="stu-hero" aria-label="成績同步">
        <div className="stu-hero-dots" aria-hidden="true" />
        <span className="stu-hero-meta">上次同步 {formatTime(dataSyncedAt)}</span>
        <h1 className="stu-hero-title">成績同步</h1>
        <p className="stu-hero-copy">學校現在看到的我。同步後，進度頁的數字會跟著更新。</p>
        <div className="stu-btn-row">
          {view.status === 'unauthenticated' ? null : (
            <button
              type="button"
              className="stu-btn"
              onClick={() => {
                setSynced(false)
                setSyncOpen(true)
              }}
            >
              同步成績
            </button>
          )}
          <button
            type="button"
            className="stu-btn stu-btn-ghost"
            aria-pressed={editMode}
            onClick={() => setEditMode((mode) => !mode)}
          >
            {editMode ? '完成修正' : '修正資料'}
          </button>
        </div>
        {synced ? <div className="stu-toast">已是最新</div> : null}
      </section>

      {view.status === 'loading' ? (
        <section className="stu-section" aria-label="載入中">
          <p className="stu-empty">載入中…</p>
        </section>
      ) : null}

      {view.status === 'unauthenticated' ? (
        <section className="stu-section" aria-label="請登入">
          <h2 className="stu-section-title">請用 Google 登入</h2>
          <p className="stu-empty">登入後才能看到你的修課紀錄。</p>
          <div className="stu-btn-row">
            <a className="stu-btn" href="/auth/google/start">
              用 Google 登入
            </a>
          </div>
        </section>
      ) : null}

      {view.status === 'error' ? (
        <section className="stu-section" aria-label="載入失敗">
          <h2 className="stu-section-title">載入失敗</h2>
          <p className="stu-empty">
            {view.message}（{view.code}）
          </p>
          <div className="stu-btn-row">
            <button type="button" className="stu-btn" onClick={reload}>
              重新載入
            </button>
          </div>
        </section>
      ) : null}

      {view.status === 'ready' ? (
        <section className="stu-section" aria-label="修課紀錄">
          <h2 className="stu-section-title">修課紀錄</h2>
          {mixedSources ? (
            <p className="stu-empty">這個帳號同時有種子示範紀錄與 AIS 同步紀錄，同名課程可能被算兩次。</p>
          ) : null}
          {toast ? <div className="stu-toast">{toast}</div> : null}
          {actionError ? <div className="stu-toast" style={{ color: 'var(--neg)' }}>{actionError}</div> : null}
          <input
            className="stu-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜課名、課號、學期"
            aria-label="搜尋修課紀錄"
          />
          <div className="stu-btn-row" role="group" aria-label="紀錄分類">
            {RECORD_TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={tab === item.value ? 'stu-btn' : 'stu-btn stu-btn-ghost'}
                aria-pressed={tab === item.value}
                onClick={() => setTab(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {editMode ? (
            <div className="stu-btn-row">
              <button type="button" className="stu-btn stu-btn-ghost" onClick={() => setImportOpen(true)}>
                匯入 CSV
              </button>
              <button type="button" className="stu-btn stu-btn-ghost" onClick={() => setEditor({ mode: 'create' })}>
                新增個人紀錄
              </button>
            </div>
          ) : null}
          {visible.length === 0 ? (
            <p className="stu-empty">沒有符合條件的紀錄。</p>
          ) : (
            byTerm.map(([term, items]) => (
              <div key={term}>
                <div className="stu-term">{term} 學期</div>
                <div className="stu-list">
                  {items.map((record) => (
                    <div className="stu-list-row" key={record.recordKey}>
                      <div className="stu-list-main">
                        <div className="stu-list-name">
                          {record.courseName ?? record.courseCode}
                          {record.overridden.length > 0 ? '（已修正）' : ''}
                        </div>
                        <div className="stu-list-meta">
                          {record.courseName ? `${record.courseCode}・` : ''}
                          {record.credits} 學分・{categoryLabel(record.category)}
                          {record.source === 'manual' ? '・個人新增' : ''}
                        </div>
                      </div>
                      <span className="stu-pill" data-tone={statusTone(record.status)}>
                        {recordStatusLabel(record.status)}
                      </span>
                      {editMode ? (
                        <span className="stu-row-actions">
                          <button type="button" className="stu-remove" disabled={busy} onClick={() => setEditor({ mode: 'edit', record })}>
                            編輯
                          </button>
                          {record.status === 'excluded' || record.overridden.length > 0 ? (
                            <button type="button" className="stu-remove" disabled={busy} onClick={() => void restore(record)}>
                              恢復
                            </button>
                          ) : (
                            <button type="button" className="stu-remove" disabled={busy} onClick={() => void exclude(record)}>
                              排除
                            </button>
                          )}
                          {record.source === 'manual' ? (
                            <button type="button" className="stu-remove" disabled={busy} onClick={() => void remove(record)}>
                              刪除
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      ) : null}

      {editor ? <RecordForm editor={editor} busy={busy} onCancel={() => setEditor(null)} onSave={save} /> : null}
      {importOpen ? (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onImported={(message) => {
            setToast(message)
            reload()
          }}
        />
      ) : null}
      {syncOpen ? (
        <SyncDialog
          onClose={() => setSyncOpen(false)}
          onSynced={() => {
            setSynced(true)
            reload()
          }}
        />
      ) : null}
    </StudentShell>
  )
}
