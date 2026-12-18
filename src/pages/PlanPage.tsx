import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import StudentShell from '../student/StudentShell'
import { ProgressApiError } from '../data/mockProgress'
import type { ProgressData, Scenario } from '../data/mockProgress'
import { loadProgress } from '../api/progress'
import { loadPlan, loadPlanExport, savePlan } from '../api/plan'
import type { PlanData, PlanExportItem, PlanInputItem } from '../api/plan'
import { searchCourses, getCourse } from '../api/courses'
import type { CourseSearchQuery, CourseSearchResult, CourseSummary, CourseOffering } from '../api/courses'

export interface PlanPageProps {
  loadPlan?: (term?: string) => Promise<PlanData>
  savePlan?: (term: string, items: readonly PlanInputItem[]) => Promise<PlanData>
  searchCourses?: (query: CourseSearchQuery) => Promise<CourseSearchResult>
  loadProgress?: (scenario: Scenario, planTerm?: string) => Promise<ProgressData>
  getCourse?: (courseCode: string) => Promise<{ offerings: CourseOffering[] }>
}

/** 清單主鍵：課號＋班＋開課鍵（同課號多班可並存）。 */
function itemKey(item: { courseCode: string; sectionId?: string; offeringId?: string }): string {
  return `${item.courseCode}|${item.sectionId ?? ''}|${item.offeringId ?? ''}`
}

