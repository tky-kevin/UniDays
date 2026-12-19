import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert } from '../components/Alert'
import { AppShell } from '../components/AppShell'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { ProfileForm } from '../components/ProfileForm'
import { Skeleton } from '../components/Skeleton'
import { SyncDialog } from '../components/SyncDialog'
import { ProgressApiError } from '../data/mockProgress'
import type { ProgressCountedEntry, ProgressData, ProgressRequirement, Scenario } from '../data/mockProgress'
import { loadProgress } from '../api/progress'
import { loadRuleVersion } from '../api/rules'
import type { RuleVersionDetail } from '../api/rules'
import { clearConditionOverride, setConditionOverride } from '../api/records'

type Loader = (scenario: Scenario) => Promise<ProgressData>
type RuleLoader = (versionId: string) => Promise<RuleVersionDetail>

type View =
  | { status: 'loading' }
  | { status: 'ready'; data: ProgressData }
  | { status: 'empty'; data: ProgressData }
  | { status: 'error'; code: string; requestId: string | null; message: string }
  | { status: 'forbidden'; requestId: string | null }
  | { status: 'unauthenticated' }
  | { status: 'profile'; requestId: string | null; message: string }

type Filter = 'all' | 'notMet' | 'unknown' | 'met'

const OVERALL_LABEL = {
  complete: '已滿足',
  unconfirmed: '尚有條件待確認',
  incomplete: '尚未完成',
} as const

const STATE_LABEL = {
  met: '已達成',
  notMet: '未達成',
  unknown: '尚未確認',
} as const

const SCENARIO_BUTTONS: Array<{ value: Scenario; label: string }> = [
  { value: 'completed', label: '已完成' },
  { value: 'inProgress', label: '含修課中' },
]

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'notMet', label: '未達成' },
  { value: 'unknown', label: '待確認' },
  { value: 'met', label: '已達成' },
]

type GroupKey = 'pools' | 'required' | 'core' | 'ce' | 'status' | 'other'

const GROUP_LABEL: Record<GroupKey, string> = {
  pools: '學分池',
  required: '指定必修',
  core: '核心與系內選修',
  ce: '共同教育',
  status: '非學分條件',
  other: '其他條件',
}

const GROUP_ORDER: GroupKey[] = ['pools', 'required', 'core', 'ce', 'status', 'other']

/**
 * 規則包沒有明講「這一組叫什麼」，所以用已知 ID 與 kind 做保守分組；
 * 認不出來的節點放「其他條件」，不猜它的學分歸屬。
 */
function groupOf(requirement: ProgressRequirement): GroupKey {
  const id = requirement.id
  if (['R01', 'R02', 'R03', 'R05', 'R06'].includes(id)) return 'pools'
  if (id === 'R04') return 'required'
  if (id === 'R07') return 'core'
  if (/^R(0[89]|1[0-4])$/.test(id)) return 'ce'
  if (/^R(1[5-9])$/.test(id)) return 'status'
  if (requirement.kind === 'total' || requirement.kind === 'pool') return 'pools'
  if (requirement.kind === 'courseSet') return 'required'
  if (requirement.kind === 'status') return 'status'
  if (requirement.kind === 'credits') return 'ce'
  return 'other'
}

function gapOf(requirement: ProgressRequirement): number {
  if (requirement.gap !== undefined) return requirement.gap
  if (requirement.credits !== undefined && requirement.min !== undefined) {
    return Math.max(0, requirement.min - requirement.credits)
  }
  return requirement.state === 'met' ? 0 : 1
}

function formatTime(value: string | null): string {
  if (!value) return '尚未同步'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
}

/** 後端用 404 RULE_BUNDLE_NOT_FOUND 表示「還不知道要套哪份規則」；只有缺學籍資料才引導補資料。 */
function isProfileRelated(error: ProgressApiError): boolean {
  const details = error.details
  if (
    Array.isArray(details) &&
    details.some(
      (detail) => typeof detail === 'object' && detail !== null && (detail as { reason?: unknown }).reason === 'missing-profile',
    )
  ) {
    return true
  }
  return /系所|入學年度|學制/.test(error.message)
}

