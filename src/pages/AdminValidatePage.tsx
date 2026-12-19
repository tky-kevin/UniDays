import { useEffect, useMemo, useState } from 'react'
import '../admin.css'
import { Alert } from '../components/Alert'
import { AdminProblemPanel } from '../components/AdminProblemPanel'
import { AdminShell } from '../components/AdminShell'
import { EmptyState } from '../components/EmptyState'
import { Skeleton } from '../components/Skeleton'
import { StructuredRuleEditor } from '../components/StructuredRuleEditor'
import * as adminApi from '../api/admin'
import type {
  AdminAction,
  AdminRulePayload,
  AdminTestRecord,
  AdminTestResult,
  AdminValidationResult,
  AdminVersion,
  AdminVersionStatus,
} from '../api/admin'
import {
  formatTime,
  loadErrorTitle,
  problemFrom,
  statusLabel,
  versionIdFromQuery,
} from './adminShared'
import type { AdminProblem } from './adminShared'

/** 只依賴這幾個呼叫，測試可以注入替身而不碰全域 fetch。 */
export interface AdminValidateApi {
  getAdminVersion: (versionId: string) => Promise<AdminVersion>
  validateVersion: (versionId: string) => Promise<AdminValidationResult>
  testVersion: (versionId: string, records?: AdminTestRecord[]) => Promise<AdminTestResult>
  submitVersion: (versionId: string) => Promise<{ versionId: string; status: AdminVersionStatus }>
  updateDraft: (versionId: string, payload: AdminRulePayload) => Promise<{ versionId: string; status: AdminVersionStatus; contentHash: string; updatedAt: string }>
}

export interface AdminValidatePageProps {
  /** 測試或內嵌時直接指定；省略就讀網址 `?versionId=…`。 */
  versionId?: string | null
  api?: AdminValidateApi
}

type Outcome =
  | { kind: 'validated'; data: AdminValidationResult }
  | { kind: 'tested'; data: AdminTestResult }
  | { kind: 'submitted'; status: AdminVersionStatus }
  | { kind: 'saved'; updatedAt: string }
  | AdminProblem

type LoadState = 'missing' | 'loading' | 'ready' | 'error'

function countOf(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function parseRecords(raw: string): AdminTestRecord[] | AdminProblem {
  if (raw.trim().length === 0) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {
      kind: 'problem',
      status: 400,
      code: 'REQUEST_INVALID',
      message: '測試紀錄必須是合法 JSON。',
      details: [],
      requestId: null,
    }
  }
  if (!Array.isArray(parsed)) {
    return {
      kind: 'problem',
      status: 400,
      code: 'REQUEST_INVALID',
      message: '測試紀錄必須是 JSON 陣列，例如 [{"courseCode":"CS101","credits":3,"status":"pass"}]。',
      details: [],
      requestId: null,
    }
  }
  return parsed as AdminTestRecord[]
}

