// 修課紀錄頁：新 records 模型 CRUD、CSV／欄位對應／AI 轉換匯入、AI 分類課程與 AIS 同步入口。
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { GoogleLoginCard } from '@/components/Prerequisites'
import { PageIntro } from '@/components/shared/PageIntro'
import { SyncDialog } from '@/components/SyncDialog'
import { ImportDialog } from '@/components/ImportDialog'
import { ClassifyDialog } from '@/components/ClassifyDialog'
import { ProgressApiError } from '../data/mockProgress'
import { createRecord, deleteRecord, loadRecords, patchRecord } from '../api/records'
import type { ManualRecordInput, RecordFields, RecordsResponse, StudentRecord } from '../api/records'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

type View =
  | { status: 'loading' }
  | { status: 'ready'; data: RecordsResponse }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }

type SortKey = 'course' | 'term' | 'credits' | 'score' | 'status'
type Direction = 'asc' | 'desc'
interface Sort {
  key: SortKey
  direction: Direction
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: StudentRecord }

const STATUS_LABEL: Record<string, string> = {
  passed: '通過',
  failed: '未通過',
  inProgress: '修課中',
  exempt: '免修／抵免',
  unknown: '待確認',
}

const STORED_STATUS_OPTIONS = [
  { value: 'passed', label: '通過' },
  { value: 'failed', label: '未通過' },
  { value: 'inProgress', label: '修課中' },
  { value: 'transfer', label: '抵免' },
  { value: 'waived', label: '免修' },
  { value: 'excluded', label: '排除' },
  { value: 'unknown', label: '待確認' },
]

const OUTCOME_OPTIONS = [
  { value: '', label: '未指定（有分數時視為 numeric）' },
  { value: 'numeric', label: 'numeric 數字成績' },
  { value: 'passed', label: 'passed 文字通過' },
  { value: 'failed', label: 'failed 文字不通過' },
  { value: 'unpublished', label: 'unpublished 未公布' },
  { value: 'exempt', label: 'exempt 抵免／免修（有學分計入；0 學分只作證據）' },
  { value: 'withdrawn', label: 'withdrawn 撤回' },
  { value: 'other', label: 'other 其他' },
]

function statusTone(status: string): string {
  if (status === 'passed') return 'bg-success/15 text-success'
  if (status === 'failed') return 'bg-destructive/15 text-destructive'
  if (status === 'inProgress') return 'bg-primary/10 text-primary'
  if (status === 'exempt') return 'bg-muted text-muted-foreground'
  return 'bg-warning/15 text-warning-foreground'
}

function compareRecords(left: StudentRecord, right: StudentRecord, sort: Sort): number {
  const factor = sort.direction === 'asc' ? 1 : -1
  switch (sort.key) {
    case 'course':
      return (left.name.localeCompare(right.name, 'zh-Hant') || (left.code ?? '').localeCompare(right.code ?? '')) * factor
    case 'term':
      return (left.term ?? '').localeCompare(right.term ?? '') * factor
    case 'credits':
      return (left.credits - right.credits) * factor
    case 'score':
      return ((left.score ?? -1) - (right.score ?? -1)) * factor
    case 'status':
      return (STATUS_LABEL[left.status] ?? left.status).localeCompare(STATUS_LABEL[right.status] ?? right.status, 'zh-Hant') * factor
  }
}

