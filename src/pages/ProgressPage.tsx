// 學生首頁進度：只讀統一引擎 CheckResult；頂部四段進度條（已得／修課中／規劃中／尚缺）。
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { AlertCircle, Check, ListChecks, RefreshCw, Settings2, Tags } from 'lucide-react'
import { toast } from 'sonner'
import { SyncDialog } from '../components/SyncDialog'
import { RuleSelectionCard } from '../components/RuleSelectionCard'
import { GoogleLoginCard, SetupRequiredCard } from '../components/Prerequisites'
import { ProgressApiError } from '../data/mockProgress'
import {
  clearChecklistState,
  loadAssignments,
  loadProgress,
  setAssignment,
  setChecklistState,
} from '../api/progress'
import type { ProgressData } from '../api/progress'
import { getRuleSelection } from '../api/ruleSelection'
import { listPlans } from '../api/plan'
import type { PlanSummary } from '../api/plan'
import { updateRule } from '../api/rules'
import type { CheckResult, ChecklistResult, Scenario, TraceEntry } from '../rules/types'
import { PageIntro } from '@/components/shared/PageIntro'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

type View =
  | { status: 'loading' }
  | { status: 'ready'; data: ProgressData }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }

const STATUS_LABEL: Record<string, string> = {
  passed: '通過',
  failed: '未通過',
  inProgress: '修課中',
  planned: '規劃中',
  exempt: '免修／抵免',
  unknown: '待確認',
}

const SOURCE_LABEL: Record<ChecklistResult['source'], string> = {
  override: '明確設定',
  derived: '自動推導',
  manual: '待確認',
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function statusTone(status: string): string {
  if (status === 'passed') return 'bg-success/15 text-success'
  if (status === 'failed') return 'bg-destructive/15 text-destructive'
  if (status === 'inProgress' || status === 'planned') return 'bg-primary/10 text-primary'
  if (status === 'exempt') return 'bg-muted text-muted-foreground'
  return 'bg-warning/15 text-warning-foreground'
}

function SegmentBar({
  earned,
  inProgress,
  planned,
  remaining,
  target,
  showPlanned,
  label,
  className,
}: {
  earned: number
  inProgress: number
  planned: number
  remaining: number
  target: number
  showPlanned: boolean
  label: string
  className?: string
}) {
  const safeTarget = target > 0 ? target : 1
  const parts = [
    { key: 'earned', value: earned, className: 'bg-success' },
    ...(inProgress > 0 ? [{ key: 'inProgress', value: inProgress, className: 'bg-primary' }] : []),
    ...(showPlanned && planned > 0 ? [{ key: 'planned', value: planned, className: 'bg-warning' }] : []),
    { key: 'remaining', value: Math.max(0, remaining), className: 'bg-muted' },
  ]
  const overflow = earned + inProgress + (showPlanned ? planned : 0) > target && target > 0
  return (
    <div
      className={cn('flex h-2.5 w-full overflow-hidden rounded-full bg-muted', className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={round(earned + inProgress + (showPlanned ? planned : 0))}
    >
      {parts.map((part) => {
        if (part.value <= 0 && part.key !== 'remaining') return null
        const width = overflow && part.key !== 'remaining' ? (part.value / (earned + inProgress + (showPlanned ? planned : 1))) * 100 : (part.value / safeTarget) * 100
        return (
          <span
            key={part.key}
            className={cn('h-full transition-[width]', part.className)}
            style={{ width: `${Math.max(0, Math.min(100, width))}%` }}
          />
        )
      })}
    </div>
  )
}

function CategoryTargetEditor({
  value,
  label,
  onSave,
}: {
  value: number
  label: string
  onSave: (next: number) => Promise<void>
}) {
  const [text, setText] = useState(String(value))
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setText(String(value))
  }, [value])

  async function commit() {
    const next = Number(text)
    if (!Number.isFinite(next) || next < 0) {
      setText(String(value))
      return
    }
    if (next === value) return
    setBusy(true)
    try {
      await onSave(next)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Input
      aria-label={`${label} 目標學分`}
      type="number"
      min={0}
      step={0.5}
      value={text}
      disabled={busy}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') setText(String(value))
      }}
      className="h-7 w-20 px-2 text-right text-caption"
    />
  )
}

