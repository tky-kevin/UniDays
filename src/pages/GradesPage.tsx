// 成績分析頁：GPA 平均、取得學分與等第／績點對照。
// 及格線只顯示目前選定規則的 passingScore；計分規定（bands）只做分數→等第/績點對照。
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import { BookOpen, Plus, Settings2, Trash2 } from 'lucide-react'
import { GoogleLoginCard } from '@/components/Prerequisites'
import { PageIntro } from '@/components/shared/PageIntro'
import { ProgressApiError } from '../data/mockProgress'
import { loadGpa } from '../api/gpa'
import type { GpaResponse } from '../api/gpa'
import { getPreferences, patchPreferences } from '../api/preferences'
import {
  DEFAULT_GRADING_SCHEME,
  GRADING_SCHEME_PRESETS,
  cloneGradingScheme,
  loadGradingSchemeState,
  newCustomSchemeId,
  normalizeGradingSchemeState,
  saveGradingSchemeState,
  schemeNotes,
  validateGradingScheme,
} from '../grades/gradingSchemes'
import type { GradeBand, GradingScheme } from '../grades/gradingSchemes'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

type Loader = () => Promise<GpaResponse>

type View =
  | { status: 'loading' }
  | { status: 'ready'; data: GpaResponse }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }

function initialGrading() {
  const loaded = loadGradingSchemeState()
  return { custom: loaded.custom, selectedId: loaded.selected.id }
}

