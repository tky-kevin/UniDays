// 修課規劃頁（P8）：多份規劃、手動／主檔加入項目、規劃檢核、缺口與兩方案比較。
// 規劃項目不寫入 records；一律複製名稱、學分、課號，並可選填 offering 快照。
import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import { CalendarDays, CheckCircle2, Plus, Save, Scale, Search, Trash2, XCircle } from 'lucide-react'
import { GoogleLoginCard, SetupRequiredCard } from '@/components/Prerequisites'
import { PageIntro } from '@/components/shared/PageIntro'
import { ProgressApiError } from '../data/mockProgress'
import { loadProgress } from '../api/progress'
import type { ProgressData } from '../api/progress'
import { getRuleSelection } from '../api/ruleSelection'
import {
  comparePlans,
  createPlan,
  deletePlan,
  getPlan,
  listPlans,
  updatePlan,
  validatePlanItems,
} from '../api/plan'
import type { CompareResult, PlanDetail, PlanSummary } from '../api/plan'
import { getCourse, searchCourses } from '../api/courses'
import type { CourseSummary } from '../api/courses'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import type { PlanItemInput } from '../rules/types'
import type { PlanValidationResult } from '../rules/planValidator'

const DEFAULT_TERM = '115-1'
const CONTRIBUTION_LABEL: Record<string, string> = {
  counted: '計入',
  overflow: '超額',
  duplicate: '重複',
  unclassified: '待分類',
  excluded: '排除',
  failed: '未通過',
}

interface DraftItem extends PlanItemInput {
  clientId: string
}

function toDraft(items: readonly PlanItemInput[]): DraftItem[] {
  return items.map((item, index) => ({ ...item, clientId: item.id ?? `item-${index}` }))
}

function toInput(item: DraftItem): PlanItemInput {
  return {
    term: item.term.trim(),
    code: item.code?.trim() || null,
    name: item.name.trim(),
    credits: Number(item.credits),
    categoryHint: item.categoryHint ?? null,
    offeringId: item.offeringId ?? null,
    sectionId: item.sectionId ?? null,
    instructors: item.instructors ?? [],
    meetingSlots: item.meetingSlots ?? [],
    capturedAt: item.capturedAt ?? null,
  }
}