function EntryList({
  title,
  entries,
}: {
  title: string
  entries: readonly ProgressCountedEntry[] | undefined
}) {
  if (!entries || entries.length === 0) return null
  return (
    <div className="detail-block">
      <h4>{title}</h4>
      <ul className="detail-chips">
        {entries.map((entry, index) => (
          <li key={`${entry.courseCode}-${index}`}>
            <strong>{entry.courseCode}</strong>
            <span>{entry.credits} 學分</span>
            {entry.cappedBy ? <em>上限：{entry.cappedBy}</em> : null}
            {entry.note ? <em>{entry.note}</em> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function RequirementDetail({
  requirement,
  rule,
  busy,
  onOverride,
}: {
  requirement: ProgressRequirement
  rule: RuleVersionDetail | null
  busy: boolean
  onOverride: (state: 'met' | 'notMet' | 'unknown') => void
}) {
  const clause = requirement.clauseId
    ? rule?.clauses.find((entry) => entry.clauseId === requirement.clauseId)
    : undefined
  const source = clause ? rule?.sources.find((entry) => entry.sourceId === clause.sourceId) : undefined
  const canOverride =
    (!requirement.children || requirement.children.length === 0) &&
    (requirement.kind === 'status' || requirement.statusKey !== undefined)

  return (
    <div className="requirement-detail">
      {requirement.missing && requirement.missing.length > 0 ? (
        <div className="detail-block">
          <h4>還缺少</h4>
          <ul className="detail-chips">
            {requirement.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <EntryList title="已採計" entries={requirement.counted} />
      <EntryList title="未採計／被上限截斷" entries={requirement.skipped} />

      {clause ? (
        <div className="detail-block">
          <h4>依據</h4>
          <p className="detail-quote">{clause.text}</p>
          <p className="detail-source">
            {source ? `${source.title}｜${source.locator}` : clause.sourceId}
            {clause.locator ? `｜${clause.locator}` : ''}
          </p>
        </div>
      ) : (
        <p className="detail-source">這項條件沒有連結到條文；請以規則版本與系所公告為準。</p>
      )}

      {canOverride ? (
        <div className="detail-actions" aria-label={`手動設定 ${requirement.name}`}>
          <span className="detail-label">{requirement.manual ? '已手動設定' : '系統無法判定時，可由你自行設定'}</span>
          <button type="button" className="button-small" disabled={busy} onClick={() => onOverride('met')}>
            設為已達成
          </button>
          <button type="button" className="button-small" disabled={busy} onClick={() => onOverride('notMet')}>
            設為未達成
          </button>
          {requirement.manual ? (
            <button type="button" className="text-button" disabled={busy} onClick={() => onOverride('unknown')}>
              清除手動設定
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function RequirementDrawer({
  requirement,
  rule,
  busy,
  onClose,
  onOverride,
}: {
  requirement: ProgressRequirement
  rule: RuleVersionDetail | null
  busy: boolean
  onClose: () => void
  onOverride: (state: 'met' | 'notMet' | 'unknown') => void
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="requirement-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="requirement-drawer-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-head">
          <div>
            <p className="drawer-eyebrow">條件詳情</p>
            <h3 id="requirement-drawer-title">{requirement.name}</h3>
          </div>
          <button ref={closeRef} type="button" className="dialog-close" aria-label="關閉條件詳情" onClick={onClose}>
            ×
          </button>
        </div>
        <RequirementDetail requirement={requirement} rule={rule} busy={busy} onOverride={onOverride} />
      </aside>
    </div>
  )
}

export default function ProgressPage({
  load = loadProgress,
  loadRule = loadRuleVersion,
}: {
  load?: Loader
  loadRule?: RuleLoader
}) {
  const [scenario, setScenario] = useState<Scenario>('completed')
  const [view, setView] = useState<View>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [syncOpen, setSyncOpen] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [rule, setRule] = useState<RuleVersionDetail | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    document.title = '畢業進度｜NTOUER Academic Planner'
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    setActionError(null)
    load(scenario)
      .then((data) => {
        if (!active) return
        setView(data.requirements.length === 0 ? { status: 'empty', data } : { status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError) {
          if (error.code === 'AUTH_REQUIRED') {
            setView({ status: 'unauthenticated' })
          } else if (error.code === 'AUTH_FORBIDDEN' || error.code === 'AUTH_DEPT_OUT_OF_SCOPE') {
            setView({ status: 'forbidden', requestId: error.requestId })
          } else if (error.code === 'RULE_BUNDLE_NOT_FOUND' && isProfileRelated(error)) {
            setView({ status: 'profile', requestId: error.requestId, message: error.message })
          } else {
            setView({ status: 'error', code: error.code, requestId: error.requestId, message: error.message })
          }
          return
        }
        setView({ status: 'error', code: 'INTERNAL', requestId: null, message: '發生未預期的錯誤，請稍後再試。' })
      })
    return () => {
      active = false
    }
  }, [load, scenario, reloadKey])

  const data = view.status === 'ready' || view.status === 'empty' ? view.data : null
  const signedOut = view.status === 'unauthenticated'

  useEffect(() => {
    let active = true
    if (!data?.versionId) {
      setRule(null)
      return
    }
    loadRule(data.versionId)
      .then((detail) => {
        if (active) setRule(detail)
      })
      .catch(() => {
        if (active) setRule(null)
      })
    return () => {
      active = false
    }
  }, [data?.versionId, loadRule])

  const reload = () => setReloadKey((key) => key + 1)

  const visibleRequirements = useMemo(() => {
    if (!data) return []
    if (filter === 'all') return data.requirements
    return data.requirements.filter((requirement) => requirement.state === filter)
  }, [data, filter])

  const gaps = useMemo(() => {
    if (!data) return []
    return data.requirements
      .filter((requirement) => requirement.state !== 'met')
      .sort((a, b) => {
        const required = Number(b.required !== false) - Number(a.required !== false)
        if (required !== 0) return required
        return gapOf(b) - gapOf(a)
      })
      .slice(0, 3)
  }, [data])

  const grouped = useMemo(() => {
    const buckets = new Map<GroupKey, ProgressRequirement[]>()
    for (const requirement of visibleRequirements) {
      const key = groupOf(requirement)
      const list = buckets.get(key) ?? []
      list.push(requirement)
      buckets.set(key, list)
    }
    return GROUP_ORDER
      .map((key) => ({ key, label: GROUP_LABEL[key], items: buckets.get(key) ?? [] }))
      .filter((group) => group.items.length > 0)
  }, [visibleRequirements])

  const selected = useMemo(
    () => (data && selectedId ? data.requirements.find((requirement) => requirement.id === selectedId) ?? null : null),
    [data, selectedId],
  )

  async function applyOverride(requirement: ProgressRequirement, state: 'met' | 'notMet' | 'unknown') {
    if (!data || busyId) return
    setBusyId(requirement.id)
    setActionError(null)
    try {
      if (state === 'unknown') {
        await clearConditionOverride(data.bundleId, requirement.id)
      } else {
        await setConditionOverride(data.bundleId, requirement.id, state)
      }
      reload()
    } catch (error) {
      setActionError(error instanceof ProgressApiError ? error.message : '無法儲存手動設定，請稍後再試。')
    } finally {
      setBusyId(null)
    }
  }

  const notice = data
    ? '結果依已發布規則版本與你的有效修課資料計算；個人修正不會改寫教務系統。'
    : '尚未取得資料'

  return (
    <AppShell active="progress" notice={notice} signedOut={signedOut}>
      <main id="main-content" className="page-width progress-main">
        <div className="progress-intro">
          <div>
            <h2>畢業進度</h2>
          </div>
          <div className="intro-actions">
            <div className="scenario-switch" role="group" aria-label="情境切換">
              {SCENARIO_BUTTONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={scenario === item.value}
                  className={`scenario-button${scenario === item.value ? ' is-active' : ''}`}
                  onClick={() => setScenario(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {signedOut ? null : (
              <button type="button" className="button-primary sync-button" onClick={() => setSyncOpen(true)}>
                同步教務資料
              </button>
            )}
          </div>
        </div>

        {view.status === 'loading' ? <Skeleton /> : null}

        {view.status === 'unauthenticated' ? (
          <section className="state-panel" aria-labelledby="signin-heading">
            <h2 id="signin-heading">請用 Google 登入</h2>
            <p>登入後才能取得你的修課紀錄與畢業進度。</p>
            <a className="button-primary" href="/auth/google/start">
              用 Google 登入
            </a>
          </section>
        ) : null}

        {view.status === 'empty' ? (
          <EmptyState title="目前沒有可顯示的條件" description="這份規則版本還沒有任何條件，或你的資料尚未同步。" />
        ) : null}

        {view.status === 'error' ? (
          <ErrorState code={view.code} requestId={view.requestId} message={view.message} onRetry={reload} />
        ) : null}

        {view.status === 'forbidden' ? (
          <section className="state-panel" role="alert">
            <h2>你沒有檢視這份進度的權限</h2>
            <p>請確認你登入的帳號與系所，或請系所管理者協助開通。</p>
            <p className="state-request-id">請求編號：{view.requestId ?? '（未提供）'}</p>
          </section>
        ) : null}

        {view.status === 'profile' ? (
          <>
            <p className="profile-message">{view.message}</p>
            <ProfileForm onSaved={reload} />
          </>
        ) : null}

        {view.status === 'ready' ? (
          <>
            <div className="status-bar" aria-label="資料狀態">
              <span>
                <strong>資料時間</strong> {formatTime(view.data.dataSyncedAt)}
              </span>
              <span>
                <strong>規則版本</strong> {view.data.versionId}
              </span>
              <span>
                <strong>待確認</strong>{' '}
                {view.data.requirements.filter((requirement) => requirement.state === 'unknown').length} 項
              </span>
              {view.data.openConflicts.length > 0 ? (
                <span className="status-warning">
                  <strong>未解衝突</strong> {view.data.openConflicts.length} 項
                </span>
              ) : null}
              <span className="status-disclaimer">參考用，非官方畢業審核</span>
            </div>

            <section className="progress-summary" aria-label="整體結果">
              <div className={`overall overall-${view.data.overall}`}>
                <span className="overall-label">{OVERALL_LABEL[view.data.overall]}</span>
                <strong className="summary-number">{view.data.totalCredits}</strong>
                <span className="summary-unit">學分</span>
              </div>
              <dl className="summary-details">
                <div>
                  <dt>已達成條件</dt>
                  <dd>
                    {view.data.requirements.filter((requirement) => requirement.state === 'met').length}／
                    {view.data.requirements.length}
                  </dd>
                </div>
                <div>
                  <dt>待確認</dt>
                  <dd>{view.data.requirements.filter((requirement) => requirement.state === 'unknown').length}</dd>
                </div>
                <div>
                  <dt>手動設定</dt>
                  <dd>{view.data.requirements.filter((requirement) => requirement.manual).length}</dd>
                </div>
                <div>
                  <dt>未解衝突</dt>
                  <dd>{view.data.openConflicts.length}</dd>
                </div>
              </dl>
            </section>

            {view.data.openConflicts.length > 0 ? (
              <p className="inline-note">
                未解衝突：{view.data.openConflicts.join('、')}；結果暫列「{OVERALL_LABEL[view.data.overall]}」。
              </p>
            ) : null}

            {actionError ? (
              <Alert tone="danger" title="手動設定沒有儲存">
                {actionError}
              </Alert>
            ) : null}

            <section className="gap-priority" aria-labelledby="gap-heading">
              <div className="section-head">
                <div>
                  <h3 id="gap-heading">優先處理</h3>
                  <p>先從影響最大的缺口開始；這裡只列前三項，完整條件在下方。</p>
                </div>
                <a className="text-link" href="/plan">
                  前往規劃 →
                </a>
              </div>
              {gaps.length === 0 ? (
                <p className="inline-note">目前沒有已知缺口。</p>
              ) : (
                <ul className="gap-list">
                  {gaps.map((requirement) => (
                    <li key={requirement.id}>
                      <div>
                        <strong>{requirement.name}</strong>
                        <span>
                          {STATE_LABEL[requirement.state]}
                          {requirement.gap ? ` · 尚缺 ${requirement.gap} 學分` : ''}
                          {requirement.missingCount ? ` · 缺 ${requirement.missingCount} 門` : ''}
                        </span>
                      </div>
                      <a
                        className="button-secondary inline-button"
                        href={`/plan?requirement=${encodeURIComponent(requirement.id)}`}
                      >
                        找課補缺
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="progress-toolbar">
              <div className="filter-group" role="group" aria-label="條件篩選">
                {FILTERS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`filter-button${filter === item.value ? ' is-active' : ''}`}
                    aria-pressed={filter === item.value}
                    onClick={() => setFilter(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <a className="text-link" href="/records">
                查看修課紀錄 →
              </a>
            </div>

            {grouped.length === 0 ? (
              <EmptyState title="這個篩選沒有條件" description="切換到「全部」看完整畢業條件。" />
            ) : (
              <div className="requirement-groups">
                {grouped.map((group) => {
                  const met = group.items.filter((requirement) => requirement.state === 'met').length
                  return (
                    <section className="requirement-group" key={group.key} aria-labelledby={`group-${group.key}`}>
                      <div className="group-head">
                        <h3 id={`group-${group.key}`}>{group.label}</h3>
                        <span>
                          {met}／{group.items.length} 已達成
                        </span>
                      </div>
                      <ul className="requirement-list" aria-label={group.label}>
                        {group.items.map((requirement) => {
                          const percent =
                            requirement.credits !== undefined && requirement.min
                              ? Math.min(100, Math.round((requirement.credits / requirement.min) * 100))
                              : null
                          return (
                            <li className={`requirement-card requirement-${requirement.state}`} key={requirement.id}>
                              <div className="requirement-head">
                                <h4>{requirement.name}</h4>
                                <div className="requirement-badges">
                                  {requirement.manual ? <span className="manual-pill">手動設定</span> : null}
                                  <span className={`state-pill state-${requirement.state}`}>
                                    {STATE_LABEL[requirement.state]}
                                  </span>
                                </div>
                              </div>
                              {requirement.credits !== undefined && requirement.min !== undefined ? (
                                <>
                                  <p className="requirement-meta">
                                    已取得 {requirement.credits}／{requirement.min} 學分
                                    {requirement.gap ? `，尚缺 ${requirement.gap}` : ''}
                                  </p>
                                  <div className="progress-track" aria-hidden="true">
                                    <span style={{ width: `${percent ?? 0}%` }} />
                                  </div>
                                </>
                              ) : null}
                              {requirement.state === 'unknown' && !requirement.manual ? (
                                <p className="requirement-note">
                                  尚未確認，不會當成未通過；你可以查看明細後手動設定。
                                </p>
                              ) : null}
                              <button
                                type="button"
                                className="text-button requirement-open"
                                onClick={() => setSelectedId(requirement.id)}
                              >
                                查看明細與依據 →
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  )
                })}
              </div>
            )}

            {view.data.trace && view.data.trace.length > 0 ? (
              <details className="trace-panel">
                <summary>全部採計與排除明細（{view.data.trace.length} 筆）</summary>
                <ul className="trace-list">
                  {view.data.trace.map((entry, index) => (
                    <li key={`${entry.courseCode}-${index}`}>
                      <strong>{entry.courseCode}</strong>
                      <span>{entry.courseName ?? '—'}</span>
                      <span>{entry.pool}</span>
                      <span>{entry.credits} 學分</span>
                      {entry.cappedBy ? <em>上限：{entry.cappedBy}</em> : null}
                      {entry.excludedReason ? <em>排除：{entry.excludedReason}</em> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            {selected ? (
              <RequirementDrawer
                requirement={selected}
                rule={rule}
                busy={busyId === selected.id}
                onClose={() => setSelectedId(null)}
                onOverride={(state) => void applyOverride(selected, state)}
              />
            ) : null}
          </>
        ) : null}
      </main>

      {syncOpen ? <SyncDialog onClose={() => setSyncOpen(false)} onSynced={reload} /> : null}
    </AppShell>
  )
}