export default function GradesPage({ load = loadGpa }: { load?: Loader }) {
  const [, navigate] = useLocation()
  const [view, setView] = useState<View>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [grading, setGrading] = useState(() => initialGrading())
  const [editing, setEditing] = useState<GradingScheme | null>(null)
  const [editorError, setEditorError] = useState<string | null>(null)

  useEffect(() => {
    document.title = '成績分析｜UniDays'
  }, [])

  useEffect(() => {
    let active = true
    getPreferences()
      .then((preferences) => {
        if (!active) return
        const next = normalizeGradingSchemeState(preferences.grading)
        if (next) {
          saveGradingSchemeState(next.selected.id, next.custom)
          setGrading({ custom: next.custom, selectedId: next.selected.id })
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    load()
      .then((data) => {
        if (active) setView({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setView({ status: 'unauthenticated' })
        } else {
          setView({ status: 'error', message: error instanceof Error ? error.message : '無法載入成績分析。' })
        }
      })
    return () => {
      active = false
    }
  }, [load, reloadKey])

  const schemes = useMemo(
    () => [...GRADING_SCHEME_PRESETS, ...grading.custom],
    [grading.custom],
  )
  const scheme = schemes.find((item) => item.id === grading.selectedId) ?? DEFAULT_GRADING_SCHEME

  function persistGrading(custom: GradingScheme[], selectedId: string) {
    setGrading({ custom, selectedId })
    saveGradingSchemeState(selectedId, custom)
    void patchPreferences({ grading: { selectedId, custom } })
      .then(() => setReloadKey((key) => key + 1))
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : '無法儲存計分規定偏好。')
      })
  }

  function selectScheme(id: string) {
    persistGrading(grading.custom, id)
  }

  function openNewScheme() {
    const base = cloneGradingScheme(DEFAULT_GRADING_SCHEME)
    setEditing({
      ...base,
      id: newCustomSchemeId(),
      name: '自訂等第對照',
      description: '',
      builtin: false,
    })
    setEditorError(null)
  }

  function openEditScheme(target: GradingScheme) {
    setEditing(cloneGradingScheme(target))
    setEditorError(null)
  }

  function saveScheme() {
    if (!editing) return
    const problems = validateGradingScheme(editing)
    if (problems.length > 0) {
      setEditorError(problems[0] ?? '計分規定格式不正確。')
      return
    }
    const exists = grading.custom.some((item) => item.id === editing.id)
    const custom = exists
      ? grading.custom.map((item) => (item.id === editing.id ? editing : item))
      : [...grading.custom, editing]
    setEditing(null)
    setEditorError(null)
    persistGrading(custom, editing.id)
    toast.success('已儲存計分規定。')
  }

  function deleteScheme(id: string) {
    const custom = grading.custom.filter((item) => item.id !== id)
    persistGrading(custom, id === grading.selectedId ? DEFAULT_GRADING_SCHEME.id : grading.selectedId)
    toast.success('已刪除自訂計分規定。')
  }

  function updateEditingBand(index: number, patch: Partial<GradeBand>) {
    if (!editing) return
    setEditing({
      ...editing,
      bands: editing.bands.map((band, i) => (i === index ? { ...band, ...patch } : band)),
    })
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <PageIntro
        title="成績分析"
        description="依原始分數與計分規定換算等第／績點；是否取得學分依目前套用規則的及格分數判定。"
      />

      {view.status === 'loading' ? (
        <Card>
          <CardContent className="py-10 text-center text-body text-muted-foreground" role="status" aria-busy="true">
            載入中…
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'unauthenticated' ? (
        <GoogleLoginCard description="登入後才能查看成績分析與取得學分。" />
      ) : null}

      {view.status === 'error' ? (
        <Card>
          <CardHeader>
            <CardTitle>載入失敗</CardTitle>
            <CardDescription>{view.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>重新載入</Button>
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'ready' ? (
        <>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <BookOpen className="size-5" /> 目前及格分數：{view.data.passingScore} 分
                </CardTitle>
                <CardDescription>
                  {view.data.passingScoreSource === 'rule' && view.data.rule
                    ? `依目前選定規則「${view.data.rule.name}」的 passingScore；與畢業檢核引擎共用同一判定。`
                    : '尚未選定畢業規則，使用系統預設 60 分。'}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(view.data.rule ? `/rules/${view.data.rule.id}` : '/')}
              >
                <Settings2 className="size-3.5" /> 在規則中修改
              </Button>
            </CardHeader>
          </Card>

          {(view.data.recordCount ?? view.data.report.overall.gradedCourses + view.data.report.overall.earnedCourses) === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>尚未有可分析的修課紀錄</CardTitle>
                <CardDescription>請先到修課紀錄頁同步或新增成績，再回來查看 GPA。</CardDescription>
              </CardHeader>
              <CardContent>
                <Button onClick={() => navigate('/records')}>前往修課紀錄</Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>加權平均</CardDescription>
                    <CardTitle className="numeric text-h3">
                      {view.data.report.overall.average ?? '—'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-caption text-muted-foreground">
                    計分學分 {view.data.report.overall.gradedCredits}・{view.data.report.overall.gradedCourses} 門
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>平均績點（依等第對照）</CardDescription>
                    <CardTitle className="numeric text-h3">
                      {view.data.report.overall.pointsAverage ?? '—'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-caption text-muted-foreground">
                    bands 只做分數→等第／績點對照
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>已取得學分（passed）</CardDescription>
                    <CardTitle className="numeric text-h3">{view.data.report.overall.earnedCredits}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-caption text-muted-foreground">
                    {view.data.report.overall.earnedCourses} 門；與檢核引擎已通過學分一致
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>修課紀錄</CardDescription>
                    <CardTitle className="numeric text-h3">{view.data.recordCount ?? '—'}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-caption text-muted-foreground">
                    分數達 {view.data.passingScore} 分且非 exempt 才取得學分
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>每學期趨勢</CardTitle>
                  <CardDescription>僅列出有學期的紀錄；沒有分數的紀錄不計入平均，但 passed 仍計入取得學分。</CardDescription>
                </CardHeader>
                <CardContent>
                  {view.data.report.terms.length === 0 ? (
                    <p className="py-6 text-center text-body text-muted-foreground">紀錄沒有學期資料。</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>學期</TableHead>
                          <TableHead className="text-right">加權平均</TableHead>
                          <TableHead className="text-right">平均績點</TableHead>
                          <TableHead className="text-right">取得學分</TableHead>
                          <TableHead className="text-right">計分學分</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {view.data.report.terms.map((term) => (
                          <TableRow key={term.term}>
                            <TableCell className="numeric">{term.term}</TableCell>
                            <TableCell className="numeric text-right">{term.summary.average ?? '—'}</TableCell>
                            <TableCell className="numeric text-right">{term.summary.pointsAverage ?? '—'}</TableCell>
                            <TableCell className="numeric text-right">{term.summary.earnedCredits}</TableCell>
                            <TableCell className="numeric text-right">{term.summary.gradedCredits}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>計分規定（等第／績點對照）</CardTitle>
                <CardDescription>
                  只影響等第與績點對照，不會改變及格分數或取得學分；及格與否一律由規則 passingScore 決定。
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={scheme.id} onValueChange={selectScheme}>
                  <SelectTrigger className="w-56" aria-label="選擇計分規定">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {schemes.map((item) => (
                      <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" onClick={openNewScheme}>
                  <Plus className="size-3.5" /> 新增自訂
                </Button>
                {!scheme.builtin ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => openEditScheme(scheme)}>編輯</Button>
                    <Button variant="outline" size="sm" onClick={() => deleteScheme(scheme.id)}>
                      <Trash2 className="size-3.5" /> 刪除
                    </Button>
                  </>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>等第</TableHead>
                    <TableHead>分數區間</TableHead>
                    <TableHead className="text-right">績點</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...scheme.bands].sort((a, b) => b.min - a.min).map((band) => (
                    <TableRow key={band.label}>
                      <TableCell>
                        <Badge variant="outline">{band.label}</Badge>
                      </TableCell>
                      <TableCell className="numeric">{band.min}–{band.max}</TableCell>
                      <TableCell className="numeric text-right">{band.points}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <ul className="list-disc space-y-1 pl-5 text-caption text-muted-foreground">
                {schemeNotes(scheme).map((note) => <li key={note}>{note}</li>)}
              </ul>
            </CardContent>
          </Card>
        </>
      ) : null}

      {editing ? (
        <Dialog open onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent size="xl" className="max-h-[92svh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>自訂計分規定</DialogTitle>
              <DialogDescription>設定分數區間對應的等第與績點；及格線不在這裡設定。</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="scheme-name">名稱</Label>
                  <Input
                    id="scheme-name"
                    value={editing.name}
                    onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="scheme-max">滿分</Label>
                  <Input id="scheme-max" type="number" value={editing.maxScore} disabled />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="scheme-description">說明（選填）</Label>
                  <Textarea
                    id="scheme-description"
                    rows={2}
                    value={editing.description}
                    onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-body font-medium">等第級距</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        bands: [...editing.bands, { min: 0, max: 0, letter: `L${editing.bands.length + 1}`, label: `L${editing.bands.length + 1}`, points: 0 }],
                      })
                    }
                  >
                    <Plus className="size-3.5" /> 新增級距
                  </Button>
                </div>
                {editing.bands.map((band, index) => (
                  <div key={index} className="grid gap-2 sm:grid-cols-[1fr_80px_80px_80px_auto] sm:items-end">
                    <div className="space-y-1">
                      <Label htmlFor={`band-label-${index}`}>等第</Label>
                      <Input
                        id={`band-label-${index}`}
                        value={band.label}
                        onChange={(event) => updateEditingBand(index, { label: event.target.value, letter: event.target.value })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`band-min-${index}`}>最低分</Label>
                      <Input
                        id={`band-min-${index}`}
                        type="number"
                        value={band.min}
                        onChange={(event) => updateEditingBand(index, { min: Number(event.target.value) })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`band-max-${index}`}>最高分</Label>
                      <Input
                        id={`band-max-${index}`}
                        type="number"
                        value={band.max}
                        onChange={(event) => updateEditingBand(index, { max: Number(event.target.value) })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`band-points-${index}`}>績點</Label>
                      <Input
                        id={`band-points-${index}`}
                        type="number"
                        step={0.1}
                        value={band.points}
                        onChange={(event) => updateEditingBand(index, { points: Number(event.target.value) })}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`刪除等第 ${band.label}`}
                      onClick={() =>
                        setEditing({ ...editing, bands: editing.bands.filter((_, i) => i !== index) })
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
              {editorError ? (
                <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive">
                  {editorError}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>取消</Button>
              <Button type="button" onClick={saveScheme}>儲存</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  )
}
