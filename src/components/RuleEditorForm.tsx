// 共用規則編輯表單：基本資料 → 分類與最低學分 → typeMap → 其他門檻 → 進階設定（預設收起）。
// 學生與管理端共用；AI 產生規則只填入表單，儲存前一律由 schema 驗證並顯示白話錯誤。
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Copy, Plus, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  AI_UNVERIFIED_LABEL,
  buildRuleGenerationPrompt,
} from '../import/aiPrompts'
import { extractJsonBlock } from '../import/classify'
import { renderRuleZh } from '../rules/render'
import { advancedSettingCount, validateRule, type RuleProblem } from '../rules/schema'
import type { RuleDefinition, RuleVisibility } from '../rules/types'
import { Button } from './ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion'
import { Badge } from './ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Textarea } from './ui/textarea'

export interface RuleEditorFormProps {
  initialDefinition: RuleDefinition
  initialVisibility?: RuleVisibility
  mode: 'student' | 'admin'
  saving?: boolean
  serverError?: string | null
  serverProblems?: RuleProblem[]
  saveLabel?: string
  onSave: (definition: RuleDefinition, visibility: RuleVisibility) => Promise<void> | void
  onDefinitionChange?: (definition: RuleDefinition) => void
  footerExtra?: ReactNode
}

function cloneDefinition(definition: RuleDefinition): RuleDefinition {
  return JSON.parse(JSON.stringify(definition)) as RuleDefinition
}

function splitCourses(text: string): string[] {
  return text
    .split(/[\n,，、]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function parseAdvancedText(text: string): { ok: true; value: RuleDefinition['advanced'] } | { ok: false; message: string } {
  const trimmed = text.trim()
  if (!trimmed) return { ok: true, value: undefined }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ok: false, message: '進階設定必須是 JSON 物件。' }
    }
    return { ok: true, value: parsed as RuleDefinition['advanced'] }
  } catch {
    return { ok: false, message: '進階設定不是合法的 JSON。' }
  }
}

