// 管理端規則編輯頁：草稿儲存、發布、建立副本、刪除；已發布規則唯讀（只能刪除或複製）。
import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import { ArrowLeft, Copy, Play, Rocket, Trash2 } from 'lucide-react'
import { PageIntro } from '@/components/shared/PageIntro'
import { RuleEditorForm } from '@/components/RuleEditorForm'
import { renderRuleZh } from '../rules/render'
import { parseRuleTestCases } from '../rules/testCases'
import type { RuleDefinition, RuleTestCase, RuleTestCaseResult } from '../rules/types'
import * as manageApi from '../api/adminManage'
import type { AdminManagedTestResult, AdminRuleDetailResponse } from '../api/adminManage'
import { ProgressApiError } from '../data/mockProgress'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'

const NEW_DEFINITION: RuleDefinition = {
  schemaVersion: '2.0',
  name: '新官方規則草稿',
  school: null,
  totalCredits: 128,
  passingScore: 60,
  typeMap: {},
  categories: [{ id: 'REQ', name: '必修', minCredits: 0 }],
  checklist: [],
}

type View =
  | { status: 'loading' }
  | { status: 'ready'; data: AdminRuleDetailResponse }
  | { status: 'error'; message: string }

export default function AdminRuleEditorPage() {
  const [, navigate] = useLocation()
  const params = new URLSearchParams(window.location.search)
  const isNew = params.get('new') === '1'
  const ruleId = params.get('id') ?? ''
  const [view, setView] = useState<View>(() => (isNew ? { status: 'ready', data: newDraftResponse() } : { status: 'loading' }))
  const [draftDefinition, setDraftDefinition] = useState<RuleDefinition>(NEW_DEFINITION)
  const [testCasesText, setTestCasesText] = useState('[]')
  const [testError, setTestError] = useState<string | null>(null)
  const [testRun, setTestRun] = useState<AdminManagedTestResult | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function newDraftResponse(): AdminRuleDetailResponse {
    return {
      rule: {
        id: '',
        name: NEW_DEFINITION.name,
        school: null,
        totalCredits: NEW_DEFINITION.totalCredits,
        passingScore: NEW_DEFINITION.passingScore,
        categoryCount: NEW_DEFINITION.categories.length,
        checklistCount: NEW_DEFINITION.checklist.length,
        status: 'draft',
        visibility: 'public',
        ownerId: null,
        ownerEmail: null,
        isOfficial: true,
        isCopy: false,
        baseRuleId: null,
        baseRuleName: null,
        contentHash: null,
        testCaseCount: 0,
        createdAt: '',
        updatedAt: '',
        publishedAt: null,
        definition: NEW_DEFINITION,
        testCases: [],
      },
      canEdit: true,
      canPublish: true,
      canDelete: true,
      canCopy: true,
    }
  }

  useEffect(() => {
    document.title = isNew ? '新增官方規則｜UniDays（管理端）' : '編輯規則｜UniDays（管理端）'
  }, [isNew])

  useEffect(() => {
    if (isNew) return
    if (!ruleId) {
      setView({ status: 'error', message: '缺少規則 id。' })
      return
    }
    let active = true
    setView({ status: 'loading' })
    manageApi
      .getManagedRule(ruleId)
      .then((data) => {
        if (!active) return
        setView({ status: 'ready', data })
        setDraftDefinition(data.rule.definition)
        setTestCasesText(JSON.stringify(data.rule.testCases ?? [], null, 2))
      })
      .catch((error: unknown) => {
        if (!active) return
        setView({
          status: 'error',
          message: error instanceof ProgressApiError ? error.message : '無法載入規則。',
        })
      })
    return () => {
      active = false
    }
  }, [isNew, ruleId])

  function parsedTestCases(): RuleTestCase[] | null {
    try {
      const raw: unknown = JSON.parse(testCasesText || '[]')
      const parsed = parseRuleTestCases(raw)
      if (!parsed.ok) {
        setTestError(parsed.problems.map((problem) => `${problem.field}：${problem.reason}`).join('；'))
        return null
      }
      setTestError(null)
      return parsed.testCases
    } catch {
      setTestError('測試案例必須是合法的 JSON 陣列。')
      return null
    }
  }

  async function handleCreate(definition: RuleDefinition) {
    const testCases = parsedTestCases()
    if (!testCases) return
    setSaving(true)
    setSaveError(null)
    try {
      const created = await manageApi.createManagedRule({ definition, testCases })
      toast.success('已建立官方規則草稿。')
      navigate(`/admin/rules?id=${encodeURIComponent(created.rule.id)}`)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '建立草稿失敗。')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveDraft(definition: RuleDefinition) {
    if (view.status !== 'ready' || !view.data.rule.id) return
    const testCases = parsedTestCases()
    if (!testCases) return
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await manageApi.updateManagedRule(view.data.rule.id, { definition, testCases })
      setView({ status: 'ready', data: updated })
      setDraftDefinition(updated.rule.definition)
      setTestCasesText(JSON.stringify(updated.rule.testCases ?? [], null, 2))
      toast.success('已儲存草稿。')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '儲存草稿失敗。')
    } finally {
      setSaving(false)
    }
  }

  async function handlePublish() {
    if (view.status !== 'ready' || !view.data.rule.id || busy) return
    const testCases = parsedTestCases()
    if (!testCases) return
    setBusy(true)
    try {
      // 發布前先把目前草稿內容（含測試案例）儲存，確保發布的是畫面上的內容。
      const saved = await manageApi.updateManagedRule(view.data.rule.id, { definition: draftDefinition, testCases })
      const published = await manageApi.publishManagedRule(saved.rule.id)
      setView({ status: 'ready', data: published })
      toast.success('規則已發布；發布後內容唯讀。')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '發布規則失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function handleCopy() {
    if (view.status !== 'ready' || !view.data.rule.id || busy) return
    setBusy(true)
    try {
      const created = await manageApi.copyManagedRule(view.data.rule.id)
      toast.success(`已建立副本草稿：${created.rule.name}`)
      navigate(`/admin/rules?id=${encodeURIComponent(created.rule.id)}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '建立副本失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (view.status !== 'ready' || !view.data.rule.id || busy) return
    setBusy(true)
    try {
      await manageApi.deleteManagedRule(view.data.rule.id)
      toast.success('已刪除規則。')
      navigate('/admin')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '刪除規則失敗。')
    } finally {
      setBusy(false)
    }
  }

  async function handleRunTests() {
    if (view.status !== 'ready' || !view.data.rule.id || busy) return
    const testCases = parsedTestCases()
    if (!testCases) return
    setBusy(true)
    try {
      const result = await manageApi.runManagedRuleTests(view.data.rule.id, {
        definition: draftDefinition,
        testCases,
      })
      setTestRun(result)
      if (result.failed === 0) toast.success(`測試通過（${result.passed}/${result.results.length}）`)
      else toast.error(`有 ${result.failed} 個測試失敗`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '執行測試失敗。')
    } finally {
      setBusy(false)
    }
  }

  if (view.status === 'loading') {
    return (
      <Card>
        <CardContent className="py-10 text-center text-body text-muted-foreground" role="status" aria-busy="true">
          載入中…
        </CardContent>
      </Card>
    )
  }
  if (view.status === 'error') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>無法載入規則</CardTitle>
          <CardDescription>{view.message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => navigate('/admin')}>
            <ArrowLeft className="size-4" /> 回到規則列表
          </Button>
        </CardContent>
      </Card>
    )
  }

  const { rule, canEdit, canPublish, canCopy, canDelete } = view.data
  const published = rule.status === 'published'
  const narrative = renderRuleZh(rule.definition)

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <PageIntro
        title={isNew ? '新增官方規則' : published ? `檢視已發布規則：${rule.name}` : `編輯草稿：${rule.name}`}
        description={
          published
            ? '已發布規則不可修改或升級；需要調整請建立副本成新草稿，發布新規則後手動刪除舊規則。'
            : '官方規則草稿；可儲存草稿、跑測試、發布。發布後內容唯讀。'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/admin')}>
              <ArrowLeft className="size-4" /> 規則列表
            </Button>
            {!isNew && canCopy ? (
              <Button variant="outline" size="sm" onClick={() => void handleCopy()} disabled={busy}>
                <Copy className="size-4" /> 建立副本
              </Button>
            ) : null}
            {!isNew && canPublish ? (
              <Button size="sm" onClick={() => void handlePublish()} disabled={busy}>
                <Rocket className="size-4" /> 發布
              </Button>
            ) : null}
            {!isNew && canDelete ? (
              <Button variant="outline" size="sm" onClick={() => void handleDelete()} disabled={busy}>
                <Trash2 className="size-4" /> 刪除
              </Button>
            ) : null}
          </div>
        }
      />

      {!isNew ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={rule.isOfficial ? 'default' : 'secondary'}>{rule.isOfficial ? '官方規則' : '學生規則'}</Badge>
          <Badge variant="outline">{rule.status === 'published' ? '已發布（唯讀）' : '草稿'}</Badge>
          {rule.isOfficial ? null : (
            <Badge variant="outline">{rule.visibility === 'public' ? '公開' : '私人'}</Badge>
          )}
          {rule.ownerEmail ? <Badge variant="outline">擁有者：{rule.ownerEmail}</Badge> : null}
          {rule.baseRuleName ? <Badge variant="outline">副本源自：{rule.baseRuleName}</Badge> : null}
          {rule.testCaseCount > 0 ? <Badge variant="outline">測試案例 {rule.testCaseCount} 個</Badge> : null}
          {!rule.isOfficial ? (
            <span className="text-caption text-muted-foreground">管理者只能刪除或複製學生規則，不能修改內容。</span>
          ) : null}
        </div>
      ) : null}

      {published || !canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>{narrative.title}</CardTitle>
            <CardDescription>
              {narrative.subtitle}・總學分 {rule.totalCredits}・及格 {rule.passingScore} 分・進階設定 {narrative.advancedCount} 項
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {narrative.sections.map((section) => (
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
      ) : (
        <RuleEditorForm
          key={rule.id || 'new'}
          initialDefinition={rule.definition}
          mode="admin"
          saving={saving}
          serverError={saveError}
          saveLabel="儲存草稿"
          onSave={(definition) => (isNew ? handleCreate(definition) : handleSaveDraft(definition))}
          onDefinitionChange={setDraftDefinition}
        />
      )}

      {!isNew ? (
        <Card>
          <CardHeader>
            <CardTitle>測試案例與跑測試</CardTitle>
            <CardDescription>
              以 JSON 陣列描述輸入紀錄與期望結果；跑測試不會修改已儲存內容。發布前可先確認規則行為。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              aria-label="測試案例 JSON"
              value={testCasesText}
              onChange={(event) => setTestCasesText(event.target.value)}
              className="min-h-40 font-mono text-caption"
              placeholder='[{"name":"範例","input":{"records":[...]},"expect":{"overall":"incomplete"}}]'
            />
            {testError ? (
              <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-body text-destructive">
                {testError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void handleRunTests()} disabled={busy}>
                <Play className="size-4" /> 跑測試
              </Button>
              {testRun ? (
                <span className="text-caption text-muted-foreground">
                  通過 {testRun.passed}／失敗 {testRun.failed}（共 {testRun.results.length} 個）
                </span>
              ) : null}
            </div>
            {testRun ? (
              testRun.results.length === 0 ? (
                <p className="text-body text-muted-foreground">目前沒有測試案例。</p>
              ) : (
                <div className="space-y-2">
                  {testRun.results.map((result: RuleTestCaseResult, index: number) => (
                    <div
                      key={`${result.name}-${index}`}
                      className={`rounded-lg border p-3 ${result.passed ? 'border-success/40 bg-success/5' : 'border-destructive/40 bg-destructive/5'}`}
                    >
                      <p className="text-body font-medium">
                        {result.passed ? '通過' : '失敗'}：{result.name}
                      </p>
                      {result.problems.map((problem, problemIndex) => (
                        <p key={problemIndex} className="mt-1 text-caption text-destructive">{problem}</p>
                      ))}
                      {result.result ? (
                        <p className="mt-1 text-caption text-muted-foreground">
                          實際：overall {result.result.overall}・總計入 {result.result.total.countedCredits}・缺口 {result.result.total.gap}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              )
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
