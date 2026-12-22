// 通用匯入對話框：CSV／貼上／欄位對應／AI 轉換成績單；缺學分要求補填後才可提交。
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, FileSpreadsheet, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { AI_UNVERIFIED_LABEL, buildTranscriptPrompt } from '../import/aiPrompts'
import { parseImportPayload } from '../import/schema'
import type { ImportPayload } from '../import/schema'
import type { ImportPreview } from '../import/preview'
import {
  IMPORT_FIELD_LABELS,
  autoColumnMapping,
  buildPayloadFromMapping,
  parseDelimited,
} from '../import/mapping'
import type { ColumnMapping, ImportField, ParsedTable } from '../import/mapping'
import { commitImport, previewImport } from '../api/imports'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Checkbox } from './ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { Textarea } from './ui/textarea'

const FIELDS: ImportField[] = ['code', 'name', 'credits', 'term', 'status', 'score', 'grade', 'type', 'outcome']

const ACTION_LABEL: Record<string, string> = {
  add: '新增',
  update: '更新',
  duplicate: '重複',
  invalid: '需修正',
}

export function ImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported?: () => void
}) {
  const [tab, setTab] = useState<'csv' | 'ai'>('csv')
  const [term, setTerm] = useState('')
  const [csvText, setCsvText] = useState('')
  const [table, setTable] = useState<ParsedTable | null>(null)
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [aiResponse, setAiResponse] = useState('')
  const [copied, setCopied] = useState(false)
  const [payload, setPayload] = useState<ImportPayload | null>(null)
  const payloadRef = useRef<ImportPayload | null>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [source, setSource] = useState('paste')

  useEffect(() => {
    if (!open) return
    setTab('csv')
    setTerm('')
    setCsvText('')
    setTable(null)
    setMapping(null)
    setAiResponse('')
    setCopied(false)
    setPayload(null)
    payloadRef.current = null
    setPreview(null)
    setSelected(new Set())
    setError(null)
    setBusy(false)
    setSource('paste')
  }, [open])

  const prompt = useMemo(() => buildTranscriptPrompt({ term: term || null }), [term])

  async function runPreview(nextPayload: ImportPayload, _nextSource = source) {
    setError(null)
    setPayload(nextPayload)
    payloadRef.current = nextPayload
    try {
      const response = await previewImport(nextPayload)
      setPayload(response.payload)
      payloadRef.current = response.payload
      setPreview(response.preview)
      const wanted = new Set<number>()
      for (const entry of response.preview.entries) {
        if (entry.action === 'add' || entry.action === 'update') wanted.add(entry.index)
      }
      setSelected(wanted)
      return response.preview
    } catch (err) {
      setError(err instanceof Error ? err.message : '預覽匯入資料失敗。')
      setPreview(null)
      return null
    }
  }

  function handleParseText() {
    const text = csvText.trim()
    if (!text) {
      setError('請先貼上 CSV 或 JSON。')
      return
    }
    setError(null)
    if (text.startsWith('{') || text.startsWith('```')) {
      const parsed = parseImportPayload(text)
      if (!parsed.ok) {
        setError(parsed.problems.map((problem) => problem.message).join('；'))
        return
      }
      setSource('paste')
      void runPreview(parsed.data, 'paste')
      return
    }
    const parsedTable = parseDelimited(text)
    if (!parsedTable) {
      setError('無法解析表格：需要至少一行標頭與一列資料，並以逗號或 Tab 分隔。')
      return
    }
    setTable(parsedTable)
    setMapping(autoColumnMapping(parsedTable.headers))
    setPreview(null)
    setPayload(null)
  }

  function applyMapping() {
    if (!table || !mapping) return
    if (mapping.name < 0) {
      setError('請先在欄位對應中選擇「課名」欄位。')
      return
    }
    setSource('csv')
    void runPreview(buildPayloadFromMapping(table, mapping, { term: term || null }), 'csv')
  }

  function parseAiResponse() {
    const parsed = parseImportPayload(aiResponse)
    if (!parsed.ok) {
      setError(
        parsed.problems
          .map((problem) => (problem.item ? `第 ${problem.item} 筆${problem.field ? ` ${problem.field}` : ''}：${problem.message}` : problem.message))
          .join('；'),
      )
      return
    }
    setSource('ai')
    void runPreview(parsed.data, 'ai')
  }

  function updateCredits(index: number, raw: string) {
    if (!payload) return
    const value = raw.trim() === '' ? null : Number(raw)
    const next: ImportPayload = {
      ...payload,
      items: payload.items.map((item, i) =>
        i === index ? { ...item, credits: value !== null && Number.isFinite(value) && value >= 0 ? value : null } : item,
      ),
    }
    payloadRef.current = next
    setPayload(next)
  }

  async function refreshPreviewWithCredits() {
    if (!payloadRef.current) return
    const next = await runPreview(payloadRef.current, source)
    if (next) {
      const invalid = next.entries.filter((entry) => entry.action === 'invalid' && entry.item.credits === null)
      if (invalid.length === 0) toast.success('已更新預覽。')
    }
  }

  async function commit() {
    if (!payload || busy) return
    const missing = preview?.entries.filter(
      (entry) => selected.has(entry.index) && entry.action === 'invalid' && entry.item.credits === null,
    ) ?? []
    if (missing.length > 0) {
      setError(`還有 ${missing.length} 筆缺少學分，請先補填後再更新預覽。`)
      return
    }
    if (selected.size === 0) {
      setError('請至少勾選一筆新增或更新項目。')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await commitImport(payload, [...selected], source)
      toast.success(`已匯入：新增 ${result.added} 筆、更新 ${result.updated} 筆、略過 ${result.skipped} 筆。`)
      onImported?.()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '匯入失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      toast.success('已複製成績單轉換提示詞')
    } catch {
      toast.error('無法複製，請手動選取提示詞。')
    }
  }

  const canCommit = Boolean(preview && selected.size > 0 && !busy)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[92svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>匯入修課紀錄</DialogTitle>
          <DialogDescription>
            支援 CSV／試算表貼上、欄位對應與 AI 轉換成績單；學分必填，缺學分時需在下方補填。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="import-term">預設學期（選填）</Label>
            <Input
              id="import-term"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="例如 115-1"
            />
          </div>

          <Tabs value={tab} onValueChange={(value) => setTab(value as 'csv' | 'ai')}>
            <TabsList>
              <TabsTrigger value="csv"><FileSpreadsheet className="size-4" /> CSV／貼上</TabsTrigger>
              <TabsTrigger value="ai"><Sparkles className="size-4" /> AI 轉換成績單</TabsTrigger>
            </TabsList>
            <TabsContent value="csv" className="mt-3 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="import-csv">貼上 CSV／Tab 分隔表格，或 unidays.import/v1 JSON</Label>
                <Textarea
                  id="import-csv"
                  value={csvText}
                  onChange={(event) => setCsvText(event.target.value)}
                  className="min-h-28 font-mono text-caption"
                  placeholder={'courseCode,courseName,credits,term,status,score\nCS101,程式設計,3,113-1,passed,95'}
                />
                <Button type="button" variant="outline" size="sm" onClick={handleParseText} disabled={!csvText.trim()}>
                  解析文字
                </Button>
              </div>
              {table && mapping ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-body font-medium">欄位對應（共 {table.rows.length} 列）</p>
                    <Button type="button" size="sm" onClick={applyMapping}>套用對應並預覽</Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {FIELDS.map((field) => (
                      <div key={field} className="space-y-1">
                        <Label htmlFor={`map-${field}`} className="text-caption">{IMPORT_FIELD_LABELS[field]}</Label>
                        <Select
                          value={String(mapping[field])}
                          onValueChange={(value) => setMapping({ ...mapping, [field]: Number(value) })}
                        >
                          <SelectTrigger id={`map-${field}`} className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="-1">（不匯入）</SelectItem>
                            {table.headers.map((header, index) => (
                              <SelectItem key={`${header}-${index}`} value={String(index)}>
                                {header || `第 ${index + 1} 欄`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </TabsContent>
            <TabsContent value="ai" className="mt-3 space-y-3">
              <p className="text-caption font-medium text-warning-foreground">{AI_UNVERIFIED_LABEL}</p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="import-ai-prompt">成績單轉換提示詞</Label>
                  <Button type="button" variant="outline" size="sm" onClick={() => void copyPrompt()}>
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {copied ? '已複製' : '複製提示詞'}
                  </Button>
                </div>
                <Textarea id="import-ai-prompt" readOnly value={prompt} className="min-h-32 text-caption" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="import-ai-response">貼上 AI 回覆的 JSON</Label>
                <Textarea
                  id="import-ai-response"
                  value={aiResponse}
                  onChange={(event) => setAiResponse(event.target.value)}
                  className="min-h-32 font-mono text-caption"
                  placeholder="```json ... ```"
                />
                <Button type="button" variant="outline" size="sm" onClick={parseAiResponse} disabled={!aiResponse.trim()}>
                  解析並預覽
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive">
              {error}
            </p>
          ) : null}

          {preview ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-body font-medium">
                  匯入預覽：新增 {preview.counts.add}・更新 {preview.counts.update}・重複 {preview.counts.duplicate}・需修正{' '}
                  {preview.counts.invalid}
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => void refreshPreviewWithCredits()}>
                  更新預覽
                </Button>
              </div>
              <div className="max-h-80 overflow-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-10">選</TableHead>
                      <TableHead>狀態</TableHead>
                      <TableHead>課程</TableHead>
                      <TableHead className="w-24">學分</TableHead>
                      <TableHead>學期</TableHead>
                      <TableHead>成績／狀態</TableHead>
                      <TableHead>說明</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.entries.map((entry) => {
                      const selectable = entry.action === 'add' || entry.action === 'update'
                      return (
                        <TableRow key={entry.index}>
                          <TableCell>
                            <Checkbox
                              checked={selected.has(entry.index)}
                              disabled={!selectable}
                              aria-label={`選取第 ${entry.index + 1} 筆`}
                              onCheckedChange={(checked) =>
                                setSelected((current) => {
                                  const next = new Set(current)
                                  if (checked === true) next.add(entry.index)
                                  else next.delete(entry.index)
                                  return next
                                })
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <Badge variant={entry.action === 'invalid' ? 'outline' : 'secondary'} className={entry.action === 'invalid' ? 'text-warning-foreground' : ''}>
                              {ACTION_LABEL[entry.action] ?? entry.action}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <p className="text-body font-medium">{entry.item.courseName || '（無課名）'}</p>
                            <p className="text-caption text-muted-foreground">{entry.item.courseCode ?? '無課號'}</p>
                          </TableCell>
                          <TableCell>
                            {entry.item.credits === null ? (
                              <Input
                                aria-label={`補填第 ${entry.index + 1} 筆學分`}
                                type="number"
                                min={0}
                                step={0.5}
                                placeholder="必填"
                                className="h-8 w-20"
                                onChange={(event) => updateCredits(entry.index, event.target.value)}
                                onBlur={() => void refreshPreviewWithCredits()}
                              />
                            ) : (
                              <span className="numeric">{entry.item.credits}</span>
                            )}
                          </TableCell>
                          <TableCell>{payload?.term ?? entry.item.term ?? '—'}</TableCell>
                          <TableCell className="text-caption">
                            {entry.item.score !== null ? `${entry.item.score} 分` : '—'}／{entry.item.status}
                          </TableCell>
                          <TableCell className="text-caption text-muted-foreground">
                            {entry.item.credits === null ? '缺少學分，請補填' : (entry.reason ?? '可匯入')}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button type="button" onClick={() => void commit()} disabled={!canCommit}>{busy ? '匯入中…' : '匯入勾選項目'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