function buildHeadline(result: CheckResult): string {
  if (result.overall === 'complete') return '所有畢業條件都已達成。'
  const pendingChecklist = result.checklist.filter((item) => item.state !== 'done').length
  if (result.total.gap > 0) {
    return `總學分還差 ${result.total.gap} 學分${pendingChecklist > 0 ? `，另有 ${pendingChecklist} 項門檻待確認` : ''}。`
  }
  const unmet = result.categories.find((category) => category.state !== 'met')
  if (unmet) return `總學分已達標，但「${unmet.name}」還差 ${unmet.gap} 學分。`
  if (pendingChecklist > 0) return `學分要求已達標，還有 ${pendingChecklist} 項其他門檻待確認。`
  return '尚有進階條件未完成，請查看缺口清單。'
}

const TARGET_UNCLASSIFIED = '__unclassified__'

export default function ProgressPage() {
  const [, navigate] = useLocation()
  const [view, setView] = useState<View>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [scenario, setScenario] = useState<Scenario>('inProgress')
  const [planId, setPlanId] = useState<string>('')
  const [plans, setPlans] = useState<PlanSummary[]>([])
  const [syncOpen, setSyncOpen] = useState(false)
  const [tab, setTab] = useState('overview')
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [assignmentMap, setAssignmentMap] = useState<Record<string, { categoryId: string | null; tags: string[] }>>({})
  const [searchText, setSearchText] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  useEffect(() => {
    document.title = '畢業進度｜UniDays'
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    loadProgress({
      scenario,
      ...(scenario === 'planned' && planId ? { planId } : {}),
    })
      .then((data) => {
        if (active) setView({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setView({ status: 'unauthenticated' })
        } else {
          setView({ status: 'error', message: error instanceof Error ? error.message : '載入進度失敗，請稍後再試。' })
        }
      })
    return () => {
      active = false
    }
  }, [reloadKey, scenario, planId])

  function changeScenario(next: Scenario) {
    setScenario(next)
    if (next === 'planned' && !planId && plans.length > 0) {
      setPlanId(plans[0]!.id)
    }
  }

  useEffect(() => {
    if (view.status !== 'ready') return
    let active = true
    listPlans()
      .then((data) => {
        if (active) setPlans(data.plans)
      })
      .catch(() => {
        if (active) setPlans([])
      })
    return () => {
      active = false
    }
  }, [view.status, reloadKey])

  useEffect(() => {
    if (view.status !== 'ready') return
    let active = true
    loadAssignments()
      .then((data) => {
        if (active) setAssignmentMap(toAssignmentMap(data.items))
      })
      .catch(() => {
        if (active) setAssignmentMap({})
      })
    return () => {
      active = false
    }
  }, [view.status, reloadKey])

  useEffect(() => {
    if (scenario === 'planned' && !planId && plans.length > 0) {
      setPlanId(plans[0]!.id)
    }
  }, [scenario, planId, plans])

  const ruleDefinition = view.status === 'ready' ? (view.data.selectedRule?.definition ?? null) : null
  const tagOptions = useMemo(() => {
    if (!ruleDefinition) return [] as Array<{ tag: string; label: string }>
    const labels = new Map<string, string>()
    const subs = ruleDefinition.advanced?.subCategories ?? []
    // 先讓與子分類 id 同名的 tag 取得子分類名稱，其餘 tag 再沿用子分類名稱作 fallback。
    for (const sub of subs) {
      for (const tag of sub.tags ?? []) {
        if (tag === sub.id) labels.set(tag, sub.name)
      }
    }
    for (const sub of subs) {
      for (const tag of sub.tags ?? []) {
        if (!labels.has(tag)) labels.set(tag, sub.name)
      }
    }
    for (const tagRule of ruleDefinition.advanced?.tagRules ?? []) {
      if (!labels.has(tagRule.tag)) labels.set(tagRule.tag, tagRule.tag)
    }
    for (const cap of ruleDefinition.advanced?.caps ?? []) {
      if (cap.scope === 'tag' && !labels.has(cap.id)) labels.set(cap.id, cap.id)
    }
    for (const derive of ruleDefinition.advanced?.derive ?? []) {
      const rule = derive.rule as { tag?: unknown }
      if (typeof rule.tag === 'string' && !labels.has(rule.tag)) labels.set(rule.tag, rule.tag)
    }
    return [...labels.entries()].map(([tag, label]) => ({ tag, label }))
  }, [ruleDefinition])

  const data = view.status === 'ready' ? view.data : null
  const selectedRule = data?.selectedRule ?? null
  const result = data?.result ?? null
  const definition = selectedRule?.definition ?? null
  const prerequisitesReady = Boolean(selectedRule && result && data && data.recordCount > 0)

  const unclassifiedCredits = useMemo(
    () => round((result?.unclassified ?? []).reduce((sum, entry) => sum + entry.credits, 0)),
    [result],
  )
  const tagLabels = useMemo(() => new Map(tagOptions.map((option) => [option.tag, option.label])), [tagOptions])

  async function refresh() {
    setReloadKey((key) => key + 1)
  }

  function toAssignmentMap(
    items: ReadonlyArray<{ key: string; categoryId: string | null; tags: string[] }>,
  ): Record<string, { categoryId: string | null; tags: string[] }> {
    return Object.fromEntries(items.map((item) => [item.key, { categoryId: item.categoryId, tags: item.tags }]))
  }

  async function handleAssignment(entry: TraceEntry, value: string) {
    if (!entry.assignmentKey) return
    setBusyKey(`assign:${entry.key}`)
    try {
      const categoryId = value === TARGET_UNCLASSIFIED ? null : value
      const existing = assignmentMap[entry.assignmentKey]
      const response = await setAssignment({
        key: entry.assignmentKey,
        categoryId,
        tags: existing?.tags ?? [],
      })
      setAssignmentMap(toAssignmentMap(response.items))
      toast.success(categoryId ? '已更新課程分類。' : '已改回待分類。')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新分類失敗。')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleTagToggle(entry: TraceEntry, tag: string, checked: boolean) {
    if (!entry.assignmentKey) return
    setBusyKey(`assign:${entry.key}`)
    try {
      const existing = assignmentMap[entry.assignmentKey]
      const currentTags = existing?.tags ?? []
      const nextTags = checked ? [...new Set([...currentTags, tag])] : currentTags.filter((item) => item !== tag)
      const response = await setAssignment({
        key: entry.assignmentKey,
        categoryId: existing?.categoryId ?? null,
        tags: nextTags,
      })
      setAssignmentMap(toAssignmentMap(response.items))
      toast.success(checked ? '已加上領域／標籤。' : '已移除領域／標籤。')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新標籤失敗。')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleChecklist(item: ChecklistResult, state: 'done' | 'pending') {
    if (!selectedRule) return
    setBusyKey(`check:${item.id}`)
    try {
      await setChecklistState(selectedRule.id, item.id, state)
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新門檻失敗。')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleRestoreChecklist(item: ChecklistResult) {
    if (!selectedRule) return
    setBusyKey(`check:${item.id}`)
    try {
      await clearChecklistState(selectedRule.id, item.id)
      toast.success('已恢復自動推導。')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '恢復自動失敗。')
    } finally {
      setBusyKey(null)
    }
  }

  async function handleCategoryTarget(categoryId: string, next: number) {
    if (!selectedRule || !definition) return
    setBusyKey(`target:${categoryId}`)
    try {
      const nextDefinition = {
        ...definition,
        categories: definition.categories.map((category) =>
          category.id === categoryId ? { ...category, minCredits: next } : category,
        ),
      }
      const saved = await updateRule(selectedRule.id, nextDefinition, selectedRule.visibility)
      if (saved.copied) toast.success('已自動建立個人副本並套用新目標。')
      else toast.success('已更新分類目標。')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '更新目標失敗。')
    } finally {
      setBusyKey(null)
    }
  }

  const visibleTrace = useMemo(() => {
    const entries = result?.trace ?? []
    const keyword = searchText.trim().toLowerCase()
    return entries.filter((entry) => {
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false
      if (!keyword) return true
      return `${entry.name} ${entry.code ?? ''} ${entry.term ?? ''} ${entry.categoryName ?? '待分類'}`
        .toLowerCase()
        .includes(keyword)
    })
  }, [result, searchText, statusFilter])

  const sourceLabel = selectedRule
    ? selectedRule.isOfficial
      ? '官方'
      : selectedRule.baseRuleName
        ? `個人副本（源自 ${selectedRule.baseRuleName}）`
        : '自訂規則'
    : ''

  return (
    <div className="space-y-6">
      <PageIntro
        title="畢業進度"
        description="以目前套用的畢業規則檢核學分、分類與其他門檻；所有數字都來自同一份檢核結果。"
        actions={
          view.status === 'ready' ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setSyncOpen(true)}>
                <RefreshCw className="size-3.5" /> 同步成績
              </Button>
              {selectedRule ? (
                <Button variant="outline" size="sm" onClick={() => navigate(`/rules/${selectedRule.id}`)}>
                  <Settings2 className="size-3.5" /> 編輯規則
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      />

      {view.status === 'loading' ? (
        <Card>
          <CardContent className="py-10 text-center text-body text-muted-foreground" role="status" aria-busy="true">
            載入中…
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'unauthenticated' ? (
        <GoogleLoginCard description="登入後才能取得你的修課紀錄與畢業進度。" />
      ) : null}

      {view.status === 'error' ? (
        <Card>
          <CardHeader>
            <CardTitle>載入失敗</CardTitle>
            <CardDescription>{view.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => void refresh()}>重新載入</Button>
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'ready' && data ? (
        !selectedRule ? (
          <div className="space-y-4">
            <SetupRequiredCard
              title="先選擇一份畢業規則"
              description="官方規則唯讀；選用時系統會自動建立你的個人副本，之後可以自由修改目標學分與分類。"
              icon={ListChecks}
            />
            <RuleSelectionCard
              loadSelection={getRuleSelection}
              onApplied={() => {
                void refresh()
              }}
            />
          </div>
        ) : !prerequisitesReady ? (
          <SetupRequiredCard
            title="先匯入至少一筆修課紀錄"
            description="目前已有套用的畢業規則；進度總覽需要至少一筆修課紀錄（可同步 AIS、匯入檔案或手動新增）。"
            icon={ListChecks}
            steps={[
              {
                label: '已套用畢業規則',
                done: true,
                description: `${selectedRule.name}（${sourceLabel}）`,
              },
              {
                label: '匯入或新增修課紀錄',
                done: false,
                description: '可同步 AIS 成績、匯入 CSV／JSON，或到修課紀錄頁手動新增。',
              },
            ]}
          >
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setSyncOpen(true)}>
                <RefreshCw className="size-3.5" /> 同步 AIS 成績
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigate('/records')}>
                前往修課紀錄
              </Button>
            </div>
          </SetupRequiredCard>
        ) : result ? (
          <Tabs value={tab} onValueChange={setTab} className="space-y-4">
            <TabsList className="w-full sm:w-auto">
              <TabsTrigger value="overview">進度總覽</TabsTrigger>
              <TabsTrigger value="rules">畢業規則</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-0 space-y-5">
              <Card>
                <CardHeader className="gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>{selectedRule.name}</CardTitle>
                        <Badge variant={selectedRule.baseRuleId ? 'secondary' : 'default'}>{sourceLabel}</Badge>
                        {selectedRule.school ? <Badge variant="outline">{selectedRule.school}</Badge> : null}
                      </div>
                      <CardDescription className="mt-1">
                        總學分目標 {result.total.targetCredits} 學分・及格分數 {result.passingScore} 分・
                        已套用個人副本可自由調整
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ToggleGroup
                        type="single"
                        value={scenario}
                        onValueChange={(value) => {
                          if (value) changeScenario(value as Scenario)
                        }}
                        variant="outline"
                        size="sm"
                        aria-label="進度視角"
                      >
                        <ToggleGroupItem value="completed">已完成</ToggleGroupItem>
                        <ToggleGroupItem value="inProgress">包含修課中</ToggleGroupItem>
                        <ToggleGroupItem value="planned">包含規劃</ToggleGroupItem>
                      </ToggleGroup>
                      {scenario === 'planned' && plans.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <Label htmlFor="progress-plan" className="text-caption text-muted-foreground">規劃</Label>
                          <Select value={planId} onValueChange={setPlanId}>
                            <SelectTrigger id="progress-plan" className="h-8 w-44">
                              <SelectValue placeholder="選擇規劃" />
                            </SelectTrigger>
                            <SelectContent>
                              {plans.map((plan) => (
                                <SelectItem key={plan.id} value={plan.id}>{plan.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}
                      {scenario === 'planned' && plans.length === 0 ? (
                        <span className="text-caption text-muted-foreground">尚無規劃，請先到課表規劃建立</span>
                      ) : null}
                      <Button variant="outline" size="sm" onClick={() => navigate('/plan')}>課表規劃</Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-body font-medium">{buildHeadline(result)}</p>
                      <p className="numeric mt-1 text-h3 font-semibold">
                        {result.total.countedCredits} / {result.total.targetCredits}{' '}
                        <span className="text-body font-normal text-muted-foreground">學分</span>
                      </p>
                    </div>
                    <p className="numeric text-h4 text-muted-foreground">
                      {result.total.targetCredits > 0
                        ? Math.round((result.total.countedCredits / result.total.targetCredits) * 100)
                        : 0}
                      %
                    </p>
                  </div>
                  <SegmentBar
                    earned={result.byStatus.earned}
                    inProgress={scenario === 'completed' ? 0 : result.byStatus.inProgress}
                    planned={result.byStatus.planned}
                    remaining={result.byStatus.remaining}
                    target={result.byStatus.target}
                    showPlanned={scenario === 'planned' && result.hasPlan}
                    label="總畢業學分進度"
                    className="h-3.5"
                  />
                  <div
                    className={cn(
                      'grid grid-cols-2 gap-3',
                      scenario === 'completed'
                        ? 'sm:grid-cols-2'
                        : scenario === 'planned' && result.hasPlan
                          ? 'sm:grid-cols-4'
                          : 'sm:grid-cols-3',
                    )}
                  >
                    <div className="rounded-lg border p-3">
                      <p className="text-caption text-muted-foreground">已得</p>
                      <p className="numeric mt-1 text-h4 font-semibold text-success">{result.byStatus.earned}</p>
                    </div>
                    {scenario !== 'completed' ? (
                      <div className="rounded-lg border p-3">
                        <p className="text-caption text-muted-foreground">修課中</p>
                        <p className="numeric mt-1 text-h4 font-semibold text-primary">{result.byStatus.inProgress}</p>
                      </div>
                    ) : null}
                    {scenario === 'planned' && result.hasPlan ? (
                      <div className="rounded-lg border p-3">
                        <p className="text-caption text-muted-foreground">規劃中</p>
                        <p className="numeric mt-1 text-h4 font-semibold text-warning-foreground">
                          {result.byStatus.planned}
                        </p>
                      </div>
                    ) : null}
                    <div className="rounded-lg border p-3">
                      <p className="text-caption text-muted-foreground">尚缺</p>
                      <p className="numeric mt-1 text-h4 font-semibold">{result.byStatus.remaining}</p>
                    </div>
                  </div>
                  {unclassifiedCredits > 0 || result.unclassified.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-body text-warning-foreground">
                      <span>
                        待分類 {unclassifiedCredits} 學分（{result.unclassified.length} 門）；待分類不計入進度條，請在下方指定分類。
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => document.getElementById('course-classification')?.scrollIntoView({ behavior: 'smooth' })}
                      >
                        前往分類
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              {definition ? (
                <Card>
                  <CardHeader>
                    <CardTitle>分類目標與進度</CardTitle>
                    <CardDescription>
                      可直接編輯各分類最低學分；超出的學分依規則上限與 overflowTo 處理。
                      {result.diff ? ` 此規劃可讓總缺口減少 ${Math.max(0, -result.diff.totalDelta)} 學分。` : ''}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {result.categories.map((category) => {
                      const subCategories = result.subCategories.filter((sub) => sub.parent === category.id)
                      return (
                        <div key={category.id} className="space-y-2 rounded-lg border p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-body font-medium">{category.name}</p>
                              {category.state === 'met' ? (
                                <Badge variant="secondary" className="bg-success/15 text-success">
                                  <Check className="size-3" /> 達標
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="bg-warning/15 text-warning-foreground">
                                  差 {category.gap}
                                </Badge>
                              )}
                              {category.overflowCredits > 0 ? (
                                <Badge variant="outline">超額 {category.overflowCredits}</Badge>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2 text-caption text-muted-foreground">
                              <span>目標</span>
                              <CategoryTargetEditor
                                value={category.targetCredits}
                                label={category.name}
                                onSave={(next) => handleCategoryTarget(category.id, next)}
                              />
                              <span>學分</span>
                            </div>
                          </div>
                          <SegmentBar
                            earned={category.earnedCredits}
                            inProgress={scenario === 'completed' ? 0 : category.inProgressCredits}
                            planned={category.plannedCredits}
                            remaining={category.gap}
                            target={category.targetCredits || 1}
                            showPlanned={scenario === 'planned' && result.hasPlan}
                            label={`${category.name} 進度`}
                          />
                          <p className="text-caption text-muted-foreground">
                            已得 {category.earnedCredits}／目標 {category.targetCredits}
                            {scenario !== 'completed' && category.inProgressCredits > 0
                              ? `（含修課中 ${category.inProgressCredits}）`
                              : ''}
                            {scenario === 'planned' && result.hasPlan
                              ? `（含規劃中 ${category.plannedCredits}）`
                              : ''}
                            {category.countedCredits > category.targetCredits && category.targetCredits > 0
                              ? `・已計 ${category.countedCredits}`
                              : ''}
                          </p>
                          {subCategories.length > 0 ? (
                            <div className="mt-2 space-y-1 border-l-2 pl-3">
                              {subCategories.map((sub) => (
                                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 text-caption">
                                  <span className="font-medium">子分類：{sub.name}</span>
                                  <span className={sub.state === 'met' ? 'text-success' : 'text-warning-foreground'}>
                                    {sub.maxCredits !== null && sub.maxCredits !== undefined
                                      ? sub.targetCredits > 0
                                        ? `已計 ${sub.countedCredits}／至少 ${sub.targetCredits}（上限 ${sub.maxCredits}）${sub.state === 'met' ? ' 已達標' : ` 還差 ${sub.gap}`}`
                                        : `已計 ${sub.countedCredits}／無最低（上限 ${sub.maxCredits}）`
                                      : `${sub.countedCredits} / ${sub.targetCredits}${sub.state === 'met' ? ' 已達標' : ` 還差 ${sub.gap}`}`}
                                    {sub.overflowCredits > 0 ? `・超額 ${sub.overflowCredits}` : ''}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                    <Separator />
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-2">
                        <p className="text-body font-medium">指定課程門檻</p>
                        {result.requirements.length === 0 ? (
                          <p className="text-caption text-muted-foreground">這份規則沒有指定課程門檻。</p>
                        ) : (
                          result.requirements.map((requirement) => (
                            <div key={requirement.id} className="flex items-start justify-between gap-2 text-caption">
                              <div>
                                <span>
                                  {requirement.label}（已符合 {requirement.matched.length}
                                  {requirement.chooseAtLeast !== undefined ? `／需 ${requirement.chooseAtLeast}` : ''}）
                                </span>
                                {requirement.missing.length > 0 ? (
                                  <p className="mt-0.5 text-muted-foreground">缺少：{requirement.missing.join('、')}</p>
                                ) : null}
                              </div>
                              <Badge variant={requirement.satisfied ? 'secondary' : 'outline'} className={requirement.satisfied ? 'bg-success/15 text-success' : 'text-warning-foreground'}>
                                {requirement.satisfied ? '已達標' : '未完成'}
                              </Badge>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="space-y-2">
                        <p className="text-body font-medium">標籤學分門檻</p>
                        {result.tagRules.length === 0 ? (
                          <p className="text-caption text-muted-foreground">這份規則沒有標籤學分門檻。</p>
                        ) : (
                          result.tagRules.map((tagRule) => (
                            <div key={tagRule.tag} className="flex items-center justify-between gap-2 text-caption">
                              <span>
                                標籤 {tagRule.tag}：{tagRule.countedCredits} 學分
                                {tagRule.minCredits !== undefined ? `（至少 ${tagRule.minCredits}）` : ''}
                              </span>
                              <Badge variant={tagRule.satisfied ? 'secondary' : 'outline'} className={tagRule.satisfied ? 'bg-success/15 text-success' : 'text-warning-foreground'}>
                                {tagRule.satisfied ? '已達標' : '未完成'}
                              </Badge>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {result.missing.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle>缺口清單</CardTitle>
                    <CardDescription>依引擎結果列出尚未滿足的項目，優先處理最接近完成的部分。</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {result.missing.map((item) => (
                      <div key={`${item.kind}:${item.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                        <span className="text-body">{item.label}</span>
                        <Button variant="outline" size="sm" onClick={() => navigate('/plan')}>加入規劃</Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              <Card id="course-classification">
                <CardHeader className="gap-3">
                  <div>
                    <CardTitle>課程與分類</CardTitle>
                    <CardDescription>
                      每筆紀錄只屬於一個分類；沒有分類的課預設為「待分類」。修改分類會立即更新進度。
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      value={searchText}
                      onChange={(event) => setSearchText(event.target.value)}
                      placeholder="搜尋課名、課號、學期或分類"
                      aria-label="搜尋課程"
                      className="max-w-xs"
                    />
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger className="w-40" aria-label="篩選狀態">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">全部狀態</SelectItem>
                        <SelectItem value="passed">通過</SelectItem>
                        <SelectItem value="failed">未通過</SelectItem>
                        <SelectItem value="inProgress">修課中</SelectItem>
                        <SelectItem value="planned">規劃中</SelectItem>
                        <SelectItem value="exempt">免修／抵免</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent>
                  {visibleTrace.length === 0 ? (
                    <p className="py-8 text-center text-body text-muted-foreground">沒有符合條件的課程。</p>
                  ) : (
                    <div className="divide-y rounded-lg border">
                      {visibleTrace.map((entry) => {
                        const unclassified = entry.classificationSource === 'unclassified'
                        const excluded = entry.classificationSource === 'excluded'
                        return (
                          <div key={entry.key} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto_180px] sm:items-center">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-body font-medium">{entry.name}</p>
                                <Badge variant="secondary" className={statusTone(entry.status)}>
                                  {STATUS_LABEL[entry.status] ?? entry.status}
                                </Badge>
                                {entry.planned ? <Badge variant="outline">規劃項目</Badge> : null}
                              </div>
                              <p className="mt-0.5 text-caption text-muted-foreground">
                                {entry.code ? `${entry.code}・` : ''}
                                {entry.term ?? '無學期'}・{entry.credits} 學分
                                {entry.countedCredits > 0 ? `・已計 ${entry.countedCredits}` : ''}
                                {entry.overflowCredits > 0 ? `・超額 ${entry.overflowCredits}` : ''}
                                {entry.reason ? `・${entry.reason}` : ''}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              {entry.tags
                                .filter((tag) => tagLabels.has(tag))
                                .map((tag) => (
                                  <Badge key={tag} variant="outline" className="text-caption">
                                    {tagLabels.get(tag) ?? tag}
                                  </Badge>
                                ))}
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-6 gap-1 px-2 text-caption"
                                    disabled={busyKey === `assign:${entry.key}`}
                                    aria-label={`${entry.name} 領域標籤`}
                                  >
                                    <Tags className="size-3" /> 領域／標籤
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="w-64">
                                  <p className="text-body font-medium">指定領域／標籤</p>
                                  <p className="text-caption text-muted-foreground">
                                    課名沒有標示領域時，可在此手動勾選；分類仍以上方分類下拉為準。
                                  </p>
                                  <div className="max-h-60 space-y-2 overflow-y-auto">
                                    {tagOptions.length === 0 ? (
                                      <p className="text-caption text-muted-foreground">這份規則沒有可指定的標籤。</p>
                                    ) : (
                                      tagOptions.map((option) => {
                                        const explicitTags = assignmentMap[entry.assignmentKey]?.tags ?? []
                                        const explicit = explicitTags.includes(option.tag)
                                        const derived = entry.tags.includes(option.tag)
                                        const checked = explicit || derived
                                        const locked = derived && !explicit
                                        return (
                                          <label key={option.tag} className="flex items-center gap-2 text-body">
                                            <Checkbox
                                              checked={checked}
                                              disabled={locked || busyKey === `assign:${entry.key}`}
                                              onCheckedChange={(next) => void handleTagToggle(entry, option.tag, next === true)}
                                              aria-label={option.label}
                                            />
                                            <span>{option.label}</span>
                                            <span className="ml-auto text-caption text-muted-foreground">
                                              {locked ? '規則自動' : option.tag}
                                            </span>
                                          </label>
                                        )
                                      })
                                    )}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </div>
                            {excluded ? (
                              <Badge variant="outline" className="justify-self-start">排除課程</Badge>
                            ) : (
                              <Select
                                value={entry.categoryId ?? TARGET_UNCLASSIFIED}
                                onValueChange={(value) => void handleAssignment(entry, value)}
                                disabled={busyKey === `assign:${entry.key}`}
                              >
                                <SelectTrigger
                                  aria-label={`${entry.name} 分類`}
                                  className={cn(unclassified && 'border-warning text-warning-foreground')}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={TARGET_UNCLASSIFIED}>待分類</SelectItem>
                                  {(definition?.categories ?? []).map((category) => (
                                    <SelectItem key={category.id} value={category.id}>
                                      {category.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>其他門檻 checklist</CardTitle>
                      <CardDescription>
                        完成 {result.checklist.filter((item) => item.state === 'done').length} / {result.checklist.length} 項；
                        明確設定優先於自動推導，恢復自動後由規則重新判定。
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {result.checklist.length === 0 ? (
                    <p className="py-6 text-center text-body text-muted-foreground">這份規則沒有其他門檻。</p>
                  ) : (
                    result.checklist.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                        <div className="flex items-start gap-3">
                          <Checkbox
                            checked={item.state === 'done'}
                            disabled={busyKey === `check:${item.id}`}
                            onCheckedChange={(checked) => void handleChecklist(item, checked === true ? 'done' : 'pending')}
                            aria-label={item.label}
                          />
                          <div>
                            <p className="text-body font-medium">{item.label}</p>
                            <p className="mt-0.5 text-caption text-muted-foreground">
                              來源：{SOURCE_LABEL[item.source]}
                              {item.note ? `・${item.note}` : ''}
                            </p>
                            {item.conflict ? (
                              <p className="mt-1 flex items-center gap-1 text-caption text-warning-foreground">
                                <AlertCircle className="size-3.5" />
                                與自動推導（{item.derivedState === 'done' ? '已完成' : '未完成'}）不同；目前以你的設定為準。
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {item.state === 'done' ? (
                            <Badge variant="secondary" className="bg-success/15 text-success">已完成</Badge>
                          ) : (
                            <Badge variant="secondary" className="bg-warning/15 text-warning-foreground">待確認</Badge>
                          )}
                          {item.source === 'override' ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busyKey === `check:${item.id}`}
                              onClick={() => void handleRestoreChecklist(item)}
                            >
                              恢復自動
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="rules" className="mt-0 space-y-4">
              <RuleSelectionCard
                loadSelection={getRuleSelection}
                onApplied={() => {
                  void refresh()
                }}
              />
              {data.narrative ? (
                <Card>
                  <CardHeader>
                    <CardTitle>{data.narrative.title}</CardTitle>
                    <CardDescription>{data.narrative.subtitle}・進階設定 {data.narrative.advancedCount} 項</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {data.narrative.sections.map((section) => (
                      <div key={section.heading}>
                        <p className="text-body font-medium">{section.heading}</p>
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-body text-muted-foreground">
                          {section.lines.map((line, index) => (
                            <li key={index}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </TabsContent>
          </Tabs>
        ) : null
      ) : null}

      {syncOpen ? (
        <SyncDialog
          onClose={() => setSyncOpen(false)}
          onSynced={() => {
            setSyncOpen(false)
            void refresh()
          }}
        />
      ) : null}
    </div>
  )
}