export default function PlanPage() {
  const [, navigate] = useLocation()
  const [gate, setGate] = useState<'loading' | 'ready' | 'no-rule' | 'no-records' | 'auth' | 'error'>('loading')
  const [gateMessage, setGateMessage] = useState<string | null>(null)
  const [plans, setPlans] = useState<PlanSummary[]>([])
  const [activePlanId, setActivePlanId] = useState<string>('')
  const [plan, setPlan] = useState<PlanDetail | null>(null)
  const [planName, setPlanName] = useState('')
  const [items, setItems] = useState<DraftItem[]>([])
  const [dirty, setDirty] = useState(false)
  const [evaluation, setEvaluation] = useState<ProgressData | null>(null)
  const [busy, setBusy] = useState(false)
  const [validation, setValidation] = useState<PlanValidationResult | null>(null)

  const [termInput, setTermInput] = useState(DEFAULT_TERM)
  const [codeInput, setCodeInput] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [creditsInput, setCreditsInput] = useState('3')

  const [courseQuery, setCourseQuery] = useState('')
  const [courseResults, setCourseResults] = useState<CourseSummary[]>([])
  const [courseSearching, setCourseSearching] = useState(false)

  const [compareLeft, setCompareLeft] = useState('')
  const [compareRight, setCompareRight] = useState('')
  const [compare, setCompare] = useState<CompareResult | null>(null)
  const [compareBusy, setCompareBusy] = useState(false)

  useEffect(() => {
    document.title = '課表規劃｜UniDays'
  }, [])

  // 前置條件：已選畢業規則＋至少一筆修課紀錄（沿用既有 gating）。
  useEffect(() => {
    let active = true
    Promise.all([getRuleSelection(), loadProgress()])
      .then(([selection, progress]) => {
        if (!active) return
        if (!selection.selected) {
          setGate('no-rule')
          return
        }
        if (progress.recordCount === 0) {
          setGate('no-records')
          return
        }
        setGate('ready')
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') setGate('auth')
        else {
          setGate('error')
          setGateMessage(error instanceof Error ? error.message : '無法載入規劃頁。')
        }
      })
    return () => {
      active = false
    }
  }, [])

  async function reloadPlans(preferredId?: string) {
    const data = await listPlans()
    setPlans(data.plans)
    const nextId =
      preferredId && data.plans.some((entry) => entry.id === preferredId)
        ? preferredId
        : activePlanId && data.plans.some((entry) => entry.id === activePlanId)
          ? activePlanId
          : (data.plans[0]?.id ?? '')
    setActivePlanId(nextId)
    if (nextId) await loadPlan(nextId)
    else {
      setPlan(null)
      setItems([])
      setEvaluation(null)
    }
    return data.plans
  }

  async function loadPlan(planId: string) {
    const data = await getPlan(planId)
    setPlan(data.plan)
    setPlanName(data.plan.name)
    setItems(toDraft(data.plan.items))
    setDirty(false)
    setValidation(null)
    const progress = await loadProgress({ planId })
    setEvaluation(progress)
  }

  useEffect(() => {
    if (gate !== 'ready') return
    void reloadPlans().catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : '無法載入規劃清單。')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gate])

  async function handleCreatePlan() {
    if (busy) return
    setBusy(true)
    try {
      const name = `規劃 ${plans.length + 1}`
      const created = await createPlan({ name })
      toast.success('已建立新規劃。')
      await reloadPlans(created.plan.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '建立規劃失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeletePlan() {
    if (!activePlanId || busy) return
    setBusy(true)
    try {
      await deletePlan(activePlanId)
      toast.success('已刪除規劃。')
      setActivePlanId('')
      setCompare(null)
      await reloadPlans()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '刪除規劃失敗。')
    } finally {
      setBusy(false)
    }
  }

  function addManualItem() {
    const name = nameInput.trim()
    const credits = Number(creditsInput)
    const term = termInput.trim() || DEFAULT_TERM
    if (!name) {
      toast.error('請填課名。')
      return
    }
    if (!Number.isFinite(credits) || credits < 0) {
      toast.error('學分必須是大於等於 0 的數字。')
      return
    }
    const next: DraftItem = {
      clientId: `draft-${Date.now()}-${items.length}`,
      term,
      code: codeInput.trim() || null,
      name,
      credits,
      categoryHint: null,
    }
    setItems((current) => [...current, next])
    setDirty(true)
    setNameInput('')
    setCodeInput('')
    setCreditsInput('3')
  }

  async function handleSearchCourses() {
    const q = courseQuery.trim()
    if (!q) return
    setCourseSearching(true)
    try {
      const data = await searchCourses({ q, limit: 10 })
      setCourseResults(data.items)
      if (data.items.length === 0) toast.info('課程主檔沒有符合的課程；仍可手動新增規劃項目。')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '搜尋課程主檔失敗。')
    } finally {
      setCourseSearching(false)
    }
  }

  async function addFromCatalog(course: CourseSummary) {
    try {
      const detail = await getCourse(course.courseCode)
      const term = items.length > 0 ? items[items.length - 1]!.term : termInput || DEFAULT_TERM
      const offering = detail.offerings.find((entry) => entry.term === term) ?? detail.offerings[0]
      const next: DraftItem = {
        clientId: `catalog-${Date.now()}-${items.length}`,
        term: offering?.term ?? term,
        code: course.courseCode,
        name: course.courseName,
        credits: course.credits,
        categoryHint: course.requirementKind,
        offeringId: offering?.offeringId ?? null,
        sectionId: offering?.section ?? null,
        instructors: offering?.instructors ?? [],
        meetingSlots: offering?.meetingSlots ?? [],
        capturedAt: offering ? new Date().toISOString() : null,
      }
      setItems((current) => [...current, next])
      setDirty(true)
      toast.success(`已加入 ${course.courseName}。`)
    } catch {
      // 沒有主檔詳細資料時，仍用搜尋結果加入基本欄位。
      setItems((current) => [
        ...current,
        {
          clientId: `catalog-${Date.now()}-${current.length}`,
          term: termInput || DEFAULT_TERM,
          code: course.courseCode,
          name: course.courseName,
          credits: course.credits,
        },
      ])
      setDirty(true)
    }
  }

  async function handleSave() {
    if (!activePlanId || busy) return
    setBusy(true)
    try {
      const saved = await updatePlan(activePlanId, {
        name: planName.trim() || plan?.name || '我的規劃',
        items: items.map(toInput),
      })
      setPlan(saved.plan)
      setPlanName(saved.plan.name)
      setItems(toDraft(saved.plan.items))
      setDirty(false)
      const list = await listPlans()
      setPlans(list.plans)
      const progress = await loadProgress({ planId: activePlanId })
      setEvaluation(progress)
      toast.success('已儲存規劃並重新試算。')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '儲存規劃失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function handleValidate() {
    if (!activePlanId || busy) return
    setBusy(true)
    try {
      const result = await validatePlanItems(activePlanId, items.map(toInput))
      setValidation(result)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '驗證規劃失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function handleCompare() {
    const leftId = compareLeft || activePlanId
    const rightId = compareRight || plans.find((entry) => entry.id !== leftId)?.id || ''
    if (!leftId || !rightId) return
    if (leftId === rightId) {
      toast.error('請選擇兩份不同的規劃。')
      return
    }
    setCompareBusy(true)
    try {
      setCompare(await comparePlans(leftId, rightId))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '比較規劃失敗。')
    } finally {
      setCompareBusy(false)
    }
  }

  const plannedSegment = evaluation?.result?.byStatus
  const tolerance = (value: number) => Math.round(value * 100) / 100

  if (gate === 'loading') {
    return (
      <Card>
        <CardContent className="py-10 text-center text-body text-muted-foreground" role="status" aria-busy="true">
          載入中…
        </CardContent>
      </Card>
    )
  }
  if (gate === 'auth') return <GoogleLoginCard description="登入後才能建立與評估修課規劃。" />
  if (gate === 'no-rule') {
    return (
      <div className="space-y-4">
        <PageIntro title="課表規劃" description="建立多份規劃方案，試算畢業缺口並比較。" />
        <SetupRequiredCard
          title="先選擇畢業規則"
          description="規劃項目會用目前選用的畢業規則試算；請先到進度頁選擇規則。"
        >
          <Button onClick={() => navigate('/')}>前往畢業進度</Button>
        </SetupRequiredCard>
      </div>
    )
  }
  if (gate === 'no-records') {
    return (
      <div className="space-y-4">
        <PageIntro title="課表規劃" description="建立多份規劃方案，試算畢業缺口並比較。" />
        <SetupRequiredCard
          title="先匯入至少一筆修課紀錄"
          description="規劃試算需要目前修課紀錄作為基準，才能看出還缺哪些學分。"
        >
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => navigate('/records')}>前往修課紀錄</Button>
            <Button variant="outline" onClick={() => navigate('/')}>回到畢業進度</Button>
          </div>
        </SetupRequiredCard>
      </div>
    )
  }
  if (gate === 'error') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>無法載入規劃頁</CardTitle>
          <CardDescription>{gateMessage}</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      <PageIntro
        title="課表規劃"
        description="建立多份規劃方案；已通過 > 修課中 > 規劃中依序採計，規劃項目不寫入正式修課紀錄。"
        actions={
          <Button size="sm" onClick={() => void handleCreatePlan()} disabled={busy}>
            <Plus className="size-3.5" /> 新增規劃
          </Button>
        }
      />

      {plans.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>還沒有規劃</CardTitle>
            <CardDescription>新增第一份規劃後，可手動輸入課程或從課程主檔加入。</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => void handleCreatePlan()} disabled={busy}>
              <Plus className="size-3.5" /> 建立第一份規劃
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1 space-y-1.5">
                  <Label htmlFor="plan-select">目前規劃</Label>
                  <Select
                    value={activePlanId}
                    onValueChange={(value) => {
                      setActivePlanId(value)
                      void loadPlan(value).catch((error: unknown) => {
                        toast.error(error instanceof Error ? error.message : '載入規劃失敗。')
                      })
                    }}
                  >
                    <SelectTrigger id="plan-select">
                      <SelectValue placeholder="選擇規劃" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>
                          {entry.name}（{entry.itemCount} 門・{entry.totalCredits} 學分）
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-52 flex-1 space-y-1.5">
                  <Label htmlFor="plan-name">規劃名稱</Label>
                  <Input
                    id="plan-name"
                    value={planName}
                    onChange={(event) => {
                      setPlanName(event.target.value)
                      setDirty(true)
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => void handleSave()} disabled={busy || !activePlanId}>
                    <Save className="size-4" /> {busy ? '處理中…' : dirty ? '儲存規劃' : '重新試算'}
                  </Button>
                  <Button variant="outline" onClick={() => void handleValidate()} disabled={busy || !activePlanId}>
                    驗證規劃
                  </Button>
                  <Button variant="outline" onClick={() => void handleDeletePlan()} disabled={busy || !activePlanId}>
                    <Trash2 className="size-4" /> 刪除
                  </Button>
                </div>
              </div>
              <CardDescription>
                使用規則：{plan?.ruleName ?? '目前選用規則'}・項目 {items.length} 門・
                {tolerance(items.reduce((sum, item) => sum + (Number(item.credits) || 0), 0))} 學分
                {dirty ? '・有未儲存變更' : ''}
              </CardDescription>
            </CardHeader>
          </Card>

          {validation ? (
            <Card>
              <CardHeader>
                <CardTitle>規劃驗證器</CardTitle>
                <CardDescription>
                  {validation.available
                    ? '依課程主檔檢查每學期學分、開課學期、先修與衝堂。'
                    : validation.note ?? '沒有課程主檔，只進行基本檢查。'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {validation.available && validation.checks.length === 0 ? (
                  <p className="flex items-center gap-2 text-body text-success">
                    <CheckCircle2 className="size-4" /> 沒有發現先修、衝堂或開課學期問題。
                  </p>
                ) : null}
                {validation.checks.map((check) => (
                  <p key={check.id} className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2 text-body">
                    <XCircle className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
                    {check.message}
                  </p>
                ))}
                {validation.available && validation.checks.length === 0 && items.some((item) => (item.meetingSlots?.length ?? 0) > 0) ? (
                  <p className="text-caption text-muted-foreground">已檢查項目中的 meetingSlots 時段。</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>規劃項目</CardTitle>
                  <CardDescription>項目可自由編輯；儲存後以同一份規則引擎重新試算。</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {items.length === 0 ? (
                    <p className="py-6 text-center text-body text-muted-foreground">尚未加入任何課程。</p>
                  ) : (
                    items.map((item, index) => (
                      <div key={item.clientId} className="grid gap-2 rounded-lg border p-3">
                        <div className="grid gap-2 sm:grid-cols-[90px_110px_minmax(0,1fr)_84px_auto] sm:items-end">
                          <div className="space-y-1">
                            <Label htmlFor={`item-term-${index}`}>學期</Label>
                            <Input
                              id={`item-term-${index}`}
                              value={item.term}
                              onChange={(event) => {
                                const value = event.target.value
                                setItems((current) => current.map((entry, i) => (i === index ? { ...entry, term: value } : entry)))
                                setDirty(true)
                              }}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`item-code-${index}`}>課號</Label>
                            <Input
                              id={`item-code-${index}`}
                              value={item.code ?? ''}
                              onChange={(event) => {
                                const value = event.target.value
                                setItems((current) => current.map((entry, i) => (i === index ? { ...entry, code: value || null } : entry)))
                                setDirty(true)
                              }}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`item-name-${index}`}>課名</Label>
                            <Input
                              id={`item-name-${index}`}
                              value={item.name}
                              onChange={(event) => {
                                const value = event.target.value
                                setItems((current) => current.map((entry, i) => (i === index ? { ...entry, name: value } : entry)))
                                setDirty(true)
                              }}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor={`item-credits-${index}`}>學分</Label>
                            <Input
                              id={`item-credits-${index}`}
                              type="number"
                              min={0}
                              step={0.5}
                              value={item.credits}
                              onChange={(event) => {
                                const value = Number(event.target.value)
                                setItems((current) => current.map((entry, i) => (i === index ? { ...entry, credits: value } : entry)))
                                setDirty(true)
                              }}
                            />
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`移除 ${item.name}`}
                            onClick={() => {
                              setItems((current) => current.filter((_, i) => i !== index))
                              setDirty(true)
                            }}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                        {item.meetingSlots && item.meetingSlots.length > 0 ? (
                          <p className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                            <CalendarDays className="size-3.5" />
                            {item.meetingSlots
                              .map((slot) => `週${slot.weekday ?? '?'} ${slot.periodCode ?? ''}${slot.room ? `／${slot.room}` : ''}`)
                              .join('、')}
                            {item.instructors && item.instructors.length > 0 ? `・${item.instructors.join('、')}` : ''}
                          </p>
                        ) : null}
                      </div>
                    ))
                  )}

                  <Separator />
                  <div className="space-y-2">
                    <p className="text-body font-medium">手動新增項目</p>
                    <div className="grid gap-2 sm:grid-cols-[90px_110px_minmax(0,1fr)_84px_auto] sm:items-end">
                      <div className="space-y-1">
                        <Label htmlFor="new-term">學期</Label>
                        <Input id="new-term" value={termInput} onChange={(event) => setTermInput(event.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="new-code">課號（選填）</Label>
                        <Input id="new-code" value={codeInput} onChange={(event) => setCodeInput(event.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="new-name">課名</Label>
                        <Input id="new-name" value={nameInput} onChange={(event) => setNameInput(event.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="new-credits">學分</Label>
                        <Input
                          id="new-credits"
                          type="number"
                          min={0}
                          step={0.5}
                          value={creditsInput}
                          onChange={(event) => setCreditsInput(event.target.value)}
                        />
                      </div>
                      <Button variant="outline" onClick={addManualItem}>
                        <Plus className="size-4" /> 加入
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>從課程主檔加入（選填）</CardTitle>
                  <CardDescription>課程主檔只協助選課與規劃驗證；沒有主檔時仍可手動建立規劃。</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex gap-2">
                    <Input
                      value={courseQuery}
                      onChange={(event) => setCourseQuery(event.target.value)}
                      placeholder="輸入課名或課號搜尋"
                      aria-label="搜尋課程主檔"
                    />
                    <Button variant="outline" onClick={() => void handleSearchCourses()} disabled={courseSearching || !courseQuery.trim()}>
                      <Search className="size-4" /> {courseSearching ? '搜尋中…' : '搜尋'}
                    </Button>
                  </div>
                  {courseResults.length > 0 ? (
                    <div className="divide-y rounded-lg border">
                      {courseResults.map((course) => (
                        <div key={course.courseCode} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                          <div>
                            <p className="text-body font-medium">{course.courseName}</p>
                            <p className="text-caption text-muted-foreground">
                              {course.courseCode}・{course.credits} 學分
                              {course.department ? `・${course.department}` : ''}
                            </p>
                          </div>
                          <Button size="sm" variant="outline" onClick={() => void addFromCatalog(course)}>
                            加入規劃
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>規劃試算結果</CardTitle>
                  <CardDescription>
                    {evaluation?.result
                      ? `規則：${evaluation.result.ruleName}・及格 ${evaluation.result.passingScore} 分`
                      : dirty
                        ? '儲存後會重新試算目前規劃。'
                        : '載入規劃中…'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {evaluation?.result && plannedSegment ? (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-lg border p-2.5">
                          <p className="text-caption text-muted-foreground">總計入</p>
                          <p className="numeric text-h4 font-semibold">
                            {evaluation.result.total.countedCredits} / {evaluation.result.total.targetCredits}
                          </p>
                        </div>
                        <div className="rounded-lg border p-2.5">
                          <p className="text-caption text-muted-foreground">規劃中</p>
                          <p className="numeric text-h4 font-semibold text-warning-foreground">
                            {plannedSegment.planned}
                          </p>
                        </div>
                        <div className="rounded-lg border p-2.5">
                          <p className="text-caption text-muted-foreground">尚缺</p>
                          <p className="numeric text-h4 font-semibold">{evaluation.result.total.gap}</p>
                        </div>
                      </div>
                      {evaluation.result.diff ? (
                        <p className="text-caption text-muted-foreground">
                          加入此規劃前總缺口 {evaluation.result.diff.totalGapBefore} → 規劃後{' '}
                          {evaluation.result.diff.totalGapAfter}（
                          {evaluation.result.diff.totalDelta <= 0
                            ? `減少 ${Math.abs(evaluation.result.diff.totalDelta)}`
                            : `增加 ${evaluation.result.diff.totalDelta}`}
                          ）
                        </p>
                      ) : null}
                      <div className="space-y-2">
                        {evaluation.result.categories.map((category) => (
                          <div key={category.id} className="space-y-1">
                            <div className="flex items-center justify-between text-caption">
                              <span className="font-medium">{category.name}</span>
                              <span className={category.state === 'met' ? 'text-success' : 'text-warning-foreground'}>
                                {category.countedCredits} / {category.targetCredits}
                                {category.state === 'met' ? ' 已達標' : ` 差 ${category.gap}`}
                                {category.plannedCredits > 0 ? `（規劃 ${category.plannedCredits}）` : ''}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                      {evaluation.result.missing.length > 0 ? (
                        <div className="space-y-1 rounded-lg border border-warning/40 bg-warning/10 p-2.5">
                          <p className="text-caption font-semibold text-warning-foreground">缺口清單</p>
                          {evaluation.result.missing.map((missing) => (
                            <p key={`${missing.kind}:${missing.id}`} className="text-caption">{missing.label}</p>
                          ))}
                        </div>
                      ) : (
                        <p className="text-body text-success">這份規劃已補齊所有缺口。</p>
                      )}
                    </>
                  ) : (
                    <p className="py-6 text-center text-body text-muted-foreground">儲存規劃後會顯示試算結果。</p>
                  )}
                </CardContent>
              </Card>

              {evaluation?.result && evaluation.result.itemContribution.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle>規劃項目採計明細</CardTitle>
                    <CardDescription>重複項目與超出上限的項目會標示原因，不重複計入。</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {evaluation.result.itemContribution.map((contribution, index) => (
                      <div key={`${contribution.itemId ?? contribution.key}-${index}`} className="rounded-lg border p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-body font-medium">{contribution.name}</p>
                          <Badge
                            variant={contribution.countedCredits > 0 ? 'secondary' : 'outline'}
                            className={contribution.countedCredits > 0 ? 'bg-success/15 text-success' : 'text-warning-foreground'}
                          >
                            {CONTRIBUTION_LABEL[contribution.reason] ?? contribution.reason}・計入 {contribution.countedCredits}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-caption text-muted-foreground">
                          {contribution.credits} 學分・{contribution.detail}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Scale className="size-5" /> 並排比較兩份規劃
              </CardTitle>
              <CardDescription>比較兩份規劃的尚缺學分與各分類缺口，選擇較接近畢業的方案。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-44 flex-1 space-y-1.5">
                  <Label htmlFor="compare-left">方案 A</Label>
                  <Select value={compareLeft || activePlanId} onValueChange={setCompareLeft}>
                    <SelectTrigger id="compare-left"><SelectValue placeholder="選擇方案" /></SelectTrigger>
                    <SelectContent>
                      {plans.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-44 flex-1 space-y-1.5">
                  <Label htmlFor="compare-right">方案 B</Label>
                  <Select
                    value={compareRight || plans.find((entry) => entry.id !== activePlanId)?.id || ''}
                    onValueChange={setCompareRight}
                  >
                    <SelectTrigger id="compare-right"><SelectValue placeholder="選擇方案" /></SelectTrigger>
                    <SelectContent>
                      {plans.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={() => void handleCompare()}
                  disabled={compareBusy || plans.length < 2 || !(compareLeft || activePlanId) || !(compareRight || plans.find((entry) => entry.id !== activePlanId)?.id)}
                >
                  {compareBusy ? '比較中…' : '比較'}
                </Button>
              </div>
              {plans.length < 2 ? (
                <p className="text-caption text-muted-foreground">至少建立兩份規劃才能並排比較。</p>
              ) : null}
              {compare ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border p-3">
                      <p className="text-caption text-muted-foreground">方案 A：{compare.left.plan.name}</p>
                      <p className="numeric mt-1 text-h4 font-semibold">尚缺 {compare.compare.totalGapLeft} 學分</p>
                      <p className="text-caption text-muted-foreground">
                        已得 {compare.left.result.byStatus.earned}・規劃中 {compare.left.result.byStatus.planned}
                      </p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-caption text-muted-foreground">方案 B：{compare.right.plan.name}</p>
                      <p className="numeric mt-1 text-h4 font-semibold">尚缺 {compare.compare.totalGapRight} 學分</p>
                      <p className="text-caption text-muted-foreground">
                        已得 {compare.right.result.byStatus.earned}・規劃中 {compare.right.result.byStatus.planned}
                      </p>
                    </div>
                  </div>
                  <div className="divide-y rounded-lg border">
                    {compare.compare.categories.map((category) => (
                      <div key={category.id} className="grid grid-cols-[minmax(0,1fr)_repeat(3,72px)] items-center gap-2 px-3 py-2 text-caption">
                        <span className="text-body">{category.name}</span>
                        <span className="numeric text-right">A 缺 {category.gapLeft}</span>
                        <span className="numeric text-right">B 缺 {category.gapRight}</span>
                        <span className={`numeric text-right ${category.delta < 0 ? 'text-success' : category.delta > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                          {category.delta < 0 ? `B 少缺 ${Math.abs(category.delta)}` : category.delta > 0 ? `B 多缺 ${category.delta}` : '相同'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
