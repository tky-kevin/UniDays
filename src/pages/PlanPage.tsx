import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Alert } from '../components/Alert'
import { AppShell } from '../components/AppShell'
import { EmptyState } from '../components/EmptyState'
import { ErrorState } from '../components/ErrorState'
import { Skeleton } from '../components/Skeleton'
import { ProgressApiError } from '../data/mockProgress'
import type { ProgressData, Scenario } from '../data/mockProgress'
import { loadProgress } from '../api/progress'
import { loadPlan, savePlan } from '../api/plan'
import type { PlanData, PlanInputItem } from '../api/plan'
import { searchCourses } from '../api/courses'
import type { CourseSearchQuery, CourseSearchResult, CourseSummary } from '../api/courses'

export interface PlanPageProps {
  loadPlan?: (term?: string) => Promise<PlanData>
  savePlan?: (term: string, items: readonly PlanInputItem[]) => Promise<PlanData>
  searchCourses?: (query: CourseSearchQuery) => Promise<CourseSearchResult>
  loadProgress?: (scenario: Scenario, planTerm?: string) => Promise<ProgressData>
}

type PlanView =
  | { status: 'loading' }
  | { status: 'ready'; data: PlanData }
  | { status: 'unauthenticated' }
  | { status: 'error'; code: string; requestId: string | null; message: string }

const RISK_LABEL = {
  prerequisite: {
    met: '先修已符合',
    missing: '先修未符合',
    none: '無已知先修',
    unknown: '先修未驗證',
  },
  offering: {
    offered: '本學期有開課紀錄',
    historical: '僅歷史開課',
    unknown: '開課未驗證',
  },
  conflict: {
    none: '未發現已知衝堂',
    conflict: '可能衝堂',
    unknown: '衝堂未驗證',
  },
} as const

function formatTerm(value: string): boolean {
  return /^\d{3}-[1-4]$/.test(value)
}

function riskTone(value: string): string {
  if (value === 'conflict' || value === 'missing') return 'risk-danger'
  if (value === 'unknown') return 'risk-unknown'
  return 'risk-ok'
}

function daysLabel(weekday: number): string {
  return ['', '一', '二', '三', '四', '五', '六', '日'][weekday] ?? String(weekday)
}

