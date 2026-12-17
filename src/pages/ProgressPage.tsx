import { useEffect, useMemo, useState } from 'react'
import StudentShell from '../student/StudentShell'
import { SyncDialog } from '../components/SyncDialog'
import { ProfileForm } from '../components/ProfileForm'
import { ProgressApiError } from '../data/mockProgress'
import type { ProgressData, ProgressRequirement, Scenario } from '../data/mockProgress'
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

function gapOf(requirement: ProgressRequirement): number {
  if (requirement.gap !== undefined) return requirement.gap
  if (requirement.credits !== undefined && requirement.min !== undefined) {
    return Math.max(0, requirement.min - requirement.credits)
  }
  return requirement.state === 'met' ? 0 : 1
}

/** 列出還差什麼：一句學生看得懂的話。 */
function subLabel(requirement: ProgressRequirement): string | null {
  if (requirement.credits !== undefined && requirement.min !== undefined) {
    return `已修 ${requirement.credits}／應修 ${requirement.min}`
  }
  if (requirement.missingCount !== undefined && requirement.missingCount > 0) {
    return `還缺 ${requirement.missingCount} 門`
  }
  if (requirement.missing && requirement.missing.length > 0) {
    const preview = requirement.missing.slice(0, 3).join('、')
    const more = requirement.missing.length > 3 ? `等 ${requirement.missing.length} 項` : ''
    return `還缺：${preview}${more}`
  }
  return null
}

/** 總學分那條：kind total 優先，否則取額度最大的學分型要求。 */
function totalRequirement(data: ProgressData): ProgressRequirement | null {
  const byKind = data.requirements.find((requirement) => requirement.kind === 'total')
  if (byKind) return byKind
  const credited = data.requirements.filter(
    (requirement) => requirement.credits !== undefined && requirement.min !== undefined,
  )
  if (credited.length === 0) return null
  return credited.reduce((a, b) => ((b.min ?? 0) > (a.min ?? 0) ? b : a))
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
    details.some((detail) => typeof detail === 'object' && detail !== null && (detail as { reason?: unknown }).reason === 'missing-profile')
  ) {
    return true
  }
  return /系所|入學年度|學制/.test(error.message)
}

