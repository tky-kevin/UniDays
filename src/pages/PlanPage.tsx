import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import StudentShell from '../student/StudentShell'
import { ProgressApiError } from '../data/mockProgress'
import type { ProgressData, Scenario } from '../data/mockProgress'
import { loadProgress } from '../api/progress'
import { loadPlan, loadPlanExport, savePlan } from '../api/plan'
import type { PlanData, PlanExportItem, PlanInputItem } from '../api/plan'
import { searchCourses } from '../api/courses'
import type { CourseSearchQuery, CourseSearchResult, CourseSummary } from '../api/courses'
import { decodePlanShortCode, encodePlanShortCode } from '../extension/short-code'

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

const DEFAULT_TERM = '115-2'
const TERM_PATTERN = /^\d{3}-[1-4]$/

function daysLabel(weekday: number): string {
  return ['', '一', '二', '三', '四', '五', '六', '日'][weekday] ?? String(weekday)
}

/** 儲存前後哪些要求變了（L1 收斂試算用）。 */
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
        beforeCredits,
        afterCredits,
        delta: afterCredits - beforeCredits,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
}

function slotLabel(slot: { weekday: number; periodCode: string; room?: string | null }): string {
  const room = slot.room ? `／${slot.room}` : ''
  return `週${daysLabel(slot.weekday)} ${slot.periodCode}${room}`
}