interface PickedInfo {
  courseName: string
  credits: number
  section: string
  instructors: string[]
  slots: Array<{ weekday: number; periodCode: string; room?: string | null }>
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
  getCourse: getCourseFn = getCourse,
}: PlanPageProps) {
  const [termInput, setTermInput] = useState(DEFAULT_TERM)
  const [term, setTerm] = useState(DEFAULT_TERM)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CourseSummary[]>([])
  const [searchState, setSearchState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [searchError, setSearchError] = useState<string | null>(null)
  const [planView, setPlanView] = useState<PlanView>({ status: 'loading' })
  const [items, setItems] = useState<PlanInputItem[]>([])
  const [pickedInfo, setPickedInfo] = useState<Record<string, PickedInfo>>({})
  const [offerings, setOfferings] = useState<Record<string, CourseOffering[]>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [offerLoading, setOfferLoading] = useState<string | null>(null)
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
  const savedByKey = useMemo(() => new Map((plan?.items ?? []).map((item) => [itemKey(item), item])), [plan])
  const resultByCode = useMemo(() => new Map(results.map((course) => [course.courseCode, course])), [results])
  const selectedKeys = useMemo(() => new Set(items.map(itemKey)), [items])
  const changed = useMemo(() => changedRequirements(base, whatIf), [base, whatIf])
  const totalCredits = items.reduce(
    (sum, item) => sum + (savedByKey.get(itemKey(item))?.credits ?? pickedInfo[itemKey(item)]?.credits ?? 0),
    0,
  )
  const unsaved = useMemo(() => {
    if (!plan) return items.length > 0
    const saved = new Set(plan.items.map(itemKey))
    return items.some((item) => !saved.has(itemKey(item)))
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
    // 班別是按學期抓的，切換學期就清空快取。
    setOfferings({})
    setExpanded({})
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
    addItem(
      { courseCode: course.courseCode, sectionId: '', offeringId: '' },
      { courseName: course.courseName, credits: course.credits, section: '', instructors: [], slots: [] },
    )
  }

  /** 加入指定班別；同課號不同班可並存。 */
  function addItem(input: PlanInputItem, info: PickedInfo) {
    const key = itemKey(input)
    if (selectedKeys.has(key)) {
      setMessage(`${info.courseName}已在計畫中。`)
      return
    }
    setItems((current) => [...current, input])
    setPickedInfo((current) => ({ ...current, [key]: info }))
    setMessage(`已加入 ${info.courseName}；按「儲存並試算」後才會重算缺額。`)
  }

  function removeItem(key: string) {
    setItems((current) => current.filter((item) => itemKey(item) !== key))
    setPickedInfo((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    setMessage('已從計畫移除；按「儲存並試算」後才會重算缺額。')
  }

  /** 展開班別：查該課全開課資料，只留本學期的班。 */
  async function toggleOfferings(course: CourseSummary) {
    const code = course.courseCode
    if (expanded[code]) {
      setExpanded((current) => ({ ...current, [code]: false }))
      return
    }
    setExpanded((current) => ({ ...current, [code]: true }))
    if (offerings[code] || offerLoading === code) return
    setOfferLoading(code)
    try {
      const detail = await getCourseFn(code)
      setOfferings((current) => ({ ...current, [code]: detail.offerings.filter((offering) => offering.term === term) }))
    } catch {
      setOfferings((current) => ({ ...current, [code]: [] }))
    } finally {
      setOfferLoading(null)
    }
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

  function buildExportText(exported: { term: string; items: PlanExportItem[] }): string {
    return JSON.stringify(exported)
  }

  async function copy() {
    try {
      const exported = await loadPlanExport(term)
      const code = buildExportText(exported)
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
                const list = offerings[course.courseCode]
                const isOpen = expanded[course.courseCode] === true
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
                    <div className="stu-btn-row">
                      <button className="stu-add" onClick={() => void toggleOfferings(course)}>
                        {isOpen ? '收起班別' : '選班別'}
                      </button>
                      <button className="stu-add" onClick={() => addCourse(course)}>
                        整課加入
                      </button>
                    </div>
                    {isOpen ? (
                      <div className="stu-list" style={{ marginTop: 8 }}>
                        {offerLoading === course.courseCode ? (
                          <div className="stu-empty">讀取班別中…</div>
                        ) : list === undefined ? (
                          <div className="stu-empty">讀取班別中…</div>
                        ) : list.length === 0 ? (
                          <div className="stu-empty">{term} 沒有班別資料，請用整課加入</div>
                        ) : (
                          list.map((offering) => {
                            const key = itemKey({
                              courseCode: course.courseCode,
                              sectionId: offering.section,
                              offeringId: offering.offeringId,
                            })
                            const added = selectedKeys.has(key)
                            const teachers = offering.instructors.length > 0 ? offering.instructors.join('、') : '老師未收錄'
                            const slots = offering.meetingSlots.map(slotLabel).join('、')
                            return (
                              <div className="stu-list-row" key={offering.offeringId}>
                                <div className="stu-list-main">
                                  <div className="stu-list-name">
                                    {offering.section || '未分班'}・{teachers}
                                  </div>
                                  <div className="stu-list-meta">{slots || '時間未收錄'}</div>
                                </div>
                                <button
                                  className="stu-add"
                                  disabled={added}
                                  onClick={() =>
                                    addItem(
                                      {
                                        courseCode: course.courseCode,
                                        sectionId: offering.section,
                                        offeringId: offering.offeringId,
                                      },
                                      {
                                        courseName: course.courseName,
                                        credits: course.credits,
                                        section: offering.section,
                                        instructors: offering.instructors,
                                        slots: offering.meetingSlots.map((slot) => ({
                                          weekday: slot.weekday,
                                          periodCode: slot.periodCode,
                                          room: slot.room ?? null,
                                        })),
                                      },
                                    )
                                  }
                                >
                                  {added ? '已加入' : '加入'}
                                </button>
                              </div>
                            )
                          })
                        )}
                      </div>
                    ) : null}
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
              我的清單（{items.length} 項{totalCredits > 0 ? `，共 ${totalCredits} 學分` : ''}）
              {unsaved ? '・有未儲存的變更' : ''}
            </h2>
            <div className="stu-list">
              {items.length === 0 ? (
                <div className="stu-empty">還沒加入任何課，從上面搜尋加入吧</div>
              ) : (
                items.map((item) => {
                  const key = itemKey(item)
                  const saved = savedByKey.get(key)
                  const info = pickedInfo[key]
                  const name =
                    saved?.courseName ?? info?.courseName ?? resultByCode.get(item.courseCode)?.courseName ?? item.courseCode
                  // 班別顯示：儲存後用伺服器回的該班，儲存前用挑選時的快照。
                  const savedOffering =
                    saved && item.offeringId ? saved.offerings.find((offering) => offering.offeringId === item.offeringId) : undefined
                  const section = savedOffering?.section ?? info?.section ?? item.sectionId
                  const teachers =
                    savedOffering && savedOffering.instructors.length > 0
                      ? savedOffering.instructors
                      : info?.instructors ?? []
                  const slots = savedOffering?.meetingSlots ?? info?.slots ?? []
                  return (
                    <div className="stu-list-row" key={key}>
                      <div className="stu-list-main">
                        <div className="stu-list-name">{name}</div>
                        <div className="stu-list-meta">
                          {item.courseCode}・{saved ? `${saved.credits} 學分` : `${info?.credits ?? ''} 學分・尚未儲存`}
                          {saved?.alreadyPassed ? '・已修過' : ''}
                        </div>
                        {section || teachers.length > 0 || slots.length > 0 ? (
                          <div className="stu-list-meta">
                            {section || '未分班'} {teachers.length > 0 ? teachers.join('、') : '老師未收錄'}
                            {slots.length > 0 ? ` ${slots.map(slotLabel).join('、')}` : ''}
                          </div>
                        ) : null}
                        {saved?.risk.prerequisite === 'missing' ? (
                          <div className="stu-list-meta" style={{ color: 'var(--neg)' }}>
                            先修未符合{saved.prerequisites?.textZh ? `：${saved.prerequisites.textZh}` : ''}
                          </div>
                        ) : null}
                      </div>
                      <button className="stu-remove" onClick={() => removeItem(key)} aria-label={`移除${name}`}>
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