/** 待確認抽屜裡的單條明細：採計／截斷／法源＋手動覆蓋（P3＋P4，預設收起）。 */
function PendingDetail({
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
  const clause = requirement.clauseId ? rule?.clauses.find((entry) => entry.clauseId === requirement.clauseId) : undefined
  const source = clause ? rule?.sources.find((entry) => entry.sourceId === clause.sourceId) : undefined
  const canOverride =
    (!requirement.children || requirement.children.length === 0) &&
    (requirement.kind === 'status' || requirement.statusKey !== undefined)
  return (
    <div className="stu-pending-body">
      {requirement.counted && requirement.counted.length > 0 ? (
        <div>
          <strong>已採計</strong>
          <div>{requirement.counted.map((entry) => `${entry.courseCode} ${entry.credits} 學分`).join('、')}</div>
        </div>
      ) : null}
      {requirement.missing && requirement.missing.length > 0 ? (
        <div>
          <strong>還缺少</strong>
          <div>{requirement.missing.join('、')}</div>
        </div>
      ) : null}
      {clause ? (
        <div>
          <strong>依據</strong>
          <div>
            {clause.text}（{source ? `${source.title}` : clause.sourceId}
            {clause.locator ? `｜${clause.locator}` : ''}）
          </div>
        </div>
      ) : null}
      {canOverride ? (
        <div className="stu-btn-row">
          <button type="button" className="stu-add" disabled={busy} onClick={() => onOverride('met')}>
            設為已達成
          </button>
          <button type="button" className="stu-add" disabled={busy} onClick={() => onOverride('notMet')}>
            設為未達成
          </button>
          {requirement.manual ? (
            <button type="button" className="stu-remove" disabled={busy} onClick={() => onOverride('unknown')}>
              清除手動設定
            </button>
          ) : null}
        </div>
      ) : null}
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
  const [scenario, setScenario] = useState<Scenario>('inProgress')
  const [view, setView] = useState<View>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [syncOpen, setSyncOpen] = useState(false)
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

  const total = data ? totalRequirement(data) : null
  const totalNeed = total?.min ?? null
  const remaining = totalNeed === null || !data ? null : Math.max(0, totalNeed - data.totalCredits)

  const gaps = useMemo(() => {
    if (!data) return []
    return data.requirements
      .filter((requirement) => requirement.state === 'notMet')
      .sort((a, b) => {
        const required = Number(b.required !== false) - Number(a.required !== false)
        if (required !== 0) return required
        return gapOf(b) - gapOf(a)
      })
  }, [data])

  const metCount = data ? data.requirements.filter((requirement) => requirement.state === 'met').length : 0
  const pending = data ? data.requirements.filter((requirement) => requirement.state === 'unknown') : []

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

  return (
    <StudentShell active="progress">
      <section className="stu-hero" aria-label="畢業進度">
        <div className="stu-hero-dots" aria-hidden="true" />
        <span className="stu-hero-meta">
          {data ? `資料時間 ${formatTime(data.dataSyncedAt)}・規則 ${data.versionId}` : '畢業進度'}
        </span>
        <h1 className="stu-hero-title">畢業進度</h1>
        <p className="stu-hero-copy">
          {data && remaining !== null
            ? `已修 ${data.totalCredits} 學分，還差 ${remaining} 學分。下面列出尚未達成的要求，達成的一律收起。`
            : '下面列出尚未達成的要求，達成的一律收起。'}
        </p>
        <div className="stu-btn-row">
          <button
            type="button"
            className={scenario === 'inProgress' ? 'stu-btn' : 'stu-btn stu-btn-ghost'}
            aria-pressed={scenario === 'inProgress'}
            onClick={() => setScenario('inProgress')}
          >
            含修課中
          </button>
          <button
            type="button"
            className={scenario === 'completed' ? 'stu-btn' : 'stu-btn stu-btn-ghost'}
            aria-pressed={scenario === 'completed'}
            onClick={() => setScenario('completed')}
          >
            只算已通過
          </button>
          {signedOut ? null : (
            <button type="button" className="stu-btn stu-btn-ghost" onClick={() => setSyncOpen(true)}>
              同步成績
            </button>
          )}
        </div>
      </section>

      {view.status === 'loading' ? (
        <section className="stu-section" aria-label="載入中">
          <p className="stu-empty">載入中…</p>
        </section>
      ) : null}

      {view.status === 'unauthenticated' ? (
        <section className="stu-section" aria-label="請登入">
          <h2 className="stu-section-title">請用 Google 登入</h2>
          <p className="stu-empty">登入後才能取得你的修課紀錄與畢業進度。</p>
          <div className="stu-btn-row">
            <a className="stu-btn" href="/auth/google/start">
              用 Google 登入
            </a>
          </div>
        </section>
      ) : null}

      {view.status === 'empty' ? (
        <section className="stu-section" aria-label="沒有條件">
          <h2 className="stu-section-title">目前沒有可顯示的條件</h2>
          <p className="stu-empty">這份規則版本還沒有任何條件，或你的資料尚未同步。</p>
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

      {view.status === 'forbidden' ? (
        <section className="stu-section" aria-label="沒有權限">
          <h2 className="stu-section-title">你沒有檢視這份進度的權限</h2>
          <p className="stu-empty">請確認你登入的帳號與系所，或請系所管理者協助開通。</p>
        </section>
      ) : null}

      {view.status === 'profile' ? (
        <section className="stu-section" aria-label="補資料">
          <p className="stu-empty">{view.message}</p>
          <ProfileForm onSaved={reload} />
        </section>
      ) : null}

      {view.status === 'ready' && data ? (
        <>
          {totalNeed !== null ? (
            <section className="stu-section" aria-label="總學分">
              <h2 className="stu-section-title">總學分進度</h2>
              <div className="stu-big">
                {data.totalCredits}
                <small>／{totalNeed}</small>
              </div>
              <div className="stu-big-label">
                還差 <strong style={{ color: 'var(--neg)' }}>{remaining}</strong> 學分
              </div>
            </section>
          ) : null}

          <section className="stu-section" aria-label="尚未達成">
            <h2 className="stu-section-title">還沒達成的要求</h2>
            {gaps.length === 0 ? (
              <p className="stu-empty">目前沒有已知缺口。</p>
            ) : (
              <div className="stu-rows">
                {gaps.map((requirement, index) => {
                  const short = gapOf(requirement)
                  const percent =
                    requirement.credits !== undefined && requirement.min
                      ? Math.min(100, Math.round((requirement.credits / requirement.min) * 100))
                      : 0
                  return (
                    <div className="stu-row" key={requirement.id}>
                      <span className="stu-row-rank">{String(index + 1).padStart(2, '0')}</span>
                      <div className="stu-row-name">
                        {requirement.name}
                        {subLabel(requirement) ? <div className="stu-row-sub">{subLabel(requirement)}</div> : null}
                      </div>
                      <div
                        className="stu-row-bar"
                        role="progressbar"
                        aria-valuenow={percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${requirement.name}進度`}
                      >
                        <i style={{ width: `${percent}%` }} />
                      </div>
                      <span className="stu-row-value" data-tone="warn">
                        差 {short}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="stu-section" aria-label="已達成與待確認">
            <h2 className="stu-section-title">已達成與待確認</h2>
            <div className="stu-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, color: 'var(--ok)' }}>
              <span aria-hidden="true">✓</span>
              <span>
                {metCount}／{data.requirements.length} 已達成
              </span>
            </div>
            <div style={{ height: 8 }} />
            <details className="stu-pending">
              <summary>待確認（{pending.length}）</summary>
              {pending.map((requirement) => (
                <details key={requirement.id}>
                  <summary className="stu-pending-body">
                    <strong>{requirement.name}</strong>
                    <div>系統判不出來，點開看明細或手動設定</div>
                  </summary>
                  <PendingDetail
                    requirement={requirement}
                    rule={rule}
                    busy={busyId === requirement.id}
                    onOverride={(state) => void applyOverride(requirement, state)}
                  />
                </details>
              ))}
            </details>
            {actionError ? <p className="stu-toast" style={{ color: 'var(--neg)' }}>{actionError}</p> : null}
            {data.openConflicts.length > 0 ? (
              <p className="stu-empty">未解衝突：{data.openConflicts.join('、')}</p>
            ) : null}
          </section>
        </>
      ) : null}

      {syncOpen ? <SyncDialog onClose={() => setSyncOpen(false)} onSynced={reload} /> : null}
    </StudentShell>
  )
}