function TestResultPanel({ data }: { data: AdminTestResult }) {
  const emptyData = data.suite === 'empty-data'
  return (
    <section className="panel" aria-labelledby="test-result-heading">
      <h3 id="test-result-heading">測試結果</h3>
      <p className="empty-note">
        suite：<code>{data.suite}</code>
        {emptyData ? '（空資料檢核；缺額不算失敗，失敗只代表引擎或 payload 壞掉）' : '（使用提供的測試紀錄）'}
      </p>
      <dl className="admin-meta">
        <div>
          <dt>通過</dt>
          <dd>{data.passed}</dd>
        </div>
        <div>
          <dt>失敗</dt>
          <dd>{data.failed}</dd>
        </div>
        <div>
          <dt>overall</dt>
          <dd>{data.overall ?? '（無）'}</dd>
        </div>
        <div>
          <dt>totalCredits</dt>
          <dd>{data.totalCredits ?? '（無）'}</dd>
        </div>
      </dl>
      <ul className="test-list">
        {data.results.map((result, index) => (
          <li key={`${result.name}-${index}`}>
            <span>{result.name}</span>
            <span className={`state-pill state-${result.status === 'passed' ? 'met' : 'notMet'}`}>
              {result.status === 'passed' ? '通過' : '失敗'}
            </span>
            {result.detail ? <p className="empty-note">{result.detail}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function AdminValidatePage({ versionId, api = adminApi }: AdminValidatePageProps) {
  const requestedVersionId = versionId === undefined ? versionIdFromQuery() : versionId
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState<AdminProblem | null>(null)
  const [version, setVersion] = useState<AdminVersion | null>(null)
  const [recordsText, setRecordsText] = useState('')
  const [payloadText, setPayloadText] = useState('')
  const [savedText, setSavedText] = useState('')
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [editorMode, setEditorMode] = useState<'form' | 'json'>('form')
  const [busy, setBusy] = useState<AdminAction | 'save' | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!requestedVersionId) {
      setLoadState('missing')
      setVersion(null)
      return
    }
    let active = true
    setLoadState('loading')
    setLoadError(null)
    api
      .getAdminVersion(requestedVersionId)
      .then((data) => {
        if (!active) return
        setVersion(data)
        const text = JSON.stringify(data.payload, null, 2)
        setPayloadText(text)
        setSavedText(text)
        setJsonError(null)
        setSavedAt(null)
        setLoadState('ready')
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadError(problemFrom(error, '無法載入規則版本。'))
        setLoadState('error')
      })
    return () => {
      active = false
    }
  }, [api, requestedVersionId, reloadKey])

  const can = (action: AdminAction): boolean => version?.allowedActions.includes(action) ?? false
  const dirty = payloadText !== savedText
  const canSave = version?.status === 'draft'
  const parsedPayload = useMemo<AdminRulePayload | null>(() => {
    try {
      const parsed: unknown = JSON.parse(payloadText)
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as AdminRulePayload)
        : null
    } catch {
      return null
    }
  }, [payloadText])

  useEffect(() => {
    if (!dirty) return undefined
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function runSave() {
    if (!version || busy || !canSave) return
    let parsed: unknown
    try {
      parsed = JSON.parse(payloadText)
    } catch {
      setJsonError('目前內容不是合法 JSON；修正後才能儲存。')
      return
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      setJsonError('payload 必須是 JSON 物件。')
      return
    }
    setJsonError(null)
    setBusy('save')
    setOutcome(null)
    try {
      const result = await api.updateDraft(version.versionId, parsed as AdminRulePayload)
      setVersion((current) => (current ? { ...current, contentHash: result.contentHash } : current))
      setSavedText(payloadText)
      setSavedAt(result.updatedAt)
      setOutcome({ kind: 'saved', updatedAt: result.updatedAt })
    } catch (error) {
      setOutcome(problemFrom(error))
    } finally {
      setBusy(null)
    }
  }
  const summary = version
    ? [
        { key: 'requirements', value: countOf(version.payload.requirements) },
        { key: 'clauses', value: countOf(version.payload.clauses) },
        { key: 'sources', value: countOf(version.payload.sources) },
      ]
    : []

  async function runValidate() {
    if (!version || busy) return
    setBusy('validate')
    setOutcome(null)
    try {
      const data = await api.validateVersion(version.versionId)
      setOutcome({ kind: 'validated', data })
    } catch (error) {
      setOutcome(problemFrom(error))
    } finally {
      setBusy(null)
    }
  }

  async function runTest() {
    if (!version || busy) return
    const records = parseRecords(recordsText)
    if (!Array.isArray(records)) {
      setOutcome(records)
      return
    }
    setBusy('test')
    setOutcome(null)
    try {
      const data = await api.testVersion(version.versionId, records)
      setOutcome({ kind: 'tested', data })
    } catch (error) {
      setOutcome(problemFrom(error))
    } finally {
      setBusy(null)
    }
  }

  async function runSubmit() {
    if (!version || busy) return
    setBusy('submit')
    setOutcome(null)
    try {
      const data = await api.submitVersion(version.versionId)
      setVersion((current) =>
        current ? { ...current, status: data.status, allowedActions: [] } : current,
      )
      setOutcome({ kind: 'submitted', status: data.status })
    } catch (error) {
      setOutcome(problemFrom(error))
    } finally {
      setBusy(null)
    }
  }

  const headerVersionId = version?.versionId ?? requestedVersionId ?? null

  useEffect(() => {
    document.title = `驗證與測試${headerVersionId ? ` ${headerVersionId}` : ''}｜NTOUER Academic Planner（管理端）`
  }, [headerVersionId])

  return (
    <AdminShell active="validate" versionId={headerVersionId} subtitle="驗證與測試">
      <main id="main-content" className="page-width admin-main">
        <div className="admin-intro">
          <h2>驗證與測試</h2>
          <p>
            {version
              ? `${version.bundleId}｜${version.versionId}｜${statusLabel(version.status)}`
              : '結構驗證 → 測試案例 → 送審；任一道關卡未過就不能送審。'}
          </p>
        </div>

        {loadState === 'missing' ? (
          <EmptyState
            title="請指定 versionId"
            description="在網址加上 ?versionId=<bundleId>@<versionNo>，例如 /admin/validate?versionId=cse-113-day@2。"
          />
        ) : null}

        {loadState === 'loading' ? <Skeleton /> : null}

        {loadState === 'error' && loadError ? (
          <section className="state-panel" role="alert">
            <h2>{loadErrorTitle(loadError)}</h2>
            <p>{loadError.message}</p>
            <dl className="state-details">
              <div>
                <dt>錯誤代碼</dt>
                <dd>{loadError.code}</dd>
              </div>
              <div>
                <dt>請求編號</dt>
                <dd>{loadError.requestId ?? '（未提供）'}</dd>
              </div>
            </dl>
            {loadError.status === 401 ? (
              <a className="button-primary" href="/auth/google/start">
                用 Google 登入
              </a>
            ) : (
              <button className="button-secondary" type="button" onClick={() => setReloadKey((key) => key + 1)}>
                重新載入
              </button>
            )}
          </section>
        ) : null}

        {loadState === 'ready' && version ? (
          <>
            {version.proxy ? (
              <Alert tone="warning" title="未經系所管理者審核">
                這個版本由系統管理員代理發布，畫面上必須保留這個標示。
              </Alert>
            ) : null}

            <div className="admin-grid">
              <section className="panel" aria-labelledby="version-heading">
                <h3 id="version-heading">版本資訊</h3>
                <dl className="admin-meta">
                  <div>
                    <dt>versionId</dt>
                    <dd>
                      <code>{version.versionId}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>status</dt>
                    <dd>
                      <span className="tag">{statusLabel(version.status)}</span>
                      <code>{version.status}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>contentHash</dt>
                    <dd>
                      <code>{version.contentHash}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>publishedAt</dt>
                    <dd>{formatTime(version.publishedAt)}</dd>
                  </div>
                </dl>
                <p className="empty-note">
                  {version.bundleId}｜v{version.versionNo}｜schemaVersion {version.schemaVersion}
                </p>
              </section>

              <section className="panel" aria-labelledby="payload-heading">
                <h3 id="payload-heading">payload 摘要</h3>
                <ul className="admin-summary">
                  {summary.map((entry) => (
                    <li key={entry.key}>
                      <span>{entry.key}</span>
                      <strong>{entry.value}</strong>
                    </li>
                  ))}
                </ul>
                <p className="empty-note">
                  allowedActions：{version.allowedActions.length > 0 ? version.allowedActions.join('、') : '（目前沒有可執行的動作）'}
                </p>
              </section>
            </div>

            <section className="panel admin-editor" aria-labelledby="editor-heading">
              <div className="editor-head">
                <div>
                  <h3 id="editor-heading">規則內容</h3>
                  <p className="empty-note">
                    {canSave
                      ? '整份 payload 取代儲存；儲存後請重新驗證與測試。'
                      : '只有草稿可以編輯；目前狀態為 ' + statusLabel(version.status) + '。'}
                  </p>
                </div>
                {dirty ? <span className="manual-pill">尚未儲存</span> : null}
              </div>
              <div className="editor-tabs" role="tablist" aria-label="規則編輯模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'form'}
                  className={`filter-button${editorMode === 'form' ? ' is-active' : ''}`}
                  onClick={() => setEditorMode('form')}
                >
                  表單
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'json'}
                  className={`filter-button${editorMode === 'json' ? ' is-active' : ''}`}
                  onClick={() => setEditorMode('json')}
                >
                  JSON（進階）
                </button>
              </div>
              {editorMode === 'form' ? (
                parsedPayload ? (
                  <StructuredRuleEditor
                    payload={parsedPayload}
                    readOnly={!canSave}
                    onChange={(next) => {
                      setPayloadText(JSON.stringify(next, null, 2))
                      setJsonError(null)
                    }}
                  />
                ) : (
                  <div className="state-panel">
                    <h3>目前 JSON 無法解析</h3>
                    <p>表單模式需要合法 JSON。請切到 JSON 模式修正後再回來。</p>
                    <button type="button" className="button-secondary" onClick={() => setEditorMode('json')}>
                      切到 JSON
                    </button>
                  </div>
                )
              ) : (
                <>
                  <label className="field" htmlFor="payload-editor">
                    payload JSON
                  </label>
                  <textarea
                    id="payload-editor"
                    className="payload-editor"
                    rows={18}
                    spellCheck={false}
                    value={payloadText}
                    onChange={(event) => {
                      setPayloadText(event.target.value)
                      setJsonError(null)
                    }}
                    readOnly={!canSave}
                  />
                  {jsonError ? <p className="field-error">{jsonError}</p> : null}
                </>
              )}
              <div className="editor-actions">
                <button
                  type="button"
                  className="button-primary"
                  disabled={!canSave || busy !== null || !dirty}
                  onClick={() => void runSave()}
                >
                  {busy === 'save' ? '儲存中…' : '儲存草稿'}
                </button>
                {editorMode === 'json' ? (
                  <button
                    type="button"
                    className="button-secondary inline-button"
                    disabled={!canSave || busy !== null || !dirty}
                    onClick={() => {
                      try {
                        setPayloadText(JSON.stringify(JSON.parse(payloadText), null, 2))
                        setJsonError(null)
                      } catch {
                        setJsonError('目前內容不是合法 JSON，無法格式化。')
                      }
                    }}
                  >
                    格式化 JSON
                  </button>
                ) : (
                  <span className="empty-note">表單模式；未顯示的進階欄位請切到 JSON。</span>
                )}
                {savedAt ? <span className="empty-note">已儲存：{formatTime(savedAt)}</span> : null}
              </div>
            </section>

            <section className="panel admin-test-panel" aria-labelledby="test-input-heading">
              <h3 id="test-input-heading">測試資料（選填）</h3>
              <label className="field" htmlFor="test-records">
                測試紀錄 JSON（留空＝空資料檢核）
              </label>
              <textarea
                id="test-records"
                rows={4}
                value={recordsText}
                onChange={(event) => setRecordsText(event.target.value)}
                placeholder='[{"courseCode":"CS101","credits":3,"status":"pass","category":"core"}]'
              />
              <p className="empty-note">
                空資料檢核會跑完整引擎，確認三態、缺額與 overall 一致；缺額本身不算失敗。
              </p>
            </section>

            {outcome?.kind === 'problem' ? <AdminProblemPanel problem={outcome} /> : null}
            {outcome?.kind === 'validated' ? (
              <Alert tone="info" title="結構驗證通過">
                版本 {outcome.data.versionId} 沒有結構錯誤（{formatTime(outcome.data.checkedAt)}）。
              </Alert>
            ) : null}
            {outcome?.kind === 'tested' ? <TestResultPanel data={outcome.data} /> : null}
            {outcome?.kind === 'submitted' ? (
              <Alert tone="info" title="已送審">
                狀態已變成 {statusLabel(outcome.status)}（{outcome.status}），等待系所管理者審核。
              </Alert>
            ) : null}
            {outcome?.kind === 'saved' ? (
              <Alert tone="info" title="草稿已儲存">
                內容已更新（{formatTime(outcome.updatedAt)}）；請重新執行結構驗證與測試。
              </Alert>
            ) : null}

            <div className="admin-actions">
              <button
                className="button-primary"
                type="button"
                onClick={runValidate}
                disabled={!can('validate') || busy !== null}
              >
                {busy === 'validate' ? '驗證中…' : '結構驗證'}
              </button>
              <button
                className="button-secondary"
                type="button"
                onClick={runTest}
                disabled={!can('test') || busy !== null}
              >
                {busy === 'test' ? '測試中…' : '執行測試'}
              </button>
              <button
                className="button-primary"
                type="button"
                onClick={runSubmit}
                disabled={!can('submit') || busy !== null}
              >
                {busy === 'submit' ? '送審中…' : '送審'}
              </button>
              <p>
                {can('validate') || can('test') || can('submit')
                  ? '驗證與測試通過後再送審；所有操作都會留下稽核紀錄。'
                  : '目前狀態或權限不允許驗證、測試或送審。'}
              </p>
            </div>
          </>
        ) : null}
      </main>
    </AdminShell>
  )
}