function changedRequirements(before: ProgressData | null, after: ProgressData | null) {
  if (!before || !after) return []
  return after.requirements
    .map((requirement) => {
      const previous = before.requirements.find((entry) => entry.id === requirement.id)
      if (!previous) return null
      const beforeCredits = previous.credits ?? 0
      const afterCredits = requirement.credits ?? 0
      if (beforeCredits === afterCredits && previous.state === requirement.state) return null
      return {
        id: requirement.id,
        name: requirement.name,
        beforeState: previous.state,
        afterState: requirement.state,
        beforeCredits,
        afterCredits,
        delta: afterCredits - beforeCredits,
        beforeGap: previous.gap ?? null,
        afterGap: requirement.gap ?? null,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
}

export default function PlanPage({
  loadPlan: loadPlanFn = loadPlan,
  savePlan: savePlanFn = savePlan,
  searchCourses: searchFn = searchCourses,
  loadProgress: loadProgressFn = loadProgress,
}: PlanPageProps) {
  const [termInput, setTermInput] = useState('115-1')
  const [term, setTerm] = useState('115-1')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CourseSummary[]>([])
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [searchError, setSearchError] = useState<string | null>(null)
  const [planView, setPlanView] = useState<PlanView>({ status: 'loading' })
  const [items, setItems] = useState<PlanInputItem[]>([])
  const [base, setBase] = useState<ProgressData | null>(null)
  const [whatIf, setWhatIf] = useState<ProgressData | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    document.title = '修課規劃｜NTOUER Academic Planner'
  }, [])

  useEffect(() => {
    let active = true
    setPlanView({ status: 'loading' })
    setMessage(null)
    setActionError(null)
    setWhatIf(null)
    Promise.all([loadPlanFn(term), loadProgressFn('inProgress')])
      .then(([plan, progress]) => {
        if (!active) return
        setPlanView({ status: 'ready', data: plan })
        setItems(plan.items.map((item) => ({ courseCode: item.courseCode, sectionId: item.sectionId, offeringId: item.offeringId ?? '' })))
        setBase(progress)
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setPlanView({ status: 'unauthenticated' })
          return
        }
        setPlanView({
          status: 'error',
          code: error instanceof ProgressApiError ? error.code : 'INTERNAL',
          requestId: error instanceof ProgressApiError ? error.requestId : null,
          message: error instanceof ProgressApiError ? error.message : '無法載入修課計畫。',
        })
      })
    return () => {
      active = false
    }
  }, [term, reloadKey, loadPlanFn, loadProgressFn])

  const plan = planView.status === 'ready' ? planView.data : null
  const savedByCode = useMemo(() => new Map((plan?.items ?? []).map((item) => [item.courseCode, item])), [plan])
  const resultByCode = useMemo(() => new Map(results.map((course) => [course.courseCode, course])), [results])
  const changed = useMemo(() => changedRequirements(base, whatIf), [base, whatIf])
  const selectedCodes = useMemo(() => new Set(items.map((item) => item.courseCode)), [items])
  const unsaved = useMemo(() => {
    if (!plan) return items.length > 0
    const saved = new Set(plan.items.map((item) => `${item.courseCode}|${item.sectionId}|${item.offeringId ?? ''}`))
    return items.some((item) => !saved.has(`${item.courseCode}|${item.sectionId ?? ''}|${item.offeringId ?? ''}`))
  }, [items, plan])

  function switchTerm(event: FormEvent) {
    event.preventDefault()
    const next = termInput.trim()
    if (!formatTerm(next)) {
      setActionError('學期格式必須是 115-1。')
      return
    }
    setActionError(null)
    setTerm(next)
  }

  async function runSearch(event: FormEvent) {
    event.preventDefault()
    setSearchState('loading')
    setSearchError(null)
    try {
      const data = await searchFn({ q: query.trim(), term, limit: 20 })
      setResults(data.items)
      setSearchState('idle')
    } catch (error) {
      setSearchState('error')
      setSearchError(error instanceof ProgressApiError ? error.message : '課程搜尋失敗。')
    }
  }

  function addCourse(course: CourseSummary) {
    if (selectedCodes.has(course.courseCode)) {
      setMessage(`${course.courseName} 已在計畫中。`)
      return
    }
    setItems((current) => [...current, { courseCode: course.courseCode, sectionId: '', offeringId: '' }])
    setMessage(`已加入 ${course.courseName}；按「儲存並試算」後才會重算缺額。`)
  }

  function removeCourse(courseCode: string) {
    setItems((current) => current.filter((item) => item.courseCode !== courseCode))
    setMessage('已從計畫移除；按「儲存並試算」後才會重算缺額。')
  }

  async function saveAndEvaluate() {
    if (busy) return
    setBusy(true)
    setActionError(null)
    setMessage(null)
    try {
      const saved = await savePlanFn(term, items)
      setPlanView({ status: 'ready', data: saved })
      setItems(saved.items.map((item) => ({ courseCode: item.courseCode, sectionId: item.sectionId, offeringId: item.offeringId ?? '' })))
      const planned = await loadProgressFn('planned', term)
      setWhatIf(planned)
      setMessage(`已儲存 ${saved.items.length} 門課程，並用 ${term} 重算缺額。`)
    } catch (error) {
      setActionError(error instanceof ProgressApiError ? error.message : '儲存或試算失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  const notice = '規劃結果是參考，不保證開課、選課資格、衝堂或畢業審核結果。'

  return (
    <AppShell active="plan" notice={notice} noticeLabel="參考規劃" signedOut={planView.status === 'unauthenticated'}>
      <main id="main-content" className="page-width progress-main">
        <div className="progress-intro">
          <div>
            <h2>修課規劃</h2>
            <p className="section-subtitle">
              選一個未來學期，從課程主檔加入課程，再用同一套畢業規則試算缺口是否收斂。
            </p>
          </div>
          <form className="term-switcher" onSubmit={switchTerm}>
            <label htmlFor="plan-term">規劃學期</label>
            <input
              id="plan-term"
              value={termInput}
              onChange={(event) => setTermInput(event.target.value)}
              inputMode="numeric"
              placeholder="115-1"
              maxLength={5}
            />
            <button type="submit" className="button-secondary">
              切換
            </button>
          </form>
        </div>

        {planView.status === 'loading' ? <Skeleton /> : null}

        {planView.status === 'unauthenticated' ? (
          <section className="state-panel">
            <h2>請用 Google 登入</h2>
            <p>登入後才能儲存你的修課計畫。</p>
            <a className="button-primary" href="/auth/google/start">
              用 Google 登入
            </a>
          </section>
        ) : null}

        {planView.status === 'error' ? (
          <ErrorState code={planView.code} requestId={planView.requestId} message={planView.message} onRetry={() => setReloadKey((key) => key + 1)} />
        ) : null}

        {planView.status === 'ready' ? (
          <div className="plan-layout">
            <section className="panel plan-search" aria-labelledby="course-search-heading">
              <div className="section-head">
                <div>
                  <h3 id="course-search-heading">找課程</h3>
                  <p>只搜尋已匯入的課程主檔；沒有收錄的課不會憑空出現。</p>
                </div>
              </div>
              <form className="course-search-form" onSubmit={runSearch}>
                <label className="sr-only" htmlFor="course-query">
                  課程名稱或課號
                </label>
                <input
                  id="course-query"
                  className="search-input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="課名或課號，例如 軟體工程"
                />
                <button type="submit" className="button-primary" disabled={searchState === 'loading'}>
                  {searchState === 'loading' ? '搜尋中…' : '搜尋'}
                </button>
              </form>
              {searchError ? <Alert tone="danger" title="搜尋失敗">{searchError}</Alert> : null}
              {searchState === 'idle' && results.length === 0 && query.trim().length > 0 ? (
                <EmptyState title="沒有符合的課程" description="換個課名或課號；主檔目前只含已匯入的目標系所。" />
              ) : null}
              {results.length > 0 ? (
                <ul className="course-result-list" aria-label="課程搜尋結果">
                  {results.map((course) => (
                    <li key={course.courseCode} className="course-result">
                      <div>
                        <strong>{course.courseName}</strong>
                        <span className="course-result-meta">
                          {course.courseCode}｜{course.credits} 學分
                          {course.department ? `｜${course.department}` : ''}
                          {course.offeredTerms.length > 0 ? `｜開課：${course.offeredTerms.slice(0, 3).join('、')}` : '｜開課未收錄'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="button-secondary inline-button"
                        disabled={selectedCodes.has(course.courseCode)}
                        onClick={() => addCourse(course)}
                      >
                        {selectedCodes.has(course.courseCode) ? '已在計畫' : '加入'}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section className="panel plan-list-panel" aria-labelledby="plan-list-heading">
              <div className="section-head">
                <div>
                  <h3 id="plan-list-heading">{term} 計畫</h3>
                  <p>{items.length} 門課程{unsaved ? '，有未儲存的變更' : ''}</p>
                </div>
                <button type="button" className="button-primary" disabled={busy} onClick={() => void saveAndEvaluate()}>
                  {busy ? '儲存中…' : '儲存並試算'}
                </button>
              </div>

              {message ? <Alert tone="info" title="規劃狀態">{message}</Alert> : null}
              {actionError ? <Alert tone="danger" title="沒有完成">{actionError}</Alert> : null}

              {items.length === 0 ? (
                <EmptyState title="計畫還是空的" description="從左側搜尋課程，加入後再按「儲存並試算」。" />
              ) : (
                <ul className="plan-item-list" aria-label="計畫課程">
                  {items.map((input) => {
                    const saved = savedByCode.get(input.courseCode)
                    const result = resultByCode.get(input.courseCode)
                    const name = saved?.courseName ?? result?.courseName ?? input.courseCode
                    const credits = saved?.credits ?? result?.credits ?? 0
                    return (
                      <li className="plan-item" key={input.courseCode}>
                        <div className="plan-item-main">
                          <div>
                            <strong>{name}</strong>
                            <span className="course-result-meta">
                              {input.courseCode}｜{credits} 學分
                              {saved?.catalog?.department ? `｜${saved.catalog.department}` : ''}
                            </span>
                          </div>
                          <div className="plan-item-badges">
                            {saved?.alreadyPassed ? <span className="tag tag-warning">已修過</span> : null}
                            {saved ? (
                              <>
                                <span className={`tag ${riskTone(saved.risk.prerequisite)}`}>
                                  {RISK_LABEL.prerequisite[saved.risk.prerequisite]}
                                </span>
                                <span className={`tag ${riskTone(saved.risk.offering)}`}>
                                  {RISK_LABEL.offering[saved.risk.offering]}
                                </span>
                                <span className={`tag ${riskTone(saved.risk.conflict)}`}>
                                  {RISK_LABEL.conflict[saved.risk.conflict]}
                                </span>
                              </>
                            ) : (
                              <span className="tag">尚未儲存，風險未驗證</span>
                            )}
                          </div>
                          {saved?.prerequisites ? (
                            <p className="plan-item-note">
                              先修原文：{saved.prerequisites.textZh ?? saved.prerequisites.textEn ?? '（空白）'}
                              {saved.prerequisites.confidence === 'text-only' ? '（只有文字，未解析課號）' : ''}
                            </p>
                          ) : null}
                          {saved && saved.offerings.length > 0 ? (
                            <p className="plan-item-note">
                              班別：
                              {saved.offerings
                                .map((offering) => {
                                  const slots = offering.meetingSlots
                                    .map((slot) => `週${daysLabel(slot.weekday)}第${slot.periodCode}節`)
                                    .join('、')
                                  return `${offering.section || '未分班'}${slots ? `（${slots}）` : ''}`
                                })
                                .join('；')}
                            </p>
                          ) : null}
                        </div>
                        <button type="button" className="text-button danger" onClick={() => removeCourse(input.courseCode)}>
                          移除
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section className="panel what-if-panel" aria-labelledby="what-if-heading">
              <div className="section-head">
                <div>
                  <h3 id="what-if-heading">缺口收斂</h3>
                  <p>以「含修課中」為基準，再加上這份計畫全部通過的假設。</p>
                </div>
              </div>
              {whatIf && base ? (
                <>
                  <div className="what-if-total">
                    <div>
                      <span>目前</span>
                      <strong>{base.totalCredits}</strong>
                      <small>學分</small>
                    </div>
                    <span className="what-if-arrow" aria-hidden="true">
                      →
                    </span>
                    <div>
                      <span>加上計畫</span>
                      <strong>{whatIf.totalCredits}</strong>
                      <small>學分</small>
                    </div>
                  </div>
                  {changed.length === 0 ? (
                    <p className="inline-note">這份計畫目前沒有改變已知缺口；可能是課程已採計、分類待確認，或不在規則包內。</p>
                  ) : (
                    <ul className="what-if-list" aria-label="缺口變化">
                      {changed.map((entry) => (
                        <li key={entry.id}>
                          <strong>{entry.name}</strong>
                          <span>
                            {entry.beforeCredits} → {entry.afterCredits} 學分
                            {entry.delta !== 0 ? `（${entry.delta > 0 ? '+' : ''}${entry.delta}）` : ''}
                          </span>
                          <span className="what-if-state">
                            {entry.beforeState} → {entry.afterState}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {plan?.conflicts.length ? (
                    <div className="conflict-list" role="alert">
                      <strong>已知可能衝堂</strong>
                      <ul>
                        {plan.conflicts.map((conflict, index) => (
                          <li key={`${conflict.aCourseCode}-${conflict.bCourseCode}-${index}`}>
                            {conflict.aCourseCode} ↔ {conflict.bCourseCode}：週{daysLabel(conflict.weekday)}第
                            {conflict.periodCode}節
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="inline-note">按「儲存並試算」後，這裡會顯示總學分與缺口變化。</p>
              )}
              {plan?.updatedAt ? <p className="plan-updated">最後儲存：{plan.updatedAt}</p> : null}
            </section>
          </div>
        ) : null}
      </main>
    </AppShell>
  )
}