export function RuleEditorForm({
  initialDefinition,
  initialVisibility = 'private',
  mode,
  saving = false,
  serverError = null,
  serverProblems = [],
  saveLabel = '儲存',
  onSave,
  onDefinitionChange,
  footerExtra,
}: RuleEditorFormProps) {
  const [definition, setDefinition] = useState<RuleDefinition>(() => cloneDefinition(initialDefinition))
  const [visibility, setVisibility] = useState<RuleVisibility>(initialVisibility)
  const [advancedText, setAdvancedText] = useState(() =>
    initialDefinition.advanced ? JSON.stringify(initialDefinition.advanced, null, 2) : '',
  )
  const [advancedError, setAdvancedError] = useState<string | null>(null)
  const [problems, setProblems] = useState<RuleProblem[]>([])
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPromptCopied, setAiPromptCopied] = useState(false)
  const [aiResponse, setAiResponse] = useState('')
  const [aiProblems, setAiProblems] = useState<string[]>([])
  const [aiCandidate, setAiCandidate] = useState<RuleDefinition | null>(null)

  useEffect(() => {
    onDefinitionChange?.(definition)
  }, [definition, onDefinitionChange])

  function update(next: RuleDefinition) {
    setDefinition(next)
    setProblems([])
  }

  function updateAdvancedText(text: string) {
    setAdvancedText(text)
    const parsed = parseAdvancedText(text)
    if (!parsed.ok) {
      setAdvancedError(parsed.message)
      return
    }
    setAdvancedError(null)
    const next: RuleDefinition = { ...definition }
    if (parsed.value) next.advanced = parsed.value
    else delete next.advanced
    update(next)
  }

  function updateCategory(index: number, patch: Partial<RuleDefinition['categories'][number]>) {
    const categories = definition.categories.map((category, i) => (i === index ? { ...category, ...patch } : category))
    update({ ...definition, categories })
  }

  function updateTypeMapEntry(index: number, key: string, value: string) {
    const entries = Object.entries(definition.typeMap).map(([k, v], i) => (i === index ? [key, value] as const : [k, v] as const))
    update({ ...definition, typeMap: Object.fromEntries(entries) })
  }

  function removeTypeMapEntry(index: number) {
    const entries = Object.entries(definition.typeMap).filter((_, i) => i !== index)
    update({ ...definition, typeMap: Object.fromEntries(entries) })
  }

  const categoryIds = useMemo(() => definition.categories.map((category) => category.id).filter(Boolean), [definition.categories])
  const advancedCount = advancedSettingCount(definition)
  const narrative = useMemo(() => {
    try {
      return renderRuleZh(definition)
    } catch {
      return null
    }
  }, [definition])
  const aiPrompt = useMemo(
    () => buildRuleGenerationPrompt({ school: definition.school ?? null, notes: '' }),
    [definition.school],
  )

  async function copyAiPrompt() {
    try {
      await navigator.clipboard.writeText(aiPrompt)
      setAiPromptCopied(true)
      toast.success('已複製 AI 提示詞')
    } catch {
      toast.error('無法複製，請手動選取提示詞。')
    }
  }

  function validateAiResponse() {
    try {
      const parsed: unknown = JSON.parse(extractJsonBlock(aiResponse))
      const result = validateRule(parsed)
      if (!result.ok) {
        setAiProblems(result.problems.map((problem) => `${problem.field ? `${problem.field}：` : ''}${problem.reason}`))
        setAiCandidate(null)
        return
      }
      setAiProblems([])
      setAiCandidate(result.rule)
    } catch {
      setAiProblems(['不是合法的 JSON（請貼上 AI 輸出的 JSON code block）'])
      setAiCandidate(null)
    }
  }

  function applyAiCandidate() {
    if (!aiCandidate) return
    const next = cloneDefinition(aiCandidate)
    update(next)
    setAdvancedText(next.advanced ? JSON.stringify(next.advanced, null, 2) : '')
    setAdvancedError(null)
    setAiOpen(false)
    setAiResponse('')
    setAiCandidate(null)
    toast.success('已套用 AI 草案，儲存前請確認內容。')
  }

  async function handleSubmit() {
    const validation = validateRule(definition)
    if (!validation.ok) {
      setProblems(validation.problems)
      return
    }
    setProblems([])
    await onSave(validation.rule, visibility)
  }

  const allProblems = problems.length > 0 ? problems : serverProblems

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>基本資料</CardTitle>
            <CardDescription>規則名稱、學校、總學分與全規則共用的及格分數。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="rule-name">名稱</Label>
              <Input
                id="rule-name"
                value={definition.name}
                onChange={(event) => update({ ...definition, name: event.target.value })}
                placeholder="例如：資訊工程學系 113 入學"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rule-school">學校</Label>
              <Input
                id="rule-school"
                value={definition.school ?? ''}
                onChange={(event) => update({ ...definition, school: event.target.value || null })}
                placeholder="例如：範例大學"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rule-total">總學分</Label>
                <Input
                  id="rule-total"
                  type="number"
                  min={0}
                  step={0.5}
                  value={definition.totalCredits}
                  onChange={(event) => update({ ...definition, totalCredits: Number(event.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rule-pass">及格分數</Label>
                <Input
                  id="rule-pass"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={definition.passingScore}
                  onChange={(event) => update({ ...definition, passingScore: Number(event.target.value) })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>分類與最低學分</CardTitle>
              <CardDescription>每筆通過紀錄只歸屬於一個分類；最高學分可留空（無上限）。</CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                let suffix = definition.categories.length + 1
                const used = new Set(categoryIds)
                while (used.has(`CAT${suffix}`)) suffix += 1
                update({
                  ...definition,
                  categories: [
                    ...definition.categories,
                    { id: `CAT${suffix}`, name: `新分類 ${suffix}`, minCredits: 0 },
                  ],
                })
              }}
            >
              <Plus className="size-3.5" /> 新增分類
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {definition.categories.map((category, index) => (
              <div key={index} className="space-y-2 rounded-lg border p-3">
                <div className="grid gap-2 sm:grid-cols-[100px_1fr_100px_100px_auto]">
                  <div className="space-y-1">
                    <Label htmlFor={`cat-id-${index}`}>分類 ID</Label>
                    <Input
                      id={`cat-id-${index}`}
                      value={category.id}
                      onChange={(event) => updateCategory(index, { id: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`cat-name-${index}`}>分類名稱</Label>
                    <Input
                      id={`cat-name-${index}`}
                      value={category.name}
                      onChange={(event) => updateCategory(index, { name: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`cat-min-${index}`}>最低學分</Label>
                    <Input
                      id={`cat-min-${index}`}
                      type="number"
                      min={0}
                      step={0.5}
                      value={category.minCredits}
                      onChange={(event) => updateCategory(index, { minCredits: Number(event.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`cat-max-${index}`}>最高學分</Label>
                    <Input
                      id={`cat-max-${index}`}
                      type="number"
                      min={0}
                      step={0.5}
                      value={category.maxCredits ?? ''}
                      placeholder="無上限"
                      onChange={(event) =>
                        updateCategory(index, {
                          maxCredits: event.target.value === '' ? undefined : Number(event.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`刪除分類 ${category.name}`}
                      onClick={() => update({ ...definition, categories: definition.categories.filter((_, i) => i !== index) })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`cat-courses-${index}`}>指定課程（選填，以逗號或換行分隔）</Label>
                  <Textarea
                    id={`cat-courses-${index}`}
                    rows={2}
                    value={(category.courses ?? []).join('、')}
                    onChange={(event) => {
                      const courses = splitCourses(event.target.value)
                      updateCategory(index, { courses: courses.length > 0 ? courses : undefined })
                    }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>課程類型對應（typeMap）</CardTitle>
              <CardDescription>紀錄的「類型」欄位符合左側文字時，自動歸到右側分類。</CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={categoryIds.length === 0}
              onClick={() =>
                update({
                  ...definition,
                  typeMap: { ...definition.typeMap, [`類型${Object.keys(definition.typeMap).length + 1}`]: categoryIds[0]! },
                })
              }
            >
              <Plus className="size-3.5" /> 新增對應
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {Object.keys(definition.typeMap).length === 0 ? (
              <p className="text-body text-muted-foreground">尚未設定類型對應。</p>
            ) : (
              Object.entries(definition.typeMap).map(([key, value], index) => (
                <div key={index} className="flex items-end gap-2">
                  <div className="flex-1 space-y-1">
                    <Label htmlFor={`type-key-${index}`}>類型文字</Label>
                    <Input
                      id={`type-key-${index}`}
                      value={key}
                      onChange={(event) => updateTypeMapEntry(index, event.target.value, value)}
                    />
                  </div>
                  <div className="w-44 space-y-1">
                    <Label htmlFor={`type-value-${index}`}>分類</Label>
                    <Select value={value} onValueChange={(next) => updateTypeMapEntry(index, key, next)}>
                      <SelectTrigger id={`type-value-${index}`}>
                        <SelectValue placeholder="選擇分類" />
                      </SelectTrigger>
                      <SelectContent>
                        {categoryIds.map((id) => (
                          <SelectItem key={id} value={id}>{id}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="button" variant="ghost" size="icon" aria-label="刪除類型對應" onClick={() => removeTypeMapEntry(index)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>其他門檻（Checklist）</CardTitle>
              <CardDescription>無法用學分表示的必要條件；可由進階設定自動推導，或由學生手動勾選。</CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                let suffix = definition.checklist.length + 1
                const used = new Set(definition.checklist.map((item) => item.id))
                while (used.has(`item-${suffix}`)) suffix += 1
                update({
                  ...definition,
                  checklist: [...definition.checklist, { id: `item-${suffix}`, label: `新門檻 ${suffix}` }],
                })
              }}
            >
              <Plus className="size-3.5" /> 新增門檻
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {definition.checklist.length === 0 ? (
              <p className="text-body text-muted-foreground">尚未設定其他門檻。</p>
            ) : (
              definition.checklist.map((item, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[120px_1fr_1fr_auto] sm:items-end">
                  <div className="space-y-1">
                    <Label htmlFor={`check-id-${index}`}>ID</Label>
                    <Input
                      id={`check-id-${index}`}
                      value={item.id}
                      onChange={(event) =>
                        update({
                          ...definition,
                          checklist: definition.checklist.map((entry, i) => (i === index ? { ...entry, id: event.target.value } : entry)),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`check-label-${index}`}>門檻名稱</Label>
                    <Input
                      id={`check-label-${index}`}
                      value={item.label}
                      onChange={(event) =>
                        update({
                          ...definition,
                          checklist: definition.checklist.map((entry, i) => (i === index ? { ...entry, label: event.target.value } : entry)),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`check-note-${index}`}>備註（選填）</Label>
                    <Input
                      id={`check-note-${index}`}
                      value={item.note ?? ''}
                      onChange={(event) =>
                        update({
                          ...definition,
                          checklist: definition.checklist.map((entry, i) =>
                            i === index ? { ...entry, note: event.target.value || undefined } : entry,
                          ),
                        })
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`刪除門檻 ${item.label}`}
                    onClick={() =>
                      update({ ...definition, checklist: definition.checklist.filter((_, i) => i !== index) })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Accordion type="single" collapsible>
          <AccordionItem value="advanced" className="rounded-xl border bg-card px-4">
            <AccordionTrigger className="hover:no-underline">
              <span className="flex items-center gap-2">
                <span>進階設定 {advancedCount} 項</span>
                {advancedCount > 0 ? <Badge variant="secondary">已設定</Badge> : <Badge variant="outline">未設定</Badge>}
              </span>
            </AccordionTrigger>
            <AccordionContent className="space-y-2 pb-4">
              <p className="text-caption text-muted-foreground">
                使用白名單 JSON：priority、subCategories、caps、classify、exclude、tagRules、requirements、derive、termCredits；不支援 regex 或程式碼。
              </p>
              <Textarea
                aria-label="進階設定 JSON"
                className="field-sizing-fixed h-64 min-h-0 resize-y overflow-auto font-mono text-caption"
                value={advancedText}
                onChange={(event) => updateAdvancedText(event.target.value)}
                placeholder='例如：{"classify":[{"match":{"nameContains":"通識"},"to":"CE"}]}'
              />
              {advancedError ? <p className="text-caption text-destructive">{advancedError}</p> : null}
            </AccordionContent>
          </AccordionItem>
        </Accordion>

        {allProblems.length > 0 || serverError ? (
          <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive">
            {serverError ? <p>{serverError}</p> : null}
            {allProblems.slice(0, 8).map((problem, index) => (
              <p key={`${problem.field}-${index}`}>
                {problem.field ? `${problem.field}：` : ''}
                {problem.reason}
              </p>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void handleSubmit()} disabled={saving || !definition.name.trim()}>
            {saving ? '儲存中…' : saveLabel}
          </Button>
          {mode === 'student' ? (
            <div className="flex items-center gap-2">
              <Label htmlFor="rule-visibility" className="text-caption text-muted-foreground">分享設定</Label>
              <Select value={visibility} onValueChange={(value) => setVisibility(value as RuleVisibility)}>
                <SelectTrigger id="rule-visibility" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">私人</SelectItem>
                  <SelectItem value="public">公開分享</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <Button type="button" variant="outline" onClick={() => setAiOpen(true)}>
            <Sparkles className="size-4" /> 用 AI 產生規則
          </Button>
          {footerExtra}
        </div>
      </div>

      <aside className="space-y-3">
        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle>規則預覽（中文）</CardTitle>
            <CardDescription>{narrative ? narrative.title : '尚未填寫名稱'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-caption">
            {narrative ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="secondary">{narrative.subtitle}</Badge>
                  <Badge variant="outline">進階設定 {narrative.advancedCount} 項</Badge>
                </div>
                {narrative.sections.map((section) => (
                  <div key={section.heading}>
                    <p className="font-semibold text-foreground">{section.heading}</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                      {section.lines.map((line, index) => (
                        <li key={index}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </>
            ) : null}
          </CardContent>
        </Card>
      </aside>

      <Dialog open={aiOpen} onOpenChange={setAiOpen}>
        <DialogContent size="lg" className="max-h-[90svh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>用 AI 產生規則</DialogTitle>
            <DialogDescription>
              複製提示詞給你的 AI 助理並附上修業規定，再把 AI 回覆的 JSON 貼回來驗證。
              <span className="mt-1 block font-medium text-warning-foreground">{AI_UNVERIFIED_LABEL}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-rule-prompt">提示詞</Label>
                <Button type="button" variant="outline" size="sm" onClick={() => void copyAiPrompt()}>
                  {aiPromptCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {aiPromptCopied ? '已複製' : '複製提示詞'}
                </Button>
              </div>
              <Textarea id="ai-rule-prompt" readOnly value={aiPrompt} className="field-sizing-fixed h-40 resize-y overflow-auto text-caption" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-rule-response">貼上 AI 回覆的 JSON</Label>
              <Textarea
                id="ai-rule-response"
                value={aiResponse}
                onChange={(event) => setAiResponse(event.target.value)}
                className="field-sizing-fixed h-40 resize-y overflow-auto font-mono text-caption"
                placeholder="```json ... ```"
              />
            </div>
            {aiProblems.length > 0 ? (
              <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-caption text-destructive">
                {aiProblems.map((problem, index) => (
                  <p key={index}>{problem}</p>
                ))}
              </div>
            ) : null}
            {aiCandidate ? (
              <div className="rounded-lg border bg-muted/30 p-3 text-caption">
                <p className="font-semibold">{AI_UNVERIFIED_LABEL}</p>
                <p className="mt-1">
                  {aiCandidate.name}｜總學分 {aiCandidate.totalCredits}｜及格 {aiCandidate.passingScore}｜
                  {aiCandidate.categories.length} 個分類｜進階設定 {advancedSettingCount(aiCandidate)} 項
                </p>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAiOpen(false)}>取消</Button>
            <Button type="button" variant="outline" onClick={validateAiResponse} disabled={!aiResponse.trim()}>
              驗證
            </Button>
            <Button type="button" onClick={applyAiCandidate} disabled={!aiCandidate}>套用草案</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
