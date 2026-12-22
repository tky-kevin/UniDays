// 學生規則編輯頁：自建規則、修改個人副本、還原官方來源與公開分享。
import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { toast } from 'sonner'
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react'
import { getRule, createRule, updateRule, deleteRule, restoreRule } from '../api/rules'
import { setRuleSelection } from '../api/ruleSelection'
import { RuleEditorForm } from '../components/RuleEditorForm'
import type { RuleDefinition, RuleVisibility } from '../rules/types'
import type { RuleDetailDto } from '../api/rules'
import { ProgressApiError } from '../data/mockProgress'
import { PageIntro } from '@/components/shared/PageIntro'
import { GoogleLoginCard } from '@/components/Prerequisites'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const NEW_DEFINITION: RuleDefinition = {
  schemaVersion: '2.0',
  name: '我的畢業規則',
  school: null,
  totalCredits: 128,
  passingScore: 60,
  typeMap: {},
  categories: [{ id: 'REQ', name: '必修', minCredits: 0 }],
  checklist: [],
}

type View =
  | { status: 'loading' }
  | { status: 'ready'; rule: RuleDetailDto | null }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }

export default function RuleEditorPage() {
  const [location, navigate] = useLocation()
  const isNew = location.startsWith('/rules/new')
  const ruleId = isNew ? null : decodeURIComponent(location.split('/')[2]?.split('?')[0] ?? '')
  const [view, setView] = useState<View>({ status: 'loading' })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    document.title = isNew ? '新增規則｜UniDays' : '編輯規則｜UniDays'
  }, [isNew])

  useEffect(() => {
    if (isNew) {
      setView({ status: 'ready', rule: null })
      return
    }
    if (!ruleId) {
      setView({ status: 'error', message: '找不到規則。' })
      return
    }
    let active = true
    setView({ status: 'loading' })
    getRule(ruleId)
      .then((data) => {
        if (active) setView({ status: 'ready', rule: data.rule })
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ProgressApiError && error.code === 'AUTH_REQUIRED') {
          setView({ status: 'unauthenticated' })
        } else {
          setView({ status: 'error', message: error instanceof Error ? error.message : '無法載入規則。' })
        }
      })
    return () => {
      active = false
    }
  }, [isNew, ruleId])

  async function handleSave(definition: RuleDefinition, visibility: RuleVisibility) {
    setSaving(true)
    setSaveError(null)
    try {
      if (!ruleId) {
        const created = await createRule(definition, visibility)
        await setRuleSelection(created.rule.id)
        toast.success('已儲存並套用規則。')
        navigate('/')
        return
      }
      const saved = await updateRule(ruleId, definition, visibility)
      if (saved.copied) {
        toast.success('官方／公開規則不可修改，已自動建立個人副本並切換。')
      } else {
        toast.success('規則已儲存。')
      }
      navigate(saved.copied ? `/rules/${saved.rule.id}` : '/')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '儲存失敗。')
    } finally {
      setSaving(false)
    }
  }

  async function handleUse() {
    if (!ruleId) return
    try {
      await setRuleSelection(ruleId)
      toast.success('已套用此規則。')
      navigate('/')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '套用失敗。')
    }
  }

  async function handleRestore() {
    if (!ruleId) return
    try {
      const restored = await restoreRule(ruleId)
      setView({ status: 'ready', rule: restored.rule })
      toast.success(`已還原為來源規則：${restored.restoredFrom.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '還原失敗。')
    }
  }

  async function handleDelete() {
    if (!ruleId) return
    try {
      await deleteRule(ruleId)
      toast.success('已刪除規則。')
      navigate('/')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '刪除失敗。')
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
  if (view.status === 'unauthenticated') {
    return <GoogleLoginCard description="登入後才能建立或編輯個人畢業規則。" />
  }
  if (view.status === 'error') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>無法載入規則</CardTitle>
          <CardDescription>{view.message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => navigate('/')}>
            <ArrowLeft className="size-4" /> 回到進度
          </Button>
        </CardContent>
      </Card>
    )
  }

  const rule = view.rule
  const sourceLabel = !rule
    ? '新規則'
    : rule.isOfficial
      ? '官方規則（唯讀，儲存時會自動建立個人副本）'
      : rule.baseRuleName
        ? `個人副本（源自 ${rule.baseRuleName}）`
        : '自訂規則'
  const canManage = rule ? Boolean(rule.canEdit) : true

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <PageIntro
        title={rule ? `編輯規則：${rule.name}` : '新增畢業規則'}
        description="建立完整畢業檢核規則；基本欄位與進階設定存在同一份規則，儲存前會驗證白名單格式。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/')}>
              <ArrowLeft className="size-4" /> 回到進度
            </Button>
            {rule ? (
              <Button variant="outline" size="sm" onClick={() => void handleUse()}>
                套用此規則
              </Button>
            ) : null}
            {rule?.isOfficial ? null : null}
            {rule?.baseRuleId ? (
              <Button variant="outline" size="sm" onClick={() => void handleRestore()}>
                <RotateCcw className="size-4" /> 還原來源
              </Button>
            ) : null}
            {rule && canManage && !rule.isOfficial ? (
              <Button variant="outline" size="sm" onClick={() => void handleDelete()}>
                <Trash2 className="size-4" /> 刪除規則
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{sourceLabel}</Badge>
        {rule ? <Badge variant="outline">{rule.visibility === 'public' ? '公開分享' : '私人'}</Badge> : null}
      </div>
      <RuleEditorForm
        key={rule ? `${rule.id}:${rule.updatedAt}:${rule.contentHash ?? ''}` : 'new'}
        initialDefinition={rule?.definition ?? NEW_DEFINITION}
        initialVisibility={rule?.visibility ?? 'private'}
        mode="student"
        saving={saving}
        serverError={saveError}
        saveLabel="儲存"
        onSave={handleSave}
      />
    </div>
  )
}