function RecordFormDialog({
  editor,
  busy,
  onCancel,
  onSave,
}: {
  editor: Editor
  busy: boolean
  onCancel: () => void
  onSave: (value: ManualRecordInput | RecordFields) => Promise<void>
}) {
  const record = editor.mode === 'edit' ? editor.record : null
  const [name, setName] = useState(record?.name ?? '')
  const [code, setCode] = useState(record?.code ?? '')
  const [credits, setCredits] = useState(record ? String(record.credits) : '3')
  const [term, setTerm] = useState(record?.term ?? '')
  const [score, setScore] = useState(record?.score === null || record?.score === undefined ? '' : String(record.score))
  const [grade, setGrade] = useState(record?.grade ?? '')
  const [type, setType] = useState(record?.type ?? '')
  const [outcome, setOutcome] = useState(record?.outcome ?? '')
  const [storedStatus, setStoredStatus] = useState(record?.storedStatus ?? 'passed')
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const creditsNumber = Number(credits)
    if (!name.trim()) {
      setError('課名必填。')
      return
    }
    if (credits.trim() === '' || !Number.isFinite(creditsNumber) || creditsNumber < 0) {
      setError('學分必填，必須是大於等於 0 的數字。')
      return
    }
    if (score.trim() !== '') {
      const scoreNumber = Number(score)
      if (!Number.isFinite(scoreNumber) || scoreNumber < 0 || scoreNumber > 100) {
        setError('分數必須是 0–100 的數字。')
        return
      }
    }
    if (term.trim() && !/^\d{3}-[1-4]$/.test(term.trim())) {
      setError('學期格式必須是 115-1（學年-學期）。')
      return
    }
    setError(null)
    const fields: RecordFields = {
      name: name.trim(),
      code: code.trim() || null,
      credits: creditsNumber,
      term: term.trim() || null,
      score: score.trim() === '' ? null : Number(score),
      grade: grade.trim() || null,
      type: type.trim() || null,
      outcome: outcome || null,
      status: storedStatus,
    }
    if (editor.mode === 'create') {
      await onSave({ ...fields, name: name.trim(), credits: creditsNumber } as ManualRecordInput)
    } else {
      await onSave(fields)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent size="lg" className="max-h-[92svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editor.mode === 'create' ? '新增修課紀錄' : '編輯修課紀錄'}</DialogTitle>
          <DialogDescription>學分必填；有數字分數時，及格與否依目前選定規則的 passingScore 即時判定。</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="record-name">課名</Label>
              <Input id="record-name" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-code">課號（選填）</Label>
              <Input id="record-code" value={code} onChange={(event) => setCode(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-credits">學分（必填）</Label>
              <Input
                id="record-credits"
                type="number"
                min={0}
                max={60}
                step={0.5}
                value={credits}
                onChange={(event) => setCredits(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-term">學期</Label>
              <Input id="record-term" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="113-1" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-score">分數（0–100，選填）</Label>
              <Input id="record-score" type="number" min={0} max={100} step={0.1} value={score} onChange={(event) => setScore(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-grade">等第（選填）</Label>
              <Input id="record-grade" value={grade} onChange={(event) => setGrade(event.target.value)} placeholder="A" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-type">類型（選填）</Label>
              <Input id="record-type" value={type} onChange={(event) => setType(event.target.value)} placeholder="必修／選修／通識" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-status">紀錄狀態</Label>
              <Select value={storedStatus} onValueChange={setStoredStatus}>
                <SelectTrigger id="record-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STORED_STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="record-outcome">結果 outcome</Label>
              <Select value={outcome || 'none'} onValueChange={(value) => setOutcome(value === 'none' ? '' : value)}>
                <SelectTrigger id="record-outcome"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OUTCOME_OPTIONS.map((option) => (
                    <SelectItem key={option.value || 'none'} value={option.value || 'none'}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>取消</Button>
            <Button type="submit" disabled={busy}>{busy ? '儲存中…' : '儲存'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SortableHead({
  label,
  sortKey,
  sort,
  onSort,
}: {
  label: string
  sortKey: SortKey
  sort: Sort
  onSort: (key: SortKey) => void
}) {
  const active = sort.key === sortKey
  return (
    <TableHead aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 rounded-sm px-1 py-0.5 font-medium hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {label}
        {active ? (
          sort.direction === 'asc' ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />
        ) : (
          <ChevronsUpDown className="size-3.5 opacity-55" />
        )}
      </button>
    </TableHead>
  )
}

export default function RecordsPage() {
  const [, navigate] = useLocation()
  const [view, setView] = useState<View>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sort, setSort] = useState<Sort>({ key: 'term', direction: 'desc' })
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  const [syncOpen, setSyncOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [classifyOpen, setClassifyOpen] = useState(false)
  const [deletingKey, setDeletingKey] = useState<string | null>(null)

  useEffect(() => {
    document.title = '修課紀錄｜UniDays'
  }, [])

  useEffect(() => {
    let active = true
    setView({ status: 'loading' })
    loadRecords()
      .then((data) => {
        if (active) setView({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setView({ status: 'unauthenticated' })
        } else {
          setView({ status: 'error', message: error instanceof Error ? error.message : '無法載入修課紀錄。' })
        }
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  function reload() {
    setReloadKey((key) => key + 1)
  }

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    )
  }

  const shown = useMemo(() => {
    if (view.status !== 'ready') return []
    const keyword = query.trim().toLowerCase()
    return [...view.data.records]
      .filter((record) => {
        if (statusFilter !== 'all' && record.status !== statusFilter) return false
        if (!keyword) return true
        return `${record.name} ${record.code ?? ''} ${record.term ?? ''} ${record.type ?? ''} ${record.grade ?? ''}`
          .toLowerCase()
          .includes(keyword)
      })
      .sort((left, right) => compareRecords(left, right, sort))
  }, [view, query, statusFilter, sort])

  async function handleSave(value: ManualRecordInput | RecordFields) {
    if (!editor) return
    setSaving(true)
    try {
      if (editor.mode === 'create') {
        await createRecord(value as ManualRecordInput)
        toast.success('已新增修課紀錄。')
      } else {
        await patchRecord(editor.record.key, value as RecordFields)
        toast.success('已更新修課紀錄。')
      }
      setEditor(null)
      reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '儲存紀錄失敗。')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(record: StudentRecord) {
    setDeletingKey(record.key)
    try {
      await deleteRecord(record.key)
      toast.success(`已刪除「${record.name}」。`)
      reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '刪除紀錄失敗。')
    } finally {
      setDeletingKey(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <PageIntro
        title="修課紀錄"
        description="管理你的修課紀錄；學分必填，有數字分數時依目前規則的及格分數即時判定通過與否。"
        actions={
          view.status === 'ready' ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setSyncOpen(true)}>
                <RefreshCw className="size-3.5" /> 從海大教務系統匯入
              </Button>
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <FileSpreadsheet className="size-3.5" /> 匯入檔案
              </Button>
              <Button variant="outline" size="sm" onClick={() => setClassifyOpen(true)}>
                <Sparkles className="size-3.5" /> AI 分類課程
              </Button>
              <Button size="sm" onClick={() => setEditor({ mode: 'create' })}>
                <Plus className="size-3.5" /> 新增紀錄
              </Button>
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
        <GoogleLoginCard description="登入後才能查看與管理你的修課紀錄。" />
      ) : null}

      {view.status === 'error' ? (
        <Card>
          <CardHeader>
            <CardTitle>載入失敗</CardTitle>
            <CardDescription>{view.message}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={reload}>重新載入</Button>
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'ready' ? (
        <>
          <Card>
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>紀錄清單</CardTitle>
                  <CardDescription>
                    共 {view.data.records.length} 筆；顯示 {shown.length} 筆。
                    目前及格分數 <strong>{view.data.passingScore}</strong> 分（
                    {view.data.passingScoreSource === 'rule'
                      ? `依規則「${view.data.selectedRuleName ?? ''}」`
                      : '系統預設 60 分'}
                    ）。
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('/')}>
                  在規則中修改
                </Button>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="relative min-w-56 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜尋課名、課號、學期或類型"
                    aria-label="搜尋修課紀錄"
                    className="pl-8"
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-40" aria-label="篩選狀態">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部狀態</SelectItem>
                    <SelectItem value="passed">通過</SelectItem>
                    <SelectItem value="failed">未通過</SelectItem>
                    <SelectItem value="inProgress">修課中</SelectItem>
                    <SelectItem value="exempt">免修／抵免</SelectItem>
                    <SelectItem value="unknown">待確認</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {shown.length === 0 ? (
                <div className="space-y-3 py-8 text-center">
                  <p className="text-body text-muted-foreground">
                    {view.data.records.length === 0 ? '還沒有修課紀錄，先同步 AIS、匯入檔案或手動新增。' : '沒有符合篩選條件的紀錄。'}
                  </p>
                  {view.data.records.length === 0 ? (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => setSyncOpen(true)}>同步 AIS 成績</Button>
                      <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>匯入檔案</Button>
                      <Button variant="outline" size="sm" onClick={() => setEditor({ mode: 'create' })}>手動新增</Button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <SortableHead label="課程" sortKey="course" sort={sort} onSort={toggleSort} />
                        <SortableHead label="學期" sortKey="term" sort={sort} onSort={toggleSort} />
                        <SortableHead label="學分" sortKey="credits" sort={sort} onSort={toggleSort} />
                        <SortableHead label="分數" sortKey="score" sort={sort} onSort={toggleSort} />
                        <TableHead>等第／類型</TableHead>
                        <SortableHead label="狀態" sortKey="status" sort={sort} onSort={toggleSort} />
                        <TableHead className="text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((record) => (
                        <TableRow key={record.key}>
                          <TableCell>
                            <p className="text-body font-medium">{record.name}</p>
                            <p className="text-caption text-muted-foreground">
                              {record.code ?? '無課號'}
                              {record.outcome ? `・outcome ${record.outcome}` : ''}
                              {record.source === 'manual' ? '・手動' : record.source === 'import' ? '・匯入' : ''}
                            </p>
                          </TableCell>
                          <TableCell className="numeric">{record.term ?? '—'}</TableCell>
                          <TableCell className="numeric">{record.credits}</TableCell>
                          <TableCell className="numeric">{record.score ?? '—'}</TableCell>
                          <TableCell className="text-caption text-muted-foreground">
                            {[record.grade, record.type].filter(Boolean).join('／') || '—'}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className={statusTone(record.status)}>
                              {STATUS_LABEL[record.status] ?? record.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-1">
                              <Button variant="ghost" size="icon" aria-label={`編輯 ${record.name}`} onClick={() => setEditor({ mode: 'edit', record })}>
                                <Pencil className="size-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`刪除 ${record.name}`}
                                disabled={deletingKey === record.key}
                                onClick={() => void handleDelete(record)}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {editor ? (
        <RecordFormDialog
          editor={editor}
          busy={saving}
          onCancel={() => setEditor(null)}
          onSave={handleSave}
        />
      ) : null}

      {syncOpen ? (
        <SyncDialog
          onClose={() => setSyncOpen(false)}
          onSynced={() => {
            setSyncOpen(false)
            reload()
          }}
        />
      ) : null}

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={reload}
      />
      <ClassifyDialog
        open={classifyOpen}
        onOpenChange={setClassifyOpen}
        onApplied={() => toast.success('分類已更新；可到畢業進度查看結果。')}
      />
    </div>
  )
}
