// AI 分類課程對話框：複製提示詞 → 貼回 unidays.classify/v1 → 驗證預覽 → 寫入 assignments。
import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { AI_UNVERIFIED_LABEL, buildClassificationPrompt } from '../import/aiPrompts'
import { parseClassificationResult } from '../import/classify'
import type { ClassifiedItem } from '../import/classify'
import { assignmentKey } from '../rules/catalog'
import { getRuleSelection } from '../api/ruleSelection'
import type { RuleDetailDto } from '../api/rules'
import { applyAssignmentsBulk } from '../api/progress'
import { loadRecords } from '../api/records'
import type { StudentRecord } from '../api/records'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { Label } from './ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Textarea } from './ui/textarea'

interface CourseRow {
  key: string
  name: string
  code: string | null
  credits: number
  type: string | null
  term: string | null
  status: string | null
  outcome: string | null
}

export function ClassifyDialog({
  open,
  onOpenChange,
  onApplied,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onApplied?: () => void
}) {
  const [rule, setRule] = useState<RuleDetailDto | null>(null)
  const [records, setRecords] = useState<StudentRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [response, setResponse] = useState('')
  const [problems, setProblems] = useState<string[]>([])
  const [items, setItems] = useState<ClassifiedItem[] | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    setProblems([])
    setItems(null)
    Promise.all([getRuleSelection(), loadRecords()])
      .then(([selection, recordData]) => {
        if (!active) return
        setRule(selection.selected)
        setRecords(recordData.records)
      })
      .catch((error: unknown) => {
        if (active) setProblems([error instanceof Error ? error.message : '無法載入課程與規則。'])
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  const courses = useMemo<CourseRow[]>(() => {
    const map = new Map<string, CourseRow>()
    for (const record of records) {
      const key = assignmentKey({ code: record.code, name: record.name })
      if (!key || map.has(key)) continue
      map.set(key, {
        key,
        name: record.name,
        code: record.code,
        credits: record.credits,
        type: record.type,
        term: record.term,
        status: record.storedStatus,
        outcome: record.outcome,
      })
    }
    return [...map.values()]
  }, [records])

  const prompt = useMemo(() => {
    if (!rule) return ''
    return buildClassificationPrompt({
      rule: rule.definition,
      courses: courses.map((course) => ({
        key: course.key,
        code: course.code,
        name: course.name,
        credits: course.credits,
        type: course.type,
        term: course.term,
        status: course.status,
        outcome: course.outcome,
      })),
    })
  }, [rule, courses])

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      toast.success('已複製分類提示詞')
    } catch {
      toast.error('無法複製，請手動選取提示詞。')
    }
  }

  function validateResponse() {
    if (!rule) return
    const result = parseClassificationResult(response, rule.definition, courses.map((course) => course.key))
    if (!result.ok) {
      setProblems(result.problems.map((problem) => (problem.item ? `第 ${problem.item} 項：${problem.message}` : problem.message)))
      setItems(null)
      return
    }
    if (result.unknownKeys.length > 0) {
      setProblems([`以下 key 不在目前課程清單中，已忽略：${result.unknownKeys.slice(0, 5).join('、')}`])
    } else {
      setProblems([])
    }
    setItems(result.items)
  }

  async function apply() {
    if (!items || busy) return
    setBusy(true)
    try {
      const result = await applyAssignmentsBulk(
        items.map((item) => ({
          key: item.key,
          categoryId: item.categoryId,
          tags: item.tags,
        })),
      )
      toast.success(`已套用 ${result.applied} 筆分類指定。`)
      onApplied?.()
      onOpenChange(false)
      setResponse('')
      setItems(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '套用分類失敗。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[92svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-5" /> 用 AI 分類課程
          </DialogTitle>
          <DialogDescription>
            先複製提示詞與下方課程清單給 AI，再把回覆的 JSON 貼回來驗證；套用後只寫入你的分類指定，不會改變規則內容。
            <span className="mt-1 block font-medium text-warning-foreground">{AI_UNVERIFIED_LABEL}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {loading ? <p className="text-body text-muted-foreground">載入課程與目前規則…</p> : null}
          {!loading && !rule ? (
            <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-body text-warning-foreground">
              請先選擇畢業規則，才能使用課程分類。
            </p>
          ) : null}
          {rule ? (
            <>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="classify-prompt">提示詞（{courses.length} 門課程）</Label>
                  <Button type="button" variant="outline" size="sm" onClick={() => void copyPrompt()}>
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copied ? '已複製' : '複製提示詞'}
                  </Button>
                </div>
                <Textarea id="classify-prompt" readOnly value={prompt} className="min-h-36 text-caption" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="classify-response">貼上 AI 回覆的 JSON</Label>
                <Textarea
                  id="classify-response"
                  value={response}
                  onChange={(event) => setResponse(event.target.value)}
                  className="min-h-32 font-mono text-caption"
                  placeholder='{"schema":"unidays.classify/v1","items":[...]}'
                />
              </div>
              {problems.length > 0 ? (
                <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-caption text-destructive">
                  {problems.map((problem, index) => (
                    <p key={index}>{problem}</p>
                  ))}
                </div>
              ) : null}
              {items ? (
                <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-3">
                  {items.map((item) => {
                    const course = courses.find((entry) => entry.key === item.key)
                    const category = rule.definition.categories.find((entry) => entry.id === item.categoryId)
                    return (
                      <div key={item.key} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center">
                        <div className="min-w-0">
                          <p className="truncate text-body font-medium">{course?.name ?? item.key}</p>
                          <p className="text-caption text-muted-foreground">
                            {course?.code ?? '無課號'}・{item.tags.length > 0 ? `標籤 ${item.tags.join('、')}` : '無標籤'}
                          </p>
                        </div>
                        <Select
                          value={item.categoryId ?? '__none__'}
                          onValueChange={(value) =>
                            setItems((current) =>
                              (current ?? []).map((entry) =>
                                entry.key === item.key ? { ...entry, categoryId: value === '__none__' ? null : value } : entry,
                              ),
                            )
                          }
                        >
                          <SelectTrigger aria-label={`${course?.name ?? item.key} 分類`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">待分類（不指定）</SelectItem>
                            {rule.definition.categories.map((entry) => (
                              <SelectItem key={entry.id} value={entry.id}>{entry.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {category ? null : <Badge variant="outline" className="hidden">待分類</Badge>}
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button type="button" variant="outline" onClick={validateResponse} disabled={!rule || !response.trim()}>
            驗證預覽
          </Button>
          <Button type="button" onClick={() => void apply()} disabled={!items || busy}>
            {busy ? '套用中…' : '匯入分類'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