export default function PlanPage({
  loadPlan: loadPlanFn = loadPlan,
  savePlan: savePlanFn = savePlan,
  searchCourses: searchFn = searchCourses,
  loadProgress: loadProgressFn = loadProgress,
}: PlanPageProps) {
  const [termInput, setTermInput] = useState(DEFAULT_TERM)
  const [term, setTerm] = useState(DEFAULT_TERM)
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
  const [copied, setCopied] = useState<'idle' | 'done' | 'manual'>('idle')
  const [manualCode, setManualCode] = useState('')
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
    setCopied('idle')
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
  const selectedCodes = useMemo(() => new Set(items.map((item) => item.courseCode)), [items])
  const changed = useMemo(() => changedRequirements(base, whatIf), [base, whatIf])
  const totalCredits = items.reduce((sum, item) => sum + (savedByCode.get(item.courseCode)?.credits ?? 0), 0)
  const unsaved = useMemo(() => {
    if (!plan) return items.length > 0
    const saved = new Set(plan.items.map((item) => `${item.courseCode}|${item.sectionId}|${item.offeringId ?? ''}`))
    return items.some((item) => !saved.has(`${item.courseCode}|${item.sectionId ?? ''}|${item.offeringId ?? ''}`))
  }, [items, plan])

  function switchTerm(event: FormEvent) {
    event.preventDefault()
    const next = termInput.trim()
    if (!TERM_PATTERN.test(next)) {
      setActionError('學期格式必須是 115-2。')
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

  function buildShortCode(exported: { term: string; items: PlanExportItem[] }): string {
    const code = encodePlanShortCode({
      format: 'plan-export-v1',
      term: exported.term,
      items: exported.items.map((item, order) => ({
        courseCode: item.courseCode,
        sectionId: item.sectionId,
        offeringId: item.offeringId,
        sourcePkno: item.sourcePkno,
        order,
        display: item.display
          ? {
              courseName: item.display.courseName,
              instructors: item.display.instructors,
              meetingSlots: item.display.meetingSlots.map((slot) => ({
                weekday: slot.weekday,
                periodCode: slot.periodCode,
                room: slot.room ?? null,
              })),
              classroom: item.display.classroom,
            }
          : null,
      })),
    })
    // 自我驗證：編出來必須解得回去，否則不給複製。
    const roundtrip = decodePlanShortCode(code)
    if (!roundtrip.ok) throw new Error('short-code roundtrip failed')
    return code
  }

  async function copy() {
    try {
      const exported = await loadPlanExport(term)
      const code = buildShortCode(exported)
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code)
        setCopied('done')
      } else {
        setManualCode(code)
        setCopied('manual')
      }
    } catch {
      setCopied('idle')
      setActionError('選課碼產生失敗，請稍後再試。')
    }
  }

  return (
    <StudentShell active="plan">
      <section className="stu-hero" aria-label="排課">
        <div className="stu-hero-dots" aria-hidden="true" />
        <span className="stu-hero-meta">{term} 學期・登記抽籤</span>
        <h1 className="stu-hero-title">排課</h1>
        <p className="stu-hero-copy">搜尋課程，加入清單，儲存後複製選課碼。選課時貼上即可逐筆填入。</p>
        <form className="stu-term-row" onSubmit={switchTerm} aria-label="規劃學期">
          <label htmlFor="plan-term">規劃學期</label>
          <input id="plan-term" value={termInput} onChange={(event) => setTermInput(event.target.value)} maxLength={5} />
          <button type="submit" className="stu-btn stu-btn-ghost">
            切換
          </button>
        </form>
      </section>

      {planView.status === 'loading' ? (
        <section className="stu-section" aria-label="載入中">
          <p className="stu-empty">載入中…</p>
        </section>
      ) : null}

      {planView.status === 'unauthenticated' ? (
        <section className="stu-section" aria-label="請登入">
          <h2 className="stu-section-title">請用 Google 登入</h2>
          <p className="stu-empty">登入後才能儲存你的修課計畫。</p>
          <div className="stu-btn-row">
            <a className="stu-btn" href="/auth/google/start">
              用 Google 登入
            </a>
          </div>
        </section>
      ) : null}

      {planView.status === 'error' ? (
        <section className="stu-section" aria-label="載入失敗">
          <h2 className="stu-section-title">載入失敗</h2>
          <p className="stu-empty">
            {planView.message}（{planView.code}）
          </p>
          <div className="stu-btn-row">
            <button type="button" className="stu-btn" onClick={() => setReloadKey((key) => key + 1)}>
              重新載入
            </button>
          </div>
        </section>
      ) : null}

      {planView.status === 'ready' ? (
        <>
          <section className="stu-section" aria-label="課程搜尋">
            <h2 className="stu-section-title">下學期想修什麼</h2>
            <form onSubmit={runSearch}>
              <input
                className="stu-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜課名、老師、課號"
                aria-label="搜尋課程"
              />
              <div className="stu-btn-row">
                <button type="submit" className="stu-btn" disabled={searchState === 'loading'}>
                  {searchState === 'loading' ? '搜尋中…' : '搜尋'}
                </button>
              </div>
            </form>
            {searchError ? <p className="stu-toast" style={{ color: 'var(--neg)' }}>{searchError}</p> : null}
            <div className="stu-cards" style={{ marginTop: 12 }}>
              {results.map((course) => {
                const added = selectedCodes.has(course.courseCode)
                return (
                  <div className="stu-card" key={course.courseCode}>
                    <div className="stu-card-top">
                      <span>{course.courseCode}</span>
                      <span>{course.credits} 學分</span>
                    </div>
                    <div className="stu-card-name">{course.courseName}</div>
                    <div className="stu-card-meta">
                      {course.department ?? '系所未收錄'}
                      {course.offeredTerms.length > 0 ? `・開課：${course.offeredTerms.slice(0, 3).join('、')}` : '・開課未收錄'}
                    </div>
                    <button className="stu-add" disabled={added} onClick={() => addCourse(course)}>
                      {added ? '已加入' : '加入'}
                    </button>
                  </div>
                )
              })}
            </div>
            {searchState === 'idle' && results.length === 0 && query.trim().length > 0 ? (
              <p className="stu-empty">沒有符合的課程；換個課名或課號。</p>
            ) : null}
          </section>

          <section className="stu-section" aria-label="我的清單">
            <h2 className="stu-section-title">
              我的清單（{items.length} 門{totalCredits > 0 ? `，共 ${totalCredits} 學分` : ''}）
              {unsaved ? '・有未儲存的變更' : ''}
            </h2>
            <div className="stu-list">
              {items.length === 0 ? (
                <div className="stu-empty">還沒加入任何課，從上面搜尋加入吧</div>
              ) : (
                items.map((item) => {
                  const saved = savedByCode.get(item.courseCode)
                  const name = saved?.courseName ?? resultByCode.get(item.courseCode)?.courseName ?? item.courseCode
                  return (
                    <div className="stu-list-row" key={item.courseCode}>
                      <div className="stu-list-main">
                        <div className="stu-list-name">{name}</div>
                        <div className="stu-list-meta">
                          {item.courseCode}・{saved ? `${saved.credits} 學分` : '尚未儲存'}
                          {saved?.alreadyPassed ? '・已修過' : ''}
                        </div>
                        {saved && saved.offerings.length > 0 ? (
                          <div className="stu-list-meta">
                            {saved.offerings
                              .map((offering) => {
                                const teachers = offering.instructors.length > 0 ? offering.instructors.join('、') : '老師未收錄'
                                const slots = offering.meetingSlots.map(slotLabel).join('、')
                                return `${offering.section || '未分班'} ${teachers}${slots ? ` ${slots}` : ''}`
                              })
                              .join('；')}
                          </div>
                        ) : null}
                        {saved?.risk.prerequisite === 'missing' ? (
                          <div className="stu-list-meta" style={{ color: 'var(--neg)' }}>
                            先修未符合{saved.prerequisites?.textZh ? `：${saved.prerequisites.textZh}` : ''}
                          </div>
                        ) : null}
                      </div>
                      <button className="stu-remove" onClick={() => removeCourse(item.courseCode)} aria-label={`移除${name}`}>
                        移除
                      </button>
                    </div>
                  )
                })
              )}
            </div>
            {items.length > 0 ? (
              <div className="stu-btn-row">
                <button className="stu-btn" disabled={busy} onClick={() => void saveAndEvaluate()}>
                  {busy ? '儲存中…' : '儲存並試算'}
                </button>
                <button className="stu-btn stu-btn-ghost" onClick={() => void copy()}>
                  複製選課碼
                </button>
              </div>
            ) : null}
            {message ? <div className="stu-toast">{message}</div> : null}
            {actionError ? <div className="stu-toast" style={{ color: 'var(--neg)' }}>{actionError}</div> : null}
            {copied === 'done' ? <div className="stu-toast">已複製，選課時貼上即可</div> : null}
            {copied === 'manual' ? (
              <textarea className="stu-codebox" readOnly rows={4} value={manualCode} aria-label="選課短碼（手動複製）" />
            ) : null}
          </section>

          <section className="stu-section" aria-label="缺口收斂">
            <h2 className="stu-section-title">缺口收斂</h2>
            {whatIf && base ? (
              <>
                <div className="stu-big">
                  {base.totalCredits}
                  <small> → {whatIf.totalCredits}</small>
                </div>
                <div className="stu-big-label">目前 → 加上這份計畫全部通過</div>
                {changed.length === 0 ? (
                  <p className="stu-empty">這份計畫目前沒有改變已知缺口；可能是課程已採計、分類待確認，或不在規則包內。</p>
                ) : (
                  <div className="stu-rows" style={{ marginTop: 16 }}>
                    {changed.map((entry, index) => (
                      <div className="stu-row" key={entry.id}>
                        <span className="stu-row-rank">{String(index + 1).padStart(2, '0')}</span>
                        <div className="stu-row-name">{entry.name}</div>
                        <span className="stu-row-value">
                          {entry.beforeCredits} → {entry.afterCredits}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {plan?.conflicts.length ? (
                  <p className="stu-empty" style={{ color: 'var(--neg)' }}>
                    已知可能衝堂：
                    {plan.conflicts
                      .map((conflict) => `${conflict.aCourseCode} ↔ ${conflict.bCourseCode}（週${daysLabel(conflict.weekday)}第${conflict.periodCode}節）`)
                      .join('；')}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="stu-empty">按「儲存並試算」後，這裡會顯示總學分與缺口變化。</p>
            )}
            {plan?.updatedAt ? <p className="stu-empty">最後儲存：{plan.updatedAt}</p> : null}
          </section>
        </>
      ) : null}
    </StudentShell>
  )
}
